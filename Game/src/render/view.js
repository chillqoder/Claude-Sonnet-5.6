// Отображение мира. Только читает состояние симуляции и проигрывает эффекты по событиям.
import * as THREE from '../../vendor/three/three.module.js';
import { PAL } from './palette.js';
import { createTextures, glowTexture } from './textures.js';
import { createModelMaterials, voxelMesh } from './voxel.js';
import { buildTerrain } from './terrain.js';
import { buildBackdrop } from './backdrop.js';
import { createILO, poseILO } from './ilo.js';
import {
  createSkitter, updateSkitterView, createDrone, updateDroneView, createSentinel, updateSentinelView,
} from './machines-view.js';
import * as Props from './props.js';
import { Effects } from './effects.js';
import { CameraRig } from './camera.js';
import { evalCondition } from '../sim/world.js';
import { tileSolid, solidRayDistance } from '../sim/physics.js';
import { sentinelBeamRect } from '../sim/enemies.js';
import { TUNING as T } from '../config.js';

const MAX_LIGHTS = 6;
const lerp = (a, b, t) => a + (b - a) * t;

export class GameView {
  constructor(canvas, level) {
    this.level = level;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PAL.bg);
    this.scene.fog = new THREE.Fog(PAL.bg, 30, 60);
    this.rig = new CameraRig(level);
    this.reducedMotion = false;
    this.touch = false;
    this.time = 0;
    this.prev = null;
    this.recede = 0;

    this.textures = createTextures();
    this.glow = glowTexture();
    this.materials = createModelMaterials();

