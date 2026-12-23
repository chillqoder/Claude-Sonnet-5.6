// Воксельные объекты окружения и их визуальные состояния.
import * as THREE from '../../vendor/three/three.module.js';
import { PAL } from './palette.js';
import { voxelMesh, chamfered } from './voxel.js';
import { signTexture } from './textures.js';

const glowBox = (w, h, d, hex, opts = {}) =>
  new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: hex, ...opts }));
const at = (obj, x, y, z) => {
  obj.position.set(x, y, z);
  return obj;
};

export function createCell(materials) {
  const root = new THREE.Group();
  root.add(voxelMesh([
    ...chamfered(0, 0.34, 0, 0.56, 0.6, 0.46, 0x9a6a26, 0.09),
    [0, 0.34, 0, 0.6, 0.09, 0.5, PAL.steelDark],
    [0, 0.66, 0, 0.3, 0.07, 0.28, PAL.steelDark],
    [0, 0.035, 0, 0.4, 0.07, 0.36, PAL.steelDark],
    // ручки
    [-0.36, 0.34, 0, 0.06, 0.38, 0.1, PAL.ceramicShade],
    [-0.31, 0.51, 0, 0.1, 0.06, 0.1, PAL.ceramicShade],
    [-0.31, 0.17, 0, 0.1, 0.06, 0.1, PAL.ceramicShade],
    [0.36, 0.34, 0, 0.06, 0.38, 0.1, PAL.ceramicShade],
    [0.31, 0.51, 0, 0.1, 0.06, 0.1, PAL.ceramicShade],
    [0.31, 0.17, 0, 0.1, 0.06, 0.1, PAL.ceramicShade],
  ], materials.solid));
  const core = glowBox(0.22, 0.24, 0.03, PAL.amber);
  root.add(at(core, 0, 0.34, 0.265));
  root.add(at(glowBox(0.08, 0.1, 0.03, 0xfff0c8), 0, 0.34, 0.285));
  return { root, core };
}

export function createSocket(materials) {
  const root = new THREE.Group();
  root.add(voxelMesh([
    [0, 0.05, 0, 1.0, 0.1, 0.8, PAL.steelDark],
    [-0.45, 0.22, -0.2, 0.1, 0.34, 0.16, PAL.steel],
    [0.45, 0.22, -0.2, 0.1, 0.34, 0.16, PAL.steel],
    [0, 0.13, -0.33, 0.9, 0.08, 0.14, PAL.steel],
    [0, 0.45, -0.34, 0.14, 0.62, 0.08, PAL.bronze],
  ], materials.solid));
  const light = glowBox(0.18, 0.1, 0.04, PAL.hazard);
  root.add(at(light, 0, 0.83, -0.3));
  const rim = glowBox(0.8, 0.025, 0.05, PAL.amberDim);
  root.add(at(rim, 0, 0.11, 0.4));
  return { root, light, rim };
}

export function updateSocketView(view, powered, time) {
  view.light.material.color.setHex(powered ? PAL.amber : Math.floor(time * 1.6) % 2 ? 0x7a4a2a : 0x3a2a20);
  view.rim.material.color.setHex(powered ? PAL.amber : PAL.amberDim);
}

export function createSwitch(materials, kind) {
  const root = new THREE.Group();
  root.add(voxelMesh([
    [0, 0.35, -0.3, 0.46, 0.7, 0.24, PAL.steelDark],
    [0, 0.72, -0.28, 0.6, 0.12, 0.34, PAL.steel],
    [0, 0.04, -0.3, 0.66, 0.08, 0.36, PAL.steel],
  ], materials.solid));
  const lever = new THREE.Group();
  lever.position.set(0, 0.76, -0.2);
  lever.add(voxelMesh([[0, 0.17, 0, 0.07, 0.34, 0.07, PAL.ceramicShade], [0, 0.36, 0, 0.15, 0.1, 0.15, PAL.hazard]], materials.solid));
  root.add(lever);
  const lamp = glowBox(0.2, 0.08, 0.03, kind === 'latch' ? PAL.amberDim : PAL.teal);
  root.add(at(lamp, 0, 0.52, -0.17));
  return { root, lever, lamp, angle: 0.75 };
}

