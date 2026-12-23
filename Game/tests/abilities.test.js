// Рывок, эхо-импульс, щит и урон.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arena, start, run, press, until, ofType, FLOOR } from './helpers.js';
import { TUNING as T, STEP } from '../src/config.js';
import { knockbackSafe } from '../src/sim/abilities.js';

const flat = (build) => start(arena(build));

test('рывок: ≈2.4 единицы за 0.16 с, без гравитации, направление зафиксировано', () => {
  const w = flat();
  press(w, 'jump');
  run(w, 0.2, { jump: true });
  const { x, y } = w.player;
  const events = [...press(w, 'dash', { right: true }), ...run(w, T.dashTime - STEP, { left: true })];
  assert.equal(ofType(events, 'dash').length, 1);
  assert.ok(Math.abs(w.player.y - y) < 1e-9, 'высота не меняется');
  assert.ok(Math.abs(w.player.x - x - T.dashSpeed * T.dashTime) < 0.15, `dx=${w.player.x - x}`);
});

test('рывок в воздухе один раз до приземления, на земле — по перезарядке', () => {
  const w = flat();
  press(w, 'jump');
  run(w, 0.25, { jump: true });
  press(w, 'dash');
  run(w, 0.3);
  assert.equal(w.player.grounded, false);
  assert.equal(ofType(press(w, 'dash'), 'dash').length, 0, 'второй в воздухе запрещён');
  until(w, (x) => x.player.grounded);
  assert.equal(ofType(press(w, 'dash'), 'dash').length, 1);
  run(w, 0.25);
  assert.equal(ofType(press(w, 'dash'), 'dash').length, 0, 'перезарядка 0.45 с');
  run(w, 0.3);
  assert.equal(ofType(press(w, 'dash'), 'dash').length, 1);
});

test('камень останавливает рывок без прохода сквозь стену в 1 блок', () => {
  const w = start(arena((L) => L.block(11, FLOOR, 12, 10), { spawn: { x: 9.5, y: FLOOR } }));
  const events = [...press(w, 'dash', { right: true }), ...run(w, 0.3)];
  assert.equal(ofType(events, 'dashStop').length, 1);
  assert.ok(Math.abs(w.player.x - (11 - T.playerW / 2)) < 1e-6, `x=${w.player.x}`);
});

test('янтарный шов ломается только рывком', () => {
  const build = (L) => {
    L.block(12, 6, 13, 23);
    L.seam('s', 'amber', 12, FLOOR, 13, 6);
  };
  const walk = start(arena(build));
  run(walk, 1.2, { right: true });
  assert.equal(walk.seams.s, false);
  assert.ok(walk.player.x < 12);

  const dash = start(arena(build));
  run(dash, 0.45, { right: true });
  const events = [...press(dash, 'dash', { right: true }), ...run(dash, 0.4, { right: true })];
  assert.equal(ofType(events, 'seamBreak').length, 1);
  assert.ok(dash.player.x > 13);
});

test('перезарядка рывка обновляется прыжком от стены', () => {
  const w = start(arena((L) => {
    L.block(6, FLOOR, 8, 20);
    L.grip(6, FLOOR, 8, 20);
  }, { spawn: { x: 9.5, y: FLOOR } }));
  press(w, 'jump');
  run(w, 0.15, { jump: true });
  press(w, 'dash', { left: true });
  until(w, (x) => x.player.wallDir === -1, { left: true, jump: true });
  assert.equal(w.player.dashAvailable, false);
  const events = press(w, 'jump', { left: true });
  assert.equal(ofType(events, 'walljump').length, 1);
  assert.equal(w.player.dashAvailable, true);
});

const withSkitter = (x, build = () => {}) => start(arena((L, d) => {
  d.enemies.push({ id: 'k', type: 'skitter', x, y: FLOOR, minX: x - 0.01, maxX: x + 0.01 });
  build(L, d);
}));

test('импульс: стоимость 35, перезарядка 0.7 с, восстановление после 1.5 с со скоростью 20/с', () => {
  const w = flat();
  press(w, 'pulse');
  assert.equal(w.player.energy, T.energyMax - T.pulseCost);
  assert.equal(ofType(press(w, 'pulse'), 'pulse').length, 0, 'ещё не перезарядился');
  run(w, T.regenDelay - 0.05);
  assert.equal(w.player.energy, 65);
  run(w, 1.05);
  assert.ok(Math.abs(w.player.energy - 85) < 0.5, `energy=${w.player.energy}`);
});

