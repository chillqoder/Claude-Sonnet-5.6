// ILO: воксельный сервисный робот с суставами и набором поз. Позы не двигают физическое тело.
import * as THREE from '../../vendor/three/three.module.js';
import { PAL } from './palette.js';
import { voxelMesh, chamfered } from './voxel.js';

const group = (parent, x, y, z) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};

export function createILO(materials) {
  const solid = materials.solid;
  const root = new THREE.Group();
  const yaw = group(root, 0, 0, 0);
  const body = group(yaw, 0, 0, 0);
  // Собственные материалы светящихся частей — чтобы менять яркость.
  const lensMat = new THREE.MeshBasicMaterial({ color: PAL.lens });
  const coreMat = new THREE.MeshBasicMaterial({ color: PAL.core });
  const tipMat = new THREE.MeshBasicMaterial({ color: PAL.core });
  const chassisMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x151515 });

  const hips = group(body, 0, 0.6, 0);
  hips.add(voxelMesh([[0, 0.0, 0, 0.36, 0.11, 0.25, PAL.charcoal], [0, -0.02, 0.02, 0.2, 0.08, 0.26, 0x454b53]], solid));

  const leg = (side) => {
    const hip = group(body, side * 0.125, 0.58, 0);
    hip.add(voxelMesh([[0, -0.11, 0, 0.13, 0.2, 0.13, PAL.charcoal], [0, -0.06, 0.02, 0.15, 0.08, 0.14, PAL.ceramicShade]], solid));
    const knee = group(hip, 0, -0.22, 0);
    knee.add(voxelMesh([
      [0, 0, 0, 0.16, 0.09, 0.15, 0x454b53],
      [0, -0.11, 0, 0.11, 0.18, 0.11, PAL.charcoal],
    ], solid));
    const ankle = group(knee, 0, -0.21, 0);
    ankle.add(voxelMesh([
      ...chamfered(0, -0.09, 0.045, 0.22, 0.12, 0.34, PAL.charcoal, 0.025),
      [0, -0.07, 0.18, 0.18, 0.08, 0.09, PAL.ceramic],
      [0, -0.155, 0.045, 0.2, 0.03, 0.32, PAL.bronze],
    ], solid));
    return { hip, knee, ankle };
  };
  const legL = leg(-1);
  const legR = leg(1);

  const torso = group(body, 0, 0.64, 0);
  torso.add(voxelMesh([
    ...chamfered(0, 0.22, 0, 0.5, 0.42, 0.32, PAL.ceramic, 0.05),
    [0, 0.035, 0, 0.44, 0.06, 0.29, PAL.charcoal],
    [0, 0.22, -0.19, 0.3, 0.26, 0.1, PAL.charcoal],
    [0, 0.22, -0.25, 0.18, 0.14, 0.04, PAL.bronze],
    [0, 0.21, 0.165, 0.2, 0.19, 0.025, PAL.charcoal],
    [-0.17, 0.3, 0.165, 0.07, 0.03, 0.02, PAL.cape],
    [0, 0.455, 0, 0.17, 0.07, 0.17, PAL.charcoal],
  ], chassisMat));
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.025), coreMat);
  core.position.set(0, 0.21, 0.185);
  torso.add(core);

  const head = group(torso, 0, 0.49, 0);
  head.add(voxelMesh([
    ...chamfered(0, 0.2, 0, 0.6, 0.38, 0.46, PAL.ceramic, 0.055),
    [0, 0.19, 0.226, 0.47, 0.25, 0.03, 0x161b21],
    [0.085, 0.2, 0.243, 0.175, 0.175, 0.02, PAL.charcoal],
    [-0.31, 0.19, -0.01, 0.04, 0.13, 0.13, PAL.charcoal],
    [0.31, 0.19, -0.01, 0.04, 0.13, 0.13, PAL.charcoal],
    [0, 0.375, 0.05, 0.22, 0.03, 0.2, PAL.ceramicShade],
    [-0.14, 0.16, 0.245, 0.05, 0.02, 0.01, 0x4a5560],
  ], chassisMat));
  const lens = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.03), lensMat);
  lens.position.set(0.085, 0.2, 0.262);
  head.add(lens);
  const glint = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.01), new THREE.MeshBasicMaterial({ color: 0xfff6dc }));
  glint.position.set(0.11, 0.225, 0.28);
  head.add(glint);

  const antenna = group(head, -0.19, 0.38, -0.03);
  antenna.add(voxelMesh([[0, 0.065, 0, 0.03, 0.13, 0.03, PAL.charcoal]], solid));
  const antennaTop = group(antenna, 0, 0.13, 0);
  antennaTop.add(voxelMesh([[0, 0.035, 0, 0.022, 0.07, 0.022, PAL.charcoal]], solid));
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.055), tipMat);
  tip.position.set(0, 0.085, 0);
  antennaTop.add(tip);

  const arm = (side) => {
    const shoulder = group(torso, side * 0.31, 0.33, 0);
    shoulder.add(voxelMesh([
      [0, 0, 0, 0.12, 0.12, 0.13, PAL.charcoal],
      [0, -0.12, 0, 0.1, 0.17, 0.11, PAL.ceramicShade],
    ], solid));
    const elbow = group(shoulder, 0, -0.22, 0);
    elbow.add(voxelMesh([
      [0, 0, 0, 0.11, 0.07, 0.11, 0x454b53],
      [0, -0.09, 0, 0.09, 0.15, 0.1, PAL.charcoal],
    ], solid));
    const hand = group(elbow, 0, -0.2, 0);
    hand.add(voxelMesh([
      ...chamfered(0, -0.04, 0.01, 0.14, 0.12, 0.15, PAL.ceramic, 0.02),
      [0, -0.105, 0.02, 0.1, 0.03, 0.1, PAL.charcoal],
    ], solid));
    return { shoulder, elbow, hand };
  };
  const armL = arm(-1);
  const armR = arm(1);

  // Короткий ржаво-оранжевый плащ на одном плече, всегда за спиной.
  const capeRoot = group(torso, 0.15, 0.37, -0.2);
  const seg = (parent, y, w, h, extra = []) => {
    const g = group(parent, 0, y, 0);
    g.add(voxelMesh([[0, -h / 2, 0, w, h, 0.035, PAL.cape], ...extra], solid));
    return g;
  };
  const cape1 = seg(capeRoot, 0, 0.24, 0.17);
  const cape2 = seg(cape1, -0.17, 0.27, 0.16);
  const cape3 = seg(cape2, -0.16, 0.29, 0.12, [[-0.09, -0.14, 0, 0.07, 0.06, 0.035, PAL.cape], [0.08, -0.13, 0, 0.09, 0.04, 0.035, PAL.cape]]);

  const rig = {
    root, yaw, body, torso, head, antenna, antennaTop, legL, legR, armL, armR,
    cape: [capeRoot, cape1, cape2, cape3], lensMat, coreMat, tipMat, chassisMat, core,
    phase: 0,
    yawAngle: 1.15,
    joints: {},
  };
  return rig;
}

