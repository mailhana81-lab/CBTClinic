import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { villainsData } from "./villainsData.js";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

const stage = document.querySelector("#stage");
const stamp = document.querySelector("#stamp");
const stampEdit = document.querySelector("#stamp-edit");
const stampDate = document.querySelector("#stamp-date");
const stampTime = document.querySelector("#stamp-time");
const composer = document.querySelector("#composer");
const thought = document.querySelector("#thought");

const villainTabs = document.querySelectorAll(".villain-tab");
const villainCards = document.querySelector("#villain-cards");
const fightButton = document.querySelector("#fight");
let villainCategory = "극단 - 확대";
const villainOrder = {
  "극단 - 확대": ["BINO", "BOOM", "COPY", "MAG"],
  "추측 - 편향": ["READ", "FORTUNE", "FILTER"],
  "감정 - 규칙": ["TINT", "RULU", "NYAM"],
};
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const soundSrc = {
  button: "./소리/버튼.mp3",
  typing: "./소리/타이핑1.mp3",
  printer: "./소리/프린터소리.mp3",
  paper: "./소리/paper.mp3",
  stamp: "./소리/스템프.mp3",
  zoom: "./소리/줌인.mp3",
};
const soundBank = Object.fromEntries(Object.entries(soundSrc).map(([key, src]) => {
  const audio = new Audio(src);
  audio.preload = "auto";
  return [key, audio];
}));
const clipVolume = { button: 0.7, typing: 1, printer: 0.85, paper: 0.85, stamp: 0.92, zoom: 0.58 };
let typingCursor = 0;
let typingStop = 0;
let printerWatch = 0;
let suppressButton = false;
let typingCtx = null;

function boostTyping() {
  if (typingCtx) {
    typingCtx.resume().catch(() => {});
    return;
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  typingCtx = new Ctx();
  const gain = typingCtx.createGain();
  gain.gain.value = 1.22;
  typingCtx.createMediaElementSource(soundBank.typing).connect(gain).connect(typingCtx.destination);
}

function playClip(name, { claim = false } = {}) {
  if (claim) suppressButton = true;
  const audio = soundBank[name].cloneNode();
  audio.volume = clipVolume[name] ?? 0.85;
  audio.play().catch(() => {});
}

function playTypingTick() {
  boostTyping();
  const audio = soundBank.typing;
  audio.volume = 1;
  window.clearTimeout(typingStop);
  if (audio.currentTime < typingCursor - 0.02 || audio.currentTime > typingCursor + 0.2) {
    audio.currentTime = typingCursor;
  }
  audio.play().catch(() => {});
  typingStop = window.setTimeout(() => audio.pause(), 78);
  typingCursor += 0.086;
  if (typingCursor > 19.2) typingCursor = 0;
}

function startPrinter() {
  suppressButton = true;
  const audio = soundBank.printer;
  window.clearTimeout(printerWatch);
  audio.currentTime = 3;
  audio.play().catch(() => {});
  printerWatch = window.setInterval(() => {
    if (audio.currentTime >= 7) stopPrinter();
  }, 80);
}

function stopPrinter() {
  window.clearInterval(printerWatch);
  const audio = soundBank.printer;
  audio.pause();
  audio.currentTime = 3;
}

document.addEventListener("pointerdown", () => {
  boostTyping();
  Object.values(soundBank).forEach((audio) => {
    const mark = audio.currentTime;
    audio.play().then(() => {
      audio.pause();
      audio.currentTime = mark;
    }).catch(() => {});
  });
}, { once: true });

document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  queueMicrotask(() => {
    const skip = suppressButton;
    suppressButton = false;
    if (button && !skip) playClip("button");
  });
}, true);

document.addEventListener("input", (event) => {
  const field = event.target;
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field.isContentEditable) {
    playTypingTick();
  }
});

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 8000);

scene.add(new THREE.HemisphereLight(0xf7fbff, 0x7f97a8, 0.58));

const keyLight = new THREE.DirectionalLight(0xfff6ee, 2.15);
keyLight.position.set(1.2, 1.85, 1.15);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xd7e9f6, 0.52);
fillLight.position.set(-1.7, 0.2, 1.05);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xf3fdff, 1.85);
rimLight.position.set(-0.35, 1.25, -1.55);
scene.add(rimLight);

const root = new THREE.Group();
scene.add(root);

const BRAIN_SCALE = 1.32;
const fit = { x: 1, y: 1 };
let spin = 0.58;
let shake = 0;
let shakeVelocity = 0;
let signal = 0;
const clock = new THREE.Clock();
const scanMaterials = [];
let neuralUniforms = null;

const SPARK_COUNT = 72;
const sparkPositions = new Float32Array(SPARK_COUNT * 3);
const sparkAlpha = new Float32Array(SPARK_COUNT);
const sparkGeometry = new THREE.BufferGeometry();
sparkGeometry.setAttribute("position", new THREE.BufferAttribute(sparkPositions, 3));
sparkGeometry.setAttribute("aAlpha", new THREE.BufferAttribute(sparkAlpha, 1));
const sparkUniforms = { uSize: { value: 14 } };
const sparkMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  uniforms: sparkUniforms,
  vertexShader: `
    attribute float aAlpha;
    uniform float uSize;
    varying float vAlpha;
    void main() {
      vAlpha = aAlpha;
      vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = uSize * aAlpha * (320.0 / max(1.0, -viewPosition.z));
      gl_Position = projectionMatrix * viewPosition;
    }
  `,
  fragmentShader: `
    varying float vAlpha;
    void main() {
      if (vAlpha < 0.01) discard;
      vec2 point = gl_PointCoord * 2.0 - 1.0;
      float dist = dot(point, point);
      if (dist > 1.0) discard;
      float glow = exp(-dist * 3.4);
      gl_FragColor = vec4(0.78, 0.95, 1.0, glow * vAlpha);
    }
  `,
});
const sparkState = Array.from({ length: SPARK_COUNT }, () => ({
  life: 0,
  max: 1,
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
}));
const sparks = new THREE.Points(sparkGeometry, sparkMaterial);
sparks.frustumCulled = false;
sparks.renderOrder = 3;
root.add(sparks);

function placeCamera() {
  const vertical = THREE.MathUtils.degToRad(camera.fov);
  const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * camera.aspect);
  const distanceY = (fit.y * 0.5) / Math.tan(vertical / 2);
  const distanceX = (fit.x * 0.5) / Math.tan(horizontal / 2);
  const distance = Math.max(distanceY, distanceX) * 1.14 * BRAIN_SCALE;
  camera.position.set(0, fit.y * 0.14, distance);
  camera.lookAt(0, -fit.y * 0.03, 0);
}

function resize() {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (!width || !height) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  placeCamera();
}

new ResizeObserver(resize).observe(stage);

new GLTFLoader().load(
  "./assets/models/brain.glb",
  (gltf) => {
    const model = gltf.scene;
    root.add(model);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    model.position.sub(box.getCenter(new THREE.Vector3()));
    fit.x = Math.max(size.x, size.z);
    fit.y = size.y;
    sparkUniforms.uSize.value = Math.max(10, fit.y * 0.09);
    resize();
    const meshes = [];
    model.traverse((object) => {
      if (object.isMesh) meshes.push(object);
    });
    const shellMaterial = createScanMaterial();
    scanMaterials.push(shellMaterial);
    const ranked = meshes
      .map((mesh) => ({ mesh, volume: meshVolume(mesh) }))
      .sort((a, b) => b.volume - a.volume);
    const keep = new Set(ranked.slice(0, 2).map((item) => item.mesh));
    for (const mesh of meshes) {
      if (isOuterMesh(mesh)) keep.add(mesh);
    }
    const retired = new Set();
    for (const object of meshes) {
      object.visible = keep.has(object);
      if (!object.visible) continue;
      const current = Array.isArray(object.material) ? object.material : [object.material];
      current.forEach((material) => {
        if (material) retired.add(material);
      });
      object.material = shellMaterial;
      object.renderOrder = 2;
    }
    retired.forEach((material) => material.dispose());
    root.add(createNeuralField(size));
    root.scale.setScalar(BRAIN_SCALE);
    loadedBrain = model;
    if (analyzeScreen && !analyzeScreen.hidden) mountAnalysisBrain();
  },
  undefined,
  (error) => {
    console.error("뇌 모델을 불러오지 못했습니다.", error);
  },
);

const OUTER_GROUPS = new Set([
  "Frontal Lobe",
  "Parietal Lobe",
  "Temporal Lobe",
  "Occipital Lobe",
]);

function isOuterMesh(mesh) {
  const group = mesh.userData.anatomicalGroup || "";
  const id = mesh.userData.regionId || "";
  return OUTER_GROUPS.has(group) || id.startsWith("cerebellum");
}

function meshVolume(mesh) {
  const geometry = mesh.geometry;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3());
  return size.x * size.y * size.z;
}

function createScanMaterial() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.FrontSide,
    toneMapped: false,
    uniforms: {
      uColor: { value: new THREE.Color("#b8e2f8") },
      uRim: { value: new THREE.Color("#5ca4c7") },
      uFace: { value: 0.08 },
      uRimStrength: { value: 0.55 },
      uPulse: { value: 0 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        vView = -viewPosition.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uRim;
      uniform float uFace;
      uniform float uRimStrength;
      uniform float uPulse;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec3 normal = normalize(vNormal);
        float facing = clamp(abs(dot(normal, normalize(vView))), 0.0, 1.0);
        float fresnel = pow(1.0 - facing, 2.5);
        float faceAlpha = uFace * (1.0 - fresnel);
        float rimAlpha = fresnel * uRimStrength * (1.0 + uPulse * 0.35);
        float gloss = pow(fresnel, 2.2);
        float alpha = clamp(faceAlpha + rimAlpha + gloss * 0.16, 0.0, 1.0);
        vec3 color = mix(uColor, uRim, fresnel);
        color = mix(color, vec3(0.93, 0.98, 1.0), gloss * 0.8);
        gl_FragColor = vec4(color * alpha, alpha);
      }
    `,
  });
  material.premultipliedAlpha = true;
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.OneFactor;
  material.blendDst = THREE.OneMinusSrcAlphaFactor;
  material.blendEquation = THREE.AddEquation;
  return material;
}

function createNeuralField(size) {
  const count = 42;
  const radius = new THREE.Vector3(size.x * 0.26, size.y * 0.3, size.z * 0.26);
  const nodes = [];
  while (nodes.length < count) {
    const point = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
    if (point.lengthSq() > 1) continue;
    point.multiply(radius);
    nodes.push(point);
  }

  const phases = new Float32Array(count);
  const pointPositions = new Float32Array(count * 3);
  nodes.forEach((point, index) => {
    point.toArray(pointPositions, index * 3);
    phases[index] = Math.random() * Math.PI * 2;
  });

  const links = [];
  nodes.forEach((point, index) => {
    const nearest = nodes
      .map((other, otherIndex) => ({ otherIndex, distance: index === otherIndex ? Infinity : point.distanceTo(other) }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 2);
    nearest.forEach(({ otherIndex }) => {
      const key = index < otherIndex ? `${index}-${otherIndex}` : `${otherIndex}-${index}`;
      if (!links.some((link) => link.key === key)) {
        links.push({ key, a: index, b: otherIndex });
      }
    });
  });

  const linePositions = new Float32Array(links.length * 6);
  links.forEach((link, index) => {
    nodes[link.a].toArray(linePositions, index * 6);
    nodes[link.b].toArray(linePositions, index * 6 + 3);
  });

  const group = new THREE.Group();
  neuralUniforms = { uTime: { value: 0 } };

  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute("position", new THREE.BufferAttribute(linePositions, 3));
  const lines = new THREE.LineSegments(
    lineGeometry,
    new THREE.LineBasicMaterial({
      color: 0x386885,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  lines.renderOrder = 3;
  group.add(lines);

  const pointGeometry = new THREE.BufferGeometry();
  pointGeometry.setAttribute("position", new THREE.BufferAttribute(pointPositions, 3));
  pointGeometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  const points = new THREE.Points(
    pointGeometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: neuralUniforms,
      vertexShader: `
        attribute float aPhase;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          float twinkle = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.6 + aPhase));
          vAlpha = twinkle;
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = (7.0 + 5.0 * twinkle) * (240.0 / max(1.0, -viewPosition.z));
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          vec2 point = gl_PointCoord * 2.0 - 1.0;
          float dist = dot(point, point);
          if (dist > 1.0) discard;
          float glow = exp(-dist * 2.8) * vAlpha;
          gl_FragColor = vec4(vec3(0.78, 0.9, 0.96) * glow, glow);
        }
      `,
    }),
  );
  points.frustumCulled = false;
  points.renderOrder = 4;
  group.add(points);
  return group;
}

function nudgeBrain() {
  shakeVelocity += (Math.random() < 0.5 ? -1 : 1) * 0.64;
}

function burstSparks() {
  const halfX = fit.x * 0.22;
  const halfY = fit.y * 0.24;
  const halfZ = fit.x * 0.22;
  let spawned = 0;
  for (const spark of sparkState) {
    if (spark.life > 0) continue;
    const ox = (Math.random() - 0.5) * halfX * 2;
    const oy = (Math.random() - 0.5) * halfY * 2;
    const oz = (Math.random() - 0.5) * halfZ * 2;
    const length = Math.hypot(ox, oy, oz) || 1;
    const speed = fit.y * (0.42 + Math.random() * 0.55);
    spark.x = ox * 0.45;
    spark.y = oy * 0.45;
    spark.z = oz * 0.45;
    spark.vx = (ox / length) * speed;
    spark.vy = (oy / length) * speed;
    spark.vz = (oz / length) * speed;
    spark.max = 0.48 + Math.random() * 0.32;
    spark.life = spark.max;
    spawned += 1;
    if (spawned >= 8) break;
  }
  signal = Math.min(1, signal + 0.7);
}

function updateSparks(delta) {
  for (let index = 0; index < sparkState.length; index += 1) {
    const spark = sparkState[index];
    if (spark.life <= 0) {
      sparkAlpha[index] = 0;
      sparkPositions[index * 3] = 0;
      sparkPositions[index * 3 + 1] = fit.y * 4;
      sparkPositions[index * 3 + 2] = 0;
      continue;
    }
    spark.life -= delta;
    spark.x += spark.vx * delta;
    spark.y += spark.vy * delta;
    spark.z += spark.vz * delta;
    const fade = Math.max(spark.life, 0) / spark.max;
    sparkAlpha[index] = fade * fade;
    sparkPositions[index * 3] = spark.x;
    sparkPositions[index * 3 + 1] = spark.y;
    sparkPositions[index * 3 + 2] = spark.z;
  }
  sparkGeometry.attributes.position.needsUpdate = true;
  sparkGeometry.attributes.aAlpha.needsUpdate = true;
}

function frame() {
  const delta = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;
  if (!reduceMotion) {
    spin += delta * 0.15;
    shakeVelocity += (-92 * shake - 11 * shakeVelocity) * delta;
    shake += shakeVelocity * delta;
  } else {
    shake = 0;
    shakeVelocity = 0;
  }
  signal = Math.max(0, signal - delta * 2.1);
  for (const material of scanMaterials) material.uniforms.uPulse.value = signal;
  if (neuralUniforms) neuralUniforms.uTime.value = elapsed;
  updateSparks(delta);
  root.rotation.x = 0;
  root.rotation.y = spin;
  root.rotation.z = shake;
  root.position.x = shake * fit.y * 0.08;
  root.position.y = reduceMotion ? 0 : Math.sin(elapsed * 0.82) * fit.y * 0.022;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

function pad(value) {
  return String(value).padStart(2, "0");
}

function formatStamp(date) {
  const month = MONTHS[date.getMonth()];
  const day = pad(date.getDate());
  const year = String(date.getFullYear()).slice(-2);
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${month}. ${day}. ${year}  ${hours}:${minutes}`;
}