export function updateSwitchView(view, on, dt, time) {
  const target = on ? -0.75 : 0.75;
  view.angle += (target - view.angle) * (1 - Math.exp(-12 * dt));
  view.lever.rotation.z = view.angle;
  view.lamp.material.color.setHex(on ? PAL.amber : Math.floor(time * 2) % 2 ? 0x6fdcc8 : 0x2a6a60);
}

export function createRelay(materials, def, floorY) {
  const root = new THREE.Group();
  root.position.set(def.x, floorY, -0.15);
  const height = def.y - floorY;
  root.add(voxelMesh([
    [0, 0.08, 0, 1.0, 0.16, 0.7, PAL.steelDark],
    [0, 0.24, 0, 0.7, 0.16, 0.55, PAL.steel],
    [0, height / 2 - 0.2, -0.1, 0.22, height - 0.4, 0.22, PAL.steel],
    [-0.18, height / 2 - 0.3, -0.1, 0.06, height - 0.7, 0.06, PAL.bronze],
    [0.18, height / 2 - 0.3, -0.1, 0.06, height - 0.7, 0.06, PAL.bronze],
    [0, height - 0.48, 0, 0.62, 0.1, 0.45, PAL.steelDark],
  ], materials.solid));
  const crystal = new THREE.Group();
  crystal.position.set(0, height, 0.05);
  const gemMat = new THREE.MeshLambertMaterial({ color: 0x6f98a0, emissive: 0x14333a });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), gemMat);
  gem.scale.set(0.82, 1.15, 0.82);
  crystal.add(gem);
  const heart = glowBox(0.14, 0.14, 0.14, 0x9fe0ea);
  crystal.add(heart);
  const ringMat = new THREE.MeshBasicMaterial({ color: PAL.crystal });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.03, 4, 18), ringMat);
  crystal.add(ring);
  root.add(crystal);
  // Метка реле (A/B/C) на основании.
  const label = signTexture(`RELAY ${def.id}`);
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.1 / label.aspect),
    new THREE.MeshBasicMaterial({ map: label.tex, transparent: true }),
  );
  plate.position.set(0, 0.62, 0.3);
  root.add(plate);
  return { root, crystal, gemMat, heart, ring, height };
}

export function updateRelayView(view, active, powered, dt, time) {
  view.crystal.position.y = view.height + Math.sin(time * 1.8) * 0.06;
  view.crystal.rotation.y += dt * (active ? 2.4 : 0.5);
  view.ring.rotation.x = Math.sin(time * 0.9) * 0.6 + (active ? time * 1.6 : 0);
  if (active) {
    view.gemMat.color.setHex(0xbff6ff);
    view.gemMat.emissive.setHex(0x2a8a9a);
    view.heart.material.color.setHex(0xffffff);
    view.ring.material.color.setHex(PAL.amber);
  } else {
    view.gemMat.color.setHex(powered ? 0x7fb8c0 : 0x57727a);
    view.gemMat.emissive.setHex(powered ? 0x1c4a52 : 0x0b1a1e);
    view.heart.material.color.setHex(powered ? (Math.floor(time * 3) % 2 ? 0x9fe0ea : 0x4f9aa4) : 0x335058);
    view.ring.material.color.setHex(powered ? PAL.crystal : 0x3a545a);
  }
}

