// On-foot player: Rapier kinematic character controller (steps, slopes, sliding along walls)
// driving the procedural avatar.
import * as THREE from 'three';
import { RAPIER, Physics, G, groups } from '../physics/physics';
import { Avatar } from './avatar';
import { damp, angDiff } from '../core/math';

export interface MoveInput { fwd: number; right: number; sprint: boolean; jump: boolean; crouch: boolean; camYaw: number; aiming: boolean }

export class Player {
  avatar = new Avatar();
  body: RAPIER.RigidBody; collider: RAPIER.Collider; cc: RAPIER.KinematicCharacterController;
  vel = new THREE.Vector3(); yaw = 0; grounded = false; health = 100; armor = 0; dead = false;
  pos = new THREE.Vector3(); private prev = new THREE.Vector3(); private cur = new THREE.Vector3();
  crouch = false; inVehicle = false; airTime = 0; punchT = 0;
  /** seconds the parachute has been open (0: closed); chuteReady is set by the game when high enough to open it */
  chute = 0; chuteReady = false;
  readonly R = 0.32; readonly HH = 0.58;

  constructor(public phys: Physics, x: number, y: number, z: number) {
    this.body = phys.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y + this.HH + this.R, z));
    this.collider = phys.world.createCollider(RAPIER.ColliderDesc.capsule(this.HH, this.R).setCollisionGroups(groups(G.PLAYER, G.WORLD | G.VEH | G.PROP)), this.body);
    this.cc = phys.world.createCharacterController(0.03);
    this.cc.enableAutostep(0.45, 0.2, true); this.cc.enableSnapToGround(0.4);
    this.cc.setMaxSlopeClimbAngle((50 * Math.PI) / 180); this.cc.setMinSlopeSlideAngle((40 * Math.PI) / 180);
    this.cc.setApplyImpulsesToDynamicBodies(true); this.cc.setCharacterMass(80);
    this.cur.set(x, y + this.HH + this.R, z); this.prev.copy(this.cur);
  }

  step(h: number, inp: MoveInput) {
    if (this.inVehicle || this.dead) return;
    this.prev.copy(this.cur);
    const speed = inp.crouch ? 1.8 : inp.sprint ? 7.2 : 4.2;
    const fx = Math.sin(inp.camYaw), fz = Math.cos(inp.camYaw);
    let mx = fx * inp.fwd - fz * inp.right, mz = fz * inp.fwd + fx * inp.right;
    const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    if (!this.grounded && inp.jump && !this.chute && this.chuteReady) this.chute = 1e-3;
    if (this.chute > 0) {
      // under the canopy: it flies forward on its own; A and D turn it, W dives faster, S flares to slow the fall
      this.chute += h; this.airTime = 0;
      this.yaw -= inp.right * 1.25 * h;
      const fwd = 8.5 + inp.fwd * 4, sink = inp.fwd < 0 ? 2.8 : 4.8 + inp.fwd * 2.5;
      this.vel.x = damp(this.vel.x, Math.sin(this.yaw) * fwd, 1.6, h); this.vel.z = damp(this.vel.z, Math.cos(this.yaw) * fwd, 1.6, h);
      this.vel.y = damp(this.vel.y, -sink, 2.4, h);
    } else {
    const k = this.grounded ? 12 : 2.5;
    this.vel.x = damp(this.vel.x, mx * speed * (inp.aiming ? 0.6 : 1), k, h);
    this.vel.z = damp(this.vel.z, mz * speed * (inp.aiming ? 0.6 : 1), k, h);
    if (this.grounded && inp.jump) { this.vel.y = 5.6; this.grounded = false; }
    this.vel.y -= 18 * h; if (this.vel.y < -40) this.vel.y = -40;
    }
    const want = { x: this.vel.x * h, y: this.vel.y * h, z: this.vel.z * h };
    this.cc.computeColliderMovement(this.collider, want, undefined, groups(G.PLAYER, G.WORLD | G.VEH | G.PROP));
    const mv = this.cc.computedMovement(); const was = this.grounded;
    this.grounded = this.cc.computedGrounded();
    if (this.grounded && this.chute > 0) this.chute = 0; // landed: the canopy comes down
    if (this.grounded && this.vel.y < 0) { if (!was && this.airTime > 0.9) this.hurt(Math.min(100, (this.airTime - 0.9) * 90)); this.vel.y = -1; this.airTime = 0; } else this.airTime += h;
    if (mv.y > want.y + 1e-4 && this.vel.y > 0 && Math.abs(mv.y) < 1e-3) this.vel.y = 0; // head bump
    const t = this.body.translation();
    this.body.setNextKinematicTranslation({ x: t.x + mv.x, y: t.y + mv.y, z: t.z + mv.z });
    this.cur.set(t.x + mv.x, t.y + mv.y, t.z + mv.z);
    // facing: movement direction, or the camera while aiming
    const target = this.chute > 0 ? this.yaw : inp.aiming ? inp.camYaw : l > 0.1 ? Math.atan2(mx, mz) : this.yaw;
    this.yaw += angDiff(this.yaw, target) * (1 - Math.exp(-(inp.aiming ? 25 : 10) * h));
    this.crouch = inp.crouch;
    if (this.punchT > 0) this.punchT -= h;
  }

  teleport(x: number, y: number, z: number) {
    this.body.setTranslation({ x, y: y + this.HH + this.R + 0.05, z }, true); this.body.setNextKinematicTranslation({ x, y: y + this.HH + this.R + 0.05, z });
    this.cur.set(x, y + this.HH + this.R + 0.05, z); this.prev.copy(this.cur); this.vel.set(0, 0, 0);
  }
  setCollide(on: boolean) { this.collider.setEnabled(on); }

  hurt(n: number) {
    if (this.dead) return 0; let a = Math.min(this.armor, n * 0.7); this.armor -= a; n -= a; this.health = Math.max(0, this.health - n);
    if (this.health <= 0) this.dead = true; return n;
  }

  /** how far the figure is drawn above the physics feet (standing on raised sidewalk paving) */
  lift = 0;
  /** pitch: where the player aims, positive up */
  render(alpha: number, dt: number, aiming: boolean, pitch: number) {
    this.pos.lerpVectors(this.prev, this.cur, alpha);
    this.avatar.root.position.set(this.pos.x, this.pos.y - this.HH - this.R + this.lift, this.pos.z);
    this.avatar.root.rotation.y = this.yaw;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    this.avatar.animate(dt, sp, { grounded: this.grounded || this.airTime < 0.15, aiming, pitch, crouch: this.crouch, punch: this.punchT, vel: this.vel, vy: this.vel.y, hang: this.chute > 0 });
  }
  feet() { return new THREE.Vector3(this.pos.x, this.pos.y - this.HH - this.R, this.pos.z); }
  eye() { return new THREE.Vector3(this.pos.x, this.pos.y + 0.6 - (this.crouch ? 0.3 : 0), this.pos.z); }
}
