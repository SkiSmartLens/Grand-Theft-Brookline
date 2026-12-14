// Procedural humanoid used for the local player and for other players. Built from smooth primitives,
// animated procedurally (idle, walk, run, jump, aim, drive), dressed from the shop's clothing slots.
import * as THREE from 'three';
import { ITEM } from '../../shared/catalog';
import type { PlayerLook } from '../../shared/protocol';

const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 10);
const SKINS = [0xe8c4a8, 0xd4a07a, 0xa8754f, 0x7b4f32, 0x4a2f1f];

export { lookFromEquip } from '../../shared/look';

export class Avatar {
  root = new THREE.Group();
  hips = new THREE.Group(); torso = new THREE.Group(); head = new THREE.Group(); neck = new THREE.Group();
  armL = new THREE.Group(); armR = new THREE.Group(); foreL = new THREE.Group(); foreR = new THREE.Group();
  legL = new THREE.Group(); legR = new THREE.Group(); shinL = new THREE.Group(); shinR = new THREE.Group();
  handR = new THREE.Group();
  mats: Record<string, THREE.MeshStandardMaterial> = {};
  private extras = new THREE.Group();
  private phase = 0; weaponMesh: THREE.Object3D | null = null; private spinV = 0;
  /** spin the minigun's barrels up while firing */
  spin(firing: boolean, dt: number) { const s = this.weaponMesh?.getObjectByName('spin'); if (!s) return; this.spinV += ((firing ? 40 : 0) - this.spinV) * Math.min(1, dt * 3); s.rotation.z += this.spinV * dt; }
  look: PlayerLook = {};
  nameTag?: THREE.Sprite;