export function createStation(materials) {
  const root = new THREE.Group();
  root.add(voxelMesh([
    [0, 0.03, -0.05, 1.3, 0.06, 0.95, PAL.steelDark],
    [-0.62, 0.5, -0.45, 0.12, 1.0, 0.12, PAL.steel],
    [0.62, 0.5, -0.45, 0.12, 1.0, 0.12, PAL.steel],
    [0, 1.9, -0.55, 0.5, 0.12, 0.3, PAL.steel],
  ], materials.solid));
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x2a7a6c });
  const bars = [
    [0, 0.075, 0.36, 1.0, 0.03, 0.06], [0, 0.075, -0.36, 1.0, 0.03, 0.06],
    [-0.5, 0.075, 0, 0.06, 0.03, 0.7], [0.5, 0.075, 0, 0.06, 0.03, 0.7],
  ].map(([x, y, z, w, h, d]) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ringMat);
    bar.position.set(x, y, z);
    root.add(bar);
    return bar;
  });
  const caps = [-0.62, 0.62].map((x) => {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.16), ringMat);
    cap.position.set(x, 1.06, -0.45);
    root.add(cap);
    return cap;
  });
  const beam = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.9),
    new THREE.MeshBasicMaterial({ color: PAL.teal, transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  beam.position.set(0, 0.98, -0.5);
  root.add(beam);
  return { root, ringMat, beam, bars, caps };
}

export function updateStationView(view, current, time) {
  view.ringMat.color.setHex(current ? PAL.teal : 0x2a6a60);
  view.beam.material.opacity = current ? 0.14 + Math.sin(time * 2.2) * 0.04 : 0.05;
}

export function createArchive() {
  const root = new THREE.Group();
  const slate = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.07), new THREE.MeshLambertMaterial({ color: PAL.ceramicShade, emissive: 0x2a3840 }));
  slate.add(frame);
  slate.add(at(glowBox(0.34, 0.44, 0.02, 0x9fe8f4), 0, 0, 0.045));
  for (const [y, w] of [[0.12, 0.22], [0.04, 0.26], [-0.04, 0.18], [-0.12, 0.24]]) {
    slate.add(at(glowBox(w, 0.025, 0.01, 0x1d4a58), 0, y, 0.065));
  }
  slate.position.y = 0.95;
  root.add(slate);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.018, 4, 20), new THREE.MeshBasicMaterial({ color: PAL.core, transparent: true, opacity: 0.7 }));
  ring.position.y = 0.95;
  ring.rotation.x = Math.PI / 2.3;
  root.add(ring);
  return { root, slate, ring };
}

export function updateArchiveView(view, collected, highlighted, time) {
  view.root.visible = !collected;
  view.slate.position.y = 0.95 + Math.sin(time * 1.6) * 0.09;
  view.slate.rotation.y = Math.sin(time * 0.8) * 0.45;
  view.ring.rotation.z = time * 0.9;
  view.ring.scale.setScalar(highlighted ? 1.35 + Math.sin(time * 9) * 0.12 : 1);
}

export function createCache(materials) {
  const root = new THREE.Group();
  root.add(voxelMesh([
    [0, 0.19, 0, 0.62, 0.38, 0.46, PAL.wood],
    [0, 0.19, 0.235, 0.66, 0.06, 0.02, PAL.bronze],
    [-0.27, 0.19, 0.235, 0.06, 0.38, 0.02, PAL.bronze],
    [0.27, 0.19, 0.235, 0.06, 0.38, 0.02, PAL.bronze],
  ], materials.solid));
  const lid = new THREE.Group();
  lid.position.set(0, 0.38, -0.23);
  lid.add(voxelMesh([[0, 0.05, 0.23, 0.66, 0.1, 0.5, 0x6a5040], [0, 0.11, 0.23, 0.12, 0.03, 0.52, PAL.bronze]], materials.solid));
  root.add(lid);
  const scraps = voxelMesh([
    [-0.14, 0.41, 0, 0.16, 0.08, 0.12, PAL.ceramicShade],
    [0.1, 0.43, 0.04, 0.12, 0.1, 0.08, PAL.rust],
    [0.02, 0.4, -0.08, 0.2, 0.06, 0.1, PAL.steel],
  ], materials.solid);
  root.add(scraps);
  const spark = glowBox(0.07, 0.07, 0.07, PAL.teal);
  root.add(at(spark, 0, 0.62, 0.1));
  return { root, lid, spark, scraps, open: 0 };
}

