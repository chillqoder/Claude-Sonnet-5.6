// Воксельные модели трёх машин и их состояния (силуэт и анимация читаются без цвета).
import * as THREE from '../../vendor/three/three.module.js';
import { PAL } from './palette.js';
import { voxelMesh, chamfered } from './voxel.js';
import { TUNING as T } from '../config.js';

const group = (parent, x, y, z) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};
const glowBox = (w, h, d, hex) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: hex }));
// Мягкий ореол вытаскивает машину из тёмного фона.
const aura = (map, hex, size, opacity) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: hex, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.set(size, size, 1);
  return s;
};

// Три кубика по кругу: оглушение читается силуэтом и движением, а не только цветом.
function stunMarker(parent, y) {
  const g = group(parent, 0, y, 0);
  const geo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  const mat = new THREE.MeshBasicMaterial({ color: PAL.crystalCore });
  for (let k = 0; k < 3; k++) g.add(new THREE.Mesh(geo, mat));
  g.visible = false;
  return g;
}

function updateStunMarker(marker, stunned, time) {
  marker.visible = stunned;
  if (!stunned) return;
  marker.children.forEach((cube, k) => {
    const a = time * 5 + (k * Math.PI * 2) / 3;
    cube.position.set(Math.cos(a) * 0.42, Math.sin(time * 8 + k) * 0.03, Math.sin(a) * 0.25);
    cube.rotation.set(a, a, 0);
  });
}

export function createSkitter(materials, glowTex) {
  const root = new THREE.Group();
  const yaw = group(root, 0, 0, 0);
  const body = group(yaw, 0, 0.3, 0);
  body.add(voxelMesh([
    ...chamfered(0, 0, 0, 0.62, 0.24, 0.98, 0x5b6873, 0.04),
    [0, 0.13, -0.08, 0.48, 0.07, 0.62, 0xc0693a],
    [0, 0.175, -0.22, 0.2, 0.04, 0.24, PAL.bronze],
    [0, -0.02, 0.5, 0.5, 0.13, 0.04, 0x171b20],
    [-0.19, 0.17, 0.2, 0.06, 0.05, 0.06, PAL.steel],
    [0.19, 0.17, 0.2, 0.06, 0.05, 0.06, PAL.steel],
  ], materials.solid));
  const sensor = glowBox(0.44, 0.1, 0.03, PAL.amber);
  sensor.position.set(0, 0.02, 0.53);
  body.add(sensor);
  const glow = aura(glowTex, PAL.amber, 1.1, 0.55);
  glow.position.set(0, 0.04, 0.6);
  body.add(glow);
  const legs = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const hip = group(body, side * 0.3, -0.04, -0.34 + i * 0.34);
      hip.add(voxelMesh([[side * 0.12, 0.03, 0, 0.26, 0.065, 0.065, PAL.edge]], materials.solid));
      const knee = group(hip, side * 0.25, 0.04, 0);
      knee.add(voxelMesh([
        [side * 0.035, -0.15, 0, 0.06, 0.33, 0.06, PAL.edge],
        [side * 0.05, -0.31, 0, 0.09, 0.04, 0.08, PAL.charcoal],
      ], materials.solid));
      legs.push({ hip, knee, side, i });
    }
  }
  const cable = [];
  for (let k = 0; k < 6; k++) {
    const seg = voxelMesh([[0, 0, 0, 0.07, 0.07, 0.15, k % 2 ? PAL.charcoal : 0x3a3f46]], materials.solid);
    yaw.add(seg);
    cable.push(seg);
  }
  const stun = stunMarker(root, 0.82);
  return { root, yaw, body, sensor, glow, stun, legs, cable, phase: 0, lastX: null };
}

