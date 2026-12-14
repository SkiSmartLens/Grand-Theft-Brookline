// Weapons: models, hitscan and pellet fire, sniper scope, RPG rockets, explosions and effects.
import * as THREE from 'three';
import { WEAPONS, WeaponDef } from '../../shared/catalog';
import { Physics, RAPIER, G, groups } from '../physics/physics';

const M = (c: number, metal = 0.6, r = 0.4) => new THREE.MeshStandardMaterial({ color: c, metalness: metal, roughness: r });
const GUN = M(0x1b1c1f, 0.7, 0.35), WOOD = M(0x5a3a22, 0, 0.7), OLIVE = M(0x4a5236, 0.2, 0.6);
const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); o.position.set(x, y, z); o.castShadow = true; return o; };
const tube = (r: number, l: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 10).rotateX(Math.PI / 2), m); o.position.set(x, y, z); o.castShadow = true; return o; };

/** weapon model held in the right hand: barrel along +z of the hand after the hand's -90° pitch */
export function weaponModel(id: string): THREE.Object3D | null {
  const g = new THREE.Group(); const add = (...o: THREE.Object3D[]) => o.forEach((k) => g.add(k));
  switch (id) {
    case 'bat': add(tube(0.03, 0.85, 0, 0, 0.35, WOOD)); break;
    case 'pistol': add(box(0.035, 0.1, 0.06, 0, -0.03, 0, GUN), box(0.035, 0.04, 0.2, 0, 0.03, 0.06, GUN)); break;
    case 'deagle': add(box(0.04, 0.11, 0.07, 0, -0.03, 0, WOOD), tube(0.022, 0.24, 0, 0.035, 0.1, GUN), tube(0.03, 0.06, 0, 0.03, 0.0, GUN)); break;
    case 'smg': add(box(0.05, 0.12, 0.32, 0, 0.03, 0.08, GUN), box(0.03, 0.18, 0.04, 0, -0.08, 0.14, GUN), tube(0.015, 0.1, 0, 0.05, 0.28, GUN)); break;
    case 'shotgun': add(box(0.05, 0.08, 0.42, 0, 0.03, 0.12, GUN), tube(0.02, 0.5, 0, 0.06, 0.45, GUN), box(0.045, 0.05, 0.2, 0, 0.0, 0.42, WOOD), box(0.04, 0.12, 0.25, 0, -0.02, -0.18, WOOD)); break;
    case 'auto_shotgun': add(box(0.06, 0.1, 0.5, 0, 0.03, 0.12, GUN), tube(0.022, 0.4, 0, 0.06, 0.5, GUN), tube(0.08, 0.06, 0, -0.07, 0.15, GUN), box(0.04, 0.12, 0.22, 0, -0.02, -0.2, GUN)); break;
    case 'rifle': add(box(0.05, 0.09, 0.55, 0, 0.03, 0.12, OLIVE), tube(0.014, 0.3, 0, 0.05, 0.52, GUN), box(0.03, 0.18, 0.05, 0, -0.08, 0.18, GUN), box(0.04, 0.11, 0.22, 0, 0, -0.22, OLIVE), box(0.02, 0.04, 0.1, 0, 0.1, 0.12, GUN)); break;
    case 'sniper': add(box(0.05, 0.09, 0.7, 0, 0.03, 0.15, OLIVE), tube(0.014, 0.55, 0, 0.05, 0.75, GUN), tube(0.03, 0.3, 0, 0.13, 0.15, GUN), box(0.04, 0.13, 0.26, 0, 0, -0.27, OLIVE)); break;
    case 'rpg': add(tube(0.055, 1.05, 0, 0.08, 0.2, OLIVE), new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 10).rotateX(Math.PI / 2), M(0x5a6044, 0.2)).translateZ(0.82).translateY(0.08), box(0.03, 0.15, 0.05, 0, -0.06, 0.15, GUN)); break;
    default: return null;
  }
  g.rotation.x = -Math.PI / 2; // hand points down the arm; turn the barrel forward
  return g;
}