export function updateCacheView(view, collected, highlighted, dt, time) {
  view.open += ((collected ? 1 : 0) - view.open) * (1 - Math.exp(-8 * dt));
  view.lid.rotation.x = -view.open * 1.9;
  view.scraps.visible = !collected || view.open < 0.6;
  view.spark.visible = !collected;
  view.spark.position.y = 0.66 + Math.sin(time * 3) * 0.05;
  view.spark.scale.setScalar(highlighted ? 2.2 : 1);
}

// Заслонка сворачивается вверх: масштаб по высоте от верхнего края.
export function createShutter(materials, def) {
  const root = new THREE.Group();
  root.position.set(def.x + def.w / 2, def.y + def.h, 0);
  const boxes = [[0, -def.h / 2, 0, def.w * 0.82, def.h, 0.86, PAL.steel]];
  for (let y = 0.25; y < def.h; y += 0.5) {
    boxes.push([0, -y, 0.44, def.w * 0.86, 0.05, 0.03, PAL.steelDark]);
  }
  for (let y = 0.75; y < def.h - 0.3; y += 1.5) {
    boxes.push([-0.22, -y, 0.445, 0.2, 0.18, 0.02, PAL.amber]);
    boxes.push([0, -y - 0.14, 0.445, 0.2, 0.18, 0.02, PAL.charcoal]);
    boxes.push([0.22, -y - 0.28, 0.445, 0.2, 0.18, 0.02, PAL.amber]);
  }
  const panel = voxelMesh(boxes, materials.solid);
  root.add(panel);
  const foot = voxelMesh([[0, 0, 0, def.w * 0.96, 0.18, 0.98, PAL.bronze]], materials.solid);
  foot.position.y = -def.h + 0.09;
  root.add(foot);
  // Направляющие по краям.
  root.add(voxelMesh([
    [-def.w / 2 + 0.03, -def.h / 2, 0.47, 0.07, def.h, 0.1, PAL.steelDark],
    [def.w / 2 - 0.03, -def.h / 2, 0.47, 0.07, def.h, 0.1, PAL.steelDark],
  ], materials.solid));
  return { root, panel, foot, h: def.h };
}

export function updateShutterView(view, open) {
  const k = Math.max(0.001, 1 - open);
  view.panel.scale.y = k;
  view.panel.visible = open < 0.995;
  view.foot.position.y = -view.h * k + 0.09;
  view.foot.visible = open < 0.995;
}

export function createPlatform(materials, def, lift) {
  const root = new THREE.Group();
  const w = def.w;
  root.add(voxelMesh([
    [w / 2, -0.25, 0, w, 0.42, 0.96, PAL.steelDark],
    [w / 2, -0.035, 0, w, 0.07, 1.02, PAL.edge],
    [w / 2, -0.47, 0, w - 0.4, 0.06, 0.7, PAL.bronze],
    [0.06, 0.02, -0.45, 0.1, 0.06, 0.1, PAL.steel],
    [w - 0.06, 0.02, -0.45, 0.1, 0.06, 0.1, PAL.steel],
  ], materials.solid));
  const lights = [0.25, w / 2, w - 0.25].map((x) => {
    const l = glowBox(0.18, 0.1, 0.03, 0x333a42);
    l.position.set(x, -0.25, 0.5);
    root.add(l);
    return l;
  });
  const chains = [];
  if (lift) {
    for (const x of [0.12, w - 0.12]) {
      const chain = voxelMesh(Array.from({ length: 24 }, (_, i) => [0, i * 0.5 + 0.25, 0, 0.07, 0.34, 0.07, PAL.bronze]), materials.solid);
      chain.position.set(x, 0, -0.56);
      root.add(chain);
      chains.push(chain);
    }
  }
  return { root, lights, chains };
}

export function updatePlatformView(view, state, powered) {
  view.root.position.set(state.x, state.y, 0);
  for (const l of view.lights) l.material.color.setHex(powered ? PAL.amber : 0x333a42);
}

