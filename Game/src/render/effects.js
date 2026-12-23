// Эффекты с ограниченным временем жизни и числом: частицы, кольцо импульса, след рывка, щит, пыль, рамка цели.
import * as THREE from '../../vendor/three/three.module.js';
import { PAL } from './palette.js';
import { rayDistance, dynamicSolids } from '../sim/physics.js';
import { TUNING as T } from '../config.js';

const MAX_PARTICLES = 260;
const RING_SEGMENTS = 128;
const matrix = new THREE.Matrix4();
const color = new THREE.Color();
const quat = new THREE.Quaternion();
const scale = new THREE.Vector3();
const position = new THREE.Vector3();

class Particles {
  constructor(scene) {
    this.items = [];
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), MAX_PARTICLES);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, color.set(0xffffff));
    scene.add(this.mesh);
  }

  spawn(x, y, z, vx, vy, vz, life, size, hex, gravity = 0) {
    if (this.items.length >= MAX_PARTICLES) this.items.shift();
    this.items.push({ x, y, z, vx, vy, vz, life, max: life, size, hex, gravity, spin: (x * 13 + y * 7) % 6 });
  }

  update(dt) {
    const keep = [];
    for (const p of this.items) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      keep.push(p);
    }
    this.items = keep;
    this.mesh.count = keep.length;
    keep.forEach((p, i) => {
      const s = p.size * Math.min(1, (p.life / p.max) * 2);
      quat.setFromAxisAngle(position.set(0.3, 0.5, 0.8).normalize(), p.spin + p.life * 6);
      matrix.compose(position.set(p.x, p.y, p.z), quat, scale.set(s, s, s));
      this.mesh.setMatrixAt(i, matrix);
      this.mesh.setColorAt(i, color.setHex(p.hex));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear() {
    this.items = [];
    this.mesh.count = 0;
  }
}

class PulseRing {
  constructor(scene) {
    const geometry = (n) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 18), 3));
      return g;
    };
    const material = (hex) => new THREE.MeshBasicMaterial({
      color: hex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    });
    this.ring = new THREE.Mesh(geometry(RING_SEGMENTS), material(PAL.core));
    this.inner = new THREE.Mesh(geometry(RING_SEGMENTS), material(0x4fb8c8));
    this.marks = new THREE.Mesh(geometry(RING_SEGMENTS), material(PAL.amber));
    for (const m of [this.ring, this.inner, this.marks]) {
      m.frustumCulled = false;
      m.renderOrder = 6;
      m.visible = false;
      scene.add(m);
    }
    this.t = 9;
  }

  start(world, x, y) {
    const solids = dynamicSolids(world);
    this.x = x;
    this.y = y;
    this.t = 0;
    this.distances = Array.from({ length: RING_SEGMENTS }, (_, i) =>
      rayDistance(world, x, y, (i / RING_SEGMENTS) * Math.PI * 2, T.pulseRadius, solids));
  }

  quad(array, offset, x, y, a0, a1, r0, r1) {
    const points = [
      [a0, r0], [a1, r0], [a1, r1],
      [a0, r0], [a1, r1], [a0, r1],
    ];
    points.forEach(([a, r], i) => {
      array[offset + i * 3] = x + Math.cos(a) * r;
      array[offset + i * 3 + 1] = y + Math.sin(a) * r;
      array[offset + i * 3 + 2] = 0.66;
    });
  }

  update(dt) {
    this.t += dt;
    const duration = 0.75;
    const active = this.t < duration;
    this.ring.visible = this.inner.visible = this.marks.visible = active;
    if (!active) return;
    const radius = Math.min(T.pulseRadius, (T.pulseRadius * this.t) / T.pulseExpand);
    const fade = 1 - Math.max(0, this.t - T.pulseExpand) / (duration - T.pulseExpand);
    const ring = this.ring.geometry.attributes.position;
    const inner = this.inner.geometry.attributes.position;
    const marks = this.marks.geometry.attributes.position;
    const step = (Math.PI * 2) / RING_SEGMENTS;
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const a0 = i * step;
      const a1 = a0 + step * 1.02;
      const d = this.distances[i];
      // За преградой кольца нет: визуал не обещает попадание, которого не было.
      const open = radius <= d;
      this.quad(ring.array, i * 18, this.x, this.y, a0, a1, open ? radius - 0.09 : 0, open ? radius + 0.05 : 0);
      this.quad(inner.array, i * 18, this.x, this.y, a0, a1, open ? Math.max(0, radius - 0.42) : 0, open ? Math.max(0, radius - 0.36) : 0);
      const blocked = !open && d < T.pulseRadius - 0.05;
      this.quad(marks.array, i * 18, this.x, this.y, a0, a1, blocked ? d - 0.13 : 0, blocked ? d : 0);
    }
    ring.needsUpdate = inner.needsUpdate = marks.needsUpdate = true;
    this.ring.material.opacity = 0.85 * fade;
    this.inner.material.opacity = 0.4 * fade;
    this.marks.material.opacity = 0.75 * fade;
  }

  clear() {
    this.t = 9;
    this.ring.visible = this.inner.visible = this.marks.visible = false;
  }
}

