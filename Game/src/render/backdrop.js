// Задний план: задняя стена с проёмами и слои декораций трёх регионов, вода, свет шахты, поверхность.
// Всё здесь за игровой плоскостью, темнее и без светлых кромок — не выглядит опорой.
import * as THREE from '../../vendor/three/three.module.js';
import { MAT } from '../sim/grid.js';
import { PAL } from './palette.js';
import { seeded, gradientTexture, valueNoise } from './textures.js';
import { boxesGeometry } from './voxel.js';

const CHUNK = 28;
const matrix = new THREE.Matrix4();
const color = new THREE.Color();


function buildBackWall(level, textures) {
  const grid = level.grid;
  const group = new THREE.Group();
  const noise = valueNoise(7);
  const rnd = seeded(19);
  const geo = new THREE.BoxGeometry(1, 1, 0.3);
  const materials = {
    brick: new THREE.MeshLambertMaterial({ map: textures.backBrick }),
    rock: new THREE.MeshLambertMaterial({ map: textures.backRock }),
    metal: new THREE.MeshLambertMaterial({ map: textures.backMetal }),
  };
  const buckets = new Map();
  for (let y = 0; y < grid.h; y++) {
    for (let x = 0; x < grid.w; x++) {
      if (y >= 50) continue;
      if (grid.mat[grid.index(x, y)] !== MAT.AIR && grid.seam[grid.index(x, y)] < 0) continue;
      if (x >= 100 && x < 114 && y < 6) continue;
      // Крупные проёмы открывают дальние слои.
      const holes = noise(x / 3.6, y / 2.8);
      if (holes > 0.62) continue;
      const kind = x < 84 ? 'brick' : x < 136 ? 'rock' : 'metal';
      const key = `${kind}:${Math.floor(x / CHUNK)}`;
      if (!buckets.has(key)) buckets.set(key, { kind, items: [] });
      const edge = holes > 0.56;
      buckets.get(key).items.push([x + 0.5, y + 0.5, -2.35 - (edge ? 0.25 : 0), (edge ? 0.55 : 0.72) + rnd() * 0.16]);
    }
  }
  for (const { kind, items } of buckets.values()) {
    const mesh = new THREE.InstancedMesh(geo, materials[kind], items.length);
    items.forEach(([x, y, z, tint], i) => {
      matrix.makeTranslation(x, y, z);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color.setScalar(tint));
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}

export function buildBackdrop(level, textures, lampSprite) {
  const root = new THREE.Group();
  const lambert = new THREE.MeshLambertMaterial({ vertexColors: true });
  const basic = new THREE.MeshBasicMaterial({ vertexColors: true });
  const animated = [];
  const rnd = seeded(42);
  const add = (boxes, material = lambert) => {
    if (!boxes.length) return null;
    const mesh = new THREE.Mesh(boxesGeometry(boxes), material);
    root.add(mesh);
    return mesh;
  };
  const chunked = (boxes, material) => {
    const byChunk = new Map();
    for (const b of boxes) {
      const k = Math.floor(b[0] / CHUNK);
      if (!byChunk.has(k)) byChunk.set(k, []);
      byChunk.get(k).push(b);
    }
    for (const list of byChunk.values()) add(list, material);
  };

  root.add(buildBackWall(level, textures));

  const solid = [];
  const glow = [];

  // Дальний слой: крупные ступенчатые силуэты.
  for (let x = 4; x < 224; x += 5 + Math.floor(rnd() * 4)) {
    const tall = 4 + rnd() * 9;
    const base = x < 84 ? 9 : x < 136 ? 2 : x < 192 ? 7 : 10;
    const hue = x < 84 ? 0x1b242e : x < 136 ? 0x172733 : 0x1f2429;
    solid.push([x, base + tall / 2, -8.5 - rnd() * 3, 2 + rnd() * 3, tall, 1, hue]);
    if (rnd() < 0.6) solid.push([x + 1.5, base + tall + 1, -9.5, 1.4, 2 + rnd() * 3, 1, hue]);
  }

  // --- Мастерская ---------------------------------------------------------
  for (const x of [9.6, 22.5, 33.5, 47.5, 60.4, 69.5, 80.2]) {
    solid.push([x, 16, -1.75, 0.85, 8, 0.7, 0x414b55]);
    solid.push([x, 12.15, -1.7, 1.15, 0.3, 0.85, 0x4a535d]);
    solid.push([x, 19.8, -1.7, 1.2, 0.4, 0.85, 0x4a535d]);
    for (let y = 13.2; y < 19.5; y += 1.4) solid.push([x, y, -1.38, 0.9, 0.05, 0.05, 0x2a323b]);
  }
  const cable = (x0, x1, top, sag, z, hex) => {
    const n = 14;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = x0 + (x1 - x0) * t;
      const y = top - Math.sin(Math.PI * t) * sag;
      const slope = -Math.cos(Math.PI * t) * sag * Math.PI / n;
      solid.push([x, y, z, (x1 - x0) / n + 0.04, 0.06 + Math.abs(slope) * 0.55, 0.06, hex]);
    }
  };
  cable(12, 20, 19.9, 2.1, -1.15, 0x1d2228);
  cable(25, 31, 19.9, 1.3, -1.3, 0x262a30);
  cable(36, 46, 19.9, 2.6, -1.05, 0x1d2228);
  cable(50, 57, 19.9, 1.5, -1.2, 0x2a231e);
  cable(64, 73, 19.9, 1.9, -1.1, 0x1d2228);
  const bench = (x) => {
    solid.push([x, 12.78, -1.45, 2.2, 0.14, 0.8, PAL.wood]);
    for (const dx of [-0.95, 0.95]) solid.push([x + dx, 12.36, -1.45, 0.14, 0.72, 0.6, 0x3b332c]);
    solid.push([x - 0.5, 12.95, -1.4, 0.45, 0.22, 0.4, 0x46515a]);
    solid.push([x + 0.3, 12.92, -1.35, 0.14, 0.14, 0.55, PAL.rust]);
    solid.push([x + 0.75, 13.05, -1.45, 0.18, 0.4, 0.18, PAL.bronze]);
  };
  for (const x of [13.5, 40, 67.5, 78]) bench(x);
  // Инструменты на стене.
  for (const x of [17.5, 29.5, 44, 70.5]) {
    solid.push([x, 15.6, -2.05, 2.3, 1.5, 0.1, 0x2b333c]);
    solid.push([x - 0.7, 15.6, -1.95, 0.13, 1.0, 0.1, 0x6a737c]);
    solid.push([x - 0.7, 16.15, -1.95, 0.42, 0.18, 0.1, 0x6a737c]);
    solid.push([x, 15.45, -1.95, 0.1, 0.9, 0.1, PAL.wood]);
    solid.push([x, 15.95, -1.95, 0.55, 0.22, 0.12, 0x59626b]);
    solid.push([x + 0.7, 15.7, -1.95, 0.5, 0.5, 0.1, PAL.rust]);
  }

  // --- Кристальный резервуар ---------------------------------------------
  const crystal = (x, y, z, h, w, lean) => {
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const k = 1 - i / (steps + 0.6);
      solid.push([x + lean * i, y + (h / steps) * (i + 0.5), z, w * k, h / steps + 0.02, w * k, i % 2 ? 0x41767f : 0x4b868d]);
    }
    glow.push([x + lean * steps, y + h + 0.06, z + 0.02, w * 0.18, 0.2, w * 0.18, PAL.crystalCore]);
    glow.push([x + lean * 1.5, y + h * 0.45, z + w * 0.42, 0.05, h * 0.5, 0.02, 0x8fd9de]);
  };
  const cluster = (x, y, z, scale) => {
    crystal(x, y, z, 3.2 * scale, 0.75 * scale, 0.02);
    crystal(x - 0.8 * scale, y, z + 0.2, 1.9 * scale, 0.55 * scale, -0.12 * scale);
    crystal(x + 0.75 * scale, y, z + 0.15, 1.4 * scale, 0.45 * scale, 0.16 * scale);
  };
  for (const [x, y, z, s] of [
    [87.5, 8, -1.7, 0.8], [98, 6, -2.0, 1.15], [108, 3, -3.2, 2.1], [118, 6, -1.8, 0.9],
    [131, 12, -1.6, 0.85], [94, 17, -3.6, 1.3], [112, 21, -1.7, 0.6], [124, 12, -3.8, 1.8],
    [103, 6, -4.6, 2.4],
  ]) cluster(x, y, z, s);
  // Свисающие кристаллы с потолка.
  for (let x = 87; x < 133; x += 4.3) {
    const h = 1 + rnd() * 2.4;
    solid.push([x, 28 - h / 2, -1.9, 0.36, h, 0.36, 0x3d6b74]);
    glow.push([x, 28 - h - 0.05, -1.9, 0.12, 0.14, 0.12, PAL.crystalCore]);
  }
  // Светящиеся минеральные жилы.
  for (let i = 0; i < 22; i++) {
    let x = 86 + rnd() * 46;
    let y = 8 + rnd() * 17;
    for (let s = 0; s < 6; s++) {
      glow.push([x, y, -2.18, 0.45, 0.05, 0.02, 0x2f6f76]);
      x += 0.34;
      y += (rnd() - 0.45) * 0.55;
      glow.push([x - 0.14, y - 0.1, -2.18, 0.05, 0.26, 0.02, 0x2f6f76]);
    }
  }
  // Дальний аварийный мост и подвешенные полки.
  for (let x = 99; x < 122; x += 1.1) solid.push([x, 13.4 + Math.sin(x * 0.7) * 0.08, -4.6, 0.95, 0.16, 1, 0x2f2c28]);
  for (let x = 99; x < 123; x += 3.3) {
    solid.push([x, 14.2, -4.6, 0.12, 1.5, 0.12, 0x2b3036]);
    solid.push([x, 9, -4.9, 0.2, 9, 0.2, 0x1f262d]);
  }
  for (let x = 99; x < 121; x += 1.1) solid.push([x, 14.9, -4.6, 1.15, 0.07, 0.07, 0x2b3036]);
  for (const [x, y, w] of [[91, 20, 4], [116, 19, 5], [128, 22, 3.5]]) {
    solid.push([x, y, -3.1, w, 0.55, 1, 0x2e3a45]);
    for (const dx of [-w / 2 + 0.2, w / 2 - 0.2]) solid.push([x + dx, (y + 28) / 2, -3.3, 0.07, 28 - y, 0.07, 0x20272e]);
  }

  // --- Литейная -----------------------------------------------------------
  for (const x of [140.5, 154, 167.5, 188]) {
    solid.push([x, 16, -1.8, 0.45, 8.5, 0.45, 0x4a4540]);
    solid.push([x, 19.6, -1.8, 1.5, 0.45, 0.6, 0x55504a]);
    for (let y = 13; y < 19; y += 1.6) solid.push([x + 0.28, y, -1.65, 0.14, 0.14, 0.2, PAL.bronze]);
  }
  // Охлаждающие каналы за игровой линией.
  for (let x = 137; x < 192; x += 1) {
    if ((x >= 162 && x < 176) || x >= 186) continue;
    solid.push([x + 0.5, 12.1, -1.9, 1, 0.2, 0.9, 0x22343c]);
    if (x % 3 === 0) glow.push([x + 0.5, 12.22, -1.55, 0.5, 0.03, 0.05, 0x2f6a74]);
  }
  // Янтарные трубопроводы.
  for (const [x0, x1, y] of [[137, 164, 18.7], [176, 191, 13.6], [165, 172, 10.4]]) {
    solid.push([(x0 + x1) / 2, y, -1.55, x1 - x0, 0.3, 0.3, PAL.bronze]);
    for (let x = x0 + 1; x < x1; x += 3) solid.push([x, y, -1.55, 0.2, 0.46, 0.46, 0x5b4a38]);
  }
  // Сервисная комната: полки и тёплый свет.
  solid.push([186.5, 9.6, -1.4, 3.2, 0.12, 0.6, PAL.wood]);
  solid.push([185.6, 9.85, -1.4, 0.35, 0.35, 0.35, 0x4a5a66]);
  solid.push([187.4, 9.8, -1.4, 0.5, 0.25, 0.35, PAL.rust]);

  // --- Шахта подъёма ------------------------------------------------------
  for (const x of [201.12, 204.88]) {
    solid.push([x, 41, -0.72, 0.14, 46, 0.14, 0x56616b]);
    for (let y = 19; y < 63; y += 2) solid.push([x, y, -0.8, 0.3, 0.14, 0.1, 0x464f58]);
  }
  for (let y = 19; y < 50; y += 3.5) {
    solid.push([200, y, -1.9, 13.5, 0.22, 0.2, 0x333b43]);
    solid.push([194.6, y + 1.7, -1.9, 0.22, 3.5, 0.2, 0x333b43]);
    solid.push([206.4, y + 1.7, -1.9, 0.22, 3.5, 0.2, 0x333b43]);
  }
  for (const x of [196.3, 199.7, 205.6]) solid.push([x, 34, -1.6, 0.07, 36, 0.07, 0x20262c]);

  // --- Поверхность: разрушенная смотровая терраса ------------------------
  for (const [x, h] of [[208.5, 3.4], [213.6, 1.9], [219.4, 4.2], [224, 2.6]]) {
    solid.push([x, 56 + h / 2, -2.2, 0.8, h, 0.8, 0x54565c]);
    solid.push([x, 56 + h + 0.12, -2.2, 1.05, 0.25, 1.0, 0x66686e]);
  }
  for (let x = 206; x < 226; x += 1.15) {
    if (rnd() < 0.3) continue;
    solid.push([x, 56.65, -1.4, 0.14, 1.3, 0.14, 0x4a4c52]);
    solid.push([x + 0.55, 57.3, -1.4, 1.2, 0.11, 0.16, 0x5a5c62]);
  }
  for (let i = 0; i < 26; i++) {
    solid.push([206 + rnd() * 20, 56.1 + rnd() * 0.15, -1.2 - rnd() * 2.5, 0.2 + rnd() * 0.5, 0.2 + rnd() * 0.3, 0.3, 0x45464d]);
  }
  // Горы на горизонте.
  const mountains = [];
  for (let x = 168; x < 262; x += 2.6) {
    const h = 6 + Math.abs(Math.sin(x * 0.11)) * 7 + rnd() * 3;
    mountains.push([x, 48 + h / 2, -20, 2.7, h, 1, 0x2a3348]);
    mountains.push([x + 1.2, 48 + h * 0.34, -16, 2.7, h * 0.68, 1, 0x202838]);
  }

  chunked(solid, lambert);
  chunked(glow, basic);
  const mountainMesh = new THREE.Mesh(boxesGeometry(mountains), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  root.add(mountainMesh);

  // --- Шестерни и прессы литейной (двигаются только рядом с камерой) -------
  const gearMat = new THREE.MeshLambertMaterial({ color: 0x3f3a34 });
  for (const [x, y, r, speed] of [[146, 17, 2.6, 0.15], [150.4, 14.4, 1.7, -0.23], [178, 11, 2.2, 0.18], [190, 17.5, 1.8, -0.2]]) {
    const gear = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.32, 4, 20), gearMat);
    gear.add(ring);
    for (let i = 0; i < 10; i++) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.45), gearMat);
      const a = (i / 10) * Math.PI * 2;
      tooth.position.set(Math.cos(a) * (r + 0.4), Math.sin(a) * (r + 0.4), 0);
      tooth.rotation.z = a;
      gear.add(tooth);
    }
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(r * 2, 0.22, 0.25), gearMat);
      spoke.rotation.z = (i / 3) * Math.PI;
      gear.add(spoke);
    }
    gear.position.set(x, y, -6);
    root.add(gear);
    animated.push({ x, update: (t) => { gear.rotation.z = t * speed; } });
  }
  for (const [x, phase] of [[157, 0], [171, 2.1], [182, 4.0]]) {
    const frame = new THREE.Mesh(
      boxesGeometry([
        [-1.4, 3, 0, 0.35, 6, 0.6, 0x39332e], [1.4, 3, 0, 0.35, 6, 0.6, 0x39332e],
        [0, 6.1, 0, 3.4, 0.5, 0.7, 0x46403a], [0, 0.15, 0, 3.2, 0.3, 0.8, 0x46403a],
      ]),
      lambert,
    );
    const head = new THREE.Mesh(boxesGeometry([[0, 0, 0, 2.2, 0.9, 0.8, 0x514a43], [0, 1.6, 0, 0.6, 2.4, 0.4, PAL.bronze]]), lambert);
    frame.position.set(x, 12, -4);
    head.position.set(x, 16, -3.9);
    root.add(frame, head);
    animated.push({
      x,
      update: (t) => {
        const c = (t * 0.45 + phase) % 6.28;
        head.position.y = 16 - Math.max(0, Math.sin(c)) ** 6 * 2.3;
      },
    });
  }

  // --- Вода ---------------------------------------------------------------
  const water = level.water[0];
  if (water) {
    const w = water.x1 - water.x0;
    const surfaceGeo = new THREE.PlaneGeometry(w, 3.2, Math.round(w * 3), 4);
    surfaceGeo.rotateX(-Math.PI / 2);
    const surface = new THREE.Mesh(surfaceGeo, new THREE.MeshBasicMaterial({ color: PAL.water, transparent: true, opacity: 0.86 }));
    surface.position.set(water.x0 + w / 2, water.surface, -1.05);
    root.add(surface);
    const front = new THREE.Mesh(
      new THREE.PlaneGeometry(w, water.surface - 1),
      new THREE.MeshBasicMaterial({
        map: gradientTexture([[0, 'rgba(38,100,122,0.78)'], [0.35, 'rgba(20,56,74,0.9)'], [1, 'rgba(6,14,22,0.98)']]),
        transparent: true,
        depthWrite: false,
      }),
    );
    front.position.set(water.x0 + w / 2, (water.surface + 1) / 2, 0.53);
    front.renderOrder = 3;
    root.add(front);
    const foamMat = new THREE.MeshBasicMaterial({ color: PAL.waterLine });
    const foam = [];
    for (let i = 0; i < w * 2; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.055, 0.05), foamMat);
      bar.position.set(water.x0 + 0.25 + i * 0.5, water.surface, 0.56);
      root.add(bar);
      foam.push(bar);
    }
    const base = surfaceGeo.attributes.position.array.slice();
    animated.push({
      x: water.x0 + w / 2,
      range: 30,
      update: (t) => {
        const pos = surfaceGeo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = base[i * 3];
          const z = base[i * 3 + 2];
          pos.setY(i, Math.sin(x * 1.7 + t * 1.9 + z) * 0.06 + Math.sin(x * 0.9 - t * 1.2) * 0.04);
        }
        pos.needsUpdate = true;
        foam.forEach((bar, i) => {
          const x = bar.position.x - water.x0 - w / 2;
          bar.position.y = water.surface + Math.sin(x * 1.7 + t * 1.9) * 0.07;
          bar.visible = Math.sin(i * 2.3 + t * 2.2) > -0.35;
        });
      },
    });
  }
  // Мелкие декоративные лужи на задней кромке — с каменным бортиком, без глубины.
  const poolMat = new THREE.MeshBasicMaterial({ color: 0x2b6b72, transparent: true, opacity: 0.55 });
  for (const [x, w] of [[90.2, 2.6], [117, 3.2]]) {
    const pool = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, 0.8), poolMat);
    pool.position.set(x, 6.03, -1.25);
    root.add(pool);
    add([[x, 6.08, -0.8, w + 0.4, 0.16, 0.14, 0x4a5662], [x, 6.08, -1.72, w + 0.4, 0.16, 0.14, 0x3d4852]]);
  }

  // --- Водопады ------------------------------------------------------------
  const fallTexture = gradientTexture([[0, 'rgba(180,235,240,0.05)'], [0.5, 'rgba(180,235,240,0.22)'], [1, 'rgba(180,235,240,0.4)']]);
  for (const [x, y0, y1, width] of [[107.5, 4, 28, 1.6], [126.5, 6, 28, 1.1], [95.5, 6, 28, 0.8]]) {
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(width, y1 - y0),
      new THREE.MeshBasicMaterial({ map: fallTexture, transparent: true, depthWrite: false }),
    );
    sheet.position.set(x, (y0 + y1) / 2, -3.7);
    root.add(sheet);
    const streaks = [];
    const streakMat = new THREE.MeshBasicMaterial({ color: 0x8fc8d0, transparent: true, opacity: 0.45 });
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.8, 0.05), streakMat);
      s.position.set(x + ((i * 0.37) % width) - width / 2, 0, -3.65);
      root.add(s);
      streaks.push(s);
    }
    animated.push({
      x,
      range: 30,
      update: (t) => {
        streaks.forEach((s, i) => {
          const u = (t * 0.42 + i * 0.137) % 1;
          s.position.y = y1 - u * (y1 - y0);
        });
      },
    });
  }

  // --- Лампы ----------------------------------------------------------------
  const lampColors = { warm: 0xffbe6a, cyan: 0x7fe6ef, hazard: 0xff7a4a, dawn: 0xffd7ae };
  const lampBoxes = [];
  const lampGlow = [];
  for (const lamp of level.lamps) {
    const hex = lampColors[lamp.color] ?? 0xffffff;
    if (lamp.color !== 'dawn') {
      lampBoxes.push([lamp.x, lamp.y + 0.55, -1.25, 0.05, 0.9, 0.05, 0x20252b]);
      lampBoxes.push([lamp.x, lamp.y + 0.12, -1.2, 0.5, 0.14, 0.4, 0x3a3f46]);
      lampGlow.push([lamp.x, lamp.y - 0.02, -1.18, 0.3, 0.16, 0.26, hex]);
    }
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: lampSprite, color: hex, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    sprite.position.set(lamp.x, lamp.y - 0.05, -1.0);
    sprite.scale.set(3.4, 3.4, 1);
    root.add(sprite);
  }
  add(lampBoxes, lambert);
  add(lampGlow, basic);

  // Пыльные лучи в мастерской.
  const shaftTex = gradientTexture([[0, 'rgba(255,225,180,0.16)'], [1, 'rgba(255,225,180,0)']]);
  for (const [x, tilt] of [[19, -0.22], [41, -0.16], [55, 0.2], [73, -0.2]]) {
    const ray = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 8),
      new THREE.MeshBasicMaterial({ map: shaftTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    ray.position.set(x, 16.2, -1.0);
    ray.rotation.z = tilt;
    root.add(ray);
  }

  // Бледный свет и проём на вершине шахты — видимая цель подъёма.
  const columnTex = gradientTexture([[0, 'rgba(205,226,240,0.55)'], [0.25, 'rgba(190,215,232,0.26)'], [1, 'rgba(170,200,220,0.03)']]);
  const column = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 48),
    new THREE.MeshBasicMaterial({ map: columnTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  );
  column.position.set(203, 40, -1.45);
  root.add(column);
  const opening = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 2.4),
    new THREE.MeshBasicMaterial({ color: PAL.paleSky, fog: false, transparent: true }),
  );
  opening.position.set(203, 56.5, -2.1);
  root.add(opening);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: lampSprite, color: 0xcfe4f4, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  );
  halo.position.set(203, 55, -1.2);
  halo.scale.set(9, 9, 1);
  root.add(halo);

  // Небо: бледное до финала, рассветное после выхода.
  const sky = (stops) => new THREE.Mesh(
    new THREE.PlaneGeometry(130, 52),
    new THREE.MeshBasicMaterial({ map: gradientTexture(stops), transparent: true, depthWrite: false, fog: false }),
  );
  const night = sky([[0, '#1a2436'], [0.73, '#3d5068'], [1, '#8fa4b4']]);
  const dawn = sky([[0, '#4a6a8e'], [0.58, '#9fc0d8'], [0.83, '#f2d3b4'], [0.97, '#ffb27a'], [1, '#c9806a']]);
  for (const s of [night, dawn]) s.position.set(214, 75, -26);
  // Под землёй неба не видно: оно появляется только по мере подъёма на поверхность.
  night.visible = dawn.visible = false;
  night.renderOrder = -2;
  dawn.renderOrder = -1;
  root.add(night, dawn);
  const sun = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: lampSprite, color: 0xffd9a8, transparent: true, opacity: 0, depthWrite: false, fog: false }),
  );
  sun.position.set(219, 62, -24);
  sun.scale.set(12, 12, 1);
  root.add(sun);

  return {
    group: root,
    opening,
    update(time, cameraX) {
      for (const a of animated) {
        if (Math.abs(a.x - cameraX) < (a.range ?? 22)) a.update(time);
      }
    },
    setDawn(k) {
      night.visible = dawn.visible = sun.visible = k > 0;
      night.material.opacity = Math.min(1, k * 2.5);
      dawn.material.opacity = Math.max(0, Math.min(1, k * 1.6 - 0.3));
      sun.material.opacity = k * 0.95;
      sun.position.y = 58 + k * 4.5;
      // Свет шахты растворяется в небе, иначе аддитивные слои выгорают в белое пятно.
      const fade = 1 - Math.min(1, k * 1.35);
      column.material.opacity = fade;
      opening.material.opacity = fade;
      opening.visible = column.visible = fade > 0.01;
      halo.material.opacity = 0.75 * fade;
      halo.visible = fade > 0.01;
    },
  };
}
