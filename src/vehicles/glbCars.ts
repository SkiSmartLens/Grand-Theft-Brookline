// Ready-made car models (glTF). A car type listed in GLB_FILES uses the downloaded model when it has
// loaded; otherwise it falls back to the procedural body in carModels.ts. Credits: public/models/CREDITS.md
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export interface GlbCar {
  template: THREE.Group; wr: number; conn: number[][];
}
/** car type id -> file in public/models. The model's front must face +z (glTF convention) with its wheels on y = 0. */
export const GLB_FILES: Record<string, { file: string; wheels: string[] }> = {
  sports: { file: 'sports-coupe.glb', wheels: ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'] },
};
const ready = new Map<string, GlbCar>();
export function glbCar(id: string) { return ready.get(id); }

export async function loadCarModels(base: string) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(Object.entries(GLB_FILES).map(async ([id, spec]) => {
    try {
      const g = await loader.loadAsync(base + 'models/' + spec.file);
      const template = new THREE.Group(); const turn = new THREE.Group(); turn.rotation.y = Math.PI / 2; // glTF +z front -> game +x front
      turn.add(g.scene); template.add(turn); template.updateMatrixWorld(true);
      const conn: number[][] = []; let wr = 0.35;
      spec.wheels.forEach((name, i) => {
        const w = g.scene.getObjectByName(name); if (!w) throw new Error('no wheel ' + name);
        const b = new THREE.Box3().setFromObject(w); const c = b.getCenter(new THREE.Vector3());
        wr = (b.max.y - b.min.y) / 2;
        const pivot = new THREE.Group(); pivot.name = 'pivot' + i; pivot.position.copy(c); template.add(pivot); template.updateMatrixWorld(true); pivot.attach(w);
        conn.push([c.x, c.z]);
      });
      template.traverse((o: any) => {
        if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true;
        const m = o.material as THREE.MeshStandardMaterial;
        if (m.name === 'Glass') o.userData.glass = true;
        if ((m as any).transmission) (m as any).transmission = 0;
      });
      ready.set(id, { template, wr, conn });
    } catch (e) { console.warn('car model', id, 'not loaded, using the built-in body', e); }
  }));
}