function dateInputValue(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function timeInputValue(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

let pinned = null;
let editing = false;

function displayedDate() {
  return pinned ?? new Date();
}

function renderStamp() {
  if (editing) return;
  stamp.textContent = formatStamp(displayedDate());
}

function syncTimeLimit() {
  const now = new Date();
  stampDate.max = dateInputValue(now);
  if (stampDate.value === dateInputValue(now)) {
    stampTime.max = timeInputValue(now);
  } else {
    stampTime.removeAttribute("max");
  }
}

function openEditor() {
  const current = displayedDate();
  editing = true;
  stampDate.value = dateInputValue(current);
  stampTime.value = timeInputValue(current);
  syncTimeLimit();
  stamp.hidden = true;
  stampEdit.hidden = false;
  stampDate.focus();
}

function closeEditor() {
  editing = false;
  stampEdit.hidden = true;
  stamp.hidden = false;
  renderStamp();
}

function commitStamp() {
  if (!stampDate.value || !stampTime.value) {
    closeEditor();
    return;
  }
  const [year, month, day] = stampDate.value.split("-").map(Number);
  const [hours, minutes] = stampTime.value.split(":").map(Number);
  let chosen = new Date(year, month - 1, day, hours, minutes, 0, 0);
  const now = new Date();
  if (chosen.getTime() > now.getTime()) chosen = now;
  const sameMinute = Math.floor(chosen.getTime() / 60000) === Math.floor(now.getTime() / 60000);
  pinned = sameMinute ? null : chosen;
  closeEditor();
}

stamp.addEventListener("click", openEditor);
stampDate.addEventListener("change", syncTimeLimit);
stampEdit.addEventListener("submit", (event) => {
  event.preventDefault();
  commitStamp();
});
stampEdit.addEventListener("focusout", (event) => {
  if (stampEdit.contains(event.relatedTarget)) return;
  commitStamp();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && editing) closeEditor();
});

renderStamp();
window.setInterval(renderStamp, 1000);

function thoughtValue() {
  let text = "";
  thought.childNodes.forEach((node) => {
    if (node.nodeName === "BR") text += "\n";
    else text += node.textContent;
  });
  return text;
}

const thoughtExample = thought.innerHTML;

function showThoughtExample() {
  thought.classList.add("is-example");
  thought.innerHTML = thoughtExample;
  thought.removeAttribute("aria-label");
  syncComposerSize();
}

function clearThoughtExample() {
  if (!thought.classList.contains("is-example")) return;
  thought.classList.remove("is-example");
  thought.replaceChildren();
  thought.setAttribute("aria-label", "최근의 부정적인 생각을 기록하세요.");
  syncComposerSize();
}

function syncComposerSize() {
  const example = thought.classList.contains("is-example");
  const filled = !example && thoughtValue().trim().length > 0;
  composer.classList.toggle("is-filled", filled);
  composer.classList.toggle("is-empty", !example && !filled);
}

function recordThought() {
  if (!sentenceBody(thoughtValue())) {
    clearThoughtExample();
    thought.focus();
    return;
  }
  showSentenceScreen();
}

composer.addEventListener("submit", (event) => {
  event.preventDefault();
  recordThought();
});
composer.querySelector(".enter").addEventListener("mousedown", (event) => {
  event.preventDefault();
});
thought.addEventListener("focus", clearThoughtExample);
thought.addEventListener("blur", () => {
  window.setTimeout(() => {
    if (document.activeElement === thought || thoughtValue().trim()) return;
    showThoughtExample();
  }, 0);
});
thought.addEventListener("input", () => {
  syncComposerSize();
  nudgeBrain();
  burstSparks();
});

const entryScreen = document.querySelector("#entry-screen");
const introBackdrop = document.querySelector("#intro-backdrop");
let hasShownIntro = false;

function showIntroOnce() {
  if (hasShownIntro || !introBackdrop) return;
  hasShownIntro = true;
  introBackdrop.hidden = false;
}

function hideIntro() {
  if (!introBackdrop) return;
  introBackdrop.hidden = true;
}

introBackdrop?.addEventListener("click", (event) => {
  if (event.target === introBackdrop) hideIntro();
});
document.querySelector("#intro-close")?.addEventListener("click", hideIntro);
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !introBackdrop || introBackdrop.hidden) return;
  hideIntro();
});
showIntroOnce();
const selectScreen = document.querySelector("#select-screen");
const sentences = document.querySelector("#sentences");
const sentenceStage = document.querySelector("#sentence-stage");
const marks = document.querySelector("#marks");
const selections = [];
let selectionSerial = 0;
let liveRange = null;
let liftFrame = 0;
let activeSelectionId = null;
let boxPressId = null;
let dragSentence = null;
let lineLocked = false;
let clampingSelection = false;
let unlockDragLine = null;
let lockToken = 0;

function splitSentences(text) {
  const source = text.replace(/\r\n/g, "\n");
  const pattern = /\.{3}|…|[.?!]/g;
  const pieces = [];
  let cursor = 0;
  let match = pattern.exec(source);
  while (match) {
    const sentence = source.slice(cursor, match.index + match[0].length).trim();
    if (sentence) pieces.push(sentence);
    cursor = match.index + match[0].length;
    match = pattern.exec(source);
  }
  const rest = source.slice(cursor).trim();
  if (rest) pieces.push(rest);
  return pieces;
}

function sentenceBody(text) {
  const cleaned = text.replace(/\r\n/g, "\n");
  const marker = cleaned.indexOf("예:");
  const body = marker >= 0
    ? cleaned.slice(marker + "예:".length)
    : cleaned.replace(/^\s*최근의 부정적인 생각을 기록하세요\.?\s*/, "");
  return body.trim();
}

function showSentenceScreen() {
  selections.length = 0;
  liveRange = null;
  activeSelectionId = null;
  boxPressId = null;
  sentences.replaceChildren();
  splitSentences(sentenceBody(thoughtValue())).forEach((sentence) => {
    const line = document.createElement("p");
    line.className = "sentence";
    line.textContent = sentence;
    sentences.appendChild(line);
  });
  marks.replaceChildren();
  selectScreen.classList.remove("is-lifted", "is-compact", "is-panel");
  syncPanel();
  entryScreen.hidden = true;
  selectScreen.hidden = false;
}

function trackMovingMarks() {
  window.cancelAnimationFrame(liftFrame);
  const started = performance.now();
  const follow = () => {
    if (selectScreen.hidden) return;
    layoutMarks();
    if (performance.now() - started < 700) liftFrame = window.requestAnimationFrame(follow);
  };
  liftFrame = window.requestAnimationFrame(follow);
}

function sentenceFrom(node) {
  if (!(node instanceof Node)) return null;
  const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  return element?.closest(".sentence") ?? null;
}

function lockDragLine(event) {
  const token = ++lockToken;
  dragSentence = event.target instanceof Element ? event.target.closest(".sentence") : null;
  lineLocked = Boolean(dragSentence);
  if (unlockDragLine) {
    sentenceStage.removeEventListener("transitionend", unlockDragLine);
    sentences.removeEventListener("transitionend", unlockDragLine);
  }
  unlockDragLine = (transitionEvent) => {
    if (token !== lockToken) return;
    if (transitionEvent.propertyName !== "bottom" && transitionEvent.propertyName !== "font-size") return;
    lineLocked = false;
    dragSentence = null;
    sentenceStage.removeEventListener("transitionend", unlockDragLine);
    sentences.removeEventListener("transitionend", unlockDragLine);
    unlockDragLine = null;
  };
  sentenceStage.addEventListener("transitionend", unlockDragLine);
  sentences.addEventListener("transitionend", unlockDragLine);
  window.setTimeout(() => {
    if (token !== lockToken || !lineLocked) return;
    lineLocked = false;
    dragSentence = null;
  }, 700);
}

