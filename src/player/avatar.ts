// Procedural humanoid used for the local player and for other players. Built from smooth primitives,
// animated procedurally (idle, walk, run, jump, aim, drive), dressed from the shop's clothing slots.
import * as THREE from 'three';
import { ITEM } from '../../shared/catalog';
import type { PlayerLook } from '../../shared/protocol';

const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 10);
const SKINS = [0xe8c4a8, 0xd4a07a, 0xa8754f, 0x7b4f32, 0x4a2f1f];


/** Head shape: a sphere moulded into a skull with a narrower jaw, chin and cheekbones. */
function headGeo() {
  const g = new THREE.SphereGeometry(0.112, 32, 24); const p = g.attributes.position as THREE.BufferAttribute; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const y = v.y / 0.112, f = Math.max(0, v.z) / 0.112;
    let sx = 0.9, sz = 1, sy = 1.1;
    if (y < 0) { const j = -y; sx *= 1 - 0.28 * j * j; sz *= 1 - 0.12 * j; v.z += 0.02 * j * f; } // jaw tapers, chin forward
    if (y > -0.2 && y < 0.35) v.x *= 1 + 0.05 * f; // cheekbones
    if (y > 0.1 && y < 0.5) v.z *= 1 - 0.04 * f; // eye sockets set back a little
    v.set(v.x * sx, v.y * sy, v.z * sz); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}
/** Short hair: a cap over the skull, roughened so it reads as hair and not a helmet. */
function hairGeo() {
  const g = new THREE.SphereGeometry(0.119, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.56); const p = g.attributes.position as THREE.BufferAttribute; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const n = Math.sin(v.x * 180) * Math.sin(v.z * 160 + v.y * 90) * 0.004;
    v.multiplyScalar(1 + n / 0.12); v.x *= 0.92; v.y = v.y * 1.08 + 0.012;
    const fz = Math.max(0, v.z / 0.119), ymin = -0.035 + 0.1 * Math.pow(fz, 1.4); // hairline: high over the forehead, low at the sides
    if (v.y < ymin) v.y = ymin; p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}
