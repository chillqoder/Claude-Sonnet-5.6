// Взаимодействие (ячейки, гнёзда, рубильники, находки, лифт), станции, реле, отклики на импульс.
import { TUNING as T } from '../config.js';
import { tileSolid, seamAt, boxBlocked, overlaps } from './physics.js';
import { evalCondition, commit } from './world.js';
import { playerBox } from './player.js';
import { pulseReaches } from './abilities.js';
import { stunEnemy, disableEnemy, enemyCenter } from './enemies.js';
import { cellBox, ventRect } from './machines.js';

const REACH_Y = 1.3;

function within(p, x, y, reach = T.interactReach) {
  return Math.abs(p.x - x) <= reach && Math.abs(p.y - y) <= REACH_Y;
}

function nearest(p, list) {
  let best = null;
  let bestD = Infinity;
  for (const item of list) {
    const d = Math.abs(p.x - item.x) + Math.abs(p.y - item.y) * 0.5;
    if (d < bestD) {
      best = item;
      bestD = d;
    }
  }
  return best;
}

// Безопасное место для ячейки перед ILO или null.
export function placementSpot(world) {
  const p = world.player;
  if (!p.grounded) return null;
  const grid = world.level.grid;
  for (const off of [p.facing * 0.85, p.facing * 0.62]) {
    const cx = p.x + off;
    const box = { x0: cx - 0.35, x1: cx + 0.35, y0: p.y, y1: p.y + 0.7 };
    if (boxBlocked(world, box)) continue;
    const under = Math.floor(p.y - 0.05);
    const supported = [box.x0 + 0.02, box.x1 - 0.02].every((x) => {
      const tx = Math.floor(x);
      return tileSolid(world, tx, under) && !seamAt(world, tx, under) && grid.inside(tx, under);
    });
    if (!supported) continue;
    if (world.level.vents.some((v) => overlaps(box, ventRect(v)))) continue;
    if (world.level.presses.some((d) => box.x1 > d.x && box.x0 < d.x + d.w && p.y >= d.yDown - 1 && p.y < d.yUp)) continue;
    if (world.level.sockets.some((s) => Math.abs(s.x - cx) < 0.75 && Math.abs(s.y - p.y) < 0.5)) continue;
    const crowded = Object.values(world.cells).some((c) => !c.carried && !c.socket && overlaps(box, cellBox(c)));
    if (crowded) continue;
    return { x: cx, y: p.y };
  }
  return null;
}

// Ячейка, унесённая за пределы своей камеры, возвращается в колыбель — иначе её
// можно было бы оставить за провалом, который с грузом не преодолеть.
export function updateCellTethers(world) {
  const p = world.player;
  for (const def of world.level.cells) {
    const h = def.home;
    const cell = world.cells[def.id];
    if (!h || cell.socket) continue;
    const at = cell.carried ? p : cell;
    if (at.x >= h.x0 && at.x <= h.x1 && at.y >= h.y0 && at.y <= h.y1) continue;
    if (cell.carried) p.carrying = null;
    cell.carried = false;
    cell.x = def.x;
    cell.y = def.y;
    world.events.push({ type: 'cellReturn', id: def.id, x: def.x, y: def.y });
  }
}

export function liftReady(world) {
  return !!(world.relays.A && world.relays.B && world.relays.C);
}

export function inBoardingArea(world) {
  const lift = world.level.lift;
  if (!lift) return false;
  const p = world.player;
  const b = lift.boarding;
  return p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;
}

// Приоритет: гнездо для несомой ячейки → свободная ячейка → вынимаемая ячейка → прочее.
export function findInteraction(world) {
  const p = world.player;
  const level = world.level;
  if (p.carrying) {
    const sockets = level.sockets.filter((s) => !world.sockets[s.id].cell && within(p, s.x, s.y));
    const s = nearest(p, sockets);
    if (s) return { type: 'insert', id: s.id, x: s.x, y: s.y, label: 'Insert Cell' };
    const spot = placementSpot(world);
    return { type: 'place', x: spot?.x ?? p.x + p.facing * 0.85, y: spot?.y ?? p.y, label: 'Set Down Cell', blocked: !spot };
  }
  const loose = Object.values(world.cells).filter((c) => !c.carried && !c.socket && within(p, c.x, c.y));
  const cell = nearest(p, loose);
  if (cell) return { type: 'pickup', id: cell.id, x: cell.x, y: cell.y, label: 'Pick Up Cell' };

  const filled = level.sockets.filter((s) => {
    if (!world.sockets[s.id].cell || !within(p, s.x, s.y)) return false;
    const locked = level.relays.some((r) => r.needsSocket === s.id && world.relays[r.id]);
    return !locked;
  });
  const socket = nearest(p, filled);
  if (socket) return { type: 'remove', id: socket.id, x: socket.x, y: socket.y, label: 'Remove Cell' };

  const others = [];
  for (const sw of level.switches) {
    if (!world.switches[sw.id] && within(p, sw.x, sw.y)) others.push({ type: 'switch', id: sw.id, x: sw.x, y: sw.y, label: sw.label });
  }
  for (const c of level.caches) {
    if (!world.caches[c.id] && within(p, c.x, c.y)) others.push({ type: 'cache', id: c.id, x: c.x, y: c.y, label: 'Salvage Cache' });
  }
  for (const a of level.archives) {
    if (!world.archives[a.id] && within(p, a.x, a.y)) others.push({ type: 'archive', id: a.id, x: a.x, y: a.y, label: 'Recover Archive' });
  }
  const lift = level.lift;
  if (lift && within(p, lift.consoleX, lift.consoleY, 1.5)) {
    others.push({
      type: 'console', id: 'console', x: lift.consoleX, y: lift.consoleY,
      label: liftReady(world) ? 'Activate Lift' : 'Lift Offline',
    });
  }
  return nearest(p, others);
}

