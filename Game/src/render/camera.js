// Боковая камера с малой перспективой: следование, рамки комнат, «взгляд» на открытый маршрут.
import * as THREE from '../../vendor/three/three.module.js';

const FOV = 28;
const PITCH = THREE.MathUtils.degToRad(7.5);
const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
const ease = (t) => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

export class CameraRig {
  constructor(level) {
    this.level = level;
    this.camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 1, 220);
    this.x = level.spawn.x;
    this.y = level.spawn.y + 3;
    this.look = 1.5;
    this.anchor = level.spawn.y;
    this.shakeT = 0;
    this.shakeAmp = 0;
    this.time = 0;
    this.setViewport(1280, 720);
  }

  setViewport(width, height) {
    const aspect = width / Math.max(1, height);
    let visibleH;
    if (aspect >= 1.25) visibleH = height < 520 ? 11.2 : 12.8;
    else if (aspect >= 0.85) visibleH = 14;
    else visibleH = Math.min(23, 12.5 / aspect);
    this.halfH = visibleH / 2;
    this.halfW = this.halfH * aspect;
    this.dist = visibleH / (2 * Math.tan(THREE.MathUtils.degToRad(FOV) / 2));
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  zoneFor(x, y) {
    return this.level.cameraZones.find((z) => x >= z.x0 && x < z.x1 && y >= z.y0 && y < z.y1) ?? this.level.cameraZones[0];
  }

  shake(amount) {
    this.shakeAmp = Math.min(0.16, Math.max(this.shakeAmp, amount));
    this.shakeT = 0.28;
  }

  goal(world, px, py, dt) {
    const p = world.player;
    const wantLook = p.facing * (Math.abs(p.vx) > 1 ? 2.2 : 1.3) * Math.min(1, this.halfW / 9);
    this.look += (wantLook - this.look) * (1 - Math.exp(-2.4 * dt));
    // Высота держится за последнюю опору — прыжки не «качают» кадр.
    if (p.grounded) this.anchor += (py - this.anchor) * (1 - Math.exp(-5 * dt));
    if (py > this.anchor + 3) this.anchor = py - 3;
    if (py < this.anchor - 0.6) this.anchor = py + 0.6;
    let x = px + this.look;
    let y = this.anchor + this.halfH * 0.24 + 0.9;

    const zone = this.zoneFor(px, py);
    x = clamp(x, zone.left + this.halfW, zone.right - this.halfW);
    y = clamp(y, zone.bottom + this.halfH, zone.top - this.halfH);
    // ILO всегда в кадре с запасом, даже на узких экранах.
    const mx = Math.max(1.5, this.halfW - 3.2);
    x = clamp(x, px - mx, px + mx);
    y = clamp(y, py + 2.6 - this.halfH, py + this.halfH - 1.4);
    return { x, y };
  }

  snap(world) {
    const p = world.player;
    this.look = p.facing * 1.3;
    this.anchor = p.y;
    const g = this.goal(world, p.x, p.y, 1);
    this.x = g.x;
    this.y = g.y;
  }

  update(world, px, py, dt, reducedMotion) {
    this.time += dt;
    let target;
    let rateX = 6;
    let rateY = 5.5;
    if (world.state === 'title') {
      target = { x: clamp(px + 3.2, 6 + this.halfW, 40), y: 12 + this.halfH * 0.45 };
      if (!reducedMotion) target.x += Math.sin(this.time * 0.14) * 1.2;
      rateX = rateY = 2;
    } else if (world.state === 'liftSequence' || world.state === 'complete') {
      const lift = this.level.lift;
      const up = ease((world.lift.y - lift.y) / (lift.topY - lift.y));
      const out = world.state === 'complete' ? 1 : ease((world.stateTime - 7) / 2.6);
      target = {
        x: lift.x + lift.w / 2 + out * Math.min(4.5, this.halfW * 0.45),
        y: world.lift.y + 2.2 + up * 0.8 + out * 0.6,
      };
      rateX = 3;
      rateY = 8;
    } else if (world.state === 'paused') {
      target = { x: this.x, y: this.y };
    } else {
      target = this.goal(world, px, py, dt);
      if (world.state === 'relayActivation' && world.focus && !reducedMotion) {
        const t = world.stateTime;
        const k = t < 1.9 ? ease((t - 0.3) / 0.8) : 1 - ease((t - 1.9) / 0.65);
        const [fx, fy] = world.focus;
        target = { x: target.x + (fx - target.x) * k, y: target.y + (fy - target.y) * k };
        rateX = rateY = 9;
      }
      if (world.player.vy < -14) rateY = 11;
    }
    this.x += (target.x - this.x) * (1 - Math.exp(-rateX * dt));
    this.y += (target.y - this.y) * (1 - Math.exp(-rateY * dt));

    let ox = 0;
    let oy = 0;
    if (this.shakeT > 0 && !reducedMotion) {
      this.shakeT -= dt;
      const a = this.shakeAmp * Math.max(0, this.shakeT / 0.28);
      ox = Math.sin(this.time * 71) * a;
      oy = Math.cos(this.time * 93) * a;
    } else {
      this.shakeAmp = 0;
    }
    this.camera.position.set(this.x + ox, this.y + oy + Math.tan(PITCH) * this.dist, this.dist);
    this.camera.lookAt(this.x + ox, this.y + oy, 0);
  }
}