function noseGeo() {
  const g = new THREE.ConeGeometry(0.017, 0.05, 10, 2).rotateX(-Math.PI / 2 + 0.35); g.translate(0, 0.004, 0.006); g.scale(1, 1, 0.75);
  const t = new THREE.SphereGeometry(0.012, 10, 8); t.translate(0, -0.012, 0.022); return mergeSimple([g, t]);
}
function mergeSimple(gs: THREE.BufferGeometry[]) {
  const P: number[] = [], N: number[] = [];
  for (const g0 of gs) { const g = g0.index ? g0.toNonIndexed() : g0; P.push(...(g.attributes.position.array as Float32Array)); N.push(...(g.attributes.normal.array as Float32Array)); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return o;
}
/** A hand with a palm, four curled fingers and a thumb. */
function buildHand(fore: THREE.Object3D, skin: THREE.Material, s: number, mesh: (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D, x?: number, y?: number, z?: number) => THREE.Mesh) {
  const h = new THREE.Group(); h.position.set(0, -0.27, 0); fore.add(h);
  mesh(new THREE.CapsuleGeometry(0.03, 0.04, 4, 10).scale(1.15, 1, 0.55), skin, h, 0, -0.03, 0);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Group(); f.position.set((i - 1.5) * 0.017, -0.07, 0.004); f.rotation.x = 0.9; h.add(f);
    const len = [0.03, 0.034, 0.032, 0.026][i];
    mesh(new THREE.CapsuleGeometry(0.0085, len, 3, 8), skin, f, 0, -len / 2, 0);
    const tip = new THREE.Group(); tip.position.y = -len; tip.rotation.x = 0.9; f.add(tip);
    mesh(new THREE.CapsuleGeometry(0.008, len * 0.75, 3, 8), skin, tip, 0, -len * 0.37, 0);
  }
  const th = new THREE.Group(); th.position.set(-0.026 * s, -0.035, 0.016); th.rotation.set(0.6, 0, 0.6 * s); h.add(th);
  mesh(new THREE.CapsuleGeometry(0.0095, 0.03, 3, 8), skin, th, 0, -0.02, 0);
}
let _cloth: THREE.CanvasTexture | null = null, _denim: THREE.CanvasTexture | null = null;
/** Small repeating weave used as a bump map on clothes (twill for jeans). */
function clothTex(denim = false) {
  if (denim && _denim) return _denim; if (!denim && _cloth) return _cloth;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; const d = x.createImageData(128, 128);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
    const w = denim ? (((i + j) % 6) < 3 ? 170 : 110) : ((i % 4 < 2) !== (j % 4 < 2) ? 160 : 120);
    const n = w + (Math.random() - 0.5) * 40; const k = (j * 128 + i) * 4; d.data[k] = d.data[k + 1] = d.data[k + 2] = n; d.data[k + 3] = 255;
  }
  x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(denim ? 14 : 10, denim ? 14 : 10);
  if (denim) _denim = t; else _cloth = t; return t;
}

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
    const M = this.mats;
    M.sole = m(0xf2f0ea, 0.7); M.white = m(0xd9d3ca, 0.3); M.iris = m(0x3a2a1c, 0.2); M.lip = m(0xa86a5c, 0.55); M.metal = new THREE.MeshStandardMaterial({ color: 0xb9b9b9, metalness: 1, roughness: 0.3 });
    M.trim = m(0x1c2430, 0.9); M.lace = m(0xe8e8e8, 0.9);
    // cloth weave on the clothes, pores on the skin
    M.top.bumpMap = clothTex(); M.top.bumpScale = 0.6; M.legs.bumpMap = clothTex(true); M.legs.bumpScale = 0.8;
    // smooth limbs: a lathe through (radius, height) points, optionally squashed into an oval
    const lathe = (pts: number[][], sx = 1, sz = 1, seg = 22) => { const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg); g.scale(sx, 1, sz); g.computeVertexNormals(); return g; };
    const ball = (r: number, sx = 1, sy = 1, sz = 1, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz);
    // skeleton (metres; character faces +z in local space)
    this.root.add(this.hips); this.hips.position.y = 0.95;
    // pelvis and belt
    mesh(lathe([[0.001, -0.12], [0.12, -0.11], [0.165, -0.04], [0.172, 0.04], [0.165, 0.1], [0.001, 0.1]], 1, 0.7), M.legs, this.hips);
    mesh(new THREE.TorusGeometry(0.166, 0.022, 6, 28).rotateX(Math.PI / 2).scale(1, 1, 0.71), M.trim, this.hips, 0, 0.075, 0);
    mesh(new THREE.BoxGeometry(0.05, 0.036, 0.012), M.metal, this.hips, 0, 0.075, 0.122);
    mesh(new THREE.BoxGeometry(0.008, 0.14, 0.006), M.trim, this.hips, 0, -0.02, 0.121); // fly seam
    for (const s of [1, -1]) mesh(new THREE.BoxGeometry(0.07, 0.07, 0.006).rotateZ(0.2 * s), M.trim, this.hips, 0.1 * s, -0.04, -0.118); // back pockets
    // chest and jacket
    this.hips.add(this.torso); this.torso.position.y = 0.08;
    mesh(lathe([[0.001, 0.0], [0.15, 0.0], [0.158, 0.08], [0.17, 0.2], [0.19, 0.33], [0.2, 0.42], [0.17, 0.5], [0.09, 0.545], [0.001, 0.55]], 1.12, 0.68, 28), M.top, this.torso);
    mesh(new THREE.BoxGeometry(0.012, 0.5, 0.012), M.metal, this.torso, 0, 0.27, 0.133); // zip
    mesh(new THREE.TorusGeometry(0.075, 0.022, 8, 20, Math.PI * 1.4).rotateX(Math.PI / 2).rotateY(Math.PI * 0.8), M.top, this.torso, 0, 0.54, 0.005); // collar
    for (const s of [1, -1]) { mesh(new THREE.BoxGeometry(0.09, 0.008, 0.02).rotateZ(-0.35 * s), M.trim, this.torso, 0.09 * s, 0.13, 0.115); } // pocket flaps
    mesh(new THREE.TorusGeometry(0.152, 0.018, 6, 28).rotateX(Math.PI / 2).scale(1.12, 1, 0.69), M.top, this.torso, 0, 0.01, 0); // hem
    // neck and head
    this.torso.add(this.neck); this.neck.position.y = 0.56;
    mesh(lathe([[0.058, -0.04], [0.054, 0.04], [0.05, 0.1]], 1, 0.95, 14), M.skin, this.neck);
    this.neck.add(this.head); this.head.position.y = 0.17;
    mesh(headGeo(), M.skin, this.head);
    mesh(hairGeo(), M.hair, this.head);
    for (const s of [1, -1]) {
      mesh(ball(0.026, 0.45, 1, 0.75, 10, 8), M.skin, this.head, 0.108 * s, 0.0, -0.005); // ears
      mesh(ball(0.0125, 1.15, 0.7, 0.5, 12, 10), M.white, this.head, 0.035 * s, 0.022, 0.097);
      mesh(ball(0.0072, 1, 1, 0.5, 10, 8), M.iris, this.head, 0.035 * s, 0.022, 0.1025);
      mesh(new THREE.BoxGeometry(0.036, 0.008, 0.01).rotateZ(0.1 * s), M.hair, this.head, 0.04 * s, 0.047, 0.104); // brows
    }
    mesh(noseGeo(), M.skin, this.head, 0, -0.008, 0.108);
    mesh(new THREE.CapsuleGeometry(0.007, 0.03, 3, 8).rotateZ(Math.PI / 2).scale(1, 1, 0.6), M.lip, this.head, 0, -0.052, 0.098);
    // arms, hands
    for (const [arm, fore, s] of [[this.armL, this.foreL, 1], [this.armR, this.foreR, -1]] as const) {
      this.torso.add(arm); arm.position.set(0.22 * s, 0.46, 0);
      mesh(ball(0.06, 1, 0.9, 0.95), M.top, arm, -0.012 * s, -0.02, 0); // shoulder
      mesh(lathe([[0.001, -0.3], [0.048, -0.3], [0.052, -0.24], [0.057, -0.12], [0.058, -0.03], [0.001, -0.01]], 1, 1, 16), M.top, arm);
      arm.add(fore); fore.position.y = -0.29;
      mesh(lathe([[0.001, -0.25], [0.032, -0.25], [0.038, -0.19], [0.047, -0.08], [0.046, -0.01], [0.001, 0.0]], 1.05, 0.9, 16), M.skin, fore);
      mesh(new THREE.TorusGeometry(0.047, 0.012, 6, 16).rotateX(Math.PI / 2), M.top, fore, 0, -0.17, 0); // cuff
      if (s > 0) mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.022, 14), M.trim, fore, 0, -0.215, 0); // watch
      buildHand(fore, M.skin, s, mesh);
    }
    this.foreR.add(this.handR); this.handR.position.set(0, -0.28, 0.02);
    // legs, jeans, sneakers
    for (const [leg, shin, s] of [[this.legL, this.shinL, 1], [this.legR, this.shinR, -1]] as const) {
      this.hips.add(leg); leg.position.set(0.1 * s, -0.06, 0);
      mesh(lathe([[0.001, -0.43], [0.06, -0.43], [0.066, -0.34], [0.08, -0.18], [0.09, -0.04], [0.085, 0.02], [0.001, 0.03]], 1, 1, 18), M.legs, leg);
      mesh(new THREE.BoxGeometry(0.004, 0.4, 0.004), M.trim, leg, 0.088 * s, -0.2, 0); // seam
      leg.add(shin); shin.position.y = -0.42;
      mesh(lathe([[0.001, -0.4], [0.058, -0.4], [0.054, -0.3], [0.06, -0.15], [0.064, -0.04], [0.062, 0.02], [0.001, 0.03]], 1, 1.05, 18), M.legs, shin);
      mesh(new THREE.TorusGeometry(0.057, 0.01, 6, 16).rotateX(Math.PI / 2), M.legs, shin, 0, -0.39, 0); // hem
      const shoe = new THREE.Group(); shoe.position.set(0, -0.43, 0.035); shin.add(shoe);
      mesh(new THREE.CapsuleGeometry(0.052, 0.16, 4, 14).rotateX(Math.PI / 2).scale(1, 0.42, 1), M.sole, shoe, 0, -0.012, 0.005);
      mesh(new THREE.CapsuleGeometry(0.047, 0.13, 4, 14).rotateX(Math.PI / 2).scale(1, 0.75, 1), M.shoes, shoe, 0, 0.02, -0.005);
      for (let i = 0; i < 4; i++) mesh(new THREE.BoxGeometry(0.05, 0.005, 0.008), M.lace, shoe, 0, 0.054 - i * 0.004, 0.06 - i * 0.022);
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