function clampDragLine() {
  if (!lineLocked || !dragSentence || clampingSelection) return;
  const active = window.getSelection();
  if (!active || active.rangeCount === 0 || active.isCollapsed) return;
  if (dragSentence.contains(active.anchorNode) && dragSentence.contains(active.focusNode)) return;
  const textNode = [...dragSentence.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
  if (!textNode) return;
  const anchorInside = dragSentence.contains(active.anchorNode);
  const focusAfter = Boolean(
    active.focusNode
    && (dragSentence.compareDocumentPosition(active.focusNode) & Node.DOCUMENT_POSITION_FOLLOWING)
  );
  const range = document.createRange();
  try {
    if (anchorInside && focusAfter) {
      range.setStart(active.anchorNode, active.anchorOffset);
      range.setEnd(textNode, textNode.length);
    } else if (anchorInside) {
      range.setStart(textNode, 0);
      range.setEnd(active.anchorNode, active.anchorOffset);
    } else {
      range.selectNodeContents(dragSentence);
    }
  } catch {
    return;
  }
  clampingSelection = true;
  active.removeAllRanges();
  active.addRange(range);
  clampingSelection = false;
}

function raiseSentences() {
  const compact = sentences.childElementCount >= 2;
  const changed = !selectScreen.classList.contains("is-lifted")
    || selectScreen.classList.contains("is-compact") !== compact;
  selectScreen.classList.add("is-lifted");
  selectScreen.classList.toggle("is-compact", compact);
  if (changed) trackMovingMarks();
  return changed;
}

function syncPanel() {
  selectScreen.classList.toggle("is-panel", selections.length > 0);
  fightButton.hidden = !selections.some((item) => item.villainIds?.length);
  paintCardState();
}

function settleLift() {
  if (selections.length > 0) {
    raiseSentences();
    layoutMarks();
    syncPanel();
    return;
  }
  const wasLifted = selectScreen.classList.contains("is-lifted");
  selectScreen.classList.remove("is-lifted", "is-compact", "is-panel");
  activeSelectionId = null;
  layoutMarks();
  syncPanel();
  if (wasLifted) trackMovingMarks();
}

function beginSentenceDrag(event) {
  if (selectScreen.hidden) return;
  if (event.target instanceof Element && event.target.closest(".mark, .mark-clear")) return;
  const willMove = !selectScreen.classList.contains("is-lifted")
    || (sentences.childElementCount >= 2) !== selectScreen.classList.contains("is-compact");
  if (willMove) lockDragLine(event);
  raiseSentences();
}

document.querySelector("#back-to-edit").addEventListener("click", () => {
  selectScreen.hidden = true;
  entryScreen.hidden = false;
  window.getSelection()?.removeAllRanges();
});

function mergeLineRects(rects) {
  const lines = [];
  [...rects]
    .filter((rect) => rect.width > 1 && rect.height > 1)
    .sort((a, b) => a.top - b.top || a.left - b.left)
    .forEach((rect) => {
      const line = lines.find((item) => Math.abs(item.top - rect.top) < Math.max(rect.height, item.height) * 0.55);
      if (!line) {
        lines.push({
          top: rect.top,
          left: rect.left,
          right: rect.right,
          bottom: rect.bottom,
          height: rect.height,
        });
        return;
      }
      line.left = Math.min(line.left, rect.left);
      line.right = Math.max(line.right, rect.right);
      line.top = Math.min(line.top, rect.top);
      line.bottom = Math.max(line.bottom, rect.bottom);
      line.height = line.bottom - line.top;
    });
  return lines;
}

function textForLine(range, rect) {
  const midY = rect.top + rect.height / 2;
  const from = document.caretRangeFromPoint(rect.left + 1, midY);
  const to = document.caretRangeFromPoint(Math.max(rect.left + 1, rect.right - 1), midY);
  if (!from || !to) return range.toString();
  const slice = document.createRange();
  try {
    slice.setStart(from.startContainer, from.startOffset);
    slice.setEnd(to.startContainer, to.startOffset);
    if (slice.compareBoundaryPoints(Range.START_TO_START, range) < 0) {
      slice.setStart(range.startContainer, range.startOffset);
    }
    if (slice.compareBoundaryPoints(Range.END_TO_END, range) > 0) {
      slice.setEnd(range.endContainer, range.endOffset);
    }
    const text = slice.toString();
    return text || range.toString();
  } catch {
    return range.toString();
  }
}

function piecesFor(range) {
  if (!range) return [];
  return mergeLineRects(range.getClientRects()).map((rect) => ({
    rect,
    text: textForLine(range, rect),
  }));
}

function sentenceLines() {
  return [...sentences.querySelectorAll(".sentence")];
}

function offsetWithin(root, target, offset) {
  if (target === root) {
    let count = 0;
    const children = [...root.childNodes];
    for (let index = 0; index < Math.min(offset, children.length); index += 1) {
      count += children[index].textContent.length;
    }
    return count;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let count = 0;
  let node = walker.nextNode();
  while (node) {
    if (node === target) return count + Math.min(offset, node.textContent.length);
    count += node.textContent.length;
    node = walker.nextNode();
  }
  return null;
}

function pointToIndex(node, offset) {
  const line = sentenceFrom(node);
  if (!line) return null;
  const local = offsetWithin(line, node, offset);
  if (local == null) return null;
  let index = 0;
  for (const item of sentenceLines()) {
    if (item === line) return index + local;
    index += item.textContent.length + 1;
  }
  return null;
}

function indicesFromRange(range) {
  const start = pointToIndex(range.startContainer, range.startOffset);
  const end = pointToIndex(range.endContainer, range.endOffset);
  if (start == null || end == null || start === end) return null;
  return start < end ? { start, end } : { start: end, end: start };
}

function placeBoundary(range, line, offset, edge) {
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  let node = walker.nextNode();
  let last = null;
  while (node) {
    last = node;
    if (remaining <= node.textContent.length) {
      range[edge === "start" ? "setStart" : "setEnd"](node, remaining);
      return true;
    }
    remaining -= node.textContent.length;
    node = walker.nextNode();
  }
  if (!last) return false;
  range[edge === "start" ? "setStart" : "setEnd"](last, last.textContent.length);
  return true;
}

function rangeFromIndices(start, end) {
  const range = document.createRange();
  let cursor = 0;
  let opened = false;
  for (const line of sentenceLines()) {
    const lineStart = cursor;
    const lineEnd = cursor + line.textContent.length;
    const hits = end > lineStart && start < lineEnd;
    if (hits && !opened) {
      if (!placeBoundary(range, line, Math.max(0, start - lineStart), "start")) return null;
      opened = true;
    }
    if (opened) {
      const localEnd = Math.min(line.textContent.length, Math.max(0, end - lineStart));
      if (!placeBoundary(range, line, localEnd, "end")) return null;
      if (end <= lineEnd) break;
    }
    cursor = lineEnd + 1;
  }
  return opened ? range : null;
}

function selectionRange(item) {
  if (Number.isInteger(item.start) && Number.isInteger(item.end)) return rangeFromIndices(item.start, item.end);
  return item.range || null;
}

function drawFan(svg, pills) {
  const root = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 14;
  const width = (32 / 14) * root;
  const pillList = [...pills.children];
  if (!pillList.length) return;
  const height = Math.max(pills.getBoundingClientRect().height, 1);
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.replaceChildren();
  const originY = height / 2;
  pillList.forEach((pill) => {
    const rect = pill.getBoundingClientRect();
    const pillsRect = pills.getBoundingClientRect();
    const y = rect.top - pillsRect.top + rect.height / 2;
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", "0");
    line.setAttribute("y1", String(originY));
    line.setAttribute("x2", String(width));
    line.setAttribute("y2", String(y));
    line.setAttribute("stroke", "#000");
    line.setAttribute("stroke-width", "1.5");
    line.setAttribute("stroke-linecap", "round");
    svg.append(line);
  });
}

function drawSelection(item, interactive, pieces) {
  const stageRect = sentenceStage.getBoundingClientRect();
  const fontSize = Number.parseFloat(getComputedStyle(sentences).fontSize) || 32;
  const padX = fontSize * 0.22;
  const padY = fontSize * 0.46;
  pieces.forEach(({ rect, text }, index) => {
    const glyphTop = rect.top + Math.max(0, rect.height - fontSize) / 2;
    const mark = document.createElement("div");
    mark.className = interactive ? "mark" : "mark mark-live";
    mark.dataset.group = item.id;
    mark.style.left = `${rect.left - stageRect.left - padX}px`;
    mark.style.top = `${glyphTop - padY - stageRect.top}px`;
    mark.style.width = `${rect.right - rect.left + padX * 2}px`;
    mark.style.height = `${fontSize + padY * 2}px`;
    mark.style.fontSize = `${fontSize}px`;
    mark.textContent = text;
    const focused = interactive && item.id === activeSelectionId;
    if (focused) mark.classList.add("is-focused");
    if (interactive) {
      mark.addEventListener("pointerdown", (event) => {
        event.stopPropagation();
        if (event.target instanceof Element && event.target.closest(".mark-clear, .mark-pill")) {
          boxPressId = null;
          return;
        }
        boxPressId = item.id;
        activeSelectionId = item.id;
        syncPanel();
      });
      mark.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.target instanceof Element && event.target.closest(".mark-clear, .mark-pill")) return;
        activeSelectionId = item.id;
        layoutMarks();
        syncPanel();
      });
    }
    if (focused && index === 0) {
      const clear = document.createElement("button");
      clear.type = "button";
      clear.className = "mark-clear";
      clear.setAttribute("aria-label", "선택 해제");
      const icon = document.createElement("img");
      icon.src = "./assets/mark-clear.png";
      icon.alt = "";
      clear.appendChild(icon);
      clear.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const found = selections.findIndex((entry) => entry.id === item.id);
        if (found >= 0) selections.splice(found, 1);
        activeSelectionId = selections.at(-1)?.id ?? null;
        settleLift();
      });
      mark.appendChild(clear);
    }
    if (interactive && index === 0 && item.villainIds?.length) {
      const link = document.createElement("span");
      link.className = "mark-link";
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.classList.add("mark-fan");
      svg.setAttribute("aria-hidden", "true");
      const pills = document.createElement("span");
      pills.className = "mark-pills";
      item.villainIds.forEach((villainId) => {
        const villain = villainsData.find((entry) => entry.id === villainId);
        if (!villain) return;
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "mark-pill";
        pill.textContent = villain.name;
        pill.addEventListener("pointerdown", (event) => {
          event.stopPropagation();
        });
        pill.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          const entry = selections.find((selection) => selection.id === item.id);
          if (!entry) return;
          entry.villainIds = entry.villainIds.filter((id) => id !== villainId);
          layoutMarks();
          syncPanel();
        });
        pills.append(pill);
      });
      link.append(svg, pills);
      link.style.left = `${Number.parseFloat(mark.style.left) + Number.parseFloat(mark.style.width)}px`;
      link.style.top = `${Number.parseFloat(mark.style.top) + Number.parseFloat(mark.style.height) / 2}px`;
      marks.append(link);
      window.requestAnimationFrame(() => drawFan(svg, pills));
    }
    marks.appendChild(mark);
  });
}

function layoutMarks() {
  marks.replaceChildren();
  const jobs = selections.map((item) => ({
    item,
    interactive: true,
    pieces: piecesFor(selectionRange(item)),
  }));
  if (liveRange) {
    jobs.push({
      item: { id: "live", range: liveRange },
      interactive: false,
      pieces: piecesFor(liveRange),
    });
  }
  jobs.forEach(({ item, interactive, pieces }) => drawSelection(item, interactive, pieces));
}

function syncLiveSelection() {
  if (selectScreen.hidden || clampingSelection) return;
  clampDragLine();
  const active = window.getSelection();
  const range = active && active.rangeCount > 0 ? active.getRangeAt(0) : null;
  const usable = range
    && !range.collapsed
    && sentences.contains(range.startContainer)
    && sentences.contains(range.endContainer)
    && range.toString().trim();
  const nextLive = usable ? range.cloneRange() : null;
  if (!nextLive && !liveRange) return;
  liveRange = nextLive;
  layoutMarks();
}

function commitSentenceSelection() {
  if (selectScreen.hidden) return;
  window.requestAnimationFrame(() => {
    if (boxPressId) {
      const pressed = boxPressId;
      boxPressId = null;
      window.getSelection()?.removeAllRanges();
      liveRange = null;
      if (selections.some((item) => item.id === pressed)) activeSelectionId = pressed;
      layoutMarks();
      syncPanel();
      return;
    }
    clampDragLine();
    const active = window.getSelection();
    const range = active && active.rangeCount > 0 ? active.getRangeAt(0) : null;
    const inside = range
      && !range.collapsed
      && sentences.contains(range.startContainer)
      && sentences.contains(range.endContainer);
    if (!inside) {
      liveRange = null;
      if (!selections.length) settleLift();
      else layoutMarks();
      return;
    }
    const indices = indicesFromRange(range);
    active.removeAllRanges();
    liveRange = null;
    if (!indices || !corpusSlice(indices.start, indices.end).trim()) {
      settleLift();
      return;
    }
    const same = selections.find((item) => item.start === indices.start && item.end === indices.end);
    const overlaps = selections.some((item) => indices.start < item.end && indices.end > item.start);
    if (same) {
      activeSelectionId = same.id;
    } else if (!overlaps) {
      selectionSerial += 1;
      activeSelectionId = String(selectionSerial);
      selections.push({
        id: activeSelectionId,
        start: indices.start,
        end: indices.end,
        villainIds: [],
      });
    }
    settleLift();
  });
}

function corpusSlice(start, end) {
  return sentenceLines().map((line) => line.textContent).join("\n").slice(start, end);
}

sentences.addEventListener("pointerdown", beginSentenceDrag);
document.addEventListener("selectionchange", syncLiveSelection);
document.addEventListener("mouseup", commitSentenceSelection);
document.addEventListener("touchend", commitSentenceSelection);
window.addEventListener("resize", () => {
  resize();
  resizeAnalysis();
  if (!selectScreen.hidden) layoutMarks();
});

function paintCardState() {
  const current = selections.find((item) => item.id === activeSelectionId);
  villainCards.querySelectorAll(".villain-card").forEach((card) => {
    card.classList.toggle("is-current", Boolean(current?.villainIds?.includes(card.dataset.id)));
  });
}

function renderVillainCards() {
  villainCards.replaceChildren();
  villainOrder[villainCategory].map((id) => villainsData.find((villain) => villain.id === id)).forEach((villain) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "villain-card";
    card.dataset.id = villain.id;
    card.dataset.category = villain.category;

    const compact = document.createElement("span");
    compact.className = "card-compact";
    const title = document.createElement("span");
    title.className = "card-title";
    title.textContent = `${villain.name} - ${villain.charName}`;
    const mainFigure = document.createElement("span");
    mainFigure.className = "card-figure";
    const main = document.createElement("img");
    main.className = "card-main";
    main.src = villain.mainImage;
    main.alt = "";
    mainFigure.append(main);
    compact.append(title, mainFigure);

    const open = document.createElement("span");
    open.className = "card-open";
    const label = document.createElement("span");
    label.className = "card-label";
    const pill = document.createElement("span");
    pill.className = "card-pill";
    pill.textContent = villain.name;
    const charName = document.createElement("span");
    charName.className = "card-char";
    charName.textContent = villain.charName;
    label.append(pill, charName);
    const inner = document.createElement("span");
    inner.className = "card-open-inner";
    const visual = document.createElement("span");
    visual.className = "card-visual";
    const actionFigure = document.createElement("span");
    actionFigure.className = "card-figure";
    const action = document.createElement("img");
    action.className = "card-action";
    action.src = villain.actionImage;
    action.alt = "";
    actionFigure.append(action);
    visual.append(actionFigure);

    const copy = document.createElement("span");
    copy.className = "card-copy";
    const description = document.createElement("p");
    description.className = "card-desc";
    description.textContent = villain.description;
    const exampleKicker = document.createElement("p");
    exampleKicker.className = "card-kicker";
    exampleKicker.textContent = "예시 문장";
    const example = document.createElement("p");
    example.className = "card-example";
    example.textContent = villain.example;
    const keywordKicker = document.createElement("p");
    keywordKicker.className = "card-kicker";
    keywordKicker.textContent = "표현들";
    const tags = document.createElement("div");
    tags.className = "card-tags";
    villain.keywords.forEach((keyword) => {
      const tag = document.createElement("span");
      tag.className = "card-tag";
      tag.textContent = `#${keyword}`;
      tags.append(tag);
    });
    copy.append(description, exampleKicker, example, keywordKicker, tags);
    inner.append(label, visual, copy);
    open.append(inner);
    card.append(compact, open);
    card.addEventListener("click", () => {
      const target = selections.find((item) => item.id === activeSelectionId);
      if (!target) return;
      const index = target.villainIds.indexOf(villain.id);
      if (index >= 0) target.villainIds.splice(index, 1);
      else target.villainIds.push(villain.id);
      layoutMarks();
      syncPanel();
    });
    villainCards.append(card);
  });
  paintCardState();
}

villainTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    villainCategory = tab.dataset.category;
    villainTabs.forEach((item) => item.classList.toggle("is-active", item === tab));
    renderVillainCards();
  });
});
renderVillainCards();

const ANALYSIS_KEY = "cbt-monitoring-analysis";
const analyzeScreen = document.querySelector("#analyze-screen");
const analyzeStage = document.querySelector("#analyze-stage");
const analyzeNotes = document.querySelector("#analyze-notes");
const analyzeLines = document.querySelector("#analyze-lines");
const analysisVector = new THREE.Vector3();
let loadedBrain = null;
let analysisItems = [];
let openNoteIndex = -1;
let activeVillainId = null;
let focusTween = null;
let focusStarted = 0;
let homeDistance = 0;
const homeTarget = new THREE.Vector3();
const homePosition = new THREE.Vector3();
const focusFrom = new THREE.Vector3();
const focusTo = new THREE.Vector3();
const focusDir = new THREE.Vector3();
const tweenFromPos = new THREE.Vector3();
const tweenToPos = new THREE.Vector3();
const tweenFromTarget = new THREE.Vector3();
const tweenToTarget = new THREE.Vector3();
const principleHud = document.querySelector("#principle-hud");
const principleName = document.querySelector("#principle-name");
const principleTitle = document.querySelector("#principle-title");
const principleBody = document.querySelector("#principle-body");
const reportScreen = document.querySelector("#report-screen");
let analysisFrame = 0;
let glowMap = null;
let analysisRenderer = null;
let analysisScene = null;
let analysisCamera = null;
let analysisControls = null;
let analysisBrain = null;
const analysisNodes = new Map();
const regionMeshes = new Map();
const REGION_IDS = {
  BINO: ["middle-frontal-gyrus-fj1787", "middle-frontal-gyrus-fj1788"],
  BOOM: ["amygdala-fj1753", "amygdala-fj1829"],
  COPY: ["hippocampus-fj1759", "hippocampus-fj1807"],
  MAG: ["orbital-gyrus-fj1793", "orbital-gyrus-fj1794"],
  READ: ["angular-gyrus-fj1732", "angular-gyrus-fj1733"],
  FORTUNE: ["superior-frontal-gyrus-fj1833", "superior-frontal-gyrus-fj1834"],
  FILTER: ["cingulate-gyrus-fj1739", "cingulate-gyrus-fj1740"],
  TINT: ["insula-fj1748", "insula-fj1749"],
  RULU: ["orbital-gyrus-fj1793", "orbital-gyrus-fj1794"],
  NYAM: ["caudate-nucleus-fj1754", "caudate-nucleus-fj1802"],
};
const regionMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xff9eb5,
  emissive: 0xff4d79,
  emissiveIntensity: 0.15,
  transparent: false,
  opacity: 1,
  roughness: 0.24,
  metalness: 0,
  clearcoat: 0.95,
  clearcoatRoughness: 0.14,
  side: THREE.FrontSide,
  depthWrite: true,
});
const regionIdleMaterial = createScanMaterial();
scanMaterials.push(regionIdleMaterial);
const regionGhostMaterial = new THREE.MeshStandardMaterial({
  color: 0x94a3b8,
  transparent: true,
  opacity: 0.025,
  roughness: 0.5,
  metalness: 0,
  side: THREE.FrontSide,
  depthWrite: false,
});
function collectAnalysis() {
  return selections
    .filter((item) => item.villainIds?.length)
    .map((item) => ({
      text: corpusSlice(item.start, item.end).replace(/\s+/g, " ").trim(),
      villainIds: [...item.villainIds],
    }));
}

function renderAnalysisNotes() {
  analyzeNotes.replaceChildren();
  openNoteIndex = -1;
  activeVillainId = null;
  focusTween = null;
  const columns = [document.createElement("div"), document.createElement("div")];
  columns.forEach((column, side) => {
    column.className = `analyze-col ${side ? "is-right" : "is-left"}`;
  });
  analysisItems.forEach((item, index) => {
    const note = document.createElement("article");
    note.className = "analyze-note";
    note.dataset.index = String(index);
    const card = document.createElement("div");
    card.className = "analyze-card";
    const quote = document.createElement("p");
    quote.className = "analyze-quote";
    quote.textContent = item.text;
    const caret = document.createElement("span");
    caret.className = "analyze-caret";
    caret.setAttribute("aria-hidden", "true");
    card.append(quote, caret);
    const pills = document.createElement("div");
    pills.className = "analyze-pills";
    item.villainIds.forEach((id) => {
      const villain = villainsData.find((entry) => entry.id === id);
      if (!villain) return;
      const pill = document.createElement("span");
      pill.className = "analyze-pill";
      pill.dataset.id = id;
      pill.textContent = villain.name;
      pill.addEventListener("click", (event) => {
        event.stopPropagation();
        if (openNoteIndex !== index) return;
        activeVillainId = id;
        applyTagFocus(true);
      });
      pills.append(pill);
    });
    note.append(card, pills);
    note.addEventListener("click", () => {
      const opening = openNoteIndex !== index;
      openNoteIndex = opening ? index : -1;
      activeVillainId = opening ? item.villainIds[0] || null : null;
      analyzeNotes.querySelectorAll(".analyze-note").forEach((entry) => {
        entry.classList.toggle("is-open", Number(entry.dataset.index) === openNoteIndex);
      });
      applyTagFocus(opening);
    });
    columns[index % 2].append(note);
  });
  columns.forEach((column) => {
    if (column.childElementCount) analyzeNotes.append(column);
  });
  applyTagFocus();
}

function ensureAnalysisScene() {
  if (analysisRenderer) return;
  analysisRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  analysisRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  analysisRenderer.setClearColor(0x000000, 0);
  analysisRenderer.outputColorSpace = THREE.SRGBColorSpace;
  analysisRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  analysisRenderer.toneMappingExposure = 1.05;
  analyzeStage.appendChild(analysisRenderer.domElement);
  analysisScene = new THREE.Scene();
  analysisCamera = new THREE.PerspectiveCamera(32, 1, 0.1, 8000);
  analysisScene.add(new THREE.HemisphereLight(0xf7fbff, 0xb7c3cc, 0.48));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.65);
  keyLight.position.set(0.35, 1.85, 1.35);
  analysisScene.add(keyLight);
  const sideLight = new THREE.DirectionalLight(0xfff6f8, 0.9);
  sideLight.position.set(1.7, 0.55, 0.4);
  analysisScene.add(sideLight);
  analysisControls = new OrbitControls(analysisCamera, analysisRenderer.domElement);
  analysisControls.enableDamping = true;
  analysisControls.enablePan = false;
  analysisControls.addEventListener("start", () => {
    focusTween = null;
  });
  new ResizeObserver(() => resizeAnalysis()).observe(analyzeStage);
}

function resizeAnalysis() {
  if (!analysisRenderer || analyzeScreen.hidden) return;
  const width = analyzeStage.clientWidth;
  const height = analyzeStage.clientHeight;
  if (!width || !height) return;
  analysisRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  analysisRenderer.setSize(width, height, false);
  analysisCamera.aspect = width / height;
  analysisCamera.updateProjectionMatrix();
}

function mountAnalysisBrain() {
  if (!loadedBrain) return;
  ensureAnalysisScene();
  if (!analysisBrain) {
    analysisBrain = new THREE.Group();
    loadedBrain.updateWorldMatrix(true, true);
    const inverse = loadedBrain.matrixWorld.clone().invert();
    loadedBrain.traverse((object) => {
      if (!object.isMesh || !object.visible) return;
      if (!OUTER_GROUPS.has(object.userData.anatomicalGroup || "")) return;
      const mesh = new THREE.Mesh(object.geometry, regionGhostMaterial);
      const local = object.matrixWorld.clone().premultiply(inverse);
      local.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.userData.anatomy = true;
      mesh.userData.shell = true;
      mesh.renderOrder = 1;
      analysisBrain.add(mesh);
    });
    analysisScene.add(analysisBrain);
    const box = new THREE.Box3().setFromObject(analysisBrain);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z) * 0.55;
    const distance = radius / Math.tan(THREE.MathUtils.degToRad(analysisCamera.fov) / 2) * 1.28;
    analysisCamera.position.set(center.x, center.y + size.y * 0.04, center.z + distance);
    analysisCamera.near = distance / 80;
    analysisCamera.far = distance * 20;
    analysisCamera.lookAt(center);
    analysisCamera.updateProjectionMatrix();
    analysisControls.target.copy(center);
    analysisControls.update();
    homeTarget.copy(center);
    homePosition.copy(analysisCamera.position);
    homeDistance = homePosition.distanceTo(homeTarget);
    resizeAnalysis();
    mountRegionHighlights();
  }
  placeAnalysisNodes();
}

function mountRegionHighlights() {
  const owners = new Map();
  Object.entries(REGION_IDS).forEach(([id, list]) => {
    list.forEach((regionId) => {
      if (!owners.has(regionId)) owners.set(regionId, []);
      owners.get(regionId).push(id);
    });
  });
  loadedBrain.updateWorldMatrix(true, true);
  const inverse = loadedBrain.matrixWorld.clone().invert();
  loadedBrain.traverse((object) => {
    if (!object.isMesh) return;
    const villainIds = owners.get(object.userData.regionId);
    if (!villainIds) return;
    villainIds.forEach((villainId) => {
      const geometry = object.geometry.clone();
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, regionMaterial);
      const local = object.matrixWorld.clone().premultiply(inverse);
      local.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.visible = false;
      mesh.userData.anatomy = true;
      mesh.userData.villainId = villainId;
      mesh.renderOrder = 10;
      analysisBrain.add(mesh);
      if (!regionMeshes.has(villainId)) regionMeshes.set(villainId, []);
      regionMeshes.get(villainId).push(mesh);
    });
  });
}

function analysisGlowMap() {
  if (glowMap) return glowMap;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,0.9)");
  gradient.addColorStop(0.18, "rgba(255,255,255,0.28)");
  gradient.addColorStop(0.46, "rgba(255,255,255,0.06)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  glowMap = new THREE.CanvasTexture(canvas);
  return glowMap;
}

function placeAnalysisNodes() {
  if (!analysisBrain) return;
  analysisNodes.forEach((group) => analysisBrain.remove(group));
  analysisNodes.clear();
  const shells = analysisBrain.children.filter((child) => child.isMesh);
  const box = new THREE.Box3();
  shells.forEach((mesh) => box.expandByObject(mesh));
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const unit = Math.min(size.x, size.y, size.z) * 0.0045;
  const ids = [...new Set(analysisItems.flatMap((item) => item.villainIds))];
  ids.forEach((id) => {
    const villain = villainsData.find((entry) => entry.id === id);
    if (!villain) return;
    const group = new THREE.Group();
    group.position.copy(center);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: analysisGlowMap(),
      transparent: true,
      depthWrite: false,
      depthTest: false,
      opacity: 0,
    }));
    glow.scale.setScalar(unit * 16);
    glow.renderOrder = 10;
    const wave = new THREE.Mesh(
      new THREE.RingGeometry(1, 1.045, 64),
      new THREE.MeshBasicMaterial({
        color: 0xd64545,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest: false,
      }),
    );
    wave.renderOrder = 10;
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(unit, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xff9eb5, transparent: true, opacity: 0.08, depthTest: false }),
    );
    core.renderOrder = 10;
    group.add(glow, wave, core);
    group.userData = { core, glow, wave, unit, focused: false };
    analysisBrain.add(group);
    analysisNodes.set(id, group);
  });
  syncNodeFocus();
  if (activeVillainId) focusBrainOn(activeVillainId);
}

function syncNodeFocus() {
  analysisNodes.forEach((group, id) => {
    const focused = id === activeVillainId;
    const { core, glow, wave } = group.userData;
    group.userData.focused = focused;
    core.visible = true;
    core.material.depthTest = false;
    glow.material.depthTest = false;
    glow.visible = focused;
    wave.visible = focused;
    if (focused) {
      core.scale.setScalar(1.2);
      core.material.color.set(0xff9eb5);
      glow.material.color.set(0xff9eb5);
      wave.visible = false;
    } else {
      core.scale.setScalar(0.28);
      core.material.color.set(0xb7bec3);
      core.material.opacity = 0.03;
      glow.material.opacity = 0;
      wave.material.opacity = 0;
    }
  });
  if (!analysisBrain) return;
  analysisBrain.traverse((object) => {
    if (!object.isMesh || !object.userData.anatomy) return;
    if (object.userData.shell) {
      object.visible = true;
      object.material = activeVillainId ? regionGhostMaterial : regionIdleMaterial;
      object.renderOrder = 1;
      return;
    }
    const focused = Boolean(activeVillainId) && object.userData.villainId === activeVillainId;
    object.visible = focused;
    if (!focused) return;
    object.material = regionMaterial;
    object.renderOrder = 10;
  });
}

function projectAnalysisNode(object, bounds) {
  object.getWorldPosition(analysisVector);
  analysisVector.project(analysisCamera);
  const rect = analysisRenderer.domElement.getBoundingClientRect();
  return {
    x: rect.left - bounds.left + (analysisVector.x * 0.5 + 0.5) * rect.width,
    y: rect.top - bounds.top + (-analysisVector.y * 0.5 + 0.5) * rect.height,
    behind: analysisVector.z > 1,
  };
}

