// The camera behind the hawk. It lags a little, so you see the hawk turn before the world does.
import * as T from 'three';
import { FLIP, type Hawk } from './hawk.js';
import { groundBelow } from './isles.js';
import { type Vec3, basisFromDir, damp, dirFromAngles, lerp, lerp3, madd, norm } from './math.js';

export class Chase {
  readonly cam = new T.PerspectiveCamera(66, 1, 0.8, 7000);
  private dir: Vec3 = [0, 0, -1]; private p: Vec3 = [0, 0, 0]; private up: Vec3 = [0, 1, 0]; private lift: Vec3 = [0, 0, 0]; private back = 22; private jolt = 0; private fresh = true;
  shake(k: number) { this.jolt = Math.min(1.4, this.jolt + k); }
  snap() { this.fresh = true; }
  tick(h: Hawk, lookBack: boolean, dt: number, t: number) {
    const k = this.fresh ? 1 : damp(7.5, dt);
    // through a flip it holds steady and drops back, so you watch the hawk go over
    const ahead = dirFromAngles(h.heading, h.pitch), s = h.flip > 0 ? 1 - h.flip / FLIP : 0, rise = Math.sin(s * Math.PI);
    this.dir = norm(lerp3(this.dir, ahead, k)); this.fresh = false;
    this.lift = lerp3(this.lift, madd([0, 0, 0], basisFromDir(ahead, 0).up, -13 * rise * rise), damp(12, dt));
    this.back = lerp(this.back, (h.boosting ? 27 : 19.5 + h.speed * 0.022) + rise * 14, damp(3, dt));
    const d = this.dir, see: Vec3 = lookBack ? [-d[0], -d[1], -d[2]] : d, up = basisFromDir(see, 0).up, at = madd(h.p, this.lift, 1);
    this.p = madd(madd(at, see, -this.back), up, 6.4);
    const g = groundBelow(this.p[0], this.p[1], this.p[2]) + 3; if (this.p[1] < g && this.p[1] > g - 40) this.p[1] = g;
    this.up = norm(lerp3(this.up, norm(madd([0, 1, 0], h.basis.right, -h.turn * 0.2 * (lookBack ? 0 : 1))), damp(5, dt)));
    this.jolt = Math.max(0, this.jolt - dt * 2.4); const j = this.jolt * this.jolt * 1.6, c = this.cam;
    c.position.set(this.p[0] + Math.sin(t * 71) * j, this.p[1] + Math.sin(t * 83 + 1) * j, this.p[2] + Math.sin(t * 67 + 2) * j); c.up.set(...this.up);
    c.lookAt(...madd(madd(at, see, 60), up, 5.2));
    const fov = 64 + (h.boosting ? 17 : 0) + h.speed * 0.03; c.fov = lerp(c.fov, fov, damp(3.5, dt)); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  /** The slow flight round the world tree behind the title. */
  title(t: number, dt: number) {
    const a = t * 0.045 + 2.2, c = this.cam, r = 560 + Math.sin(t * 0.07) * 60; c.position.set(Math.sin(a) * r, 400 + Math.sin(t * 0.11) * 60, -Math.cos(a) * r); c.up.set(0, 1, 0);
    // look past the tree, so it stands right of the lettering
    const s = 170; c.lookAt(Math.cos(a) * s, 400, Math.sin(a) * s); c.fov = lerp(c.fov, 58, damp(4, dt)); c.updateProjectionMatrix(); c.updateMatrixWorld(); this.fresh = true;
  }
}
