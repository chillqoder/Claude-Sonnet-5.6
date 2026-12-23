// Ячейки, гнёзда, приоритет взаимодействия, платформы, прессы, чекпоинты и финал.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arena, start, run, press, until, ofType, FLOOR } from './helpers.js';
import { TUNING as T } from '../src/config.js';
import { boxBlocked } from '../src/sim/physics.js';
import { playerBox } from '../src/sim/player.js';
import { findInteraction } from '../src/sim/objects.js';

const cellArena = (build = () => {}, spawn = { x: 8, y: FLOOR }) => start(arena((L, d) => {
  d.cells.push({ id: 'c', x: 9, y: FLOOR });
  d.sockets.push({ id: 's', x: 14, y: FLOOR });
  build(L, d);
}, { spawn }));

const holders = (w) => [
  w.player.carrying ? 1 : 0,
  Object.values(w.sockets).filter((s) => s.cell).length,
  Object.values(w.cells).filter((c) => !c.carried && !c.socket).length,
].reduce((a, b) => a + b, 0);

test('подобрать, нести медленнее без рывка и импульса, вставить, вынуть — ячейка всегда одна', () => {
  const w = cellArena();
  press(w, 'interact');
  assert.equal(w.player.carrying, 'c');
  assert.equal(holders(w), 1);
  run(w, 1, { right: true });
  assert.equal(w.player.vx, T.carrySpeed);
  assert.equal(ofType(press(w, 'dash'), 'dash').length, 0);
  assert.equal(ofType(press(w, 'pulse'), 'pulse').length, 0);
  assert.ok(Math.abs(w.player.x - 14) < 2.5);
  until(w, (x) => x.player.x >= 13.5, { right: true });
  press(w, 'interact');
  assert.equal(w.sockets.s.cell, 'c');
  assert.equal(holders(w), 1);
  run(w, 0.3);
  press(w, 'interact');
  assert.equal(w.player.carrying, 'c');
  assert.equal(w.sockets.s.cell, null);
  assert.equal(holders(w), 1);
});

test('постановка ячейки в стену отклоняется, ячейка остаётся в руках', () => {
  const w = cellArena((L) => L.block(10, FLOOR, 11, 6));
  press(w, 'interact');
  run(w, 0.5, { right: true });
  const events = press(w, 'interact');
  assert.equal(ofType(events, 'placeFail').length, 1);
  assert.equal(w.player.carrying, 'c');
});

test('нельзя поставить ячейку в опасную зону', () => {
  const w = cellArena((L, d) => d.vents.push({ id: 'v', x: 10.5, y: FLOOR, w: 1, h: 3, offset: 0 }), { x: 8.8, y: FLOOR });
  press(w, 'interact');
  w.player.x = 10;
  w.player.facing = 1;
  run(w, 0.05);
  const events = press(w, 'interact');
  assert.equal(ofType(events, 'placeFail').length + ofType(events, 'place').length, 1);
  if (ofType(events, 'place').length) assert.ok(w.cells.c.x < 10.2 || w.cells.c.x > 11.9);
});

test('приоритет: гнездо для несомой ячейки, затем свободная ячейка', () => {
  const w = cellArena((L, d) => d.cells.push({ id: 'd', x: 13.5, y: FLOOR }), { x: 9, y: FLOOR });
  press(w, 'interact');
  w.player.x = 13.6;
  run(w, 0.05);
  assert.equal(findInteraction(w).type, 'insert');
  press(w, 'interact');
  assert.equal(findInteraction(w).type, 'pickup', 'свободная ячейка важнее вынимания');
});

test('платформа ждёт на посадке, несёт стоящего и не умножает прыжок', () => {
  const w = start(arena((L, d) => {
    L.carve(10, 0, 22, FLOOR);
    d.switches.push({ id: 'on', x: 3, y: FLOOR, label: 'Power' });
    d.platforms.push({ id: 'p', w: 3, from: [10, FLOOR], to: [19, FLOOR], speed: 2, pause: 2, power: { switch: 'on' } });
  }, { spawn: { x: 9, y: FLOOR } }));
  w.switches.on = true;
  run(w, 0.5);
  assert.equal(w.platforms.p.t, 0, 'пауза для посадки');
  until(w, (x) => x.player.x >= 11.2, { right: true }, 3);
  run(w, 0.3);
  const rel = w.player.x - w.platforms.p.x;
  run(w, 3);
  assert.equal(w.player.groundId, 'p');
  assert.ok(Math.abs(w.player.x - w.platforms.p.x - rel) < 0.02, 'перенос один раз за шаг');
  press(w, 'jump');
  run(w, 0.02, { jump: true });
  assert.ok(w.player.vy <= T.jumpSpeed, 'прыжок не усиливается платформой');
});

