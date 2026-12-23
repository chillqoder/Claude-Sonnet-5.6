// Состояние мира, условия (что чем запитано), атомарные чекпоинты и восстановление.
import { TUNING as T } from '../config.js';

export function createPlayer(x, y) {
  return {
    x, y, vx: 0, vy: 0,
    facing: 1,
    grounded: true,
    groundId: null,
    coyote: 0,
    buffer: 0,
    jumpT: 0,
    cuttable: false,
    wallDir: 0,
    wallSide: 0,
    wallT: 0,
    sliding: false,
    wallLock: 0,
    dashT: 0,
    dashDir: 1,
    dashCd: 0,
    dashBuffer: 0,
    dashAvailable: true,
    knockT: 0,
    carrying: null,
    integrity: T.integrity,
    energy: T.energyMax,
    regenWait: 0,
    pulseCd: 0,
    immuneT: 0,
    shieldT: 0,
    crushT: 0,
    stepDist: 0,
    // Таймеры только для анимации — на коллизию не влияют.
    anim: { landT: 9, landImpact: 0, takeoffT: 9, wallJumpT: 9, pulseT: 9, interactT: 9, recoilT: 9, activateT: 9, rebootT: 9 },
  };
}

function createEnemy(def) {
  const base = { id: def.id, type: def.type, state: 'patrol', t: 0, cool: 0, dir: 1 };
  if (def.type === 'skitter') return { ...base, state: 'dormant', x: def.x, y: def.y, dir: -1 };
  if (def.type === 'drone') {
    const [a] = def.path;
    return { ...base, x: a[0], y: a[1], u: 0, aim: Math.PI, sag: 0, fallY: 0 };
  }
  if (def.type === 'sentinel') return { ...base, state: 'closed', x: def.x, y: def.y, beam: 0 };
  throw new Error(`Unknown enemy type: ${def.type}`);
}

// Свежие сущности из данных уровня. Ничего не накапливается между перезапусками.
export function initRuntime(world) {
  const level = world.level;
  world.player = createPlayer(level.spawn.x, level.spawn.y);
  world.seams = Object.fromEntries(level.seams.map((s) => [s.id, false]));
  world.sockets = Object.fromEntries(level.sockets.map((s) => [s.id, { cell: null }]));
  world.cells = Object.fromEntries(level.cells.map((c) => [c.id, { id: c.id, x: c.x, y: c.y, socket: null, carried: false }]));
  world.switches = Object.fromEntries(level.switches.map((s) => [s.id, false]));
  world.relays = Object.fromEntries(level.relays.map((r) => [r.id, false]));
  world.shutters = Object.fromEntries(level.shutters.map((s) => [s.id, { open: 0, moving: false, blocked: false }]));
  world.platforms = Object.fromEntries(level.platforms.map((p) => [p.id, { x: p.from[0], y: p.from[1], t: 0, dir: 1, wait: p.pause, powered: false, moving: false }]));
  world.vents = Object.fromEntries(level.vents.map((v) => [v.id, { phase: 'dormant', u: 0 }]));
  world.presses = Object.fromEntries(level.presses.map((p) => [p.id, { t: 0, phase: 'up', bottom: p.yUp }]));
  world.enemies = Object.fromEntries(level.enemies.map((e) => [e.id, createEnemy(e)]));
  world.archives = Object.fromEntries(level.archives.map((a) => [a.id, false]));
  world.caches = Object.fromEntries(level.caches.map((c) => [c.id, false]));
  world.bolts = [];
  world.boltSerial = 0;
  world.pulse = null;
  world.highlights = {};
  world.onStation = null;
  world.focus = null;
  world.target = null;
  world.lift = level.lift ? { y: level.lift.y, barrier: 0 } : null;
  world.time = 0;
}

export function createWorld(level) {
  const world = {
    level,
    state: 'title',
    stateTime: 0,
    pausedFrom: null,
    shutdownReason: null,
    events: [],
    stats: { clock: 0, recoveries: 0 },
    station: level.startStation,
    result: null,
    resultSerial: 0,
    checkpoint: null,
  };
  initRuntime(world);
  world.checkpoint = makeSnapshot(world, level.startStation);
  return world;
}

export function evalCondition(world, cond) {
  if (!cond) return true;
  if (cond.any) return cond.any.some((c) => evalCondition(world, c));
  if (cond.all) return cond.all.every((c) => evalCondition(world, c));
  if (cond.socket !== undefined) return world.sockets[cond.socket]?.cell != null;
  if (cond.switch !== undefined) return !!world.switches[cond.switch];
  if (cond.relay !== undefined) return !!world.relays[cond.relay];
  return false;
}

const keysWhere = (obj, pred) => Object.keys(obj).filter((k) => pred(obj[k]));

export function makeSnapshot(world, stationId) {
  return {
    station: stationId,
    relays: { ...world.relays },
    switches: { ...world.switches },
    seams: keysWhere(world.seams, (v) => v),
    cells: Object.fromEntries(Object.values(world.cells).map((c) => [c.id, c.socket])),
    archives: keysWhere(world.archives, (v) => v),
    caches: keysWhere(world.caches, (v) => v),
    disabled: keysWhere(world.enemies, (e) => e.state === 'disabled'),
  };
}

export function commit(world, stationId) {
  world.station = stationId;
  world.checkpoint = makeSnapshot(world, stationId);
  world.events.push({ type: 'commit', station: stationId });
}

export function stationDef(world, id) {
  return world.level.stations.find((s) => s.id === id);
}

export function applySnapshot(world, snap) {
  initRuntime(world);
  const level = world.level;
  Object.assign(world.relays, snap.relays);
  Object.assign(world.switches, snap.switches);
  for (const id of snap.seams) world.seams[id] = true;
  for (const [cellId, socketId] of Object.entries(snap.cells)) {
    if (!socketId) continue;
    const def = level.sockets.find((s) => s.id === socketId);
    const cell = world.cells[cellId];
    cell.socket = socketId;
    cell.x = def.x;
    cell.y = def.y;
    world.sockets[socketId].cell = cellId;
  }
  for (const id of snap.archives) world.archives[id] = true;
  for (const id of snap.caches) world.caches[id] = true;
  for (const id of snap.disabled) {
    const enemy = world.enemies[id];
    enemy.state = 'disabled';
    if (enemy.type === 'drone') enemy.fallY = 6; // уже лежит — не падает заново
  }
  // Заслонки сразу в итоговом положении, чтобы после перезагрузки ничего не «доезжало».
  for (const def of level.shutters) {
    world.shutters[def.id].open = evalCondition(world, def.opens) ? 1 : 0;
  }
  const station = stationDef(world, snap.station) ?? level.spawn;
  world.player = createPlayer(station.x, station.y);
  world.player.immuneT = T.rebootImmunity;
  world.station = snap.station;
  world.onStation = snap.station;
}