export function createVent(materials, def) {
  const root = new THREE.Group();
  root.position.set(def.x, def.y, 0);
  const boxes = [[def.w / 2, 0.015, 0, def.w + 0.1, 0.03, 0.9, 0x1a1e23]];
  for (let i = 0; i < 5; i++) boxes.push([0.1 + i * 0.2, 0.045, 0, 0.07, 0.03, 0.8, PAL.steel]);
  root.add(voxelMesh(boxes, materials.solid));
  const lamp = glowBox(0.2, 0.09, 0.04, 0x5a2418);
  lamp.position.set(def.w / 2, -0.2, 0.52);
  root.add(lamp);
  const jetMat = new THREE.MeshBasicMaterial({ color: PAL.hazard, transparent: true, opacity: 0.55, depthWrite: false });
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffe6bc, transparent: true, opacity: 0.8, depthWrite: false });
  // Видимый объём струи совпадает с областью урона.
  const jet = new THREE.Mesh(new THREE.BoxGeometry(def.w, def.h, 0.55), jetMat);
  jet.position.set(def.w / 2, def.h / 2, 0.05);
  const inner = new THREE.Mesh(new THREE.BoxGeometry(def.w * 0.45, def.h * 0.92, 0.6), coreMat);
  inner.position.set(def.w / 2, def.h * 0.46, 0.06);
  const chunks = [];
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), coreMat);
    root.add(c);
    chunks.push(c);
  }
  // Пунктирный контур высоты струи на время предупреждения.
  const guideMat = new THREE.MeshBasicMaterial({ color: PAL.hazard, transparent: true, opacity: 0.8 });
  const guide = new THREE.Group();
  for (let y = 0.3; y < def.h; y += 0.55) {
    for (const x of [0.03, def.w - 0.03]) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.05), guideMat);
      dash.position.set(x, y, 0.1);
      guide.add(dash);
    }
  }
  const cap = new THREE.Mesh(new THREE.BoxGeometry(def.w, 0.05, 0.05), guideMat);
  cap.position.set(def.w / 2, def.h, 0.1);
  guide.add(cap);
  root.add(jet, inner, guide);
  return { root, lamp, jet, inner, chunks, guide, def };
}

export function updateVentView(view, state, time) {
  const active = state.phase === 'active';
  const warning = state.phase === 'warning';
  view.jet.visible = active;
  view.inner.visible = active;
  view.guide.visible = warning && Math.floor(time * 9) % 3 !== 0;
  view.lamp.material.color.setHex(active ? 0xffd0a0 : warning ? (Math.floor(time * 8) % 2 ? PAL.hazard : 0x7a2c1c) : 0x4a1e16);
  view.chunks.forEach((c, i) => {
    c.visible = active || (warning && i < 4);
    const speed = active ? 6 : 1.2;
    const top = active ? view.def.h - 0.15 : 0.8;
    const y = ((time * speed + i * 0.47) % 1) * top;
    c.position.set(view.def.w / 2 + Math.sin(i * 2.7 + time * 7) * 0.28, y + 0.1, 0.2);
    c.scale.setScalar(active ? 1 : 0.45);
  });
}

export function createPress(materials, def) {
  const root = new THREE.Group();
  const head = new THREE.Group();
  const boxes = [
    [def.w / 2, def.h / 2 + 0.1, 0, def.w, def.h - 0.2, 0.98, PAL.steel],
    [def.w / 2, def.h - 0.3, 0.5, def.w - 0.2, 0.2, 0.03, PAL.steelDark],
    [def.w / 2, 0.1, 0, def.w, 0.2, 1.04, PAL.steelDark],
  ];
  for (let i = 0; i < Math.round(def.w * 2); i++) {
    boxes.push([0.25 + i * 0.5, 0.36, 0.5, 0.24, 0.2, 0.03, i % 2 ? PAL.charcoal : PAL.hazard]);
    boxes.push([0.25 + i * 0.5, 0.06, 0, 0.3, 0.12, 0.8, PAL.bronze]);
  }
  head.add(voxelMesh(boxes, materials.solid));
  root.add(head);
  const piston = voxelMesh([[0, 0.5, -0.15, 0.6, 1, 0.5, PAL.bronze]], materials.solid);
  piston.position.x = def.w / 2;
  root.add(piston);
  return { root, head, piston, def };
}