test('пресс с предупреждением и раздавливание ведут к восстановлению', () => {
  const w = start(arena((L, d) => {
    d.presses.push({ id: 'pr', x: 7, w: 3, h: 3, yUp: FLOOR + 5, yDown: FLOOR });
  }, { spawn: { x: 8.5, y: FLOOR } }));
  const events = [];
  for (let i = 0; i < 1200 && w.state === 'play'; i++) events.push(...run(w, 1 / 120));
  assert.equal(ofType(events, 'pressWarn').length, 1);
  assert.equal(ofType(events, 'crush').length, 1);
  assert.equal(w.shutdownReason, 'crush');
});

test('заслонка не закрывается сквозь ILO', () => {
  const w = start(arena((L, d) => {
    d.switches.push({ id: 'on', x: 3, y: FLOOR, label: 'Power' });
    d.shutters.push({ id: 'g', x: 12, y: FLOOR, w: 1, h: 4, opens: { switch: 'on' } });
  }, { spawn: { x: 10, y: FLOOR } }));
  w.switches.on = true;
  run(w, 2);
  run(w, 0.4, { right: true });
  until(w, (x) => x.player.x >= 12.4, { right: true }, 3);
  w.switches.on = false;
  run(w, 3);
  assert.ok(w.shutters.g.blocked);
  assert.equal(boxBlocked(w, playerBox(w.player)), false, 'ILO не оказался внутри заслонки');
});

const checkpointArena = () => start(arena((L, d) => {
  d.stations.push({ id: 'S1', x: 16, y: FLOOR });
  d.cells.push({ id: 'c', x: 10, y: FLOOR });
  d.sockets.push({ id: 's', x: 12, y: FLOOR });
  d.relays.push({ id: 'A', x: 14, y: FLOOR + 1.7, station: 'S1', needsSocket: 's', focus: [14, FLOOR + 2] });
  d.switches.push({ id: 'sw', x: 20, y: FLOOR, label: 'Switch' });
  d.archives.push({ id: 'ar', x: 6, y: FLOOR, title: 'T', text: 'x' });
  d.enemies.push({ id: 'k', type: 'skitter', x: 24, y: FLOOR, minX: 23, maxX: 25 });
}, { spawn: { x: 9.5, y: FLOOR }, station: true }));

test('реле: без ячейки не включается; активация атомарно сохраняет чекпоинт', () => {
  const w = checkpointArena();
  w.player.x = 11;
  run(w, 0.05);
  const dry = [...press(w, 'pulse'), ...run(w, 0.5)];
  assert.equal(ofType(dry, 'relayUnpowered').length, 1);
  assert.equal(w.relays.A, false);

  w.player.x = 9.5;
  run(w, 0.8);
  press(w, 'interact');
  w.player.x = 11.9;
  run(w, 0.05);
  press(w, 'interact');
  assert.equal(w.sockets.s.cell, 'c');
  const events = [...press(w, 'pulse'), ...run(w, 0.5)];
  assert.equal(ofType(events, 'relay').length, 1);
  assert.equal(w.state, 'relayActivation');
  assert.equal(w.checkpoint.station, 'S1');
  assert.equal(w.checkpoint.relays.A, true);
  assert.equal(w.checkpoint.cells.c, 's');
});

test('повтор: реле и ячейка из чекпоинта остаются, поздние изменения и враги откатываются', () => {
  const w = checkpointArena();
  w.sockets.s.cell = 'c';
  Object.assign(w.cells.c, { socket: 's', x: 12 });
  w.player.x = 13;
  press(w, 'pulse');
  run(w, 0.5);
  until(w, (x) => x.state === 'play', {}, 5);
  const clock = w.stats.clock;

  w.switches.sw = true;
  w.archives.ar = true;
  w.enemies.k.state = 'disabled';
  w.player.x = 20;
  run(w, 1, { right: true });
  press(w, 'retry');
  w.events.length = 0;
  run(w, 0.05, { retryPressed: true });
  assert.equal(w.state, 'shutdown');
  run(w, 3);
  assert.equal(w.state, 'play');
  assert.equal(w.stats.recoveries, 1, 'один повтор — одно восстановление');
  assert.ok(w.stats.clock >= clock, 'часы не отматываются');
  assert.equal(w.relays.A, true);
  assert.equal(w.sockets.s.cell, 'c');
  assert.equal(w.switches.sw, false);
  assert.equal(w.archives.ar, false);
  assert.notEqual(w.enemies.k.state, 'disabled');
  assert.ok(Math.abs(w.player.x - 16) < 0.01, 'у станции реле');
  assert.equal(w.player.integrity, 3);
});