export function startLiftSequence(world) {
  const p = world.player;
  if (world.state !== 'play' || !liftReady(world) || !inBoardingArea(world) || world.lift.y !== world.level.lift.y) return false;
  world.state = 'liftSequence';
  world.stateTime = 0;
  p.vx = 0;
  p.vy = 0;
  p.dashT = 0;
  world.bolts = [];
  world.pulse = null;
  // Результат фиксируется ровно один раз, часы дальше не идут.
  const count = (o) => Object.values(o).filter(Boolean).length;
  world.result = {
    serial: ++world.resultSerial,
    time: world.stats.clock,
    recoveries: world.stats.recoveries,
    archives: count(world.archives),
    archivesTotal: world.level.archives.length,
    caches: count(world.caches),
    cachesTotal: world.level.caches.length,
    disabled: Object.values(world.enemies).filter((e) => e.state === 'disabled').length,
    machinesTotal: world.level.enemies.length,
    relays: { ...world.relays },
    fullArchive: count(world.archives) === world.level.archives.length,
  };
  world.events.push({ type: 'result', result: world.result });
  world.events.push({ type: 'liftStart' });
  return true;
}

export function interact(world) {
  const p = world.player;
  const target = findInteraction(world);
  if (!target) return null;
  p.anim.interactT = 0;
  const ev = world.events;
  switch (target.type) {
    case 'insert': {
      const cell = world.cells[p.carrying];
      const socket = world.sockets[target.id];
      if (socket.cell) return null;
      const def = world.level.sockets.find((s) => s.id === target.id);
      socket.cell = cell.id;
      cell.socket = target.id;
      cell.carried = false;
      cell.x = def.x;
      cell.y = def.y;
      p.carrying = null;
      ev.push({ type: 'insert', socket: target.id, x: def.x, y: def.y });
      break;
    }
    case 'place': {
      const spot = placementSpot(world);
      if (!spot) {
        ev.push({ type: 'placeFail' });
        return target;
      }
      const cell = world.cells[p.carrying];
      cell.carried = false;
      cell.x = spot.x;
      cell.y = spot.y;
      p.carrying = null;
      ev.push({ type: 'place', x: spot.x, y: spot.y });
      break;
    }
    case 'pickup': {
      const cell = world.cells[target.id];
      cell.carried = true;
      p.carrying = cell.id;
      p.dashT = 0;
      ev.push({ type: 'pickup', x: cell.x, y: cell.y });
      break;
    }
    case 'remove': {
      const socket = world.sockets[target.id];
      const cell = world.cells[socket.cell];
      socket.cell = null;
      cell.socket = null;
      cell.carried = true;
      p.carrying = cell.id;
      ev.push({ type: 'remove', socket: target.id, x: target.x, y: target.y });
      break;
    }
    case 'switch':
      world.switches[target.id] = true;
      ev.push({ type: 'switch', id: target.id, x: target.x, y: target.y });
      break;
    case 'cache': {
      world.caches[target.id] = true;
      const gain = Math.min(25, T.energyMax - p.energy);
      p.energy += gain;
      ev.push({ type: 'cache', id: target.id, gain: Math.round(gain), x: target.x, y: target.y });
      break;
    }
    case 'archive':
      world.archives[target.id] = true;
      ev.push({ type: 'archive', id: target.id, x: target.x, y: target.y });
      break;
    case 'console':
      if (!startLiftSequence(world)) {
        ev.push({ type: 'interactDenied', reason: liftReady(world) ? 'boarding' : 'relays' });
      }
      break;
    default:
      return null;
  }
  return target;
}