function innerCorner(rect, bounds, point) {
  const left = rect.left - bounds.left;
  const right = rect.right - bounds.left;
  const top = rect.top - bounds.top;
  const bottom = rect.bottom - bounds.top;
  const x = (left + right) / 2 > bounds.width / 2 ? left : right;
  const corners = [
    { x, y: top },
    { x, y: bottom },
  ];
  return corners.sort((a, b) => ((a.x - point.x) ** 2 + (a.y - point.y) ** 2) - ((b.x - point.x) ** 2 + (b.y - point.y) ** 2))[0];
}

function updateAnalysisLines() {
  analyzeLines.replaceChildren();
  if (!analysisRenderer || !activeVillainId) return;
  const note = analyzeNotes.querySelector(".analyze-note.is-open");
  const target = note?.querySelector(".analyze-pill.is-active");
  const node = analysisNodes.get(activeVillainId);
  if (!target || !node) return;
  placeActiveAnchor();
  const bounds = analyzeLines.getBoundingClientRect();
  const point = projectAnalysisNode(node, bounds);
  if (!point || point.behind) return;
  const anchor = innerCorner(target.getBoundingClientRect(), bounds, point);
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  line.setAttribute("x1", String(point.x));
  line.setAttribute("y1", String(point.y));
  line.setAttribute("x2", String(anchor.x));
  line.setAttribute("y2", String(anchor.y));
  line.setAttribute("stroke", "#000000");
  line.setAttribute("stroke-width", "1");
  line.setAttribute("stroke-linecap", "round");
  line.setAttribute("stroke-dasharray", "0.6 2.4");
  analyzeLines.append(line);
}

function applyTagFocus(fromClick = false) {
  analyzeNotes.querySelectorAll(".analyze-pill").forEach((pill) => {
    const open = pill.closest(".analyze-note")?.classList.contains("is-open");
    pill.classList.toggle("is-active", Boolean(open && pill.dataset.id === activeVillainId));
  });
  syncNodeFocus();
  renderPrinciple();
  focusBrainOn(activeVillainId, { fromClick });
}

function renderPrinciple() {
  const villain = villainsData.find((entry) => entry.id === activeVillainId);
  if (!villain || openNoteIndex < 0) {
    principleHud.hidden = true;
    return;
  }
  principleName.textContent = villain.name;
  principleTitle.textContent = `${villain.brainRegion} · ${villain.brainCode}`;
  principleBody.textContent = villain.neuroPrinciple;
  principleHud.hidden = false;
}

function beginCameraTween(goalPosition, goalTarget) {
  tweenFromPos.copy(analysisCamera.position);
  tweenToPos.copy(goalPosition);
  tweenFromTarget.copy(analysisControls.target);
  tweenToTarget.copy(goalTarget);
  if (tweenFromPos.distanceToSquared(tweenToPos) < 1e-4 && tweenFromTarget.distanceToSquared(tweenToTarget) < 1e-4) {
    focusTween = null;
    return false;
  }
  focusStarted = performance.now();
  focusTween = true;
  return true;
}

function meshWorldCenter(mesh, target) {
  return new THREE.Box3().setFromObject(mesh).getCenter(target);
}

function chooseFocusMesh(id) {
  const meshes = regionMeshes.get(id) || [];
  if (!meshes.length || !analysisRenderer) return meshes[0] || null;
  const note = analyzeNotes.querySelector(".analyze-note.is-open .analyze-card");
  if (!note || meshes.length === 1) return meshes[0];
  const bounds = analyzeLines.getBoundingClientRect();
  const card = note.getBoundingClientRect();
  const cardX = (card.left + card.right) / 2 - bounds.left;
  const cardY = (card.top + card.bottom) / 2 - bounds.top;
  let best = meshes[0];
  let bestDist = Infinity;
  meshes.forEach((mesh) => {
    meshWorldCenter(mesh, analysisVector);
    const point = projectAnalysisPoint(analysisVector, bounds);
    const dist = (point.x - cardX) ** 2 + (point.y - cardY) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = mesh;
    }
  });
  return best;
}

function placeActiveAnchor() {
  if (!activeVillainId || !analysisBrain) return null;
  const mesh = chooseFocusMesh(activeVillainId);
  const group = analysisNodes.get(activeVillainId);
  if (!mesh || !group) return null;
  meshWorldCenter(mesh, analysisVector);
  analysisBrain.worldToLocal(analysisVector);
  group.position.copy(analysisVector);
  return mesh;
}

function projectAnalysisPoint(world, bounds) {
  analysisVector.copy(world).project(analysisCamera);
  const rect = analysisRenderer.domElement.getBoundingClientRect();
  return {
    x: rect.left - bounds.left + (analysisVector.x * 0.5 + 0.5) * rect.width,
    y: rect.top - bounds.top + (-analysisVector.y * 0.5 + 0.5) * rect.height,
    behind: analysisVector.z > 1,
  };
}

function focusBrainOn(id, { fromClick = false } = {}) {
  if (!analysisCamera || !analysisControls || homeDistance <= 0) return;
  if (!id) {
    beginCameraTween(homePosition, homeTarget);
    return;
  }
  const meshes = regionMeshes.get(id) || [];
  if (!meshes.length) return;
  const box = new THREE.Box3();
  meshes.forEach((mesh) => box.expandByObject(mesh));
  if (box.isEmpty()) return;
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  const distance = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(analysisCamera.fov / 2))) * (2.1 / 1.3 / 1.2);
  box.getCenter(focusTo);
  focusTo.y -= sphere.radius * 0.08;
  focusDir.set(0, 1, 0.35).normalize();
  tweenToTarget.copy(focusTo);
  tweenToPos.copy(focusTo).addScaledVector(focusDir, distance);
  const moved = beginCameraTween(tweenToPos, tweenToTarget);
  if (fromClick && moved) playClip("zoom", { claim: true });
}

function stepFocusTween(now) {
  const t = Math.min(1, (now - focusStarted) / 920);
  const eased = 1 - (1 - t) ** 3;
  analysisCamera.position.lerpVectors(tweenFromPos, tweenToPos, eased);
  analysisControls.target.lerpVectors(tweenFromTarget, tweenToTarget, eased);
  analysisCamera.lookAt(analysisControls.target);
  const dist = Math.max(analysisCamera.position.distanceTo(analysisControls.target), 1);
  analysisCamera.near = dist / 100;
  analysisCamera.far = dist * 40;
  analysisCamera.updateProjectionMatrix();
  if (t >= 1) {
    analysisCamera.position.copy(tweenToPos);
    analysisControls.target.copy(tweenToTarget);
    analysisCamera.lookAt(analysisControls.target);
    focusTween = null;
    analysisControls.update();
  }
}

function renderAnalysis() {
  if (analyzeScreen.hidden) return;
  analysisFrame = window.requestAnimationFrame(renderAnalysis);
  if (focusTween) stepFocusTween(performance.now());
  else analysisControls?.update();
  const pulse = 0.265 + 0.215 * Math.sin((performance.now() / 1000) * 2.2);
  if (activeVillainId) regionMaterial.emissiveIntensity = pulse;
  const pulseAmount = (pulse - 0.05) / 0.43;
  analysisNodes.forEach((group) => {
    const { core, glow, wave, focused } = group.userData;
    wave.visible = false;
    if (!focused) {
      core.material.opacity = 0.03;
      glow.visible = false;
      return;
    }
    core.material.opacity = 0.5 + 0.5 * pulseAmount;
    glow.visible = true;
    glow.material.opacity = 0.16 + 0.42 * pulseAmount;
  });
  if (analysisRenderer && analysisScene && analysisCamera) {
    analysisRenderer.render(analysisScene, analysisCamera);
  }
  updateAnalysisLines();
}

function showAnalysis() {
  entryScreen.hidden = true;
  selectScreen.hidden = true;
  reportScreen.hidden = true;
  analyzeScreen.hidden = false;
  renderAnalysisNotes();
  ensureAnalysisScene();
  mountAnalysisBrain();
  resizeAnalysis();
  window.cancelAnimationFrame(analysisFrame);
  renderAnalysis();
}

fightButton.addEventListener("click", () => {
  analysisItems = collectAnalysis();
  if (!analysisItems.length) return;
  localStorage.setItem(ANALYSIS_KEY, JSON.stringify(analysisItems));
  showAnalysis();
});

document.querySelector("#back-to-select").addEventListener("click", () => {
  window.cancelAnimationFrame(analysisFrame);
  focusTween = null;
  analyzeScreen.hidden = true;
  selectScreen.hidden = false;
});

const printBay = document.querySelector("#print-bay");
const paperAnchor = document.querySelector("#paper-anchor");
const paperFlip = document.querySelector("#paper-flip");
const reportDoc = document.querySelector("#report-doc");
reportDoc.addEventListener("click", (event) => {
  if (event.target.closest(".distort-card")) return;
  reportDoc.querySelectorAll(".distort-card.is-active").forEach((open) => closeRewrite(open));
});
const dataLog = document.querySelector("#data-log");
const reportTimers = [];

function later(fn, ms) {
  const id = window.setTimeout(fn, ms);
  reportTimers.push(id);
  return id;
}

function clearReportTimers() {
  while (reportTimers.length) window.clearTimeout(reportTimers.pop());
}

function reportDateLabel() {
  const date = displayedDate();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}. ${month}. ${day}`;
}

function reportCaseNo() {
  const date = displayedDate();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `#${date.getFullYear()}-${month}${day}`;
}

const REFRAME = {
  BINO: {
    guide: "0점과 100점 사이, 중간 지대의 사실만 적어본다면?",
    example: "완벽하진 않았지만, 배운 점과 보완할 점이 함께 있었다.",
  },
  BOOM: {
    guide: "최악의 결말 말고, 실제로 일어날 가장 현실적인 결과는?",
    example: "조금 난처할 순 있어도, 내 인생이 끝나는 일은 아니다.",
  },
  COPY: {
    guide: "'항상·절대'를 빼고, 이번 한 번의 상황으로만 한정해 본다면?",
    example: "이번 한 번 결과가 아쉬웠을 뿐, 매번 그런 것은 아니다.",
  },
  MAG: {
    guide: "실수는 있는 그대로 두고, 내가 해낸 부분도 같은 크기로 본다면?",
    example: "작은 실수가 있었지만 전체 흐름은 무사히 마쳤다.",
  },
  READ: {
    guide: "상대의 속마음 추측을 빼고, 실제 확인된 사실만 남긴다면?",
    example: "표정이 굳어 있었지만, 나 때문인지는 아직 알 수 없다.",
  },
  FORTUNE: {
    guide: "아직 오지 않은 미래 단정 대신, 지금 당장 할 수 있는 일은?",
    example: "결과는 아직 정해지지 않았으니 준비할 부분만 챙기자.",
  },
  FILTER: {
    guide: "어두운 한 조각 말고, 전체 상황에서 놓치고 있는 긍정적 면은?",
    example: "지적받은 부분 외에도 긍정적으로 평가받은 부분이 있다.",
  },
  NYAM: {
    guide: "'운이 좋았을 뿐'이라는 말을 빼고 내 노력을 인정해 준다면?",
    example: "운도 따랐지만 내가 시간 들여 준비한 결과이기도 하다.",
  },
  RULU: {
    guide: "'~해야만 한다'를 '~하면 좋겠다'로 부드럽게 바꿔본다면?",
    example: "무조건 잘해야 하는 건 아니고, 최선을 다하면 충분하다.",
  },
  TINT: {
    guide: "지금 드는 불안한 '기분'과 객관적인 '사실'을 분리해 본다면?",
    example: "불안하게 느껴지지만, 실제로 문제가 생긴 건 아니다.",
  },
};

function normalizeVillainKey(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[·•ㆍ.\s_\-–—/]/g, "");
}

function reframeFor(villain) {
  const aliases = {
    점쟁이오류: "FORTUNE",
    예언자적오류: "FORTUNE",
    당위진술: "RULU",
    당위적사고: "RULU",
    확대축소해석: "MAG",
  };
  const keys = [villain?.id, villain?.code, villain?.name, villain?.distortion, villain?.title, villain?.charName]
    .map(normalizeVillainKey)
    .filter(Boolean);
  const aliasId = keys.map((key) => aliases[key]).find(Boolean);
  const record = villainsData.find((item) => {
    const fields = [item.id, item.name, item.charName].map(normalizeVillainKey);
    return keys.some((key) => fields.includes(key));
  });
  const id = aliasId || record?.id || String(villain?.id || "").toUpperCase();
  const copy = REFRAME[id];
  const guide = copy?.guide || record?.reframeGuide || villain?.reframeGuide || "";
  const example = copy?.example || record?.reframeExample || villain?.reframeExample || "";
  return {
    guide: typeof guide === "string" ? guide : "",
    example: typeof example === "string" ? example : "",
  };
}

function reportEntries() {
  return analysisItems.flatMap((item) => (item.villainIds || []).flatMap((id) => {
    const villain = villainsData.find((entry) => entry.id === id);
    return villain ? [{ sentence: item.text, villain }] : [];
  }));
}

function dominantRegion(entries) {
  const counts = new Map();
  entries.forEach((entry) => {
    counts.set(entry.villain.brainRegion, (counts.get(entry.villain.brainRegion) || 0) + 1);
  });
  let name = "—";
  let best = 0;
  counts.forEach((count, region) => {
    if (count > best) {
      best = count;
      name = region;
    }
  });
  return name;
}

let sheetSettled = false;
const sealedRecords = [];
const LOG_KEY = "cbt_data_logs";
const SAMPLE_RESET_KEY = "cbt_logs_sample_reset";
const logScreen = document.querySelector("#log-screen");
const logSheet = document.querySelector("#log-sheet");
let logView = { year: 2026, month: 11 };
let logCursor = "";
let logTab = "calendar";

