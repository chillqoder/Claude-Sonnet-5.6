// Бег, переменный прыжок, coyote/buffer, стены.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arena, start, run, press, until, ofType, FLOOR } from './helpers.js';
import { TUNING as T, STEP } from '../src/config.js';

const flat = () => start(arena());
const apex = (world, input) => {
  let top = world.player.y;
  for (let i = 0; i < 240; i++) {
    run(world, STEP, typeof input === 'function' ? input(i) : input);
    top = Math.max(top, world.player.y);
  }
  return top - FLOOR;
};

test('бег: ускорение, предельная скорость и торможение', () => {
  const w = flat();
  run(w, 0.1, { right: true });
  assert.ok(Math.abs(w.player.vx - T.groundAccel * 0.1) < 0.4, `vx=${w.player.vx}`);
  run(w, 0.5, { right: true });
  assert.equal(w.player.vx, T.maxSpeed);
  run(w, T.maxSpeed / T.groundBrake + 0.02);
  assert.equal(w.player.vx, 0, 'останавливается без проскальзывания');
});

test('прыжок: удержание ≈2.6, короткое нажатие 1.2–1.5', () => {
  const held = flat();
  press(held, 'jump');
  const high = apex(held, { jump: true });
  assert.ok(high > 2.5 && high < 2.75, `held=${high.toFixed(3)}`);

  const tapped = flat();
  press(tapped, 'jump');
  const low = apex(tapped, {});
  assert.ok(low >= 1.2 && low <= 1.5, `tap=${low.toFixed(3)}`);
});

test('потолок гасит вертикальную скорость без залипания', () => {
  const w = start(arena((L) => L.block(1, 5, 39, 7)));
  press(w, 'jump');
  const events = run(w, 0.3, { jump: true });
  assert.ok(ofType(events, 'bonk').length >= 1);
  assert.ok(w.player.y <= 5 - T.playerH + 1e-6);
  run(w, 0.6, { jump: true });
  assert.ok(w.player.grounded);
});

test('двойного прыжка нет', () => {
  const w = flat();
  press(w, 'jump');
  run(w, 0.3, { jump: true });
  const vy = w.player.vy;
  const events = press(w, 'jump');
  assert.equal(ofType(events, 'jump').length, 0);
  assert.ok(w.player.vy < vy, 'падение продолжается');
});

const ledge = () => start(arena((L) => L.block(1, FLOOR, 12, 6), { spawn: { x: 10, y: 6 } }));

test('coyote time: прыжок сразу после схода с уступа работает, поздний — нет', () => {
  for (const [delay, expected] of [[0.09, 1], [0.14, 0]]) {
    const w = ledge();
    until(w, (x) => !x.player.grounded, { right: true });
    run(w, delay, { right: true });
    const events = press(w, 'jump', { right: true });
    assert.equal(ofType(events, 'jump').length, expected, `delay ${delay}`);
  }
});

test('jump buffer: нажатие перед приземлением срабатывает, слишком раннее — нет', () => {
  for (const [lead, expected] of [[0.1, true], [0.2, false]]) {
    // Сколько длится падение с уступа высотой 4.
    const probe = start(arena((L) => L.block(1, FLOOR, 12, 6), { spawn: { x: 13, y: 6 } }));
    let fall = 0;
    until(probe, (x) => {
      fall += STEP;
      return x.player.grounded && x.player.y === FLOOR;
    });
    const w = start(arena((L) => L.block(1, FLOOR, 12, 6), { spawn: { x: 13, y: 6 } }));
    run(w, fall - lead);
    press(w, 'jump');
    const events = run(w, 0.3, { jump: true });
    assert.equal(ofType(events, 'jump').length > 0, expected, `lead ${lead}`);
  }
});