  constructor(look: PlayerLook = {}) {
    const m = (c: number, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 });
    this.mats = { skin: m(SKINS[1], 0.6), top: m(0x3b5f8a), legs: m(0x2a3550), shoes: m(0x222222, 0.5), hair: m(0x2a1d14, 0.9), eye: m(0x101010, 0.3) };
    const mesh = (g: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, mat); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
    // skeleton (metres; character faces +z in local space)
    this.root.add(this.hips); this.hips.position.y = 0.95;
    mesh(new THREE.BoxGeometry(0.34, 0.2, 0.2), this.mats.legs, this.hips, 0, -0.02, 0);
    this.hips.add(this.torso); this.torso.position.y = 0.08;
    mesh(cap(0.17, 0.28).scale(1.12, 1, 0.72), this.mats.top, this.torso, 0, 0.26, 0);
    mesh(cap(0.12, 0.1).rotateZ(Math.PI / 2).scale(1, 1, 0.8), this.mats.top, this.torso, 0, 0.47, 0);
    this.torso.add(this.neck); this.neck.position.y = 0.56;
    mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 10), this.mats.skin, this.neck, 0, 0.04, 0);
    this.neck.add(this.head); this.head.position.y = 0.17;
    mesh(new THREE.SphereGeometry(0.115, 18, 14).scale(0.92, 1.08, 1), this.mats.skin, this.head, 0, 0, 0);
    mesh(new THREE.SphereGeometry(0.12, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(0.95, 1.05, 1.02), this.mats.hair, this.head, 0, 0.02, -0.01);
    mesh(new THREE.SphereGeometry(0.014, 6, 6), this.mats.eye, this.head, 0.04, 0.02, 0.1); mesh(new THREE.SphereGeometry(0.014, 6, 6), this.mats.eye, this.head, -0.04, 0.02, 0.1);
    mesh(new THREE.ConeGeometry(0.018, 0.04, 6).rotateX(Math.PI / 2), this.mats.skin, this.head, 0, -0.005, 0.115);
    for (const [arm, fore, s] of [[this.armL, this.foreL, 1], [this.armR, this.foreR, -1]] as const) {
      this.torso.add(arm); arm.position.set(0.22 * s, 0.46, 0);
      mesh(cap(0.055, 0.2), this.mats.top, arm, 0, -0.14, 0);
      arm.add(fore); fore.position.y = -0.29;
      mesh(cap(0.045, 0.2), this.mats.skin, fore, 0, -0.13, 0);
      mesh(new THREE.SphereGeometry(0.05, 8, 6).scale(0.8, 1, 0.6), this.mats.skin, fore, 0, -0.27, 0);
    }
    this.foreR.add(this.handR); this.handR.position.set(0, -0.28, 0.02);
    for (const [leg, shin, s] of [[this.legL, this.shinL, 1], [this.legR, this.shinR, -1]] as const) {
      this.hips.add(leg); leg.position.set(0.1 * s, -0.06, 0);
      mesh(cap(0.075, 0.3), this.mats.legs, leg, 0, -0.2, 0);
      leg.add(shin); shin.position.y = -0.42;
      mesh(cap(0.06, 0.3), this.mats.legs, shin, 0, -0.2, 0);
      mesh(new THREE.BoxGeometry(0.1, 0.08, 0.24), this.mats.shoes, shin, 0, -0.42, 0.04);
    }
    this.torso.add(this.extras);
    this.dress(look);
  }

  dress(look: PlayerLook) {
    this.look = look;
    this.mats.top.color.setHex(look.top ?? 0x3b5f8a); this.mats.legs.color.setHex(look.legs ?? 0x2a3550); this.mats.shoes.color.setHex(look.shoes ?? 0x222222);
    this.mats.skin.color.setHex(SKINS[(look.skin ?? 1) % SKINS.length]);
    for (const c of [...this.extras.children]) this.extras.remove(c);
    for (const c of [...this.head.children]) if (c.userData.extra) this.head.remove(c);
    const add = (o: THREE.Object3D, p: THREE.Object3D) => { o.userData.extra = true; o.traverse((k) => ((k as THREE.Mesh).castShadow = true)); p.add(o); };
    if (look.hat === 'cap') {
      const g = new THREE.Group(); const mt = new THREE.MeshStandardMaterial({ color: look.hatColor ?? 0x1d2a4a, roughness: 0.8 });
      g.add(new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), mt)); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.012, 14, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 1.3), mt); b.position.set(0, 0.0, 0.07); g.add(b);
      g.position.y = 0.04; add(g, this.head);
    } else if (look.hat === 'beanie') {
      const mt = new THREE.MeshStandardMaterial({ color: look.hatColor ?? 0x9a1f2a, roughness: 0.95 });
      const g = new THREE.Mesh(new THREE.SphereGeometry(0.128, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), mt); const pom = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), mt); pom.position.y = 0.13; g.add(pom); g.position.y = 0.03; add(g, this.head);
    }
    if (look.face === 'shades') { const g = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.02), new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.9, roughness: 0.1 })); g.position.set(0, 0.02, 0.11); add(g, this.head); }
    if (look.neck === 'chain') { const g = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 6, 20).rotateX(Math.PI / 2.4), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 1, roughness: 0.25 })); g.position.set(0, 0.44, 0.06); add(g, this.extras); }
    if (look.back === 'backpack') { const g = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.14), new THREE.MeshStandardMaterial({ color: 0x2d4a2d, roughness: 0.9 })); g.position.set(0, 0.28, -0.17); add(g, this.extras); }
  }

  setWeapon(model: THREE.Object3D | null) {
    if (this.weaponMesh) this.handR.remove(this.weaponMesh);
    this.weaponMesh = model; if (model) this.handR.add(model);
  }

  setName(name: string) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d')!;
    x.font = '600 30px system-ui, sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(0, 10, 256, 44); x.fillStyle = '#fff'; x.fillText(name.slice(0, 16), 128, 43);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    if (!this.nameTag) { this.nameTag = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); this.nameTag.scale.set(1.2, 0.3, 1); this.nameTag.position.y = 2.15; this.nameTag.renderOrder = 10; this.root.add(this.nameTag); }
    else { (this.nameTag.material as THREE.SpriteMaterial).map = t; }
  }

  /** speed in m/s; state flags */
  animate(dt: number, speed: number, s: { grounded: boolean; aiming: boolean; pitch: number; seated?: boolean; crouch?: boolean; punch?: number }) {
    const run = Math.min(1, speed / 7), walk = Math.min(1, speed / 2);
    this.phase += dt * (speed > 0.2 ? 4 + speed * 1.1 : 0);
    const p = this.phase, sw = Math.sin(p), amp = 0.35 * walk + 0.35 * run;
    const k = 1 - Math.exp(-14 * dt);
    const set = (o: THREE.Object3D, x: number, y = 0, z = 0) => { o.rotation.x += (x - o.rotation.x) * k; o.rotation.y += (y - o.rotation.y) * k; o.rotation.z += (z - o.rotation.z) * k; };
    if (s.seated) {
      set(this.legL, -1.45, 0, 0.05); set(this.legR, -1.45, 0, -0.05); set(this.shinL, 1.45); set(this.shinR, 1.45);
      set(this.armL, -0.9, 0, 0.1); set(this.armR, -0.9, 0, -0.1); set(this.foreL, -0.5); set(this.foreR, -0.5); set(this.torso, 0.05); this.hips.position.y = 0.55; return;
    }
    const crouch = s.crouch ? 0.25 : 0;
    this.hips.position.y = 0.95 - crouch + Math.abs(Math.cos(p)) * 0.04 * walk + (s.grounded ? 0 : 0.05);
    if (!s.grounded) { set(this.legL, -0.7); set(this.legR, 0.3); set(this.shinL, 0.9); set(this.shinR, 0.4); }
    else {
      set(this.legL, sw * amp - crouch * 1.2); set(this.legR, -sw * amp - crouch * 1.2);
      set(this.shinL, Math.max(0, -Math.cos(p)) * amp * 1.4 + crouch * 2); set(this.shinR, Math.max(0, Math.cos(p)) * amp * 1.4 + crouch * 2);
    }
    set(this.torso, 0.08 * run + crouch * 0.4, s.aiming ? 0 : sw * 0.08 * walk);
    if (s.aiming) {
      set(this.armR, -Math.PI / 2 - s.pitch, 0, 0.05); set(this.foreR, -0.05);
      set(this.armL, -Math.PI / 2 - s.pitch + 0.1, 0.5, 0); set(this.foreL, -0.4);
    } else if (s.punch && s.punch > 0) {
      set(this.armR, -1.6, 0, 0); set(this.foreR, -0.1);
    } else {
      set(this.armL, -sw * amp * 0.9, 0, 0.08); set(this.armR, sw * amp * 0.9, 0, -0.08);
      set(this.foreL, -0.25 - run * 0.9); set(this.foreR, -0.25 - run * 0.9);
    }
    this.head.rotation.x = -s.pitch * (s.aiming ? 0.6 : 0.3);
  }
}
