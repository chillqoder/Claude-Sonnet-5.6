// Рельеф: инстансированные блоки по чанкам, светлые кромки опор, «цепкие» направляющие и швы.
// Только отображает данные уровня — коллизии считает симуляция.
import * as THREE from '../../vendor/three/three.module.js';
import { MAT } from '../sim/grid.js';
import { PAL } from './palette.js';
import { seeded, valueNoise } from './textures.js';

const CHUNK = 24;
const matrix = new THREE.Matrix4();
const color = new THREE.Color();

function airDistance(grid) {
  const dist = new Uint8Array(grid.w * grid.h).fill(9);
  const queue = [];
  for (let i = 0; i < dist.length; i++) {
    if (grid.mat[i] === MAT.AIR || grid.seam[i] >= 0) {
      dist[i] = 0;
      queue.push(i);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    const x = i % grid.w;
    const y = Math.floor(i / grid.w);
    if (dist[i] >= 3) continue;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!grid.inside(x + dx, y + dy)) continue;
        const j = grid.index(x + dx, y + dy);
        if (dist[j] > dist[i] + 1) {
          dist[j] = dist[i] + 1;
          queue.push(j);
        }
      }
    }
  }
  return dist;
}

class InstanceBatch {
  constructor() {
    this.map = new Map();
  }

  add(key, geometry, material, x, y, z, sx, sy, sz, tint) {
    const id = `${key}:${Math.floor(x / CHUNK)}`;
    let entry = this.map.get(id);
    if (!entry) {
      entry = { geometry, material, items: [] };
      this.map.set(id, entry);
    }
    entry.items.push([x, y, z, sx, sy, sz, tint]);
  }