export interface Hit { kind: 'world' | 'vehicle' | 'player' | 'none'; id?: string; point: THREE.Vector3; normal: THREE.Vector3; }
export interface Targets { vehicleOf(c: RAPIER.Collider): string | null; playerOf(c: RAPIER.Collider): string | null }

interface Fx { obj: THREE.Object3D; t: number; life: number; update?: (k: number, dt: number) => void }
interface Rocket { mesh: THREE.Object3D; pos: THREE.Vector3; vel: THREE.Vector3; t: number; owner: string; local: boolean }

export class Weapons {
  group = new THREE.Group();
  private fx: Fx[] = []; private rockets: Rocket[] = [];
  private tracerMat = new THREE.LineBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.9, toneMapped: false });
  private flashMat = new THREE.SpriteMaterial({ color: 0xffc070, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private smokeMat = new THREE.MeshStandardMaterial({ color: 0x555555, transparent: true, opacity: 0.5, depthWrite: false, roughness: 1 });
  private fireMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private sparkGeo = new THREE.SphereGeometry(0.04, 4, 3);
  private sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd080, toneMapped: false });
  private flashLight = new THREE.PointLight(0xffb060, 0, 12, 2);
  private boomLight = new THREE.PointLight(0xff8030, 0, 60, 2);
  onExplode?: (at: THREE.Vector3, owner: string, local: boolean, w: string) => void;
  onRocketHit?: (at: THREE.Vector3) => void;

  constructor(public phys: Physics, public targets: Targets) { this.group.add(this.flashLight, this.boomLight); }

  def(id: string): WeaponDef { return WEAPONS[id] ?? WEAPONS.fists; }

  /** hitscan: returns one hit per pellet */
  fire(w: WeaponDef, origin: THREE.Vector3, dir: THREE.Vector3, exclude: RAPIER.RigidBody | null, spreadMul = 1): Hit[] {
    const hits: Hit[] = [];
    if (w.projectile === 'rocket') return hits;
    const filter = groups(G.WORLD | G.VEH | G.PLAYER | G.PED | G.PROP, 0xffff);
    for (let i = 0; i < w.pellets; i++) {
      const d = dir.clone();
      const s = w.spread * spreadMul; if (s > 0) { d.x += (Math.random() - 0.5) * 2 * s; d.y += (Math.random() - 0.5) * 2 * s; d.z += (Math.random() - 0.5) * 2 * s; d.normalize(); }
      const r = this.phys.ray(origin, d, w.range, filter, exclude);
      if (r) {
        const p = new THREE.Vector3(r.p.x, r.p.y, r.p.z), n = new THREE.Vector3(r.n.x, r.n.y, r.n.z);
        const v = this.targets.vehicleOf(r.collider), pl = this.targets.playerOf(r.collider);
        hits.push({ kind: pl ? 'player' : v ? 'vehicle' : 'world', id: pl ?? v ?? undefined, point: p, normal: n });
      } else hits.push({ kind: 'none', point: origin.clone().addScaledVector(d, w.range), normal: d.clone().negate() });
    }
    return hits;
  }

  /** visible effects of a shot (also used for other players' shots) */
  shotFx(w: WeaponDef, muzzle: THREE.Vector3, hits: Hit[]) {
    if (w.sound === 'melee') return;
    const f = new THREE.Sprite(this.flashMat); f.position.copy(muzzle); f.scale.setScalar(w.pellets > 1 ? 0.7 : 0.45); this.add(f, 0.05);
    this.flashLight.position.copy(muzzle); this.flashLight.intensity = 30;
    for (const h of hits) {
      if (Math.random() < (w.pellets > 1 ? 0.35 : 1)) {
        const g = new THREE.BufferGeometry().setFromPoints([muzzle, h.point]); const l = new THREE.Line(g, this.tracerMat); this.add(l, 0.06, (k) => ((l.material as THREE.LineBasicMaterial).opacity = 1 - k), () => g.dispose());
      }
      if (h.kind !== 'none') for (let i = 0; i < 4; i++) {
        const s = new THREE.Mesh(this.sparkGeo, this.sparkMat); s.position.copy(h.point);
        const v = h.normal.clone().multiplyScalar(2 + Math.random() * 2).add(new THREE.Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).multiplyScalar(3));
        this.add(s, 0.3, (k, dt) => { s.position.addScaledVector(v, dt); v.y -= 9.8 * dt; s.scale.setScalar(1 - k); });
      }
      if (h.kind === 'world') this.puff(h.point, 0.25, 0.6, 0x8a8478);
    }
  }

  launchRocket(origin: THREE.Vector3, dir: THREE.Vector3, owner: string, local: boolean) {
    const m = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 8).rotateX(Math.PI / 2), M(0x4a5236)); m.add(body);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.5, 8).rotateX(-Math.PI / 2), this.fireMat); flame.position.z = -0.5; m.add(flame);
    m.position.copy(origin); m.lookAt(origin.clone().add(dir)); this.group.add(m);
    this.rockets.push({ mesh: m, pos: origin.clone(), vel: dir.clone().multiplyScalar(70), t: 0, owner, local });
  }

  explode(at: THREE.Vector3, size = 1) {
    const fb = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), this.fireMat.clone()); fb.position.copy(at);
    this.add(fb, 0.7, (k) => { fb.scale.setScalar((1 + k * 6) * size); (fb.material as THREE.MeshBasicMaterial).opacity = 1 - k; });
    this.boomLight.position.copy(at); this.boomLight.intensity = 3000 * size;
    for (let i = 0; i < 14; i++) this.puff(at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3).multiplyScalar(size)), 1.2 * size, 3.5, 0x2a2a2a);
    for (let i = 0; i < 20; i++) {
      const s = new THREE.Mesh(this.sparkGeo, this.sparkMat); s.position.copy(at); s.scale.setScalar(2);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(10 + Math.random() * 14);
      this.add(s, 1.2, (k, dt) => { s.position.addScaledVector(v, dt); v.y -= 9.8 * dt; });
    }
  }

  puff(at: THREE.Vector3, size: number, life: number, color: number) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), this.smokeMat.clone()); (m.material as THREE.MeshStandardMaterial).color.setHex(color); m.position.copy(at);
    const v = new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.8 + Math.random() * 0.8, (Math.random() - 0.5) * 0.6);
    this.add(m, life, (k, dt) => { m.position.addScaledVector(v, dt); m.scale.setScalar(1 + k * 2.5); (m.material as THREE.MeshStandardMaterial).opacity = 0.5 * (1 - k); }, () => { m.geometry.dispose(); (m.material as THREE.Material).dispose(); });
  }

  private add(obj: THREE.Object3D, life: number, update?: (k: number, dt: number) => void, dispose?: () => void) {
    this.group.add(obj); const f: Fx & { dispose?: () => void } = { obj, t: 0, life, update }; (f as any).dispose = dispose; this.fx.push(f);
  }

  update(dt: number, exclude: RAPIER.RigidBody | null) {
    this.flashLight.intensity *= Math.exp(-40 * dt); this.boomLight.intensity *= Math.exp(-5 * dt);
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i]; f.t += dt; const k = Math.min(1, f.t / f.life); f.update?.(k, dt);
      if (f.t >= f.life) { this.group.remove(f.obj); (f as any).dispose?.(); this.fx.splice(i, 1); }
    }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i]; r.t += dt;
      const step = r.vel.clone().multiplyScalar(dt); const len = step.length();
      const hit = this.phys.ray(r.pos, step.clone().normalize(), len, groups(G.WORLD | G.VEH | G.PLAYER | G.PED | G.PROP, 0xffff), r.local ? exclude : null);
      if (Math.random() < 0.6) this.puff(r.pos.clone(), 0.18, 1.6, 0xb0b0b0);
      if (hit || r.t > 6) {
        const at = hit ? new THREE.Vector3(hit.p.x, hit.p.y, hit.p.z) : r.pos.clone();
        this.group.remove(r.mesh); this.rockets.splice(i, 1);
        this.explode(at, 1); this.onExplode?.(at, r.owner, r.local, 'rpg');
        continue;
      }
      r.pos.add(step); r.vel.y -= 1.2 * dt; r.mesh.position.copy(r.pos); r.mesh.lookAt(r.pos.clone().add(r.vel));
    }
  }
}
