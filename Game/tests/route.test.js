// Сквозные прохождения настоящего уровня только вводом, без неуязвимости и телепортов.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExpeditionLevel } from '../src/sim/level.js';
import { createWorld } from '../src/sim/world.js';
import { beginExpedition, retryCheckpoint, step, drainEvents, NO_INPUT } from '../src/sim/game.js';
import { mainRoute, runRoute } from './bot.js';

const fresh = () => {
  const w = createWorld(buildExpeditionLevel());
  beginExpedition(w);
  drainEvents(w);
  return w;
};

const play = (w, options) => {
  const events = [];
  const marks = [];
  const { seconds } = runRoute(w, mainRoute(w, (m) => marks.push(m), options), (world, input) => {
    step(world, input);
    events.push(...drainEvents(world));
  });
  return { events, marks, seconds };
};

const count = (events, type) => events.filter((e) => e.type === type).length;

test('обязательный маршрут проходится без тайников, без отключений и с тремя реле', () => {
  const w = fresh();
  const { events, seconds } = play(w);
  assert.equal(w.state, 'complete');
  assert.deepEqual(w.result.relays, { A: true, B: true, C: true });
  assert.equal(w.result.recoveries, 0);
  assert.equal(w.result.archives, 0);
  assert.equal(count(events, 'result'), 1);
  assert.equal(count(events, 'complete'), 1);
  assert.ok(seconds > 90 && seconds < 300, `seconds=${seconds}`);
});

test('все три архива и четыре тайника достижимы обычным движением', () => {
  const w = fresh();
  const { events } = play(w, { explore: true });
  assert.equal(w.state, 'complete');
  assert.equal(w.result.archives, 3);
  assert.equal(w.result.caches, 4);
  assert.equal(w.result.fullArchive, true);
  assert.equal(count(events, 'archive'), 3);
  assert.equal(count(events, 'cache'), 4);
  assert.equal(count(events, 'shutdown'), 0);
});

test('симуляция детерминирована: два прохождения дают одинаковый результат', () => {
  const a = fresh();
  const b = fresh();
  play(a);
  play(b);
  assert.deepEqual(a.result, b.result);
  assert.equal(a.player.x, b.player.x);
});

test('повторные перезапуски и восстановления не накапливают состояние', () => {
  const w = fresh();
  const size = () => JSON.stringify({
    enemies: Object.keys(w.enemies).length,
    cells: Object.keys(w.cells).length,
    platforms: Object.keys(w.platforms).length,
    bolts: w.bolts.length,
    highlights: Object.keys(w.highlights).length,
  });
  const initial = size();
  for (let i = 0; i < 25; i++) {
    for (let k = 0; k < 240; k++) step(w, { right: true, pulsePressed: k === 10 });
    retryCheckpoint(w);
    for (let k = 0; k < 400; k++) step(w, NO_INPUT);
    drainEvents(w);
  }
  assert.equal(w.stats.recoveries, 25);
  assert.equal(size(), initial);
  for (let i = 0; i < 10; i++) {
    beginExpedition(w);
    drainEvents(w);
  }
  assert.equal(w.stats.recoveries, 0);
  assert.equal(w.stats.clock, 0);
  assert.equal(size(), initial);
});