// --- Позы ---------------------------------------------------------------
const ZERO = {
  bodyY: 0, torsoX: 0, headX: 0, headY: 0,
  lThigh: 0, lKnee: 0, rThigh: 0, rKnee: 0,
  lArmX: 0.05, lArmZ: -0.06, lElbow: -0.15, rArmX: 0.05, rArmZ: 0.06, rElbow: -0.15,
  cape: 0.12, antenna: 0,
};

const smooth01 = (v) => Math.max(0, Math.min(1, v));

function computePose(rig, world, p, dt, time) {
  const J = { ...ZERO };
  const speed = Math.abs(p.vx);
  const a = p.anim;
  const air = !p.grounded;
  let snap = 18;

  // Базовое движение.
  if (!air && speed > 0.4) {
    rig.phase += speed * dt * 2.3;
    const run = speed > 3.2 ? 1 : 0;
    const s = Math.sin(rig.phase);
    const c = Math.cos(rig.phase);
    const legAmp = run ? 0.85 : 0.45;
    const armAmp = run ? 0.85 : 0.35;
    J.lThigh = -s * legAmp;
    J.rThigh = s * legAmp;
    J.lKnee = Math.max(0, c) * (run ? 1.3 : 0.6) + 0.1;
    J.rKnee = Math.max(0, -c) * (run ? 1.3 : 0.6) + 0.1;
    J.lArmX = s * armAmp;
    J.rArmX = -s * armAmp;
    J.lElbow = J.rElbow = run ? -1.05 : -0.35;
    J.torsoX = run ? 0.2 : 0.07;
    J.bodyY = Math.abs(c) * (run ? 0.055 : 0.025) - 0.02;
    J.cape = run ? 0.9 + Math.sin(time * 14) * 0.1 : 0.45;
    J.antenna = -speed * 0.06 + Math.sin(rig.phase * 2) * 0.06;
  } else if (!air) {
    // Осматривается, пока стоит.
    J.bodyY = Math.sin(time * 2.1) * 0.006;
    J.headY = Math.sin(time * 0.62) * 0.55 * smooth01(Math.sin(time * 0.21) * 3);
    J.headX = Math.sin(time * 1.3) * 0.03;
    J.antenna = Math.sin(time * 2.7) * 0.07;
    J.cape = 0.14 + Math.sin(time * 1.7) * 0.03;
  } else if (p.vy > 1) {
    J.lThigh = -0.65; J.lKnee = 1.1; J.rThigh = 0.15; J.rKnee = 0.55;
    J.lArmX = -0.9; J.rArmX = -0.35; J.lElbow = J.rElbow = -0.7;
    J.torsoX = 0.06; J.cape = 0.55; J.antenna = 0.2;
  } else {
    J.lThigh = -0.2; J.rThigh = 0.15; J.lKnee = 0.35; J.rKnee = 0.45;
    J.lArmX = -0.25; J.rArmX = -0.25; J.lArmZ = -1.0; J.rArmZ = 1.0; J.lElbow = J.rElbow = -0.4;
    J.torsoX = -0.04; J.cape = 1.5; J.antenna = -0.25; J.headX = 0.12;
  }

  if (p.carrying) {
    J.lArmX = J.rArmX = -1.35;
    J.lElbow = J.rElbow = -0.45;
    J.lArmZ = 0.12; J.rArmZ = -0.12;
    J.torsoX = -0.05;
  }

  if (a.takeoffT < 0.09 && air) {
    J.lKnee += 0.3; J.rKnee += 0.3; J.bodyY -= 0.04;
  }
  if (a.landT < 0.16 && !air) {
    const k = (1 - a.landT / 0.16) * smooth01(a.landImpact / 14);
    J.bodyY -= 0.14 * k;
    J.lThigh -= 0.6 * k; J.rThigh -= 0.6 * k;
    J.lKnee += 1.2 * k; J.rKnee += 1.2 * k;
    J.torsoX += 0.25 * k;
  }
  if (p.sliding) {
    J.torsoX = -0.16; J.headX = 0.15; J.headY = 0;
    J.lThigh = -0.75; J.lKnee = 1.35; J.rThigh = -0.2; J.rKnee = 0.8;
    J.lArmX = 1.9; J.lElbow = -0.2; J.rArmX = -0.5; J.rElbow = -0.8; J.lArmZ = -0.1; J.rArmZ = 0.3;
    J.cape = 1.7;
  }
  if (a.wallJumpT < 0.17) {
    J.lThigh = 0.75; J.rThigh = 0.5; J.lKnee = 0.15; J.rKnee = 0.5;
    J.lArmX = -1.4; J.rArmX = -0.9; J.torsoX = 0.3; J.cape = 1.1; snap = 40;
  }
  if (p.dashT > 0) {
    J.torsoX = 0.7; J.headX = -0.5; J.bodyY = -0.08;
    J.lArmX = 1.35; J.rArmX = 1.1; J.lElbow = J.rElbow = -0.25; J.lArmZ = -0.25; J.rArmZ = 0.25;
    J.lThigh = 0.5; J.lKnee = 0.6; J.rThigh = -0.4; J.rKnee = 0.9;
    J.cape = 1.45; J.antenna = -0.8; snap = 40;
  }
  if (a.pulseT < 0.38) {
    J.lArmZ = -1.35; J.rArmZ = 1.35; J.lArmX = -0.2; J.rArmX = -0.2;
    J.lElbow = J.rElbow = -0.1; J.torsoX = -0.12; J.headX = -0.1;
  }
  if (a.interactT < 0.28 && p.carrying) {
    // Подъём ячейки: присесть к полу и выпрямиться вместе с грузом.
    const k = 1 - a.interactT / 0.28;
    J.torsoX += 0.5 * k; J.bodyY -= 0.12 * k;
    J.lKnee += 0.9 * k; J.rKnee += 0.9 * k; J.lThigh -= 0.55 * k; J.rThigh -= 0.55 * k;
    J.lArmX += 0.7 * k; J.rArmX += 0.7 * k; snap = 40;
  }
  if (a.interactT < 0.32 && !p.carrying) {
    J.torsoX = 0.45; J.headX = 0.2; J.lArmX = J.rArmX = -1.2; J.lElbow = J.rElbow = -0.35;
    J.lKnee += 0.45; J.rKnee += 0.45; J.lThigh -= 0.3; J.rThigh -= 0.3; J.bodyY -= 0.06;
  }
  if (a.activateT < 1.8) {
    J.rArmX = -2.75; J.rElbow = -0.25; J.rArmZ = 0.25; J.headX = -0.25; J.torsoX = -0.05;
  }
  if (a.recoilT < 0.3) {
    J.torsoX = -0.5; J.headX = -0.35; J.lArmX = -1.3; J.rArmX = -1.0; J.lThigh = -0.4; J.lKnee = 0.6;
    snap = 35;
  }

  let dim = 0;
  if (world.state === 'shutdown') {
    const s = smooth01(world.stateTime / 0.45);
    J.torsoX = 0.65 * s; J.headX = 0.75 * s; J.headY = 0;
    J.lThigh = -1.05 * s; J.rThigh = -0.9 * s; J.lKnee = 1.9 * s; J.rKnee = 1.75 * s;
    J.bodyY = -0.27 * s; J.lArmX = 0.2; J.rArmX = 0.25; J.lElbow = J.rElbow = -0.2; J.cape = 0.1;
    dim = s;
  } else if (world.state === 'reboot' || a.rebootT < 0.9) {
    const r = smooth01((world.state === 'reboot' ? world.stateTime : a.rebootT) / 0.85);
    const s = 1 - r * r * (3 - 2 * r);
    J.torsoX = 0.65 * s; J.headX = 0.75 * s;
    J.lThigh = -1.05 * s; J.rThigh = -0.9 * s; J.lKnee = 1.9 * s; J.rKnee = 1.75 * s;
    J.bodyY = -0.27 * s;
    dim = r < 0.35 ? 1 : (Math.sin(r * 34) > 0 ? 0 : 0.6) * (1 - r);
  }
  if (world.state === 'liftSequence' && world.stateTime > 9.3) {
    J.headX = -0.4; J.torsoX = -0.08; J.headY = 0;
  }
  return { J, snap, dim };
}

