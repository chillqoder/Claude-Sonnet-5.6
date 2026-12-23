// Бот проходит игру только вводом (как игрок). Работает и в Node, и в браузере.
// Каждый примитив — генератор, отдающий по одному объекту ввода на шаг симуляции.
import { STEP, TUNING as T } from '../src/config.js';
import { boxBlocked, tileSolid } from '../src/sim/physics.js';

const key = (dir) => (dir > 0 ? 'right' : 'left');

export function createBot(world) {
  const p = () => world.player;
  const pos = () => `x=${p().x.toFixed(2)} y=${p().y.toFixed(2)} state=${world.state}`;
  const fail = (what) => {
    throw new Error(`Bot stuck: ${what} (${pos()})`);
  };

  function* idle(seconds) {
    for (let i = 0; i < Math.round(seconds / STEP); i++) yield {};
  }

  function* waitFor(pred, max, label) {
    for (let t = 0; t < max; t += STEP) {
      if (pred()) return;
      yield {};
    }
    fail(`waiting for ${label}`);
  }

  function* untilPlay() {
    yield* waitFor(() => world.state === 'play', 30, 'play state');
  }

  function solidAhead(dir) {
    const x = p().x + dir * (T.playerW / 2 + 0.3);
    return boxBlocked(world, { x0: x - 0.05, x1: x + 0.05, y0: p().y + 0.08, y1: p().y + 1.3 });
  }

  function gapAhead(dir) {
    const x = p().x + dir * 0.55;
    const box = { x0: x - 0.05, x1: x + 0.05, y0: p().y - 1.2, y1: p().y - 0.02 };
    return !boxBlocked(world, box);
  }

  // Идти к x, перепрыгивая ступени и провалы. noJump — только пешком (для уступов и спусков).
  function* goTo(x, { max = 20, tol = 0.15, noJump = false } = {}) {
    let jumping = 0;
    for (let t = 0; t < max; t += STEP) {
      const pl = p();
      const d = x - pl.x;
      if (Math.abs(d) <= tol && pl.grounded && Math.abs(pl.vx) < 2) return;
      const dir = Math.sign(d) || 1;
      const brake = (pl.vx * pl.vx) / (2 * T.groundBrake);
      const push = pl.grounded ? Math.abs(d) > brake + 0.04 : Math.abs(d) > tol;
      const input = {};
      if (push) input[key(dir)] = true;
      if (!noJump && pl.grounded && push && Math.abs(d) > 0.6 && (solidAhead(dir) || gapAhead(dir))) {
        input.jumpPressed = true;
        jumping = 0.5;
      }
      if (jumping > 0) {
        input.jump = true;
        jumping -= STEP;
      }
      yield input;
    }
    fail(`goTo ${x}`);
  }

  // Прыжок с разбега от точки takeoff; dashAt(player) решает, когда включить рывок.
  function* runJump(takeoff, dir, { dashAt = null, max = 5 } = {}) {
    for (let t = 0; t < max; t += STEP) {
      if (dir > 0 ? p().x >= takeoff : p().x <= takeoff) break;
      yield { [key(dir)]: true };
    }
    yield { [key(dir)]: true, jumpPressed: true, jump: true };
    let dashed = false;
    for (let t = 0; t < max; t += STEP) {
      const pl = p();
      if (pl.grounded && t > 0.1) return;
      const input = { [key(dir)]: true, jump: true };
      if (dashAt && !dashed && dashAt(pl)) {
        input.dashPressed = true;
        dashed = true;
      }
      yield input;
    }
    fail(`runJump from ${takeoff}`);
  }

  // Подъём по стенам: отталкиваемся от цепких стен, пока не окажемся выше topY, затем выходим.
  function* climb({ first = 1, topY, exit = 1, max = 12 }) {
    let dir = first;
    let lock = 0;
    yield { [key(dir)]: true, jumpPressed: true, jump: true };
    let t = 0;
    for (; t < max && p().y <= topY + 0.05; t += STEP) {
      const pl = p();
      lock -= STEP;
      if (pl.grounded && pl.y < topY - 0.1 && lock <= 0) {
        dir = first;
        lock = 0.2;
        yield { [key(dir)]: true, jumpPressed: true, jump: true };
        continue;
      }
      if (pl.wallDir === dir && pl.vy < 4 && lock <= 0) {
        lock = 0.12;
        yield { [key(dir)]: true, jumpPressed: true, jump: true };
        dir = -dir;
        continue;
      }
      yield { [key(dir)]: true, jump: true };
    }
    for (; t < max; t += STEP) {
      if (p().grounded && p().y >= topY - 0.01) return;
      yield { [key(exit)]: true, jump: true };
    }
    fail(`climb to ${topY}`);
  }

  function* press(name, extra = {}) {
    yield { ...extra, [`${name}Pressed`]: true };
    yield {};
  }

  function* interact() {
    yield* press('interact');
  }

  function* pulse() {
    yield* press('pulse');
    yield* idle(T.pulseExpand + 0.05);
  }

  function* dash(dir) {
    yield { [key(dir)]: true, dashPressed: true };
    for (let i = 0; i < Math.round(T.dashTime / STEP) + 2; i++) yield { [key(dir)]: true };
  }

  return { idle, waitFor, untilPlay, goTo, runJump, climb, press, interact, pulse, dash, fail, pos };
}