export class Effects {
  constructor(scene) {
    this.particles = new Particles(scene);
    this.ring = new PulseRing(scene);

    this.trail = Array.from({ length: 12 }, () => {
      const mat = new THREE.MeshBasicMaterial({ color: PAL.core, transparent: true, opacity: 0, depthWrite: false });
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.2), mat);
      body.position.y = 0.66;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.2), mat);
      head.position.y = 1.22;
      g.add(body, head);
      g.visible = false;
      scene.add(g);
      return { g, mat, life: 0 };
    });
    this.trailIndex = 0;
    this.trailClock = 0;

    this.shieldGroup = new THREE.Group();
    this.shieldMat = new THREE.MeshBasicMaterial({ color: PAL.teal, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    this.shieldFacets = [];
    const hex = new THREE.CircleGeometry(0.23, 6);
    for (let i = 0; i < 16; i++) {
      const facet = new THREE.Mesh(hex, this.shieldMat);
      const a = (i / 16) * Math.PI * 2;
      const r = i % 2 ? 0.95 : 0.72;
      facet.userData = { a, r, spin: (i % 5) - 2 };
      this.shieldGroup.add(facet);
      this.shieldFacets.push(facet);
    }
    this.shieldGroup.visible = false;
    this.shieldT = 9;
    scene.add(this.shieldGroup);

    // Пылинки вокруг камеры.
    const count = 110;
    const dust = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      dust[i * 3] = ((i * 7.31) % 26) - 13;
      dust[i * 3 + 1] = ((i * 3.77) % 15) - 7.5;
      dust[i * 3 + 2] = -1.6 + ((i * 1.93) % 2.6);
    }
    this.dustBase = dust.slice();
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
    this.dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xd8e4ea, size: 0.05, transparent: true, opacity: 0.35, depthWrite: false }));
    this.dust.frustumCulled = false;
    scene.add(this.dust);

    // Рамка вокруг текущей цели взаимодействия.
    this.brackets = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xfff1cf, depthTest: false, transparent: true });
    this.corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => {
      const corner = new THREE.Group();
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.02), mat);
      h.position.x = -sx * 0.09;
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.02), mat);
      v.position.y = -sy * 0.09;
      h.renderOrder = v.renderOrder = 7;
      corner.add(h, v);
      corner.userData = { sx, sy };
      this.brackets.add(corner);
      return corner;
    });
    this.brackets.visible = false;
    scene.add(this.brackets);
  }

  burst(x, y, { count = 12, colors = [0xffffff], speed = 3, life = 0.5, size = 0.12, gravity = 9, z = 0.3, up = 0 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (i % 3) * 0.4;
      const s = speed * (0.45 + ((i * 37) % 10) / 14);
      this.particles.spawn(
        x, y, z + ((i % 5) - 2) * 0.07,
        Math.cos(a) * s, Math.sin(a) * s + up, ((i % 7) - 3) * 0.25,
        life * (0.7 + ((i * 13) % 6) / 10), size * (0.7 + (i % 4) * 0.2), colors[i % colors.length], gravity,
      );
    }
  }

  pulse(world, x, y) {
    this.ring.start(world, x, y);
  }

  shield(x, y) {
    this.shieldT = 0;
    this.shieldGroup.position.set(x, y + 0.8, 0.7);
  }

  setTarget(target) {
    this.target = target;
  }

  update(dt, time, world, rig, reducedMotion) {
    const p = world.player;
    this.particles.update(dt);
    this.ring.update(dt);

    this.trailClock += dt;
    if (p.dashT > 0 && this.trailClock > 0.022) {
      this.trailClock = 0;
      const ghost = this.trail[this.trailIndex++ % this.trail.length];
      ghost.life = 0.2;
      ghost.g.position.set(p.x, p.y, -0.05);
      ghost.g.visible = true;
    }
    for (const ghost of this.trail) {
      if (!ghost.g.visible) continue;
      ghost.life -= dt;
      ghost.mat.opacity = Math.max(0, ghost.life / 0.2) * 0.34;
      if (ghost.life <= 0) ghost.g.visible = false;
    }

    this.shieldT += dt;
    const k = this.shieldT / 0.5;
    this.shieldGroup.visible = k < 1;
    if (k < 1) {
      this.shieldGroup.position.set(p.x, p.y + 0.8, 0.7);
      this.shieldMat.opacity = 0.75 * (1 - k);
      for (const facet of this.shieldFacets) {
        const { a, r, spin } = facet.userData;
        const rr = r + Math.max(0, k - 0.3) * 2.2;
        facet.position.set(Math.cos(a) * rr, Math.sin(a) * rr, 0);
        facet.rotation.z = a + Math.max(0, k - 0.3) * spin * 3;
        facet.scale.setScalar(1 - Math.max(0, k - 0.3) * 0.8);
      }
    }

    // Аварийное оглушение: искры.
    for (const def of world.level.enemies) {
      const e = world.enemies[def.id];
      if (e.state === 'stunned' && Math.abs(e.x - rig.x) < 16 && (time * 20 + e.x) % 3 < dt * 20) {
        this.particles.spawn(e.x + Math.sin(time * 37) * 0.4, e.y + 0.5 - (e.sag ?? 0), 0.4, Math.sin(time * 53), 1.5, 0, 0.3, 0.07, PAL.core, 8);
      }
    }

    const pos = this.dust.geometry.attributes.position;
    if (!reducedMotion) {
      for (let i = 0; i < pos.count; i++) {
        const bx = this.dustBase[i * 3];
        const by = this.dustBase[i * 3 + 1];
        pos.array[i * 3] = ((((bx + time * 0.18 + Math.sin(time * 0.4 + i) * 0.3 - rig.x) % 26) + 39) % 26) - 13 + rig.x;
        pos.array[i * 3 + 1] = ((((by - time * 0.12 - rig.y) % 15) + 22.5) % 15) - 7.5 + rig.y;
      }
      pos.needsUpdate = true;
    }
    this.dust.visible = !reducedMotion;

    const t = this.target;
    this.brackets.visible = !!t && world.state === 'play';
    if (this.brackets.visible) {
      const size = {
        pickup: [0.95, 0.95, 0.36], place: [0.85, 0.85, 0.36], insert: [1.25, 1.1, 0.45],
        remove: [1.25, 1.1, 0.45], switch: [0.85, 1.35, 0.65], cache: [0.95, 0.85, 0.34],
        archive: [1.0, 1.1, 0.95], console: [0.85, 1.35, 0.65],
      }[t.type] ?? [1, 1, 0.5];
      const grow = 1 + Math.sin(time * 6) * 0.04;
      this.brackets.position.set(t.x, t.y + size[2], 0.72);
      for (const corner of this.corners) {
        const { sx, sy } = corner.userData;
        corner.position.set((sx * size[0] * grow) / 2, (sy * size[1] * grow) / 2, 0);
      }
      this.brackets.children.forEach((c) => c.children.forEach((m) => m.material.color.setHex(t.blocked ? PAL.hazard : 0xfff1cf)));
    }
  }

  clear() {
    this.particles.clear();
    this.ring.clear();
    for (const ghost of this.trail) {
      ghost.life = 0;
      ghost.g.visible = false;
    }
    this.shieldT = 9;
    this.shieldGroup.visible = false;
    this.brackets.visible = false;
  }
}