test('нехватка энергии даёт один тихий отклик на нажатие', () => {
  const w = flat();
  w.player.energy = 20;
  const events = [...press(w, 'pulse'), ...run(w, 0.5)];
  assert.equal(ofType(events, 'lowEnergy').length, 1);
  assert.equal(ofType(events, 'pulse').length, 0);
});

test('волна расширяется до радиуса 6 за 0.35 с и задевает врага один раз', () => {
  const w = withSkitter(13.2);
  const e = w.enemies.k;
  e.cool = 99;
  const events = [...press(w, 'pulse')];
  assert.ok(w.pulse.r < 1);
  events.push(...run(w, T.pulseExpand));
  assert.equal(ofType(events, 'stun').length, 1);
  assert.equal(e.state, 'stunned');
  events.push(...run(w, T.pulseLinger + 0.1));
  assert.equal(w.pulse, null);
  assert.equal(ofType(events, 'stun').length, 1);
});

test('за радиусом и за толстой стеной импульс не действует, тонкий кристаллический шов пропускает', () => {
  const far = withSkitter(15);
  far.enemies.k.cool = 99;
  assert.equal(ofType([...press(far, 'pulse'), ...run(far, 0.5)], 'stun').length, 0);

  const wall = withSkitter(12, (L) => L.block(10, FLOOR, 11, 6));
  wall.enemies.k.cool = 99;
  assert.equal(ofType([...press(wall, 'pulse'), ...run(wall, 0.5)], 'stun').length, 0);

  const seam = withSkitter(12, (L) => {
    L.block(10, FLOOR, 11, 6);
    L.seam('thin', 'hidden', 10, FLOOR, 11, 6);
  });
  seam.enemies.k.cool = 99;
  const events = [...press(seam, 'pulse'), ...run(seam, 0.5)];
  assert.equal(ofType(events, 'stun').length, 1);
  assert.ok(seam.highlights['seam:thin'] > T.highlightTime - 0.6, 'трещина подсвечена ~5 с');
  run(seam, T.highlightTime);
  assert.equal(seam.highlights['seam:thin'], undefined);
});

test('щит: при 50+ энергии удар тратит 50 без потери прочности, иначе минус 1; есть неуязвимость', () => {
  const vent = (L, d) => d.vents.push({ id: 'v', x: 7.5, y: FLOOR, w: 1, h: 3, offset: T.ventDormant + T.ventWarning });
  const w = start(arena(vent));
  const events = run(w, 0.05);
  assert.equal(ofType(events, 'shield').length, 1);
  assert.equal(w.player.energy, 50);
  assert.equal(w.player.integrity, 3);
  run(w, T.shieldImmunity - 0.1);
  assert.equal(w.player.integrity, 3, 'пока неуязвим — повторного урона нет');

  const weak = start(arena(vent));
  weak.player.energy = 40;
  const hit = run(weak, 0.05);
  assert.equal(ofType(hit, 'damage').length, 1);
  assert.equal(weak.player.integrity, 2);
  assert.ok(weak.player.immuneT > 1.1);
});

test('нулевая прочность: одно отключение и одно восстановление на станции', () => {
  const w = start(arena((L, d) => {
    d.vents.push({ id: 'v', x: 10, y: FLOOR, w: 1, h: 3, offset: T.ventDormant + T.ventWarning });
  }, { station: true }));
  w.player.x = 10.5;
  w.player.integrity = 1;
  w.player.energy = 0;
  const events = run(w, 3.5);
  assert.equal(ofType(events, 'shutdown').length, 1);
  assert.equal(ofType(events, 'reboot').length, 1);
  assert.equal(ofType(events, 'recovered').length, 1);
  assert.equal(w.stats.recoveries, 1);
  assert.equal(w.state, 'play');
  assert.equal(w.player.integrity, 3);
  assert.ok(Math.abs(w.player.x - 8) < 0.01);
});

test('отбрасывание не уносит с уступа и в канал', () => {
  const w = start(arena((L) => {
    L.carve(1, 0, 6, FLOOR); // пустота слева от x=6
  }, { spawn: { x: 6.5, y: FLOOR } }));
  assert.equal(knockbackSafe(w, w.player, -1), false);
  assert.equal(knockbackSafe(w, w.player, 1), true);
});

test('глубокий канал и падение за уровень ведут к восстановлению', () => {
  const water = start(arena((L, d) => {
    L.carve(10, 0, 20, FLOOR);
    d.water.push({ x0: 10, x1: 20, surface: 1.4, kill: 1.0 });
  }, { station: true }));
  const events = run(water, 1.5, { right: true });
  assert.equal(ofType(events, 'splash').length, 1);
  assert.equal(water.shutdownReason, 'water');
});