function resetReportStage() {
  clearReportTimers();
  stopPrinter();
  sheetSettled = false;
  reportScreen.classList.remove("is-reading");
  printBay.prepend(paperAnchor);
  printBay.className = "print-bay";
  paperAnchor.className = "paper-anchor";
  paperAnchor.removeAttribute("style");
  paperFlip.className = "paper-flip";
  paperFlip.removeAttribute("style");
  reportDoc.replaceChildren();
  sealedRecords.length = 0;
}

function settleSheet() {
  if (sheetSettled || reportScreen.hidden) return;
  sheetSettled = true;
  paperAnchor.classList.remove("is-fixed", "is-sheet", "is-turning");
  paperAnchor.classList.add("is-settled");
  paperFlip.classList.remove("is-turned", "is-turning");
  paperFlip.classList.add("is-flat");
  paperAnchor.removeAttribute("style");
  paperFlip.removeAttribute("style");
  reportScreen.appendChild(paperAnchor);
  reportScreen.scrollTop = 0;
}

function renderReport(entries) {
  const region = dominantRegion(entries);
  reportDoc.innerHTML = `
    <header class="report-head">
      <h1 class="report-title">인지 왜곡 진단 및 안정화 기록</h1>
      <p class="report-date">${reportDateLabel()}</p>
    </header>
    <section class="report-summary">
      <div class="summary-main">
        <p class="report-kicker">Summary</p>
        <p class="caught-count">포착된 왜곡: 총 ${entries.length}건</p>
        <p class="active-region">주요 활성 부위: ${region}</p>
        <p class="neuro-index">신경 과활성 지수: 과활성 (HIGH)</p>
        <p class="protocol-line">처방 프로토콜: 인지 재구조화(CBT) — 사실과 감정 분리</p>
        <p class="progress-label">안정화 진행도: 0 / ${entries.length}</p>
      </div>
      <aside class="summary-meta">
        <p class="case-no">CASE NO. ${reportCaseNo()}</p>
        <p class="unit-log">UNIT: PT-2200 THERMAL LOG</p>
        <p class="status-badge">STATUS: INTERVENTION REQUIRED</p>
      </aside>
    </section>
    <div class="report-band">
      <div class="report-double"></div>
      <h2>검출된 인지 왜곡</h2>
      <div class="report-double"></div>
    </div>
    <p class="distort-guide">카드를 선택해 왜곡된 문장을 객관적인 시선으로 덮어쓰세요.</p>
    <div class="distort-grid"></div>
    <section class="rx-guide" aria-label="처방 액션 가이드"></section>
    <p class="report-note">NOTE: 머릿속에 떠오른 생각은 사실이 아니라 뇌가 보낸 일시적 신호입니다.</p>
    <p class="report-ending" aria-live="polite"></p>
    <p class="archive-note" hidden>ARCHIVING TO DATA LOG...</p>
  `;
  const grid = reportDoc.querySelector(".distort-grid");
  entries.forEach((entry) => grid.append(createDistortCard(entry, entries.length)));
  renderRxGuide(entries);
  syncDistortLayout();
  refreshProgress(entries.length);
}

function prescriptionGroups(entries) {
  const groups = [];
  const byId = new Map();
  entries.forEach((entry) => {
    const id = entry.villain.id;
    const found = byId.get(id);
    if (found) {
      found.count += 1;
      return;
    }
    const group = { villain: entry.villain, count: 1 };
    byId.set(id, group);
    groups.push(group);
  });
  return groups;
}

function renderRxGuide(entries) {
  const section = reportDoc.querySelector(".rx-guide");
  if (!section) return;
  const title = document.createElement("h2");
  title.className = "rx-title";
  title.textContent = "처방 액션 가이드 (ACTION Rx)";
  const lead = document.createElement("p");
  lead.className = "rx-lead";
  lead.textContent = "문장을 고친 뒤, 아래 1분 처방으로 뇌 회로를 한 번 더 리셋하세요.";
  const list = document.createElement("div");
  list.className = "rx-list";
  prescriptionGroups(entries).forEach((group) => {
    const rx = group.villain.rxAction;
    if (!rx) return;
    list.append(createRxBox(group, rx));
  });
  section.append(title, lead, list);
}

function createRxBox(group, rx) {
  const box = document.createElement("article");
  box.className = "rx-box";
  const top = document.createElement("div");
  top.className = "rx-top";
  const main = document.createElement("div");
  main.className = "rx-main";
  const who = document.createElement("span");
  who.className = "rx-who";
  who.textContent = group.villain.name;
  main.append(who);
  if (group.count > 1) {
    const count = document.createElement("span");
    count.className = "rx-count";
    count.textContent = `×${group.count}`;
    main.append(count);
  }
  const action = document.createElement("h3");
  action.className = "rx-action";
  action.textContent = rx.title;
  main.append(action);
  const tags = document.createElement("div");
  tags.className = "rx-tags";
  [rx.brainTag, rx.duration].forEach((label) => {
    const tag = document.createElement("span");
    tag.className = "rx-tag";
    tag.textContent = label;
    tags.append(tag);
  });
  top.append(main, tags);
  const instruction = document.createElement("p");
  instruction.className = "rx-instruction";
  instruction.textContent = rx.instruction;
  const mechanism = document.createElement("p");
  mechanism.className = "rx-mechanism";
  mechanism.textContent = `↳ 기전: ${rx.mechanism}`;
  box.append(top, instruction, mechanism);
  return box;
}

function syncDistortLayout() {
  const grid = reportDoc.querySelector(".distort-grid");
  if (!grid) return;
  const count = grid.querySelectorAll(".distort-card").length;
  const open = grid.querySelector(".distort-card.is-active");
  grid.classList.toggle("is-scroll", count >= 5);
  grid.classList.toggle("is-focused", Boolean(open));
}

function refreshProgress(total) {
  const done = reportDoc.querySelectorAll(".distort-card.is-done").length;
  const label = reportDoc.querySelector(".progress-label");
  if (label) label.textContent = `안정화 진행도: ${done} / ${total}`;
  const index = reportDoc.querySelector(".neuro-index");
  if (index) {
    const level = done === 0
      ? "과활성 (HIGH)"
      : total && done === total
        ? "정상 범위 (NORMAL)"
        : "주의 (MODERATE)";
    index.textContent = `신경 과활성 지수: ${level}`;
  }
  const stable = Boolean(total) && done === total;
  const badge = reportDoc.querySelector(".status-badge");
  if (badge) badge.textContent = stable ? "STATUS: CIRCUIT STABILIZED" : "STATUS: INTERVENTION REQUIRED";
  const guide = reportDoc.querySelector(".distort-guide");
  if (guide) {
    guide.textContent = stable
      ? "모든 자동적 사고 회로가 정상 패턴으로 재조정되었습니다."
      : "카드를 선택해 왜곡된 문장을 객관적인 시선으로 덮어쓰세요.";
  }
  if (stable) beginEnding();
}

function createDistortCard(entry, total) {
  const card = document.createElement("article");
  card.className = "distort-card";
  const art = document.createElement("div");
  art.className = "card-art";
  const image = document.createElement("img");
  image.className = "villain-still";
  image.src = entry.villain.actionImage;
  image.alt = "";
  art.append(image);
  const stamp = document.createElement("div");
  stamp.className = "stamp-stack";
  const hurt = document.createElement("img");
  hurt.className = "hurt-mark";
  hurt.src = `./빌런/${entry.villain.id}/${entry.villain.id}_hurt.png`;
  hurt.alt = "";
  const stable = document.createElement("p");
  stable.className = "stable-stamp";
  stable.textContent = "안정화 완료!";
  stamp.append(hurt, stable);
  const body = document.createElement("div");
  body.className = "card-body";
  body.append(cardTop(entry), art, cardCaption(entry.sentence), stamp);
  const tip = document.createElement("div");
  tip.className = "card-tip";
  card.append(body, tip);
  card.addEventListener("click", () => {
    if (card.classList.contains("is-active")) return;
    if (card.classList.contains("is-done")) {
      reportDoc.querySelectorAll(".distort-card.is-active").forEach((open) => closeRewrite(open));
      return;
    }
    openRewrite(card, entry, total);
  });
  return card;
}

function cardTop(entry) {
  const top = document.createElement("div");
  top.className = "card-top";
  const badge = document.createElement("span");
  badge.className = "distort-badge";
  badge.textContent = entry.villain.name;
  const name = document.createElement("span");
  name.className = "char-name";
  name.textContent = entry.villain.charName;
  top.append(badge, name);
  return top;
}

function cardCaption(sentence) {
  const caption = document.createElement("div");
  caption.className = "card-caption";
  const label = document.createElement("p");
  label.className = "caption-label";
  label.textContent = "대상 문장";
  const text = document.createElement("p");
  text.className = "caption-text";
  text.textContent = sentence;
  caption.append(label, text);
  return caption;
}

function openRewrite(card, entry, total) {
  reportDoc.querySelectorAll(".distort-card.is-active").forEach((open) => {
    if (open !== card) closeRewrite(open);
  });
  card.classList.add("is-active");
  syncDistortLayout();
  const centerCard = () => {
    card.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  };
  later(centerCard, 40);
  const onGrow = (event) => {
    if (event.target !== card || event.propertyName !== "width") return;
    card.removeEventListener("transitionend", onGrow);
    centerCard();
  };
  card.addEventListener("transitionend", onGrow);
  const panel = document.createElement("form");
  panel.className = "rewrite-panel";
  const title = document.createElement("h3");
  title.className = "rewrite-title";
  title.textContent = "생각 재구조화 - 대안 문장 적기";
  const source = document.createElement("p");
  source.className = "rewrite-source";
  source.textContent = entry.sentence;
  const strike = document.createElement("span");
  strike.className = "ink-strike";
  source.append(strike);
  const hint = document.createElement("button");
  hint.type = "button";
  hint.className = "hint-button";
  hint.textContent = "HINT";
  const box = document.createElement("div");
  box.className = "hint-box";
  const reframe = reframeFor(entry.villain);
  const closeHint = document.createElement("button");
  closeHint.type = "button";
  closeHint.className = "hint-close";
  closeHint.textContent = "×";
  closeHint.setAttribute("aria-label", "힌트 닫기");
  const guide = document.createElement("p");
  guide.textContent = `문장 다시 적기 가이드: ${reframe.guide}`;
  const example = document.createElement("p");
  example.textContent = `예: ${reframe.example}`;
  box.append(closeHint, guide, example);
  const input = document.createElement("input");
  input.className = "rewrite-input";
  input.type = "text";
  input.setAttribute("aria-label", "대안 문장");
  const slot = document.createElement("div");
  slot.className = "hint-slot";
  const grow = document.createElement("div");
  grow.className = "hint-grow";
  const clip = document.createElement("div");
  clip.className = "hint-clip";
  clip.append(box);
  grow.append(clip);
  slot.append(hint, grow);
  const compose = document.createElement("div");
  compose.className = "rewrite-compose";
  compose.append(slot, input);
  const finish = document.createElement("button");
  finish.type = "submit";
  finish.className = "finish-write";
  finish.textContent = "작성 완료";
  finish.hidden = true;
  hint.addEventListener("click", (event) => {
    event.stopPropagation();
    slot.classList.add("is-open");
  });
  closeHint.addEventListener("click", (event) => {
    event.stopPropagation();
    slot.classList.remove("is-open");
  });
  input.addEventListener("input", () => {
    finish.hidden = input.value.trim().length === 0;
  });
  panel.addEventListener("click", (event) => event.stopPropagation());
  panel.addEventListener("submit", (event) => {
    event.preventDefault();
    const rewrite = input.value.trim();
    if (!rewrite || card.dataset.sealing === "1") {
      input.focus();
      return;
    }
    card.dataset.sealing = "1";
    sealCard(card, entry, rewrite, total);
  });
  panel.append(title, source, compose, finish);
  card.append(panel);
}

function closeRewrite(card) {
  const wasOpen = card.classList.contains("is-active");
  card.classList.remove("is-active");
  card.querySelector(".rewrite-panel")?.remove();
  syncDistortLayout();
  if (wasOpen) playClip("paper", { claim: true });
}

function sealCard(card, entry, rewrite, total) {
  card.dataset.sealing = "1";
  const panel = card.querySelector(".rewrite-panel");
  const art = card.querySelector(".card-art");
  const stack = card.querySelector(".stamp-stack");
  const hurt = card.querySelector(".hurt-mark");
  const stable = card.querySelector(".stable-stamp");
  const tilt = (Math.random() * 8 - 4).toFixed(2);
  panel.classList.add("is-striking");
  hurt.style.setProperty("--tilt", `${tilt}deg`);
  const layer = document.createElement("div");
  layer.className = "impact-layer";
  const ring = document.createElement("span");
  ring.className = "shock-ring";
  later(() => playClip("stamp"), 860);
  later(() => {
    layer.append(ring, hurt, stable);
    art.append(layer);
    art.classList.add("is-impact");
    card.classList.add("is-shaking");
  }, 1200);
  later(() => art.classList.add("is-inked"), 1600);
  later(() => {
    card.classList.add("is-turning");
    panel.classList.add("is-turning");
    card.querySelector(".card-caption")?.classList.add("is-closing");
    playClip("paper");
  }, 1920);
  later(() => {
    stack.append(hurt, stable);
    layer.remove();
    art.classList.remove("is-impact", "is-inked");
    panel.remove();
    card.classList.remove("is-active", "is-shaking", "is-turning");
    syncDistortLayout();
    card.classList.add("is-done");
    const tip = card.querySelector(".card-tip");
    tip.replaceChildren();
    const original = document.createElement("p");
    original.textContent = `원래 문장: ${entry.sentence}`;
    const next = document.createElement("p");
    next.textContent = `대안 문장: ${rewrite}`;
    tip.append(original, next);
    const rotor = document.createElement("div");
    rotor.className = "card-rotor";
    rotor.append(card.querySelector(".card-body"), tip);
    card.append(rotor);
    sealedRecords.push({
      id: entry.villain.id,
      name: entry.villain.name,
      charName: entry.villain.charName,
      sentence: entry.sentence,
      rewrite,
    });
    refreshProgress(total);
  }, 2280);
}

