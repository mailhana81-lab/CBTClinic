# Brain Atlas GLB — Three.js integration

## Export summary

- Source (not overwritten): `/Users/kimhana/Downloads/brain_atlas.blend`
- Prepared Blender copy: `brain_atlas_threejs.blend`
- Runtime asset: `brain_atlas_threejs.glb`
- Region manifest: `brain_atlas_regions.json`
- Independent regions: **89**
- Anatomical groups: **10**
- Validation: glTF 2.0 container parsed; 89 meshes and all `89` `regionId` extras confirmed.

The mesh geometry and object transforms were not applied, merged, recentered, or rearranged. The existing anatomical collections remain in the `.blend` file. Every mesh has a stable `regionId`, `displayName`, and `anatomicalGroup` in `Object.userData` after GLTFLoader parses the GLB.

## Load and index independent regions

```js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const gltf = await loader.loadAsync('/assets/brain_atlas_threejs.glb');
scene.add(gltf.scene);

const regions = new Map();

gltf.scene.traverse((object) => {
  if (!object.isMesh) return;

  // Defensive material cloning guarantees runtime changes never leak to another region.
  object.material = Array.isArray(object.material)
    ? object.material.map((material) => material.clone())
    : object.material.clone();

  const regionId = object.userData.regionId;
  if (!regionId) throw new Error(`Missing regionId on ${object.name}`);
  regions.set(regionId, object);
});
```

## Visibility, color, transparency, and emission

```js
function forEachMaterial(mesh, callback) {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  materials.forEach(callback);
}

export function setRegion(regionId, {
  visible,
  color,
  opacity,
  emissive,
  emissiveIntensity,
} = {}) {
  const mesh = regions.get(regionId);
  if (!mesh) throw new Error(`Unknown brain region: ${regionId}`);

  if (visible !== undefined) mesh.visible = visible;

  forEachMaterial(mesh, (material) => {
    if (color !== undefined && material.color) material.color.set(color);
    if (opacity !== undefined) {
      material.opacity = THREE.MathUtils.clamp(opacity, 0, 1);
      material.transparent = material.opacity < 1;
      material.depthWrite = material.opacity >= 1;
    }
    if (emissive !== undefined && material.emissive) material.emissive.set(emissive);
    if (emissiveIntensity !== undefined && 'emissiveIntensity' in material) {
      material.emissiveIntensity = emissiveIntensity;
    }
    material.needsUpdate = true;
  });
}

// Use IDs from brain_atlas_regions.json.
setRegion('amygdala-fj1753', {
  visible: true,
  color: '#ff5d8f',
  opacity: 0.65,
  emissive: '#7a001f',
  emissiveIntensity: 1.5,
});
```

For many translucent overlapping regions, keep opaque regions in the normal pass and render translucent regions after them. If ordering artifacts appear, consider `material.depthWrite = false` only for the affected transparent meshes, or use a dedicated transparency pass.

## Selective bloom and outline effects

Use a dedicated layer for selective bloom:

```js
const BLOOM_LAYER = 1;

export function setRegionBloom(regionId, enabled) {
  const mesh = regions.get(regionId);
  if (!mesh) return;
  enabled ? mesh.layers.enable(BLOOM_LAYER) : mesh.layers.disable(BLOOM_LAYER);
}
```

Render that layer with `EffectComposer` + `UnrealBloomPass`, then composite it over the normal scene. For hover/selection outlines, pass the region mesh to `OutlinePass.selectedObjects`. Keep bloom membership and selection state outside the material so visual effects remain independently composable.

## Group controls

`brain_atlas_regions.json` contains a `groups` object mapping each anatomical collection to its region IDs. That lets a UI toggle a lobe or system without relying on name parsing:

```js
const manifest = await fetch('/assets/brain_atlas_regions.json').then((r) => r.json());

function setGroupVisible(groupName, visible) {
  for (const regionId of manifest.groups[groupName] ?? []) {
    const mesh = regions.get(regionId);
    if (mesh) mesh.visible = visible;
  }
}
```

## Practical notes

- Do not call `geometry.center()` or apply per-mesh transforms; either would break anatomical alignment.
- Move, rotate, or scale only the loaded root `gltf.scene` when placing the entire atlas.
- Use the JSON `id` as the stable application key; `objectName` is the original anatomical label.
- If you dispose a region at runtime, dispose its cloned materials as well.