export function updatePressView(view, state, time) {
  const def = view.def;
  const shake = state.phase === 'warning' ? Math.sin(time * 60) * 0.05 : 0;
  view.head.position.set(def.x + shake, state.bottom, 0);
  const top = def.yUp + def.h + 3;
  view.piston.position.set(def.x + def.w / 2 + shake, state.bottom + def.h, -0.1);
  view.piston.scale.y = Math.max(0.1, top - (state.bottom + def.h));
}

export function createFinalLift(materials, lift) {
  const root = new THREE.Group();
  const w = lift.w;
  root.add(voxelMesh([
    [w / 2, -0.25, 0, w, 0.45, 1.05, PAL.steelDark],
    [w / 2, -0.03, 0, w, 0.06, 1.1, PAL.edge],
    [w / 2, -0.5, 0, w - 0.5, 0.08, 0.8, PAL.bronze],
    [0.12, 1.1, -0.5, 0.14, 2.2, 0.14, PAL.steel],
    [w - 0.12, 1.1, -0.5, 0.14, 2.2, 0.14, PAL.steel],
    [w / 2, 2.25, -0.5, w, 0.14, 0.14, PAL.steel],
  ], materials.solid));
  const lamps = [0.4, w / 2, w - 0.4].map((x) => {
    const l = glowBox(0.24, 0.12, 0.04, 0x333a42);
    l.position.set(x, -0.25, 0.54);
    root.add(l);
    return l;
  });
  const barrier = new THREE.Group();
  for (const x of [0.1, w - 0.1]) {
    const post = voxelMesh([
      [0, 0.45, 0.45, 0.1, 0.9, 0.1, PAL.amber],
      [0, 0.9, 0, 0.1, 0.1, 1.0, PAL.amber],
      [0, 0.45, 0, 0.07, 0.07, 0.95, PAL.bronze],
    ], materials.solid);
    post.position.x = x;
    barrier.add(post);
  }
  root.add(barrier);
  return { root, lamps, barrier };
}

export function updateFinalLiftView(view, lift, state, powered) {
  view.root.position.set(lift.x, state.y, 0);
  view.barrier.scale.y = Math.max(0.02, state.barrier);
  view.barrier.visible = state.barrier > 0.01;
  for (const l of view.lamps) l.material.color.setHex(powered ? PAL.amber : 0x333a42);
}

export function createConsole(materials, lift) {
  const root = new THREE.Group();
  root.position.set(lift.consoleX, lift.consoleY, -0.25);
  root.add(voxelMesh([
    [0, 0.45, 0, 0.3, 0.9, 0.2, PAL.steelDark],
    [0, 0.96, 0.04, 0.56, 0.18, 0.3, PAL.steel],
  ], materials.solid));
  const lights = [-0.16, 0, 0.16].map((x) => {
    const l = glowBox(0.1, 0.1, 0.03, 0x3a2420);
    l.position.set(x, 0.96, 0.21);
    root.add(l);
    return l;
  });
  return { root, lights };
}

export function updateConsoleView(view, relays, time) {
  ['A', 'B', 'C'].forEach((id, i) => {
    view.lights[i].material.color.setHex(relays[id] ? PAL.amber : Math.floor(time * 2) % 2 ? 0x6a2c20 : 0x3a2420);
  });
}

export function createSign(def, touch) {
  const { tex, aspect, heightUnits } = signTexture(touch && def.touch ? def.touch : def.text);
  const height = heightUnits * 0.62;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(height * aspect, height),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.95, depthWrite: false }),
  );
  mesh.position.set(def.x, def.y, -0.44);
  return mesh;
}