test('скорость падения ограничена', () => {
  const w = start(arena(() => {}, { height: 80, spawn: { x: 8, y: 75 } }));
  let min = 0;
  for (let i = 0; i < 240; i++) {
    run(w, STEP);
    min = Math.min(min, w.player.vy);
  }
  assert.ok(min >= -T.maxFall - 1e-9);
});

// Стенная шахта: цепкие колонны 7..8 и 11..12, внутри ширина 3.
const shaft = () => start(arena((L) => {
  L.block(6, FLOOR, 8, 20);
  L.grip(6, FLOOR, 8, 20);
  L.block(11, 4, 13, 20);
  L.grip(11, 4, 13, 20);
}, { spawn: { x: 9.5, y: FLOOR } }));

test('скольжение по стене ограничено, прыжок от стены задаёт 7 / 12.5 и блокирует руль ~100 мс', () => {
  const w = shaft();
  press(w, 'jump');
  run(w, 0.25, { jump: true, left: true });
  until(w, (x) => x.player.sliding && x.player.vy <= -T.wallSlideMax + 1e-6, { left: true });
  run(w, 0.2, { left: true });
  assert.ok(w.player.vy >= -T.wallSlideMax - 1e-9, `slide vy=${w.player.vy}`);

  const events = press(w, 'jump', { left: true });
  assert.equal(ofType(events, 'walljump').length, 1);
  assert.equal(w.player.vx, T.wallJumpVx, 'от левой стены — вправо');
  assert.ok(Math.abs(w.player.vy - (T.wallJumpVy - T.gravity * STEP)) < 0.01);
  run(w, T.wallJumpLock - 2 * STEP, { left: true });
  assert.equal(w.player.vx, T.wallJumpVx, 'во время блокировки руль не действует');
  run(w, 0.1, { left: true });
  assert.ok(w.player.vx < T.wallJumpVx);
});

test('на обычной стене ни скольжения, ни прыжка от стены', () => {
  const w = start(arena((L) => L.block(6, FLOOR, 8, 20), { spawn: { x: 9, y: FLOOR } }));
  press(w, 'jump');
  run(w, 0.3, { jump: true, left: true });
  const events = press(w, 'jump', { left: true });
  assert.equal(ofType(events, 'walljump').length, 0);
  assert.equal(w.player.sliding, false);
});

test('по шахте можно подняться только прыжками от стен', () => {
  const w = shaft();
  press(w, 'jump');
  let dir = -1;
  let cooldown = 0;
  for (let i = 0; i < 1200 && w.player.y < 17; i++) {
    cooldown -= STEP;
    const p = w.player;
    if (p.wallDir === dir && p.vy < 4 && cooldown <= 0) {
      press(w, 'jump', { [dir < 0 ? 'left' : 'right']: true });
      dir = -dir;
      cooldown = 0.12;
    } else {
      run(w, STEP, { [dir < 0 ? 'left' : 'right']: true, jump: true });
    }
  }
  assert.ok(w.player.y >= 17, `y=${w.player.y}`);
});

test('касание цепкой стены с земли не включает скольжение', () => {
  const w = shaft();
  run(w, 0.8, { left: true });
  assert.equal(w.player.grounded, true);
  assert.equal(w.player.sliding, false);
});

test('с ячейкой в руках нет ни скольжения, ни прыжка от стены', () => {
  const w = start(arena((L, d) => {
    L.block(6, FLOOR, 8, 20);
    L.grip(6, FLOOR, 8, 20);
    d.cells.push({ id: 'c', x: 9, y: FLOOR });
  }, { spawn: { x: 9, y: FLOOR } }));
  press(w, 'interact');
  assert.equal(w.player.carrying, 'c');
  press(w, 'jump');
  run(w, 0.45, { jump: true, left: true });
  assert.ok(w.player.x < 8.4 && !w.player.grounded && w.player.vy <= 0, 'касается стены в падении');
  assert.equal(w.player.sliding, false);
  assert.equal(ofType(press(w, 'jump', { left: true }), 'walljump').length, 0);
});