// ---------------------------------------------------------------------------
// Крюки за всеми тайниками и архивами; вставляются в обязательный маршрут.
export function explorationDetours(world, bot) {
  const p = () => world.player;
  const collect = function* (id, kind) {
    yield* bot.interact();
    if (!(kind === 'archive' ? world.archives[id] : world.caches[id])) bot.fail(`collect ${id}`);
  };
  const charge = () => bot.waitFor(() => p().energy >= T.pulseCost, 12, 'energy');
  return {
    // Тайник на полке мастерской: с обучающего блока.
    *workshopShelf() {
      yield* bot.goTo(23.2);
      yield* bot.goTo(27.5);
      yield* collect('cache1', 'cache');
      yield* bot.goTo(30, { noJump: true });
    },
    // Архив 1: спуск в разрыв, импульс по трещине, рывок в нишу, лестница назад.
    *alcove() {
      yield* bot.goTo(45.6, { noJump: true });
      yield* charge();
      yield* bot.pulse();
      if (!world.highlights['seam:alcove']) bot.fail('alcove seam revealed');
      yield* bot.dash(1);
      yield* bot.goTo(51.4, { noJump: true });
      yield* collect('archive1', 'archive');
      yield* bot.goTo(44, { noJump: true });
      yield* bot.goTo(39.2);
    },
    // Тайник 2 за скрытым проходом и архив 2 на верхней полке резервуара.
    *reservoirSecrets() {
      yield* charge();
      yield* bot.pulse();
      yield* bot.dash(1);
      yield* bot.goTo(108.5, { noJump: true });
      yield* collect('cache2', 'cache');
      yield* bot.goTo(98.6, { noJump: true });
      yield* bot.climb({ first: -1, topY: 24, exit: 1 });
      yield* bot.goTo(102.6, { noJump: true });
      yield* collect('archive2', 'archive');
      yield* bot.goTo(98.4, { noJump: true });
      yield* bot.waitFor(() => p().grounded && p().y < 16.1, 4, 'back on slab');
    },
    // Тайник 3 на полке над укрытием стража.
    *foundryLedge() {
      yield* bot.goTo(155.5);
      yield* bot.goTo(158);
      yield* collect('cache3', 'cache');
      yield* bot.goTo(153.6, { noJump: true });
      yield* bot.waitFor(() => p().grounded && p().y < 12.1, 4, 'back to floor');
    },
    // Служебная комната за защёлкой: архив 3 и тайник 4.
    *serviceRoom() {
      const lift = world.platforms.counterweightLift;
      // Переходить шахту противовеса только пока платформа внизу.
      const liftDown = () => bot.waitFor(() => lift.t === 0 && lift.wait > 1.5, 20, 'lift at bottom');
      yield* liftDown();
      yield* bot.goTo(187, { noJump: true });
      yield* collect('archive3', 'archive');
      yield* bot.goTo(185.2, { noJump: true });
      yield* collect('cache4', 'cache');
      yield* bot.goTo(176, { noJump: true });
      yield* liftDown();
      yield* bot.goTo(171.3, { noJump: true });
    },
  };
}