function beginEnding() {
  if (reportDoc.dataset.ending === "1") return;
  reportDoc.dataset.ending = "1";
  archiveTodayLog();
  const ending = reportDoc.querySelector(".report-ending");
  const archive = reportDoc.querySelector(".archive-note");
  if (archive) archive.hidden = false;
  const message = "전부 안정화 되었습니다!";
  let index = 0;
  const typeNext = () => {
    index += 1;
    ending.textContent = message.slice(0, index);
    playTypingTick();
    if (index < message.length) later(typeNext, 70);
  };
  later(typeNext, 280);
}

function logDateKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function escapeLog(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const LEGACY_LOG_NAMES = {
  RULU: { from: "당위 진술", to: "당위적 사고" },
  NYAM: { from: "감정적 추론", to: "긍정 격하" },
};

const LEGACY_NYAM_COPY = {
  sentence: "이유 없이 마음이 불안한 걸 보니 오늘 분명 안 좋은 일이 생길 것 같아.",
  rewrite: "불안한 기분이 드는 것과 실제 나쁜 일이 일어나는 것은 별개다.",
  nextSentence: "발표를 잘했다는 말을 들었지만, 내가 잘해서가 아니라 운이 좋았을 뿐이야.",
  nextRewrite: "운이 따른 부분도 있지만, 내가 준비해서 만든 결과이기도 하다.",
};

function normalizeStoredLogItem(item) {
  if (!item || typeof item !== "object") return item;
  const rule = LEGACY_LOG_NAMES[item.id];
  const nameOff = rule && (item.name === rule.from || item.type === rule.from);
  const copyOff = item.id === "NYAM"
    && item.sentence === LEGACY_NYAM_COPY.sentence
    && item.rewrite === LEGACY_NYAM_COPY.rewrite;
  if (!nameOff && !copyOff) return item;
  const next = { ...item };
  if (rule && item.name === rule.from) next.name = rule.to;
  if (rule && item.type === rule.from) next.type = rule.to;
  if (copyOff) {
    next.sentence = LEGACY_NYAM_COPY.nextSentence;
    next.rewrite = LEGACY_NYAM_COPY.nextRewrite;
  }
  return next;
}

function normalizeStoredLogs(logs) {
  let changed = false;
  const next = {};
  Object.entries(logs).forEach(([key, day]) => {
    if (!day || typeof day !== "object" || !Array.isArray(day.items)) {
      next[key] = day;
      return;
    }
    let dayChanged = false;
    const items = day.items.map((item) => {
      const fixed = normalizeStoredLogItem(item);
      if (fixed !== item) dayChanged = true;
      return fixed;
    });
    if (dayChanged) {
      changed = true;
      next[key] = { ...day, items };
    } else {
      next[key] = day;
    }
  });
  return { logs: changed ? next : logs, changed };
}

function readLogs() {
  try {
    if (localStorage.getItem(SAMPLE_RESET_KEY) !== "1") {
      const seeded = seedLogs();
      writeLogs(seeded);
      localStorage.setItem(SAMPLE_RESET_KEY, "1");
      return seeded;
    }
    const parsed = JSON.parse(localStorage.getItem(LOG_KEY) || "");
    if (!parsed || typeof parsed !== "object") return {};
    const { logs, changed } = normalizeStoredLogs(parsed);
    if (changed) writeLogs(logs);
    return logs;
  } catch {
    return {};
  }
}

readLogs();

function writeLogs(logs) {
  localStorage.setItem(LOG_KEY, JSON.stringify(logs));
}

function regionLabel(villain) {
  if (!villain) return "—";
  return villain.brainCode ? `${villain.brainRegion}(${villain.brainCode})` : villain.brainRegion;
}

function seedLogs() {
  return {
    "2026-12-01": {
      caseNo: "#2026-1201",
      region: "배외측 전전두엽(dlPFC)",
      items: [
        {
          id: "BINO",
          name: "흑백논리",
          charName: "비노",
          sentence: "회의에서 지적을 한 번 받았으니 나는 무능한 사람이야.",
          rewrite: "지적 한 번은 고칠 지점일 뿐, 내가 해온 일 전체가 실패한 것은 아니다.",
        },
      ],
    },
    "2026-12-03": {
      caseNo: "#2026-1203",
      region: "편도체(Amygdala)",
      items: [
        {
          id: "BOOM",
          name: "파국화",
          charName: "붐",
          sentence: "발표 자료에 오타를 하나 발견했으니 이번 프로젝트는 완전히 망할 거야.",
          rewrite: "오타 하나만 수정하면 전체 발표 흐름에는 큰 문제가 없다.",
        },
      ],
    },
    "2026-12-05": {
      caseNo: "#2026-1205",
      region: "편도체(Amygdala)",
      items: [
        {
          id: "BINO",
          name: "흑백논리",
          charName: "비노",
          sentence: "답장이 늦는 걸 보니 상대는 나를 완전히 거절한 거야.",
          rewrite: "답장이 늦은 데는 다른 일정이 있을 수 있고, 관계 전체가 끊긴 것은 아니다.",
        },
        {
          id: "COPY",
          name: "과잉일반화",
          charName: "카피",
          sentence: "이번에도 일정이 밀렸으니 나는 항상 마감을 놓쳐.",
          rewrite: "이번 일정은 밀렸지만, 지난 마감들은 지킨 적이 더 많다.",
        },
        {
          id: "READ",
          name: "독심술",
          charName: "리드",
          sentence: "친구가 한숨을 쉰 건 내 이야기 때문임이 분명해.",
          rewrite: "한숨의 이유는 물어보기 전에는 알 수 없다.",
        },
      ],
    },
    "2026-12-08": {
      caseNo: "#2026-1208",
      region: "배외측 전전두엽(dlPFC)",
      items: [
        {
          id: "COPY",
          name: "과잉일반화",
          charName: "카피",
          sentence: "오늘 면접에서 대답을 버벅거렸어. 난 항상 중요한 순간마다 실수해.",
          rewrite: "오늘 질문 하나에 당황했을 뿐, 이전 면접들은 차분히 잘 마쳤다.",
        },
        {
          id: "READ",
          name: "독심술",
          charName: "리드",
          sentence: "팀장님이 내 보고서를 보고 표정이 굳으셨어. 분명 나를 무능하다고 생각하실 거야.",
          rewrite: "표정이 굳으신 건 다른 업무 때문일 수도 있으니 피드백을 직접 여쭤보자.",
        },
      ],
    },
    "2026-12-10": {
      caseNo: "#2026-1210",
      region: "전대상피질(ACC)",
      items: [
        {
          id: "BINO",
          name: "흑백논리",
          charName: "비노",
          sentence: "연습이 완벽하지 않았으니 오늘 발표는 실패나 다름없어.",
          rewrite: "준비에 빈칸이 있어도, 전달할 핵심은 이미 정리되어 있다.",
        },
        {
          id: "COPY",
          name: "과잉일반화",
          charName: "카피",
          sentence: "질문 하나에 막혔으니 나는 발표를 못하는 사람이야.",
          rewrite: "한 질문에서 멈춘 것이지, 발표 전체가 무너진 것은 아니다.",
        },
      ],
    },
    "2026-12-12": {
      caseNo: "#2026-1212",
      region: "전대상피질(ACC)",
      items: [
        {
          id: "RULU",
          name: "당위적 사고",
          charName: "룰루",
          sentence: "나는 모든 사람에게 늘 친절하고 완벽한 동료여야만 해.",
          rewrite: "모든 순간 완벽할 순 없으니 내가 할 수 있는 선에서 성실하면 충분하다.",
        },
      ],
    },
    "2026-12-15": {
      caseNo: "#2026-1215",
      region: "내측 전전두엽(mPFC)",
      items: [
        {
          id: "NYAM",
          name: "긍정 격하",
          charName: "냠",
          sentence: "발표를 잘했다는 말을 들었지만, 내가 잘해서가 아니라 운이 좋았을 뿐이야.",
          rewrite: "운이 따른 부분도 있지만, 내가 준비해서 만든 결과이기도 하다.",
        },
      ],
    },
    "2026-12-17": {
      caseNo: "#2026-1217",
      region: "배외측 전전두엽(dlPFC)",
      items: [
        {
          id: "BINO",
          name: "흑백논리",
          charName: "비노",
          sentence: "오늘 컨디션이 좋지 않으니 아무것도 제대로 못 할 거야.",
          rewrite: "컨디션이 낮은 날에도 할 수 있는 만큼만 정리하면 충분하다.",
        },
      ],
    },
  };
}

function ensureLogSeed() {
  const logs = readLogs();
  const seeded = seedLogs();
  if (!Object.keys(logs).length) {
    writeLogs(seeded);
    return seeded;
  }
  let changed = false;
  Object.entries(seeded).forEach(([key, value]) => {
    if (!logs[key]) {
      logs[key] = value;
      changed = true;
    }
  });
  if (changed) writeLogs(logs);
  return logs;
}

function archiveTodayLog() {
  if (!sealedRecords.length) return;
  const logs = ensureLogSeed();
  const date = displayedDate();
  const key = logDateKey(date);
  const counts = new Map();
  sealedRecords.forEach((item) => {
    const villain = villainsData.find((entry) => entry.id === item.id);
    const label = regionLabel(villain);
    counts.set(label, (counts.get(label) || 0) + 1);
  });
  let region = "—";
  let best = 0;
  counts.forEach((count, label) => {
    if (count > best) {
      best = count;
      region = label;
    }
  });
  logs[key] = {
    caseNo: reportCaseNo(),
    region,
    items: sealedRecords.map((item) => ({ ...item })),
  };
  writeLogs(logs);
  logCursor = key;
  logView = { year: date.getFullYear(), month: date.getMonth() };
}

function tallyLogs(logs) {
  const names = new Map();
  const regions = new Map();
  let total = 0;
  Object.values(logs).forEach((day) => {
    (day.items || []).forEach((item) => {
      total += 1;
      const name = `${item.name} (${item.charName})`;
      names.set(name, (names.get(name) || 0) + 1);
      regions.set(day.region, (regions.get(day.region) || 0) + 1);
    });
  });
  const top = (map) => {
    let label = "—";
    let best = 0;
    map.forEach((count, key) => {
      if (count > best) {
        best = count;
        label = key;
      }
    });
    return label;
  };
  return { total, villain: top(names), region: top(regions) };
}

function monthRecords(logs, year, month) {
  const prefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
  return Object.keys(logs)
    .filter((key) => key.startsWith(prefix) && logs[key]?.items?.length)
    .sort()
    .map((key) => ({
      key,
      day: Number(key.slice(-2)),
      count: logs[key].items.length,
      lead: logs[key].items[0],
    }));
}

function distortionRanks(logs) {
  const map = new Map();
  Object.values(logs).forEach((day) => {
    (day.items || []).forEach((item) => {
      const key = item.id || `${item.name}-${item.charName}`;
      const prev = map.get(key) || {
        id: item.id,
        name: item.name,
        charName: item.charName,
        count: 0,
      };
      prev.count += 1;
      map.set(key, prev);
    });
  });
  return [...map.values()].sort((a, b) => b.count - a.count || String(a.name).localeCompare(String(b.name), "ko"));
}

function renderDistortions(logs) {
  const ranks = distortionRanks(logs);
  const total = ranks.reduce((sum, entry) => sum + entry.count, 0);
  const max = ranks[0]?.count || 1;
  const rows = ranks.map((entry) => {
    const width = (entry.count / max) * 100;
    const icon = entry.id
      ? `<img class="distort-icon" src="./빌런/${escapeLog(entry.id)}/${escapeLog(entry.id)}_hurt.png" alt="">`
      : `<span class="distort-icon"></span>`;
    return `
      <div class="distort-row">
        <span class="distort-name">${escapeLog(entry.name)} (${escapeLog(entry.charName)})</span>
        ${icon}
        <span class="distort-track"><span class="distort-bar" style="width:${width}%"></span></span>
        <span class="distort-count">(${entry.count}건)</span>
      </div>
    `;
  }).join("");
  const top = ranks[0];
  const share = top && total ? Math.round((top.count / total) * 100) : 0;
  const note = top && (top.id === "BINO" || top.name === "흑백논리")
    ? `이분법적 사고 완화 진행 중 (+${share}%)`
    : `안정화 진행 중 (+${share}%)`;
  const summary = top
    ? `주요 취약 패턴: ${escapeLog(top.name)}(${escapeLog(top.charName)}) — ${note}`
    : "주요 취약 패턴: 기록된 인지 왜곡이 없습니다.";
  return `
    <section class="distort-box">
      <h2 class="distort-title">인지 왜곡 유형별 누적 발생 빈도 (TOP DISTORTIONS)</h2>
      ${rows || `<p class="trend-empty">누적된 인지 왜곡 기록이 없습니다.</p>`}
      <p class="distort-summary">${summary}</p>
    </section>
  `;
}

function renderTrend(logs, year, month) {
  const points = monthRecords(logs, year, month);
  const todayKey = logDateKey(displayedDate());
  const width = 720;
  const height = 380;
  const padL = 58;
  const padR = 36;
  const padT = 96;
  const padB = 64;
  const yMax = Math.max(4, ...points.map((point) => point.count), 0);
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const yAt = (count) => padT + (1 - count / yMax) * innerH;
  const xAt = (index) => (points.length <= 1 ? padL + innerW / 2 : padL + (index / (points.length - 1)) * innerW);
  const guides = [];
  for (let tick = 0; tick <= yMax; tick += 1) {
    const y = yAt(tick);
    const guideClass = tick === 0 ? "trend-axis" : "trend-guide";
    guides.push(`
      <line class="${guideClass}" x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}"></line>
      <text class="trend-ylabel" x="${padL - 10}" y="${y + 4}" text-anchor="end">${tick}건</text>
    `);
  }
  const coords = points.map((point, index) => ({ ...point, x: xAt(index), y: yAt(point.count) }));
  const line = coords.length > 1
    ? `<polyline class="trend-line" points="${coords.map((point) => `${point.x},${point.y}`).join(" ")}"></polyline>`
    : "";
  const today = coords.find((point) => point.key === todayKey);
  const todayLine = today
    ? `<line class="trend-today-line" x1="${today.x}" y1="${padT}" x2="${today.x}" y2="${padT + innerH}"></line>`
    : "";
  const labels = coords.map((point) => {
    const stem = `${String(month + 1).padStart(2, "0")}/${String(point.day).padStart(2, "0")}`;
    if (point.key !== todayKey) {
      return `<text class="trend-xlabel" x="${point.x}" y="${height - 18}" text-anchor="middle">${stem}</text>`;
    }
    return `
      <text class="trend-xlabel is-today" x="${point.x}" y="${height - 28}" text-anchor="middle">
        <tspan x="${point.x}" dy="0">${stem}</tspan>
        <tspan x="${point.x}" dy="14">(오늘)</tspan>
      </text>
    `;
  }).join("");
  const marks = coords.map((point) => {
    const lead = point.lead;
    const stamp = lead?.id
      ? `<img class="trend-stamp" src="./빌런/${escapeLog(lead.id)}/${escapeLog(lead.id)}_hurt.png" alt="">`
      : "";
    const selected = point.key === logCursor ? " is-selected" : "";
    const label = `${month + 1}월 ${point.day}일 ${point.count}건`;
    return `
      <button type="button" class="trend-mark${selected}" data-date="${point.key}" style="left:${(point.x / width) * 100}%;top:${(point.y / height) * 100}%" aria-label="${escapeLog(label)}">
        <span class="trend-seal">${stamp}<span class="trend-badge">${point.count}건</span></span>
        <span class="trend-dot"></span>
      </button>
    `;
  }).join("");
  const tip = today
    ? `<p class="trend-tip${today.y > padT + 48 ? " is-raised" : ""}" style="left:${(today.x / width) * 100}%;top:${today.y > padT + 48 ? "8%" : `${(today.y / height) * 100}%`}">오늘: ${today.count}건 안정화</p>`
    : "";
  const plot = points.length
    ? `<div class="trend-plot">
        <svg class="trend-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="일별 인지 왜곡 발생 추이">
          ${guides.join("")}
          ${todayLine}
          ${line}
          ${labels}
        </svg>
        ${marks}
        ${tip}
      </div>`
    : `<p class="trend-empty">이 달에는 기록된 인지 왜곡이 없습니다.</p>`;
  return `
    <h2 class="trend-title">일별 인지 왜곡 발생 및 안정화 추이 (DAILY TREND)</h2>
    <div class="trend-board">${plot}</div>
    ${renderDistortions(logs)}
  `;
}

function shiftLogMonth(step) {
  const date = new Date(logView.year, logView.month + step, 1);
  logView = { year: date.getFullYear(), month: date.getMonth() };
  renderLog();
}

function showLogScreen() {
  const logs = ensureLogSeed();
  const keys = Object.keys(logs).sort();
  const today = logDateKey(displayedDate());
  if (!logCursor || !logs[logCursor]) logCursor = logs[today] ? today : keys[keys.length - 1] || today;
  const [year, month] = logCursor.split("-").map(Number);
  if (!Number.isNaN(year) && !Number.isNaN(month)) logView = { year, month: month - 1 };
  entryScreen.hidden = true;
  selectScreen.hidden = true;
  analyzeScreen.hidden = true;
  reportScreen.classList.remove("is-reading");
  reportScreen.hidden = true;
  logScreen.hidden = false;
  renderLog();
}

function renderLog() {
  const logs = ensureLogSeed();
  const stats = tallyLogs(logs);
  const year = logView.year;
  const month = logView.month;
  const monthLabel = `${year}. ${String(month + 1).padStart(2, "0")}`;
  const first = new Date(year, month, 1);
  const start = first.getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let index = 0; index < start; index += 1) cells.push(`<div class="log-day is-empty"></div>`);
  for (let day = 1; day <= days; day += 1) {
    const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const record = logs[key];
    const count = record?.items?.length || 0;
    const todayKey = logDateKey(displayedDate());
    const lead = record?.items?.[0];
    const stamp = lead
      ? `<span class="log-seal"><img class="log-stamp" src="./빌런/${escapeLog(lead.id)}/${escapeLog(lead.id)}_hurt.png" alt="">${count ? `<span class="log-count">${count}건</span>` : ""}</span>`
      : "";
    const classes = ["log-day"];
    if (key === logCursor) classes.push("is-selected");
    if (key === todayKey) classes.push("is-today");
    cells.push(`
      <button type="button" class="${classes.join(" ")}" data-date="${key}">
        <span class="log-num">${day}</span>
        ${key === todayKey ? `<span class="log-today">TODAY</span>` : ""}
        ${stamp}
      </button>
    `);
  }
  const weekNames = ["일", "월", "화", "수", "목", "금", "토"];
  const selected = logs[logCursor];
  const selectedDate = (() => {
    if (!logCursor) return monthLabel;
    const [y, m, d] = logCursor.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    return `${y}. ${String(m).padStart(2, "0")}. ${String(d).padStart(2, "0")} (${weekNames[date.getDay()]})`;
  })();
  const receiptItems = selected?.items?.length
    ? selected.items.map((item) => `
        <article class="receipt-item">
          <p class="receipt-done">안정화 완료!</p>
          <div class="receipt-head">
            <span class="receipt-badge">${escapeLog(item.name)} (${escapeLog(item.charName)})</span>
          </div>
          <p class="receipt-before">${escapeLog(item.sentence)}</p>
          <p class="receipt-after"><span>→</span> ${escapeLog(item.rewrite)}</p>
        </article>
      `).join("")
    : `<p class="receipt-empty">해당 일자에는 포착된 인지 왜곡 기록이 없습니다.</p>`;
  const receiptHead = `
    <div class="receipt-meta">
      <div>
        <p class="receipt-date">${escapeLog(selectedDate)}</p>
        ${selected ? `<p class="receipt-region">주요 활성 부위: ${escapeLog(selected.region)}</p>` : ""}
      </div>
      ${selected ? `<p class="receipt-case">CASE NO. ${escapeLog(selected.caseNo)}</p>` : ""}
    </div>
  `;
  logSheet.innerHTML = `
    <header class="log-head">
      <div>
        <h1 class="log-title">인지 안정화 데이터 로그</h1>
      </div>
      <div class="log-tools">
        <p class="log-unit">UNIT: PT-2200 ARCHIVE</p>
        <div class="log-month">
          <button type="button" class="month-step" data-step="-1" aria-label="이전 달">&lt;</button>
          <span>${monthLabel}</span>
          <button type="button" class="month-step" data-step="1" aria-label="다음 달">&gt;</button>
        </div>
      </div>
    </header>
    <div class="log-rule"></div>
    <section class="log-metrics">
      <article>
        <p class="metric-label">누적 안정화 기록</p>
        <p class="metric-value">총 ${stats.total}건</p>
      </article>
      <article>
        <p class="metric-label">최다 출몰 빌런</p>
        <p class="metric-value">${escapeLog(stats.villain)}</p>
      </article>
      <article>
        <p class="metric-label">주요 활성 부위</p>
        <p class="metric-value">${escapeLog(stats.region)}</p>
      </article>
      <article>
        <p class="metric-label">현재 회로 상태</p>
        <p class="metric-value metric-status">STABILIZED (안정)</p>
      </article>
    </section>
    <section class="log-body">
      <div class="log-main">
        <div class="log-tabs" role="tablist" aria-label="데이터 로그 보기">
          <button type="button" class="log-tab${logTab === "calendar" ? " is-active" : ""}" role="tab" aria-selected="${logTab === "calendar"}" data-tab="calendar">[ 달력 캘린더 ]</button>
          <button type="button" class="log-tab${logTab === "graph" ? " is-active" : ""}" role="tab" aria-selected="${logTab === "graph"}" data-tab="graph">[ 그래프 분석 ]</button>
        </div>
        <div class="log-pane">
          ${logTab === "graph"
            ? renderTrend(logs, year, month)
            : `<div class="log-calendar">
                <h2>${year}년 ${month + 1}월</h2>
                <div class="log-board">
                  <div class="log-week">
                    <span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span>
                  </div>
                  <div class="log-grid">${cells.join("")}</div>
                </div>
              </div>`}
        </div>
      </div>
      <aside class="log-receipt">
        <p class="receipt-kicker">DAILY DIAGNOSTIC RECEIPT</p>
        ${receiptHead}
        <div class="receipt-list">${receiptItems}</div>
        <p class="receipt-note">NOTE: 머릿속에 떠오른 생각은 사실이 아니라 뇌가 보낸 일시적 신호입니다.</p>
      </aside>
    </section>
  `;
  logSheet.querySelectorAll(".month-step").forEach((button) => {
    button.addEventListener("click", () => shiftLogMonth(Number(button.dataset.step)));
  });
  logSheet.querySelectorAll(".log-tab").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.dataset.tab === "graph" ? "graph" : "calendar";
      if (next === logTab) return;
      logTab = next;
      renderLog();
    });
  });
  logSheet.querySelectorAll(".log-day[data-date], .trend-mark[data-date]").forEach((button) => {
    button.addEventListener("click", () => {
      logCursor = button.dataset.date;
      renderLog();
    });
  });
}