export function poseILO(rig, world, dt, time, reducedMotion) {
  const p = world.player;
  const { J, snap, dim } = computePose(rig, world, p, dt, time);
  const k = 1 - Math.exp(-snap * dt);
  const cur = rig.joints;
  for (const key of Object.keys(J)) {
    cur[key] = cur[key] === undefined ? J[key] : cur[key] + (J[key] - cur[key]) * k;
  }
  rig.body.position.y = cur.bodyY;
  rig.torso.rotation.x = cur.torsoX;
  rig.head.rotation.x = cur.headX - cur.torsoX * 0.3;
  rig.head.rotation.y = cur.headY;
  rig.legL.hip.rotation.x = cur.lThigh;
  rig.legL.knee.rotation.x = cur.lKnee;
  rig.legL.ankle.rotation.x = -(cur.lThigh + cur.lKnee) * (p.grounded ? 1 : 0.4);
  rig.legR.hip.rotation.x = cur.rThigh;
  rig.legR.knee.rotation.x = cur.rKnee;
  rig.legR.ankle.rotation.x = -(cur.rThigh + cur.rKnee) * (p.grounded ? 1 : 0.4);
  rig.armL.shoulder.rotation.set(cur.lArmX, 0, cur.lArmZ);
  rig.armL.elbow.rotation.x = cur.lElbow;
  rig.armR.shoulder.rotation.set(cur.rArmX, 0, cur.rArmZ);
  rig.armR.elbow.rotation.x = cur.rElbow;
  const motion = reducedMotion ? 0.5 : 1;
  rig.cape[0].rotation.x = cur.cape * 0.55 * motion;
  rig.cape[1].rotation.x = cur.cape * 0.28 * motion;
  rig.cape[2].rotation.x = cur.cape * 0.18 * motion + Math.sin(time * 11) * 0.06 * cur.cape * motion;
  rig.cape[3].rotation.x = cur.cape * 0.15 * motion + Math.sin(time * 11 + 1) * 0.1 * cur.cape * motion;
  rig.antenna.rotation.x = cur.antenna * 0.5 * motion;
  rig.antennaTop.rotation.x = cur.antenna * 0.6 * motion;

  // Разворот по направлению взгляда (трёхчетвертной, чтобы линза была видна).
  const targetYaw = p.facing * (Math.PI / 2 - 0.42);
  rig.yawAngle += (targetYaw - rig.yawAngle) * (1 - Math.exp(-16 * dt));
  rig.yaw.rotation.y = rig.yawAngle;

  // Свечение линзы, модуля и антенны — узнаваемость в темноте.
  const pulseBoost = p.anim.pulseT < 0.3 ? 1 : 0;
  const shimmer = 0.92 + Math.sin(time * 3.1) * 0.08;
  rig.lensMat.color.setHex(PAL.lens).multiplyScalar((1 - dim * 0.85) * shimmer);
  rig.coreMat.color.setHex(PAL.core).multiplyScalar((1 - dim * 0.85) * (0.75 + 0.25 * (p.energy / 100)));
  if (pulseBoost) rig.coreMat.color.setHex(0xffffff);
  rig.core.scale.setScalar(pulseBoost ? 1.5 : 1);
  rig.tipMat.color.setHex(PAL.core).multiplyScalar(1 - dim * 0.9);

  const hurt = p.anim.recoilT < 0.25;
  const blink = p.immuneT > 0 && world.state === 'play' && Math.floor(time * 14) % 2 === 0;
  rig.chassisMat.emissive.setHex(hurt ? 0x8a2a14 : blink ? 0x3a4048 : 0x151515);
}