export function updateStations(world) {
  if (world.state !== 'play') return;
  const p = world.player;
  const touching = world.level.stations.find((s) => Math.abs(p.x - s.x) < 0.8 && p.y >= s.y - 0.1 && p.y < s.y + 0.9);
  if (!touching) {
    world.onStation = null;
    return;
  }
  if (world.onStation === touching.id) return;
  world.onStation = touching.id;
  const changed = world.station !== touching.id || p.integrity < T.integrity;
  p.integrity = T.integrity;
  p.energy = T.energyMax;
  commit(world, touching.id);
  world.events.push({ type: 'station', id: touching.id, changed, x: touching.x, y: touching.y });
}

export function activateRelay(world, relay) {
  if (world.relays[relay.id]) return false;
  world.relays[relay.id] = true;
  commit(world, relay.station); // атомарный чекпоинт вместе с маршрутом и гнёздами
  world.state = 'relayActivation';
  world.stateTime = 0;
  world.focus = relay.focus;
  world.player.anim.activateT = 0;
  world.events.push({ type: 'relay', id: relay.id, x: relay.x, y: relay.y });
  return true;
}

// Отклики на расширяющуюся волну: каждый объект — не более одного раза за импульс.
export function updatePulse(world, dt) {
  for (const key of Object.keys(world.highlights)) {
    world.highlights[key] -= dt;
    if (world.highlights[key] <= 0) delete world.highlights[key];
  }
  const q = world.pulse;
  if (!q) return;
  q.t += dt;
  q.r = Math.min(T.pulseRadius, (T.pulseRadius * q.t) / T.pulseExpand);
  const level = world.level;
  const once = (key, x, y, ignoreId) => {
    if (q.hit[key] || !pulseReaches(world, x, y, ignoreId)) return false;
    q.hit[key] = true;
    return true;
  };
  const highlight = (key, x, y) => {
    world.highlights[key] = T.highlightTime;
    world.events.push({ type: 'reveal', key, x, y });
  };

  if (world.state === 'play') {
    for (const def of level.enemies) {
      const e = world.enemies[def.id];
      if (e.state === 'disabled') continue;
      const c = enemyCenter(e, def);
      if (!once(`enemy:${def.id}`, c.x, c.y)) continue;
      if (e.type === 'sentinel') {
        if (e.state === 'venting') disableEnemy(world, e, 'pulse');
        else world.events.push({ type: 'deflect', x: c.x, y: c.y });
      } else {
        stunEnemy(world, e);
      }
    }
    for (const relay of level.relays) {
      if (world.relays[relay.id] || !once(`relay:${relay.id}`, relay.x, relay.y)) continue;
      if (relay.needsSocket && !world.sockets[relay.needsSocket].cell) {
        world.events.push({ type: 'relayUnpowered', id: relay.id, x: relay.x, y: relay.y });
        continue;
      }
      activateRelay(world, relay);
    }
  }

  for (const seam of level.seams) {
    if (seam.kind !== 'hidden' || world.seams[seam.id]) continue;
    const x = (seam.x0 + seam.x1) / 2;
    const y = (seam.y0 + seam.y1) / 2;
    if (once(`seam:${seam.id}`, x, y)) highlight(`seam:${seam.id}`, x, y);
  }
  for (const a of level.archives) {
    if (!world.archives[a.id] && once(`archive:${a.id}`, a.x, a.y + 0.6)) highlight(`archive:${a.id}`, a.x, a.y);
  }
  for (const c of level.caches) {
    if (!world.caches[c.id] && once(`cache:${c.id}`, c.x, c.y + 0.4)) highlight(`cache:${c.id}`, c.x, c.y);
  }
  for (const line of level.conduits) {
    if (q.hit[`conduit:${line.id}`]) continue;
    // Проверяем точки вдоль отрезков: проводимость видна, если волна дошла до любой.
    const hit = line.points.some((pt, i) => {
      const next = line.points[i + 1];
      if (!next) return pulseReaches(world, pt[0], pt[1]);
      const steps = Math.ceil(Math.hypot(next[0] - pt[0], next[1] - pt[1]));
      for (let s = 0; s < steps; s++) {
        const k = s / steps;
        if (pulseReaches(world, pt[0] + (next[0] - pt[0]) * k, pt[1] + (next[1] - pt[1]) * k)) return true;
      }
      return false;
    });
    if (hit) {
      q.hit[`conduit:${line.id}`] = true;
      highlight(`conduit:${line.id}`, line.points[0][0], line.points[0][1]);
    }
  }

  if (q.t >= T.pulseExpand + T.pulseLinger) world.pulse = null;
}

export function poweredConduit(world, line) {
  return evalCondition(world, line.power);
}

export function playerTouches(world, box) {
  return overlaps(box, playerBox(world.player));
}
