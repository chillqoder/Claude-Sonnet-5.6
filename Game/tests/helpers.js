// Мини-арены и прогон реальной симуляции для проверок.
import { createLevelBuilder } from '../src/sim/level.js';
import { createWorld } from '../src/sim/world.js';
import { beginExpedition, step, drainEvents, NO_INPUT } from '../src/sim/game.js';
import { STEP } from '../src/config.js';

export const FLOOR = 2;

// Пустая комната с полом на y = 2. build(L, d) добавляет объекты и геометрию.
export function arena(build = () => {}, { width = 40, height = 24, spawn = { x: 8, y: FLOOR }, station = false } = {}) {
  const L = createLevelBuilder(width, height);
  L.carve(1, FLOOR, width - 1, height - 1);
  const d = L.data;
  d.spawn = { ...spawn };
  if (station) {
    d.stations.push({ id: 'S0', x: spawn.x, y: spawn.y });
    d.startStation = 'S0';
  }
  build(L, d);
  return L.build();
}

export function start(level) {
  const world = createWorld(level);
  beginExpedition(world);
  drainEvents(world);
  return world;
}

export function run(world, seconds, input = NO_INPUT) {
  const events = [];
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) {
    step(world, typeof input === 'function' ? input(world, i) : input);
    events.push(...drainEvents(world));
  }
  return events;
}

// Один шаг со свежим нажатием (и, при необходимости, удержаниями).
export function press(world, name, held = {}) {
  step(world, { ...held, [`${name}Pressed`]: true, ...(name === 'jump' ? { jump: true } : {}) });
  return drainEvents(world);
}

export function until(world, predicate, input = NO_INPUT, max = 10) {
  const events = [];
  for (let t = 0; t < max; t += STEP) {
    if (predicate(world)) return events;
    step(world, typeof input === 'function' ? input(world) : input);
    events.push(...drainEvents(world));
  }
  throw new Error(`condition not reached in ${max}s (x=${world.player.x.toFixed(2)} y=${world.player.y.toFixed(2)} state=${world.state})`);
}

export const ofType = (events, type) => events.filter((e) => e.type === type);
