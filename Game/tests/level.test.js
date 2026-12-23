// Структурные проверки авторского уровня.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExpeditionLevel } from '../src/sim/level.js';
import { createWorld } from '../src/sim/world.js';
import { boxBlocked, supportBelow } from '../src/sim/physics.js';
import { TUNING as T } from '../src/config.js';

const level = buildExpeditionLevel();
const world = createWorld(level);

const box = (x, y) => ({ x0: x - T.playerW / 2, x1: x + T.playerW / 2, y0: y, y1: y + T.playerH });

test('идентификаторы уникальны, архивов ровно три, реле три', () => {
  for (const key of ['seams', 'shutters', 'platforms', 'sockets', 'cells', 'switches', 'relays', 'stations', 'archives', 'caches', 'enemies', 'vents', 'presses', 'conduits']) {
    const ids = level[key].map((x) => x.id);
    assert.equal(new Set(ids).size, ids.length, `дубли в ${key}`);
  }
  assert.equal(level.archives.length, 3);
  assert.deepEqual(level.relays.map((r) => r.id), ['A', 'B', 'C']);
  assert.deepEqual([...new Set(level.enemies.map((e) => e.type))].sort(), ['drone', 'sentinel', 'skitter']);
});

test('условия питания ссылаются на существующие объекты', () => {
  const sockets = new Set(level.sockets.map((s) => s.id));
  const switches = new Set(level.switches.map((s) => s.id));
  const relays = new Set(level.relays.map((r) => r.id));
  const check = (c) => {
    if (c.any) return c.any.forEach(check);
    if (c.all) return c.all.forEach(check);
    if (c.socket) assert.ok(sockets.has(c.socket), `socket ${c.socket}`);
    if (c.switch) assert.ok(switches.has(c.switch), `switch ${c.switch}`);
    if (c.relay) assert.ok(relays.has(c.relay), `relay ${c.relay}`);
  };
  [...level.shutters.map((s) => s.opens), ...level.platforms.map((p) => p.power), ...level.conduits.map((c) => c.power)].forEach(check);
  for (const r of level.relays) assert.ok(level.stations.some((s) => s.id === r.station), `станция реле ${r.id}`);
});

test('спавн и станции стоят на опоре и не внутри геометрии', () => {
  for (const s of [level.spawn, ...level.stations]) {
    assert.equal(boxBlocked(world, box(s.x, s.y)), false, `занято ${s.x},${s.y}`);
    assert.ok(supportBelow(world, box(s.x, s.y)), `нет опоры ${s.x},${s.y}`);
  }
});

test('ячейки, гнёзда, рубильники и находки не замурованы', () => {
  for (const item of [...level.cells, ...level.sockets, ...level.switches, ...level.caches, ...level.archives]) {
    assert.equal(boxBlocked(world, { x0: item.x - 0.3, x1: item.x + 0.3, y0: item.y + 0.05, y1: item.y + 0.6 }), false, `${item.id}`);
  }
});

test('маршрут укладывается в заявленные 180–240 единиц по горизонтали', () => {
  const span = level.lift.x + level.lift.w / 2 - level.spawn.x;
  assert.ok(span >= 180 && span <= 240, `span=${span}`);
});

test('привязь ячеек покрывает колыбель и все гнёзда своей головоломки', () => {
  const circuits = { cellWorkshop: ['workshop'], cellFoundry: ['lift', 'relay'] };
  const inside = (h, p) => p.x >= h.x0 && p.x <= h.x1 && p.y >= h.y0 && p.y <= h.y1;
  for (const [cellId, sockets] of Object.entries(circuits)) {
    const cell = level.cells.find((c) => c.id === cellId);
    assert.ok(cell.home, cellId);
    assert.ok(inside(cell.home, cell), `колыбель ${cellId}`);
    for (const id of sockets) assert.ok(inside(cell.home, level.sockets.find((s) => s.id === id)), `${cellId} → ${id}`);
  }
});