export function updateSkitterView(view, e, dt, time) {
  view.root.position.set(e.x, e.y, 0);
  view.yaw.rotation.y = e.dir * (Math.PI / 2 - 0.45);
  const moved = view.lastX === null ? 0 : Math.abs(e.x - view.lastX);
  view.lastX = e.x;
  view.phase += moved * 9;
  let bodyY = 0.31;
  let pitch = 0;
  let roll = 0;
  let spread = 0;
  let sensor = PAL.amber;
  if (e.state === 'alert') {
    const k = Math.min(1, e.t / T.skitterAlert);
    pitch = -0.4 * k;
    bodyY += 0.12 * k;
    sensor = Math.floor(time * 16) % 2 ? PAL.hazard : 0xffe2b0;
    view.phase += dt * 30;
  } else if (e.state === 'lunge') {
    pitch = 0.18;
    sensor = PAL.hazard;
  } else if (e.state === 'recover') {
    sensor = 0x9a6a2a;
    bodyY -= 0.04;
  } else if (e.state === 'stunned') {
    bodyY = 0.17;
    spread = 0.6;
    roll = Math.sin(time * 31) * 0.05;
    sensor = Math.floor(time * 9) % 2 ? PAL.core : 0x1d5560;
  } else if (e.state === 'disabled') {
    bodyY = 0.13;
    spread = 0.95;
    roll = 0.22;
    sensor = 0x23282e;
  }
  view.body.position.y = bodyY;
  view.body.rotation.set(pitch, 0, roll);
  view.sensor.material.color.setHex(sensor);
  view.glow.material.color.setHex(sensor);
  view.glow.visible = e.state !== 'disabled';
  updateStunMarker(view.stun, e.state === 'stunned', time);
  for (const leg of view.legs) {
    const ph = view.phase + leg.i * 2.1 + (leg.side > 0 ? Math.PI : 0);
    const lift = e.state === 'disabled' || e.state === 'stunned' ? 0 : Math.max(0, Math.sin(ph)) * 0.35;
    const swing = e.state === 'disabled' || e.state === 'stunned' ? 0 : Math.cos(ph) * 0.3;
    leg.hip.rotation.set(0, swing * leg.side, leg.side * (lift - spread * 0.55));
    leg.knee.rotation.z = -leg.side * (lift * 0.7 - spread * 0.7);
  }
  view.cable.forEach((seg, k) => {
    const back = -0.55 - k * 0.13;
    const sag = e.state === 'disabled' ? 0.03 : 0.22 - Math.min(0.19, k * 0.05);
    seg.position.set(Math.sin(time * 4 + k * 0.9) * 0.02 * k, sag + Math.sin(view.phase * 0.5 + k) * 0.015, back);
  });
}

export function createDrone(materials, glowTex) {
  const root = new THREE.Group();
  const body = group(root, 0, 0, 0);
  body.scale.setScalar(1.18);
  const core = group(body, 0, 0, 0);
  core.add(voxelMesh(chamfered(0, 0, 0, 0.46, 0.46, 0.46, 0x72828e, 0.09), materials.solid));
  const facetA = voxelMesh([[0, 0, 0, 0.36, 0.36, 0.3, PAL.edge]], materials.solid);
  facetA.rotation.z = Math.PI / 4;
  const facetB = voxelMesh([[0, 0, 0, 0.3, 0.3, 0.5, 0x56646f]], materials.solid);
  facetB.rotation.y = Math.PI / 4;
  core.add(facetA, facetB);
  const lensPivot = group(body, 0, 0, 0);
  lensPivot.add(voxelMesh([[0, 0, 0.27, 0.22, 0.22, 0.06, PAL.charcoal]], materials.solid));
  const lens = glowBox(0.13, 0.13, 0.04, PAL.core);
  lens.position.set(0, 0, 0.31);
  lensPivot.add(lens);
  const glow = aura(glowTex, PAL.core, 1.9, 0.42);
  glow.position.set(0, 0, 0.2);
  root.add(glow);
  const plates = [];
  for (let k = 0; k < 3; k++) {
    const plate = new THREE.Group();
    plate.add(voxelMesh([[0, 0, 0, 0.31, 0.09, 0.2, PAL.edge], [0, 0.055, 0, 0.22, 0.03, 0.12, PAL.grip]], materials.solid));
    const strip = glowBox(0.19, 0.02, 0.02, PAL.crystal);
    strip.position.set(0, 0, 0.095);
    plate.add(strip);
    root.add(plate);
    plates.push({ plate, strip });
  }
  const stun = stunMarker(root, 0.75);
  return { root, body, core, lensPivot, lens, glow, stun, plates, spin: 0 };
}

export function updateDroneView(view, e, dt, time) {
  const stunned = e.state === 'stunned';
  const disabled = e.state === 'disabled';
  const fall = disabled ? e.fallY : 0;
  const bob = disabled ? 0 : Math.sin(time * 2.4) * 0.06;
  view.root.position.set(e.x, e.y - e.sag - fall + bob, 0);
  view.spin += dt * (stunned ? 0.5 : disabled ? 0 : e.state === 'aim' ? 5.5 : 1.6);
  view.plates.forEach(({ plate, strip }, k) => {
    const a = view.spin + (k * Math.PI * 2) / 3;
    const r = disabled ? 0.55 : 0.64;
    const y = disabled ? -0.3 : Math.sin(a * 2) * 0.1 + (stunned ? -0.28 : 0);
    plate.position.set(Math.cos(a) * r, y, Math.sin(a) * r * 0.6);
    plate.rotation.set(stunned || disabled ? 0.6 : 0, -a, stunned || disabled ? 0.5 : 0);
    strip.material.color.setHex(disabled ? 0x20262c : e.state === 'aim' ? PAL.amber : PAL.crystal);
  });
  const aiming = e.state === 'aim';
  const look = aiming ? e.aim : e.dir > 0 ? 0 : Math.PI;
  // Линза смотрит в сторону цели, но остаётся повернутой к камере.
  view.lensPivot.rotation.set(-Math.sin(look) * 0.55, Math.cos(look) * 0.75, 0);
  view.lens.material.color.setHex(
    disabled ? 0x20262c : stunned ? (Math.floor(time * 10) % 2 ? 0x2a4850 : PAL.core) : aiming ? PAL.amber : PAL.core,
  );
  view.lens.scale.setScalar(aiming ? 1 + Math.min(1, e.t / T.droneAim) * 0.7 : 1);
  view.glow.material.color.setHex(aiming ? PAL.amber : PAL.core);
  view.glow.material.opacity = aiming ? 0.7 : stunned ? 0.2 : 0.42;
  view.glow.visible = !disabled;
  updateStunMarker(view.stun, stunned, time);
  view.body.rotation.z = stunned ? Math.sin(time * 9) * 0.18 : disabled ? 0.7 : 0;
}