// Обязательный маршрут; explore добавляет все необязательные ответвления.
export function* mainRoute(world, mark = () => {}, { explore = false } = {}) {
  const bot = createBot(world);
  const p = () => world.player;
  const assert = (cond, what) => {
    if (!cond) bot.fail(what);
  };

  const extra = explore ? explorationDetours(world, bot) : null;

  mark('start');
  if (extra) yield* extra.workshopShelf();
  yield* bot.goTo(35.6);
  mark('before-training-seam');
  yield* bot.dash(1);
  assert(world.seams.training, 'training seam broken');

  if (extra) yield* extra.alcove();
  // Широкий разрыв: прыжок и рывок в верхней точке.
  yield* bot.goTo(39.2);
  yield* bot.runJump(40.9, 1, { dashAt: (pl) => pl.vy < 1 });
  assert(p().x > 47.9 && p().y >= 11.9, 'crossed dash gap');
  mark('skitter-observe');

  // Скиттер: оглушить импульсом и отключить рывком.
  const skitter = world.enemies.skitterWorkshop;
  yield* bot.goTo(50);
  yield* bot.waitFor(() => skitter.x < 55.7, 20, 'skitter near');
  yield* bot.press('pulse');
  yield* bot.waitFor(() => skitter.state === 'stunned', 2, 'skitter stunned');
  mark('skitter-stunned');
  yield* bot.goTo(Math.max(50, skitter.x - 1.6), { noJump: true });
  yield* bot.dash(1);
  assert(skitter.state === 'disabled', 'skitter disabled');

  // Мастерская: ячейка → гнездо → заслонка → реле A.
  yield* bot.goTo(66.4);
  yield* bot.interact();
  assert(p().carrying === 'cellWorkshop', 'picked up workshop cell');
  mark('carrying-cell');
  yield* bot.goTo(70.7, { noJump: true });
  yield* bot.interact();
  assert(world.sockets.workshop.cell === 'cellWorkshop', 'cell inserted');
  yield* bot.waitFor(() => world.shutters.workshopShutter.open > 0.6, 5, 'shutter open');
  yield* bot.goTo(73, { noJump: true });
  yield* bot.waitFor(() => p().energy >= T.pulseCost, 10, 'energy');
  yield* bot.press('pulse');
  yield* bot.waitFor(() => world.relays.A, 2, 'relay A');
  mark('relay-A');
  yield* bot.untilPlay();
  yield* bot.goTo(79.5);
  assert(world.station === 'S1', 'station S1');
  mark('station-S1');

  // Резервуар: стенная шахта → рубильник → переправа.
  yield* bot.goTo(93.4);
  mark('wall-shaft');
  yield* bot.climb({ first: 1, topY: 16, exit: 1 });
  yield* bot.goTo(102.4);
  yield* bot.interact();
  assert(world.switches.crossing, 'crossing powered');
  mark('crossing-switch');
  if (extra) yield* extra.reservoirSecrets();
  yield* bot.goTo(93.5, { noJump: true });
  yield* bot.waitFor(() => p().grounded && p().y < 6.1, 4, 'drop to floor');
  yield* bot.goTo(99.2);
  const raft = world.platforms.crossing;
  yield* bot.waitFor(() => raft.t === 0 && raft.wait > 1.5, 30, 'raft at near dock');
  yield* bot.goTo(101.6, { noJump: true });
  mark('on-raft');
  yield* bot.waitFor(() => raft.t === 1, 20, 'raft across');
  yield* bot.goTo(116.5, { noJump: true });
  mark('far-dock');

  // Дрон у дальнего причала: оглушить и пройти к шахте.
  const drone = world.enemies.droneReservoir;
  yield* bot.waitFor(() => p().energy >= T.pulseCost, 10, 'energy');
  yield* bot.press('pulse');
  yield* bot.idle(0.4);
  yield* bot.goTo(121.4, { noJump: true });
  yield* bot.climb({ first: 1, topY: 12, exit: 1 });
  yield* bot.goTo(125.5, { noJump: true });
  yield* bot.waitFor(() => p().energy >= T.pulseCost, 10, 'energy');
  yield* bot.press('pulse');
  yield* bot.waitFor(() => world.relays.B, 2, 'relay B');
  mark('relay-B');
  yield* bot.untilPlay();
  yield* bot.goTo(130.5);
  assert(world.station === 'S2', 'station S2');
  void drone;

  // Литейная: сопла, пресс, страж.
  yield* bot.goTo(139.6);
  mark('vents');
  const v1 = world.vents.vent1;
  const v2 = world.vents.vent2;
  yield* bot.waitFor(() => v1.phase === 'dormant' && v1.u < 0.4, 10, 'vent1 quiet');
  yield* bot.goTo(143.4);
  yield* bot.waitFor(() => v2.phase === 'dormant' && v2.u < 0.4, 10, 'vent2 quiet');
  yield* bot.goTo(146.9);
  const press = world.presses.press1;
  yield* bot.waitFor(() => press.phase === 'rise', 10, 'press rising');
  yield* bot.waitFor(() => press.phase === 'up', 10, 'press up');
  mark('press');
  yield* bot.goTo(153.6);
  const sentinel = world.enemies.sentinel;
  mark('sentinel-cover');
  if (extra) yield* extra.foundryLedge();
  yield* bot.waitFor(() => sentinel.state === 'venting' && sentinel.t < 0.15, 15, 'sentinel venting');
  yield* bot.goTo(160.8);
  if (sentinel.state === 'venting' && p().energy >= T.pulseCost) {
    yield* bot.press('pulse');
    yield* bot.idle(0.4);
  }
  mark('sentinel-pass');
  yield* bot.goTo(166, { noJump: true });
  assert(p().y < 8.1, 'dropped into the lower passage');

  // Противовес: ячейка в гнездо лифта → защёлка → ячейка к реле.
  yield* bot.goTo(179.4);
  yield* bot.interact();
  assert(p().carrying === 'cellFoundry', 'picked up foundry cell');
  yield* bot.goTo(171.2, { noJump: true });
  yield* bot.interact();
  assert(world.sockets.lift.cell === 'cellFoundry', 'lift powered');
  const lift = world.platforms.counterweightLift;
  yield* bot.goTo(173.5, { noJump: true });
  mark('lift-ride');
  yield* bot.waitFor(() => lift.t === 1, 15, 'lift at gallery');
  yield* bot.goTo(176.7, { noJump: true });
  yield* bot.interact();
  assert(world.switches.latch, 'counterweight latched');
  mark('latched');
  yield* bot.waitFor(() => lift.t === 1 && lift.wait > 1.2, 20, 'lift back at gallery');
  yield* bot.goTo(173.5, { noJump: true });
  yield* bot.waitFor(() => lift.t === 0, 15, 'lift down');
  if (extra) {
    mark('service-room');
    yield* extra.serviceRoom();
  }
  yield* bot.goTo(171.3, { noJump: true });
  yield* bot.interact();
  assert(p().carrying === 'cellFoundry', 'removed cell from lift socket');
  yield* bot.waitFor(() => lift.t === 0 && lift.wait > 1.2, 20, 'lift waiting below');
  yield* bot.goTo(173.5, { noJump: true });
  yield* bot.waitFor(() => lift.t === 1, 15, 'lift up with cell');
  yield* bot.goTo(182.8, { noJump: true });
  yield* bot.interact();
  assert(world.sockets.relay.cell === 'cellFoundry', 'relay socket powered');
  yield* bot.goTo(184.6, { noJump: true });
  yield* bot.waitFor(() => p().energy >= T.pulseCost, 10, 'energy');
  yield* bot.press('pulse');
  yield* bot.waitFor(() => world.relays.C, 2, 'relay C');
  mark('relay-C');
  yield* bot.untilPlay();
  yield* bot.goTo(189.5, { noJump: true });
  assert(world.station === 'S3', 'station S3');
  yield* bot.goTo(195.8, { noJump: true });
  assert(world.station === 'S4', 'station S4');
  mark('ascent-base');

  // Финальный подъём.
  yield* bot.goTo(199.5, { noJump: true });
  yield* bot.climb({ first: 1, topY: 25, exit: 1 });
  const deck = world.platforms.service;
  yield* bot.goTo(203, { noJump: true });
  yield* bot.waitFor(() => deck.t === 0 && deck.wait > 1.2, 20, 'service deck below');
  yield* bot.goTo(205.4, { noJump: true });
  mark('service-deck');
  yield* bot.waitFor(() => deck.t === 1, 15, 'deck at walkway');
  const v3 = world.vents.vent3;
  yield* bot.goTo(203.2, { noJump: true });
  yield* bot.waitFor(() => v3.phase === 'dormant' && v3.u < 0.4, 10, 'vent3 quiet');
  yield* bot.goTo(200.4, { noJump: true });
  if (p().energy >= T.pulseCost) yield* bot.press('pulse');
  mark('walkway');
  yield* bot.goTo(195.5, { noJump: true });
  yield* bot.climb({ first: -1, topY: 42, exit: 1 });
  yield* bot.goTo(201.6, { noJump: true });
  mark('lift-console');
  yield* bot.interact();
  assert(world.state === 'liftSequence', 'lift sequence started');
  yield* bot.waitFor(() => world.state === 'complete', 20, 'completion');
  mark('complete');
}

// Выполняет генератор на реальной симуляции (Node-тесты).
export function runRoute(world, route, stepFn, { maxSeconds = 600, onStep } = {}) {
  let steps = 0;
  const limit = Math.round(maxSeconds / STEP);
  for (const input of route) {
    stepFn(world, input);
    onStep?.(world, input);
    steps += 1;
    if (steps > limit) throw new Error('Route exceeded time limit');
  }
  return { steps, seconds: steps * STEP };
}

export { tileSolid };