function showReport() {
  resetReportStage();
  const entries = reportEntries();
  renderReport(entries);
  analyzeScreen.hidden = true;
  reportScreen.hidden = false;
  reportScreen.classList.add("is-reading");
  printBay.classList.add("is-feeding");
  startPrinter();
  later(() => {
    paperFlip.style.animation = "none";
    paperFlip.style.height = "";
    paperFlip.classList.add("is-flat");
    reportScreen.appendChild(paperAnchor);
    paperAnchor.className = "paper-anchor is-settled";
    paperAnchor.style.transition = "none";
    paperAnchor.style.transform = "translateY(110%)";
    reportScreen.scrollTop = 0;
    printBay.classList.remove("is-feeding");
    printBay.classList.add("is-leaving");
    stopPrinter();
    playClip("paper");
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        paperAnchor.style.transition = "transform 1.15s cubic-bezier(0.22, 0.8, 0.24, 1)";
        paperAnchor.style.transform = "translateY(0)";
        const settle = (event) => {
          if (event.target !== paperAnchor || event.propertyName !== "transform") return;
          paperAnchor.removeEventListener("transitionend", settle);
          settleSheet();
        };
        paperAnchor.addEventListener("transitionend", settle);
        later(settleSheet, 1300);
      });
    });
  }, 4000);
}

document.querySelector("#to-report").addEventListener("click", () => {
  window.cancelAnimationFrame(analysisFrame);
  focusTween = null;
  localStorage.setItem(ANALYSIS_KEY, JSON.stringify({
    items: analysisItems,
    activeVillainId,
  }));
  showReport();
});

document.querySelector("#back-to-analyze").addEventListener("click", () => {
  resetReportStage();
  reportScreen.hidden = true;
  analyzeScreen.hidden = false;
  window.cancelAnimationFrame(analysisFrame);
  renderAnalysis();
});

dataLog.addEventListener("click", () => {
  archiveTodayLog();
  showLogScreen();
});

document.querySelector("#back-to-report").addEventListener("click", () => {
  logScreen.hidden = true;
  reportScreen.hidden = false;
  reportScreen.classList.add("is-reading");
  paperAnchor.style.transition = "none";
  paperAnchor.style.transform = "";
  paperAnchor.style.opacity = "";
  reportScreen.scrollTop = 0;
});

function resetSessionForNewThought() {
  window.getSelection()?.removeAllRanges();
  selections.length = 0;
  liveRange = null;
  activeSelectionId = null;
  boxPressId = null;
  dragSentence = null;
  lineLocked = false;
  sentences.replaceChildren();
  marks.replaceChildren();
  selectScreen.classList.remove("is-lifted", "is-compact", "is-panel");
  syncPanel();
  analysisItems = [];
  window.cancelAnimationFrame(analysisFrame);
  focusTween = null;
  analyzeNotes.replaceChildren();
  analyzeLines.replaceChildren();
  openNoteIndex = -1;
  activeVillainId = null;
  principleHud.hidden = true;
  resetReportStage();
  reportScreen.scrollTop = 0;
  showThoughtExample();
}

document.querySelector("#add-thought").addEventListener("click", () => {
  resetSessionForNewThought();
  logScreen.scrollTop = 0;
  logScreen.hidden = true;
  selectScreen.hidden = true;
  analyzeScreen.hidden = true;
  reportScreen.hidden = true;
  entryScreen.hidden = false;
  window.requestAnimationFrame(() => resize());
});
