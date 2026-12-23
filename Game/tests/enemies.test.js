// Cable Skitter, Prism Drone, Shutter Sentinel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arena, start, run, press, until, ofType, FLOOR } from './helpers.js';
import { TUNING as T } from '../src/config.js';
import { sentinelBeamRect } from '../src/sim/enemies.js';

const skitterArena = (spawnX, { min = 10, max = 30, x = 20 } = {}) => start(arena((L, d) => {
  d.enemies.push({ id: 'k', type: 'skitter', x, y: FLOOR, minX: min, maxX: max });
}, { spawn: { x: spawnX, y: FLOOR } }));

test('скиттер спит вдалеке, патрулирует рядом и предупреждает перед броском', () => {
  const far = skitterArena(3, { x: 30, min: 28, max: 32 });
  run(far, 1);
  assert.equal(far.enemies.k.state, 'dormant');

  const w = skitterArena(16);
  const e = w.enemies.k;
  until(w, () => e.state === 'alert');
  const events = run(w, T.skitterAlert - 0.05);
  assert.equal(e.state, 'alert', 'предупреждение длится ~0.5 с');
  assert.equal(ofType(events, 'skitterLunge').length, 0);
});

test('направление броска фиксируется: перепрыгнувший ILO не перенацеливает скиттера', () => {
  const w = skitterArena(16);
  const e = w.enemies.k;
  until(w, () => e.state === 'alert');
  assert.equal(e.dir, -1);
  w.player.x = 25; // игрок оказался с другой стороны
  until(w, () => e.state === 'lunge');
  const x = e.x;
  run(w, 0.2);
  assert.ok(e.x < x, 'бросок идёт в прежнюю сторону');
  until(w, () => e.state === 'recover');
});

test('скиттер разворачивается у уступа и не падает', () => {
  const w = start(arena((L, d) => {
    L.carve(12, 0, 16, FLOOR); // провал посреди патруля
    d.enemies.push({ id: 'k', type: 'skitter', x: 18, y: FLOOR, minX: 2, maxX: 30 });
  }, { spawn: { x: 28, y: FLOOR } }));
  let minX = Infinity;
  for (let i = 0; i < 1200; i++) {
    run(w, 1 / 120);
    w.player.x = 28;
    minX = Math.min(minX, w.enemies.k.x);
    w.enemies.k.cool = 9;
  }
  assert.ok(minX >= 16 + 0.4, `minX=${minX}`);
});

test('импульс оглушает на ~2 с; рывок в оглушённого отключает, касание отключённого безвредно', () => {
  const w = skitterArena(16.5);
  const e = w.enemies.k;
  e.cool = 9;
  press(w, 'pulse');
  run(w, 0.3);
  assert.equal(e.state, 'stunned');
  run(w, T.skitterStun + 0.1);
  assert.notEqual(e.state, 'stunned');

  const d = skitterArena(18.2);
  const s = d.enemies.k;
  s.cool = 9;
  press(d, 'pulse');
  run(d, 0.3);
  const events = [...press(d, 'dash', { right: true }), ...run(d, 0.3, { right: true })];
  assert.equal(s.state, 'disabled');
  assert.equal(ofType(events, 'disable').length, 1);
  assert.equal(ofType(events, 'damage').length + ofType(events, 'shield').length, 0);
  d.player.x = s.x;
  const after = run(d, 1);
  assert.equal(ofType(after, 'damage').length + ofType(after, 'shield').length, 0);
});

test('рывок в активного скиттера вреден', () => {
  const w = skitterArena(18.2);
  w.enemies.k.cool = 9;
  const events = [...press(w, 'dash', { right: true }), ...run(w, 0.3, { right: true })];
  assert.ok(ofType(events, 'shield').length + ofType(events, 'damage').length === 1);
  assert.notEqual(w.enemies.k.state, 'disabled');
});

const droneArena = (build = () => {}) => start(arena((L, d) => {
  d.enemies.push({ id: 'd', type: 'drone', path: [[18, 6], [18, 6]], chamber: [1, FLOOR, 30, 20] });
  build(L, d);
}, { spawn: { x: 12, y: FLOOR } }));