test('станция сохраняет находки, и они переживают восстановление', () => {
  const w = checkpointArena();
  w.player.x = 6;
  run(w, 0.05);
  press(w, 'interact');
  assert.equal(w.archives.ar, true);
  w.player.x = 16;
  run(w, 0.05);
  w.player.y = -5;
  run(w, 3);
  assert.equal(w.archives.ar, true);
});

const liftArena = () => start(arena((L, d) => {
  d.relays.push(
    { id: 'A', x: 30, y: 15, station: 'S0', focus: [30, 15] },
    { id: 'B', x: 32, y: 15, station: 'S0', focus: [32, 15] },
    { id: 'C', x: 34, y: 15, station: 'S0', focus: [34, 15] },
  );
  d.lift = { x: 10, w: 4, y: FLOOR, topY: FLOOR + 10, consoleX: 9.6, consoleY: FLOOR, boarding: { x0: 9.8, x1: 13.8, y0: FLOOR - 0.5, y1: FLOOR + 1 } };
}, { spawn: { x: 10.5, y: FLOOR }, station: true }));

test('финальный лифт требует все три реле; один результат; часы останавливаются', () => {
  const w = liftArena();
  run(w, 0.1);
  const denied = press(w, 'interact');
  assert.equal(ofType(denied, 'interactDenied').length, 1);
  assert.equal(w.state, 'play');
  w.relays.A = w.relays.B = true;
  assert.equal(ofType(press(w, 'interact'), 'result').length, 0, 'двух реле мало');
  w.relays.C = true;
  const events = [...press(w, 'interact'), ...press(w, 'interact'), ...press(w, 'interact')];
  assert.equal(ofType(events, 'result').length, 1);
  const time = w.result.time;
  const rest = run(w, T.liftSequence + 0.5, { right: true, jumpPressed: true, pulsePressed: true });
  assert.equal(w.state, 'complete');
  assert.equal(ofType(rest, 'complete').length, 1);
  assert.equal(ofType(rest, 'pulse').length, 0, 'ввод во время финала отключён');
  assert.equal(w.stats.clock, time);
  assert.equal(w.result.serial, 1);
});

test('привязь: ячейка, унесённая или поставленная за пределы камеры, возвращается в колыбель', () => {
  const home = { x0: 6, x1: 16, y0: FLOOR - 1, y1: 12 };
  const make = () => start(arena((L, d) => {
    d.cells.push({ id: 'c', x: 9, y: FLOOR, home });
    d.sockets.push({ id: 's', x: 14, y: FLOOR });
  }, { spawn: { x: 8, y: FLOOR } }));

  const w = make();
  press(w, 'interact');
  const events = run(w, 3, { right: true });
  assert.equal(ofType(events, 'cellReturn').length, 1);
  assert.equal(w.player.carrying, null);
  assert.deepEqual([w.cells.c.x, w.cells.c.y, w.cells.c.carried], [9, FLOOR, false]);
  assert.equal(holders(w), 1);

  // Поставленная у самой границы тоже не теряется.
  const edge = make();
  press(edge, 'interact');
  until(edge, (x) => x.player.x >= 15.4, { right: true });
  run(edge, 0.2);
  const placed = [...press(edge, 'interact'), ...run(edge, 0.1)];
  assert.equal(ofType(placed, 'place').length, 1);
  assert.equal(ofType(placed, 'cellReturn').length, 1);
  assert.equal(edge.cells.c.x, 9);

  // Внутри камеры и в гнезде привязь ничего не меняет.
  const inside = make();
  press(inside, 'interact');
  until(inside, (x) => x.player.x >= 13.6, { right: true });
  press(inside, 'interact');
  assert.equal(ofType(run(inside, 1), 'cellReturn').length, 0);
  assert.equal(inside.sockets.s.cell, 'c');
});