export function createSentinel(materials, def) {
  const root = new THREE.Group();
  root.position.set(def.x, def.y, 0);
  // Рама на лицевой стороне корпуса и выступ-дуло со стороны коридора.
  root.add(voxelMesh([
    [0.95, 0.65, 0.53, 1.84, 0.14, 0.05, PAL.steelDark],
    [0.95, -0.72, 0.53, 1.84, 0.14, 0.05, PAL.steelDark],
    [1.82, -0.03, 0.53, 0.12, 1.45, 0.05, PAL.steelDark],
    [0.1, -0.03, 0.53, 0.12, 1.45, 0.05, PAL.steelDark],
    [1.35, 0.3, 0.54, 0.5, 0.08, 0.04, PAL.bronze],
    [1.35, -0.34, 0.54, 0.5, 0.08, 0.04, PAL.bronze],
    [-0.1, 0.3, 0.12, 0.2, 0.14, 0.75, PAL.steelDark],
    [-0.1, -0.3, 0.12, 0.2, 0.14, 0.75, PAL.steelDark],
  ], materials.solid));
  const socketBack = voxelMesh([[0.55, -0.02, 0.535, 0.76, 0.62, 0.03, 0x15181d]], materials.solid);
  root.add(socketBack);
  const core = glowBox(0.34, 0.34, 0.06, PAL.hazard);
  core.position.set(0.55, -0.02, 0.56);
  root.add(core);
  const muzzle = glowBox(0.08, 0.2, 0.5, PAL.hazard);
  muzzle.position.set(-0.05, 0, 0.12);
  root.add(muzzle);
  const armor = (dir) => {
    const g = new THREE.Group();
    g.add(voxelMesh([
      [0.55, dir * 0.165, 0.62, 0.86, 0.33, 0.07, PAL.steel],
      [0.55, dir * 0.05, 0.66, 0.6, 0.05, 0.03, PAL.hazard],
      [0.3, dir * 0.22, 0.665, 0.08, 0.08, 0.03, PAL.charcoal],
      [0.8, dir * 0.22, 0.665, 0.08, 0.08, 0.03, PAL.charcoal],
    ], materials.solid));
    root.add(g);
    return g;
  };
  const top = armor(1);
  const bottom = armor(-1);
  const lamp = glowBox(0.22, 0.14, 0.14, PAL.hazard);
  lamp.position.set(0.5, 0.86, 0.45);
  root.add(lamp);
  return { root, core, top, bottom, lamp, muzzle, open: 0 };
}

export function updateSentinelView(view, e, dt, time) {
  const target = e.state === 'venting' || e.state === 'disabled' ? 1 : e.state === 'firing' ? 0.18 : 0;
  view.open += (target - view.open) * (1 - Math.exp(-10 * dt));
  view.top.position.y = view.open * 0.34;
  view.bottom.position.y = -view.open * 0.34;
  let core = 0x8a2a1c;
  if (e.state === 'warning') core = Math.floor(time * 10) % 2 ? PAL.hazard : 0x6a2015;
  if (e.state === 'firing') core = 0xfff0c0;
  if (e.state === 'venting') core = PAL.hazard;
  if (e.state === 'disabled') core = 0x23272c;
  view.core.material.color.setHex(core);
  view.core.scale.setScalar(e.state === 'venting' ? 1 + Math.sin(time * 12) * 0.08 : 1);
  view.muzzle.material.color.setHex(e.state === 'firing' ? 0xfff0c0 : e.state === 'warning' ? PAL.hazard : 0x4a2218);
  view.lamp.material.color.setHex(
    e.state === 'warning' ? (Math.floor(time * 8) % 2 ? 0xffd0a0 : PAL.hazard)
      : e.state === 'firing' ? 0xffffff : e.state === 'disabled' ? 0x22262a : 0x5a2418,
  );
}