test('дрон целится ~0.8 с, фиксирует прицел и стреляет медленным болтом', () => {
  const w = droneArena();
  const e = w.enemies.d;
  until(w, () => e.state === 'aim');
  run(w, T.droneAim - T.droneAimLock + 0.02);
  const locked = e.aim;
  w.player.x = 20; // после фиксации прицел не следит
  run(w, 0.15);
  assert.equal(e.aim, locked);
  until(w, () => w.bolts.length === 1);
  const speed = Math.hypot(w.bolts[0].vx, w.bolts[0].vy);
  assert.ok(Math.abs(speed - T.boltSpeed) < 1e-9);
});

test('болт гасится о геометрию и не живёт вечно', () => {
  const w = droneArena();
  until(w, () => w.bolts.length === 1, {}, 5);
  w.level.grid.fill(14, FLOOR, 15, 8, 1); // стена выросла на пути
  const events = run(w, 1.5);
  assert.equal(ofType(events, 'boltHit').length, 1);
  assert.equal(ofType(events, 'shield').length + ofType(events, 'damage').length, 0);
  run(w, T.boltLife);
  assert.equal(w.bolts.length, 0);
});

test('импульс прерывает прицеливание и оглушает дрон на ~2.5 с', () => {
  const w = droneArena((L, d) => d.enemies[0].path = [[14, 5], [14, 5]]);
  const e = w.enemies.d;
  until(w, () => e.state === 'aim');
  press(w, 'pulse');
  const events = run(w, T.droneStun - 0.1);
  assert.equal(e.state, 'stunned');
  assert.equal(ofType(events, 'droneFire').length, 0);
  run(w, 0.4);
  assert.notEqual(e.state, 'stunned');
});

const sentinelArena = (spawnX, build = () => {}) => start(arena((L, d) => {
  d.enemies.push({ id: 's', type: 'sentinel', x: 30, y: FLOOR + 0.85, dir: -1, range: 20, core: [29.75, FLOOR + 0.85], chamber: [2, FLOOR, 31, 20] });
  L.block(30, FLOOR, 32, 6);
  build(L, d);
}, { spawn: { x: spawnX, y: FLOOR } }));

test('страж: цикл закрыт → предупреждение → луч → остывание, урон только при стрельбе', () => {
  const w = sentinelArena(20);
  const e = w.enemies.s;
  const seen = [];
  const events = [];
  for (let i = 0; i < 900; i++) {
    const now = run(w, 1 / 120);
    events.push(...now);
    if (seen[seen.length - 1] !== e.state) seen.push(e.state);
    if (e.state === 'warning') assert.equal(ofType(now, 'shield').length + ofType(now, 'damage').length, 0, 'предупреждение не ранит');
  }
  assert.deepEqual(seen.slice(0, 4), ['closed', 'warning', 'firing', 'venting']);
  assert.ok(ofType(events, 'shield').length >= 1, 'в луче — урон');
});

test('луч стража останавливается укрытием', () => {
  const w = sentinelArena(10, (L) => L.block(20, FLOOR, 21, 5));
  const e = w.enemies.s;
  until(w, () => e.state === 'firing', {}, 6);
  const rect = sentinelBeamRect(e, w.level.enemies[0]);
  assert.ok(rect.x0 >= 21 - 0.1, `x0=${rect.x0}`);
  const events = run(w, T.sentinelFiring);
  assert.equal(ofType(events, 'shield').length + ofType(events, 'damage').length, 0);
});

test('импульс по закрытой броне только отскакивает, по открытому ядру — отключает', () => {
  const w = sentinelArena(25);
  const e = w.enemies.s;
  const closed = [...press(w, 'pulse'), ...run(w, 0.4)];
  assert.equal(ofType(closed, 'deflect').length, 1);
  assert.notEqual(e.state, 'disabled');
  w.player.x = 26;
  w.player.y = 6;
  until(w, () => e.state === 'venting', (x) => {
    x.player.integrity = 3;
    x.player.energy = 100;
    return {};
  }, 8);
  press(w, 'pulse');
  run(w, 0.4);
  assert.equal(e.state, 'disabled');
});

test('прыжок сверху на скиттера — обычный удар по ILO, а не атака', () => {
  const w = skitterArena(18.6);
  const e = w.enemies.k;
  e.cool = 9;
  w.player.x = e.x;
  w.player.y = FLOOR + 2;
  w.player.grounded = false;
  const events = run(w, 0.5);
  assert.equal(ofType(events, 'shield').length + ofType(events, 'damage').length, 1);
  assert.notEqual(e.state, 'disabled');
});