    // Свет: общий холодный, мягкий направленный и пул из нескольких точечных.
    this.hemi = new THREE.HemisphereLight(0x9cc0dc, 0x2a2622, 2.0);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xcfe0f0, 1.35);
    this.sun.position.set(-4, 9, 12);
    this.scene.add(this.sun);
    this.tint = new THREE.Color();
    this.lightPool = Array.from({ length: MAX_LIGHTS }, () => {
      const light = new THREE.PointLight(0xffffff, 0, 12, 1.7);
      this.scene.add(light);
      return light;
    });
    this.iloLight = new THREE.PointLight(0x9fe8f4, 3.2, 5.5, 1.8);
    this.scene.add(this.iloLight);

    this.terrain = buildTerrain(level, this.textures);
    this.scene.add(this.terrain.group);
    this.backdrop = buildBackdrop(level, this.textures, this.glow);
    this.scene.add(this.backdrop.group);

    this.buildEntities();
    this.effects = new Effects(this.scene);
  }

  buildEntities() {
    const level = this.level;
    const m = this.materials;
    const add = (view) => {
      this.scene.add(view.root);
      return view;
    };

    this.ilo = createILO(m);
    this.scene.add(this.ilo.root);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 0.7),
      new THREE.MeshBasicMaterial({ map: this.glow, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.scene.add(this.shadow);

    this.enemies = {};
    for (const def of level.enemies) {
      const view = def.type === 'skitter' ? createSkitter(m, this.glow) : def.type === 'drone' ? createDrone(m, this.glow) : createSentinel(m, def);
      this.enemies[def.id] = add(view);
    }
    this.cells = Object.fromEntries(level.cells.map((c) => [c.id, add(Props.createCell(m))]));
    this.sockets = Object.fromEntries(level.sockets.map((s) => {
      const view = add(Props.createSocket(m));
      view.root.position.set(s.x, s.y, -0.05);
      return [s.id, view];
    }));
    this.switches = Object.fromEntries(level.switches.map((s) => {
      const view = add(Props.createSwitch(m, s.kind));
      view.root.position.set(s.x, s.y, 0);
      return [s.id, view];
    }));
    this.relays = Object.fromEntries(level.relays.map((r) => {
      let floor = Math.floor(r.y);
      while (floor > 0 && level.grid.material(Math.floor(r.x), floor - 1) === 0) floor -= 1;
      return [r.id, add(Props.createRelay(m, r, floor))];
    }));
    this.stations = Object.fromEntries(level.stations.map((s) => {
      const view = add(Props.createStation(m));
      view.root.position.set(s.x, s.y, 0);
      return [s.id, view];
    }));
    this.archives = Object.fromEntries(level.archives.map((a) => {
      const view = add(Props.createArchive());
      view.root.position.set(a.x, a.y, -0.1);
      return [a.id, view];
    }));
    this.caches = Object.fromEntries(level.caches.map((c) => {
      const view = add(Props.createCache(m));
      view.root.position.set(c.x, c.y, -0.1);
      return [c.id, view];
    }));
    this.shutters = Object.fromEntries(level.shutters.map((s) => [s.id, add(Props.createShutter(m, s))]));
    this.platforms = Object.fromEntries(level.platforms.map((p) => [p.id, add(Props.createPlatform(m, p, p.id === 'counterweightLift'))]));
    this.vents = Object.fromEntries(level.vents.map((v) => [v.id, add(Props.createVent(m, v))]));
    this.presses = Object.fromEntries(level.presses.map((p) => [p.id, add(Props.createPress(m, p))]));
    if (level.lift) {
      this.finalLift = add(Props.createFinalLift(m, level.lift));
      this.console = add(Props.createConsole(m, level.lift));
    }

    // Направляющие переправы и канатные рельсы.
    const raft = level.platforms.find((p) => p.id === 'crossing');
    if (raft) {
      const length = raft.to[0] + raft.w - raft.from[0];
      const rail = voxelMesh([[raft.from[0] + length / 2, raft.from[1] - 0.62, -0.62, length, 0.1, 0.1, PAL.bronze]], m.solid);
      this.scene.add(rail);
    }

    // Противовес защёлки: тяжёлый блок, падающий после включения.
    this.weight = new THREE.Group();
    this.weight.add(voxelMesh([
      [0, 0, 0, 1.2, 1.5, 0.6, 0x57504a], [0, 0.45, 0.31, 1.0, 0.14, 0.03, PAL.amber],
      [0, -0.45, 0.31, 1.0, 0.14, 0.03, PAL.charcoal], [0, 4.6, 0, 0.1, 7.8, 0.1, PAL.bronze],
    ], m.solid));
    this.weight.position.set(171.1, 12.4, -1.05);
    this.weightY = 12.4;
    this.scene.add(this.weight);

    // Проводники: тусклые без питания, янтарные под напряжением, бирюзовые после импульса.
    this.conduits = level.conduits.map((line) => {
      const material = new THREE.MeshBasicMaterial({ color: 0x4a3c28 });
      const group = new THREE.Group();
      const segments = [];
      for (let i = 0; i + 1 < line.points.length; i++) {
        const [ax, ay] = line.points[i];
        const [bx, by] = line.points[i + 1];
        const len = Math.hypot(bx - ax, by - ay);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, 0.11, 0.1), material);
        seg.position.set((ax + bx) / 2, (ay + by) / 2, -0.55);
        seg.rotation.z = Math.atan2(by - ay, bx - ax);
        group.add(seg);
        segments.push({ ax, ay, bx, by, len });
        const joint = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.14), material);
        joint.position.set(bx, by, -0.55);
        group.add(joint);
      }
      const dots = [0, 1, 2].map(() => {
        const dot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.17, 0.12), new THREE.MeshBasicMaterial({ color: 0xfff0c8 }));
        dot.visible = false;
        group.add(dot);
        return dot;
      });
      this.scene.add(group);
      return { line, material, dots, segments, total: segments.reduce((s, g) => s + g.len, 0) };
    });

    // Луч стража, прицел дрона, снаряды.
    const beamMat = (hex, opacity) => new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity, depthWrite: false });
    this.beamCore = new THREE.Mesh(new THREE.BoxGeometry(1, 0.14, 0.14), beamMat(0xfff2d0, 1));
    this.beamGlow = new THREE.Mesh(new THREE.BoxGeometry(1, T.beamHalf * 2, 0.3), beamMat(PAL.hazard, 0.72));
    this.laneDashes = Array.from({ length: 30 }, () => new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.05), beamMat(PAL.hazard, 0.95)));
    this.aimDashes = Object.fromEntries(level.enemies.filter((e) => e.type === 'drone').map((e) => [
      e.id,
      Array.from({ length: 30 }, () => new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.035), beamMat(PAL.amber, 0.95))),
    ]));
    this.scene.add(this.beamCore, this.beamGlow, ...this.laneDashes, ...Object.values(this.aimDashes).flat());
    this.bolts = Array.from({ length: 8 }, () => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), new THREE.MeshBasicMaterial({ color: 0xfff0c0 })));
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: PAL.hazard, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.set(0.9, 0.9, 1);
      g.add(halo);
      g.visible = false;
      this.scene.add(g);
      return g;
    });

    this.signs = [];
    this.buildSigns();
  }

  buildSigns() {
    for (const sign of this.signs) {
      this.scene.remove(sign);
      sign.geometry.dispose();
      sign.material.map.dispose();
      sign.material.dispose();
    }
    this.signs = this.level.signs.map((def) => {
      const mesh = Props.createSign(def, this.touch);
      this.scene.add(mesh);
      return mesh;
    });
  }

  setTouch(touch) {
    if (touch === this.touch) return;
    this.touch = touch;
    this.buildSigns();
  }

  resize(width, height) {
    this.renderer.setSize(width, height, false);
    this.rig.setViewport(width, height);
  }

  // Предыдущие позиции для плавной отрисовки между шагами 1/120 с.
  capture(world) {
    this.prev = {
      x: world.player.x,
      y: world.player.y,
      lift: world.lift?.y,
      platforms: Object.fromEntries(Object.entries(world.platforms).map(([k, v]) => [k, [v.x, v.y]])),
    };
  }

  reset(world) {
    this.prev = null;
    this.effects.clear();
    this.ilo.joints = {};
    this.ilo.yawAngle = world.player.facing * 1.15;
    this.rig.snap(world);
    for (const view of Object.values(this.enemies)) if ('lastX' in view) view.lastX = null;
    this.weightY = world.switches.latch ? 9.6 : 12.4;
  }

  handleEvent(ev, world) {
    const fx = this.effects;
    switch (ev.type) {
      case 'begin':
      case 'reboot':
        this.reset(world);
        break;
      case 'pulse':
        fx.pulse(world, ev.x, ev.y);
        break;
      case 'shield':
        fx.shield(ev.x, ev.y);
        fx.burst(ev.x, ev.y + 0.8, { count: 14, colors: [PAL.teal, 0xd9fff8], speed: 3.4, life: 0.35, size: 0.1, gravity: 2 });
        this.rig.shake(0.06);
        break;
      case 'damage':
        fx.burst(ev.x, ev.y + 0.8, { count: 12, colors: [PAL.hazard, PAL.ceramic, PAL.amber], speed: 3.5, life: 0.5 });
        this.rig.shake(0.14);
        break;
      case 'seamBreak': {
        const r = ev.rect;
        const colors = ev.kind === 'amber' ? [PAL.amber, 0xffe0a0, 0x9a5f22] : [PAL.rock, 0x6a7886, PAL.bronze];
        for (let y = r.y0; y < r.y1; y++) {
          for (let x = r.x0; x < r.x1; x++) fx.burst(x + 0.5, y + 0.5, { count: 9, colors, speed: 3.6, life: 0.65, size: 0.17, up: 1.5 });
        }
        this.rig.shake(0.07);
        break;
      }
      case 'dashStop':
        fx.burst(ev.x, ev.y + 0.7, { count: 6, colors: [PAL.edge], speed: 2, life: 0.3, size: 0.08 });
        break;
      case 'land':
        if (ev.speed > 9) fx.burst(ev.x, ev.y + 0.08, { count: 8, colors: [0x8b9aa8, 0x5a6876], speed: 1.8, life: 0.35, size: 0.08, gravity: 3, up: 0.6 });
        break;
      case 'walljump':
        fx.burst(ev.x + ev.side * 0.4, ev.y + 0.3, { count: 7, colors: [PAL.grip, 0xfff0c8], speed: 2.4, life: 0.3, size: 0.07 });
        break;
      case 'disable':
        fx.burst(ev.x, ev.y + 0.4, { count: 18, colors: [PAL.core, PAL.amber, PAL.steel], speed: 3.8, life: 0.7, size: 0.12 });
        break;
      case 'stun':
        fx.burst(ev.x, ev.y + 0.45, { count: 10, colors: [PAL.core, 0xffffff], speed: 2.6, life: 0.3, size: 0.08, gravity: 0 });
        break;
      case 'deflect':
        fx.burst(ev.x - 0.3, ev.y, { count: 8, colors: [PAL.steel, 0xffffff], speed: 2.5, life: 0.25, size: 0.09, gravity: 0 });
        break;
      case 'boltHit':
        fx.burst(ev.x, ev.y, { count: 8, colors: [PAL.hazard, 0xfff0c0], speed: 2.4, life: 0.3, size: 0.08 });
        break;
      case 'splash':
        fx.burst(ev.x, ev.y, { count: 22, colors: [PAL.waterLine, 0x2a6a7a, 0xc8f4fa], speed: 3.5, life: 0.7, size: 0.11, up: 3 });
        break;
      case 'pressSlam':
        fx.burst(ev.x, ev.y + 0.1, { count: 16, colors: [0x8b8478, 0x5a554e], speed: 3.2, life: 0.45, size: 0.11, gravity: 6, up: 0.8 });
        if (Math.abs(world.player.x - ev.x) < 12) this.rig.shake(0.1);
        break;
      case 'cellReturn':
        fx.burst(ev.x, ev.y + 0.4, { count: 16, colors: [PAL.amber, PAL.teal], speed: 2, life: 0.6, size: 0.09, gravity: -1 });
        break;
      case 'insert':
        fx.burst(ev.x, ev.y + 0.5, { count: 14, colors: [PAL.amber, 0xfff0c8], speed: 2.6, life: 0.5, size: 0.09, gravity: 1 });
        break;
      case 'relay':
        fx.burst(ev.x, ev.y, { count: 30, colors: [PAL.core, PAL.amber, 0xffffff], speed: 4.2, life: 1.0, size: 0.12, gravity: 0.5 });
        break;
      case 'station':
        if (ev.changed) fx.burst(ev.x, ev.y + 0.3, { count: 14, colors: [PAL.teal, 0xd9fff8], speed: 1.8, life: 0.7, size: 0.08, gravity: -2 });
        break;
      case 'archive':
      case 'cache':
        fx.burst(ev.x, ev.y + 0.7, { count: 14, colors: [PAL.core, PAL.teal, 0xffffff], speed: 2.2, life: 0.6, size: 0.08, gravity: -1 });
        break;
      default:
        break;
    }
  }

  updateLights(world) {
    const anchors = [];
    const lampColors = { warm: 0xffb45e, cyan: 0x62dbe8, hazard: 0xff6a40, dawn: 0xffd0a0 };
    for (const lamp of this.level.lamps) anchors.push({ x: lamp.x, y: lamp.y - 0.3, color: lampColors[lamp.color] ?? 0xffffff, power: 14 });
    for (const r of this.level.relays) {
      anchors.push({ x: r.x, y: r.y, color: world.relays[r.id] ? 0xffc070 : 0x55c8d8, power: world.relays[r.id] ? 22 : 7 });
    }
    for (const s of this.level.stations) {
      anchors.push({ x: s.x, y: s.y + 1, color: PAL.teal, power: world.station === s.id ? 8 : 3 });
    }
    const cx = this.rig.x;
    const cy = this.rig.y;
    anchors.sort((a, b) => Math.hypot(a.x - cx, (a.y - cy) * 1.4) - Math.hypot(b.x - cx, (b.y - cy) * 1.4));
    this.lightPool.forEach((light, i) => {
      const a = anchors[i];
      if (!a) {
        light.intensity = 0;
        return;
      }
      light.position.set(a.x, a.y, 1.1);
      light.color.setHex(a.color);
      light.intensity = a.power * (1 - this.recede);
    });
    const p = this.ilo.root.position;
    this.iloLight.position.set(p.x, p.y + 1.1, 1.2);
  }

  shadowY(world, x, y) {
    for (let ty = Math.floor(y - 0.001); ty >= Math.floor(y) - 8; ty--) {
      if (tileSolid(world, Math.floor(x), ty)) return ty + 1;
    }
    for (const def of this.level.platforms) {
      const s = world.platforms[def.id];
      if (x > s.x && x < s.x + def.w && s.y <= y + 0.05) return s.y;
    }
    return null;
  }

  syncEntities(world, alpha, dt) {
    const t = this.time;
    const p = world.player;
    const prev = this.prev;
    const near = prev && Math.abs(prev.x - p.x) < 1.5 && Math.abs(prev.y - p.y) < 1.5;
    const px = near ? lerp(prev.x, p.x, alpha) : p.x;
    const py = near ? lerp(prev.y, p.y, alpha) : p.y;
    this.playerDraw = { x: px, y: py };

    this.ilo.root.position.set(px, py, 0);
    if (world.state !== 'paused') poseILO(this.ilo, world, dt, t, this.reducedMotion);
    this.ilo.root.visible = !(world.state === 'shutdown' && world.shutdownReason === 'water' && world.stateTime > 0.25);

    const ground = this.shadowY(world, px, py + 0.05);
    this.shadow.visible = ground !== null;
    if (ground !== null) {
      const h = Math.max(0, py - ground);
      this.shadow.position.set(px, ground + 0.015, 0.05);
      this.shadow.scale.setScalar(Math.max(0.45, 1 - h * 0.09));
      this.shadow.material.opacity = Math.max(0.12, 0.55 - h * 0.07);
    }

    for (const def of this.level.enemies) {
      const e = world.enemies[def.id];
      const view = this.enemies[def.id];
      if (e.type === 'skitter') updateSkitterView(view, e, dt, t);
      else if (e.type === 'drone') updateDroneView(view, e, dt, t);
      else updateSentinelView(view, e, dt, t);
    }

    for (const def of this.level.cells) {
      const cell = world.cells[def.id];
      const view = this.cells[def.id];
      if (cell.carried) {
        view.root.position.set(px + p.facing * 0.5, py + 0.55 + (p.grounded ? Math.abs(Math.sin(this.ilo.phase)) * 0.03 : 0), 0.18);
        view.root.scale.setScalar(0.82);
      } else {
        view.root.position.set(cell.x, cell.y + (cell.socket ? 0.12 : 0), cell.socket ? -0.02 : 0);
        view.root.scale.setScalar(1);
      }
      view.core.material.color.setHex(cell.socket ? 0xffd68a : PAL.amber);
    }
    for (const def of this.level.sockets) Props.updateSocketView(this.sockets[def.id], !!world.sockets[def.id].cell, t);
    for (const def of this.level.switches) Props.updateSwitchView(this.switches[def.id], world.switches[def.id], dt, t);
    for (const def of this.level.relays) {
      const powered = !def.needsSocket || !!world.sockets[def.needsSocket].cell;
      Props.updateRelayView(this.relays[def.id], world.relays[def.id], powered, dt, t);
    }
    for (const def of this.level.stations) Props.updateStationView(this.stations[def.id], world.station === def.id, t);
    for (const def of this.level.archives) {
      Props.updateArchiveView(this.archives[def.id], world.archives[def.id], !!world.highlights[`archive:${def.id}`], t);
    }
    for (const def of this.level.caches) {
      Props.updateCacheView(this.caches[def.id], world.caches[def.id], !!world.highlights[`cache:${def.id}`], dt, t);
    }
    for (const def of this.level.shutters) Props.updateShutterView(this.shutters[def.id], world.shutters[def.id].open);
    for (const def of this.level.platforms) {
      const s = world.platforms[def.id];
      const q = prev?.platforms[def.id];
      const x = q && Math.abs(q[0] - s.x) < 0.5 ? lerp(q[0], s.x, alpha) : s.x;
      const y = q && Math.abs(q[1] - s.y) < 0.5 ? lerp(q[1], s.y, alpha) : s.y;
      Props.updatePlatformView(this.platforms[def.id], { x, y }, evalCondition(world, def.power));
    }
    for (const def of this.level.vents) Props.updateVentView(this.vents[def.id], world.vents[def.id], t);
    for (const def of this.level.presses) Props.updatePressView(this.presses[def.id], world.presses[def.id], t);
    if (this.finalLift) {
      const liftY = prev && Math.abs(prev.lift - world.lift.y) < 0.5 ? lerp(prev.lift, world.lift.y, alpha) : world.lift.y;
      const powered = !!(world.relays.A && world.relays.B && world.relays.C);
      Props.updateFinalLiftView(this.finalLift, this.level.lift, { y: liftY, barrier: world.lift.barrier }, powered);
      Props.updateConsoleView(this.console, world.relays, t);
    }

    const weightTarget = world.switches.latch ? 9.6 : 12.4;
    this.weightY += (weightTarget - this.weightY) * (1 - Math.exp(-3.5 * dt));
    this.weight.position.y = this.weightY;

    for (const [id, seam] of this.terrain.seams) {
      seam.holder.visible = !world.seams[id];
      const h = world.highlights[`seam:${id}`];
      seam.outline.visible = !!h && !world.seams[id];
      if (h) seam.glow.opacity = Math.min(1, h) * (0.65 + Math.sin(t * 7) * 0.3);
    }

    for (const c of this.conduits) {
      const powered = evalCondition(world, c.line.power);
      const lit = world.highlights[`conduit:${c.line.id}`];
      c.material.color.setHex(lit ? (Math.floor(t * 6) % 2 ? PAL.core : 0x7fd8e4) : powered ? PAL.amber : 0x4a3c28);
      c.dots.forEach((dot, i) => {
        dot.visible = powered && !this.reducedMotion;
        if (!dot.visible) return;
        let d = (t * 2.6 + (i * c.total) / c.dots.length) % c.total;
        for (const s of c.segments) {
          if (d <= s.len) {
            const k = d / s.len;
            dot.position.set(s.ax + (s.bx - s.ax) * k, s.ay + (s.by - s.ay) * k, -0.5);
            break;
          }
          d -= s.len;
        }
      });
    }

    this.syncBeams(world, t);
    this.bolts.forEach((view, i) => {
      const b = world.bolts[i];
      view.visible = !!b;
      if (b) {
        view.position.set(b.x, b.y, 0.15);
        view.rotation.z = t * 9;
      }
    });
    // На титульном экране таблички не нужны: там название и управление.
    for (const sign of this.signs) sign.visible = world.state !== 'title' && Math.abs(sign.position.x - this.rig.x) < this.rig.halfW + 6;
  }

  syncBeams(world, t) {
    this.beamCore.visible = false;
    this.beamGlow.visible = false;
    for (const d of this.laneDashes) d.visible = false;
    for (const def of this.level.enemies) {
      const e = world.enemies[def.id];
      if (e.type === 'sentinel') {
        const rect = sentinelBeamRect(e, def);
        if (!rect) continue;
        const len = rect.x1 - rect.x0;
        const cx = (rect.x0 + rect.x1) / 2;
        if (e.state === 'firing') {
          this.beamCore.visible = this.beamGlow.visible = true;
          this.beamCore.position.set(cx, def.y, 0.12);
          this.beamGlow.position.set(cx, def.y, 0.08);
          this.beamCore.scale.x = this.beamGlow.scale.x = len;
          this.beamGlow.scale.y = 1 + Math.sin(t * 40) * 0.08;
        } else {
          this.laneDashes.forEach((dash, i) => {
            const x = def.x + def.dir * (0.3 + i * 0.52);
            dash.visible = Math.abs(x - def.x) < len && (i + Math.floor(t * 10)) % 3 !== 0;
            dash.position.set(x, def.y, 0.3);
          });
        }
      }
      if (e.type === 'drone') {
        const dashes = this.aimDashes[def.id];
        const aiming = e.state === 'aim';
        const x0 = e.x;
        const y0 = e.y - e.sag;
        const reach = aiming ? solidRayDistance(world, x0, y0, e.aim, T.droneRange) : 0;
        const locked = aiming && e.t >= T.droneAim - T.droneAimLock;
        dashes.forEach((dash, i) => {
          const d = 0.55 + i * 0.34;
          dash.visible = aiming && d < reach && (locked || (i + Math.floor(t * 12)) % 2 === 0);
          dash.position.set(x0 + Math.cos(e.aim) * d, y0 + Math.sin(e.aim) * d, 0.25);
          dash.rotation.z = e.aim;
          dash.material.color.setHex(locked ? PAL.hazard : PAL.amber);
          dash.scale.y = locked ? 1.8 : 1;
        });
      }
    }
  }

  render(world, alpha, dt) {
    if (world.state !== 'paused') this.time += dt;
    this.syncEntities(world, alpha, dt);
    const frozen = world.state === 'paused';
    this.effects.setTarget(world.target);
    if (!frozen) this.effects.update(dt, this.time, world, this.rig, this.reducedMotion);
    this.rig.update(world, this.playerDraw.x, this.playerDraw.y, frozen ? 0 : dt, this.reducedMotion);
    this.backdrop.update(this.time, this.rig.x);
    const dawn = world.state === 'liftSequence' ? Math.max(0, Math.min(1, (world.stateTime - 3.6) / 2.6)) : world.state === 'complete' ? 1 : 0;
    // Финал: подземный свет отступает по мере подъёма, его сменяет тёплый рассвет.
    this.recede = world.state === 'liftSequence' ? Math.max(0, Math.min(1, (world.stateTime - 1.2) / 3.2)) : world.state === 'complete' ? 1 : 0;
    this.hemi.intensity = 2.0 * (1 - 0.45 * this.recede) + 1.2 * dawn;
    this.hemi.color.setHex(0x9cc0dc).lerp(this.tint.setHex(0xffd9b4), dawn);
    this.sun.intensity = 1.35 + 0.9 * dawn;
    this.sun.color.setHex(0xcfe0f0).lerp(this.tint.setHex(0xffb877), dawn);
    this.updateLights(world);
    this.backdrop.setDawn(dawn);
    this.scene.fog.near = this.rig.dist + 3;
    this.scene.fog.far = this.rig.dist + 26;
    this.renderer.render(this.scene, this.rig.camera);
  }
}