  build(group) {
    for (const { geometry, material, items } of this.map.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, items.length);
      items.forEach(([x, y, z, sx, sy, sz, tint], i) => {
        matrix.makeScale(sx, sy, sz);
        matrix.setPosition(x, y, z);
        mesh.setMatrixAt(i, matrix);
        color.setScalar(tint);
        mesh.setColorAt(i, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
}

export function buildTerrain(level, textures) {
  const grid = level.grid;
  const group = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const lambert = (opts) => new THREE.MeshLambertMaterial(opts);
  const materials = {
    [MAT.ROCK]: lambert({ map: textures.rock }),
    [MAT.BRICK]: lambert({ map: textures.brick }),
    [MAT.METAL]: lambert({ map: textures.metal }),
    [MAT.CRYSTAL]: lambert({ map: textures.crystal }),
    [MAT.RUST]: lambert({ map: textures.rust }),
    [MAT.SLAB]: lambert({ map: textures.slab }),
  };
  const trim = lambert({ color: PAL.edge });
  const gripBack = lambert({ color: PAL.gripBack });
  const gripBar = lambert({ color: PAL.grip, emissive: 0x3a2a12 });

  const rnd = seeded(5);
  const patches = valueNoise(11);
  const dist = airDistance(grid);
  const batch = new InstanceBatch();
  const isAir = (x, y) => grid.inside(x, y) && (grid.mat[grid.index(x, y)] === MAT.AIR || grid.seam[grid.index(x, y)] >= 0);

  for (let y = 0; y < grid.h; y++) {
    for (let x = 0; x < grid.w; x++) {
      const i = grid.index(x, y);
      const m = grid.mat[i];
      if (m === MAT.AIR || grid.seam[i] >= 0) continue;
      const depth = dist[i];
      // Рудничные регионы: литейная и шахта используют металл/ржавчину вместо камня в глубине.
      let mat = m;
      if (m === MAT.ROCK && x >= 136 && patches(x / 3.2, y / 2.4) > 0.64) mat = MAT.RUST;
      const tint = (depth <= 1 ? 1 : depth === 2 ? 0.62 : 0.4) * (0.95 + rnd() * 0.1);
      const z = depth >= 2 && rnd() < 0.4 ? -0.16 : 0;
      batch.add(`m${mat}`, box, materials[mat] ?? materials[MAT.ROCK], x + 0.5, y + 0.5, z, 1, 1, 1, tint);

      // Светлая кромка на любой опоре — край платформы читается в темноте.
      if (isAir(x, y + 1)) {
        batch.add('trim', box, trim, x + 0.5, y + 0.935, 0, 1.0, 0.13, 1.08, 0.92 + rnd() * 0.12);
        if (isAir(x - 1, y)) batch.add('trim', box, trim, x + 0.04, y + 0.76, 0.01, 0.08, 0.34, 1.06, 0.8);
        if (isAir(x + 1, y)) batch.add('trim', box, trim, x + 0.96, y + 0.76, 0.01, 0.08, 0.34, 1.06, 0.8);
      }

      if (grid.grip[i]) {
        for (const side of [-1, 1]) {
          if (!isAir(x + side, y)) continue;
          const face = side < 0 ? x : x + 1;
          batch.add('gripBack', box, gripBack, face - side * 0.17, y + 0.5, 0.52, 0.34, 1.0, 0.04, 1);
          for (let k = 0; k < 4; k++) {
            batch.add('gripBar', box, gripBar, face - side * 0.14, y + 0.125 + k * 0.25, 0.555, 0.34, 0.085, 0.07, 1);
            batch.add('gripBar', box, gripBar, face - side * 0.012, y + 0.125 + k * 0.25, 0.0, 0.05, 0.085, 1.0, 0.85);
          }
        }
      }
    }
  }
  batch.build(group);

  // Швы: отдельные меши, чтобы исчезать после разрушения, и подсветка по импульсу.
  const seams = new Map();
  for (const seam of level.seams) {
    const holder = new THREE.Group();
    const amber = seam.kind === 'amber';
    const material = amber
      ? lambert({ map: textures.amber, emissive: 0x4a2a08 })
      : lambert({ map: textures.hidden });
    const crack = new THREE.MeshBasicMaterial({ color: 0xffe0a0 });
    for (let y = seam.y0; y < seam.y1; y++) {
      for (let x = seam.x0; x < seam.x1; x++) {
        const cube = new THREE.Mesh(box, material);
        cube.position.set(x + 0.5, y + 0.5, 0);
        holder.add(cube);
        if (amber) {
          for (const [cx, cy, w, h] of [[0.34, 0.72, 0.06, 0.34], [0.5, 0.48, 0.28, 0.06], [0.64, 0.24, 0.06, 0.34]]) {
            const line = new THREE.Mesh(box, crack);
            line.scale.set(w, h, 0.03);
            line.position.set(x + cx, y + cy, 0.51);
            holder.add(line);
          }
        }
      }
    }
    const w = seam.x1 - seam.x0;
    const h = seam.y1 - seam.y0;
    const outline = new THREE.Group();
    const glow = new THREE.MeshBasicMaterial({ color: PAL.amber, transparent: true, opacity: 0.9, depthTest: false });
    const add = (px, py, sx, sy) => {
      const bar = new THREE.Mesh(box, glow);
      bar.scale.set(sx, sy, 0.02);
      bar.position.set(px, py, 0.62);
      bar.renderOrder = 5;
      outline.add(bar);
    };
    add(seam.x0 + w / 2, seam.y1, w + 0.1, 0.07);
    add(seam.x0 + w / 2, seam.y0, w + 0.1, 0.07);
    add(seam.x0, seam.y0 + h / 2, 0.07, h);
    add(seam.x1, seam.y0 + h / 2, 0.07, h);
    // Узор трещины, видимый только пока действует подсветка.
    let cx = seam.x0 + w / 2;
    for (let k = 0; k < h * 4; k++) {
      cx += ((k * 37) % 3 - 1) * 0.12;
      add(cx, seam.y0 + k * 0.25 + 0.12, 0.08, 0.27);
      if (k % 3 === 1) add(cx + 0.18, seam.y0 + k * 0.25 + 0.12, 0.28, 0.06);
    }
    outline.visible = false;
    group.add(holder, outline);
    seams.set(seam.id, { holder, outline, glow });
  }

  return { group, seams };
}
