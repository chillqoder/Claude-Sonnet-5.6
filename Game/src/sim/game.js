// Автомат состояний и фиксированный шаг симуляции (1/120 с).
// Состояния: title, play, paused, relayActivation, shutdown, reboot, liftSequence, complete.
import { TUNING as T, STEP } from '../config.js';
import { initRuntime, makeSnapshot, applySnapshot } from './world.js';
import { updatePlayer } from './player.js';
import { emitPulse, updateEnergy, startShutdown } from './abilities.js';
import { updateShutters, updatePlatforms, updateVents, updatePresses, updateCrush, updateHazards } from './machines.js';
import { updateEnemies, updateEnemyContacts, updateBolts } from './enemies.js';
import { interact, findInteraction, updateStations, updatePulse, updateCellTethers } from './objects.js';

export const NO_INPUT = Object.freeze({});

export function beginExpedition(world) {
  initRuntime(world);
  world.stats = { clock: 0, recoveries: 0 };
  world.result = null;
  world.station = world.level.startStation;
  world.onStation = world.level.startStation;
  world.checkpoint = makeSnapshot(world, world.level.startStation);
  world.state = 'play';
  world.stateTime = 0;
  world.pausedFrom = null;
  world.events.push({ type: 'begin' });
}

export function pauseGame(world) {
  if (['play', 'relayActivation', 'shutdown', 'reboot', 'liftSequence'].includes(world.state)) {
    world.pausedFrom = world.state;
    world.state = 'paused';
    world.events.push({ type: 'pause' });
    return true;
  }
  return false;
}

export function resumeGame(world) {
  if (world.state !== 'paused') return false;
  world.state = world.pausedFrom ?? 'play';
  world.pausedFrom = null;
  world.events.push({ type: 'resume' });
  return true;
}

export function retryCheckpoint(world) {
  if (world.state !== 'play') return false;
  return startShutdown(world, 'retry');
}

function updatePlay(world, input, dt) {
  if (input.retryPressed) {
    retryCheckpoint(world);
    return;
  }
  world.time += dt;
  world.stats.clock += dt;
  updateShutters(world, dt);
  updatePlatforms(world, dt);
  updatePresses(world, dt);
  updateVents(world);
  updatePlayer(world, input, dt);
  updateCrush(world, dt);
  if (world.state !== 'play') return;
  updateCellTethers(world);
  if (input.interactPressed) interact(world);
  if (world.state !== 'play') return;
  if (input.pulsePressed) emitPulse(world);
  updatePulse(world, dt);
  if (world.state !== 'play') return;
  updateEnemies(world, dt);
  updateEnemyContacts(world);
  updateBolts(world, dt);
  updateHazards(world);
  if (world.state !== 'play') return;
  updateStations(world);
  updateEnergy(world, dt);
  world.target = findInteraction(world);
}

// Финал: барьер закрывается, лифт поднимается, ILO выходит на террасу.
function updateLiftSequence(world, dt) {
  const def = world.level.lift;
  const p = world.player;
  const t = world.stateTime;
  const center = def.x + def.w / 2;
  const prev = t - dt;
  world.lift.barrier = Math.min(1, t / 1.0);
  const k = Math.max(0, Math.min(1, (t - 1.2) / 6.0));
  const eased = k * k * (3 - 2 * k);
  world.lift.y = def.y + (def.topY - def.y) * eased;
  if (prev < 1.2 && t >= 1.2) world.events.push({ type: 'liftMove' });
  if (prev < 5.0 && t >= 5.0) world.events.push({ type: 'surface' });
  p.anim.interactT += dt;
  if (t < 7.4) {
    p.x += Math.max(-dt * 3, Math.min(dt * 3, center - p.x));
    p.y = world.lift.y;
    p.vx = 0;
    p.grounded = true;
  } else {
    world.lift.barrier = Math.max(0, 1 - (t - 7.4) / 0.5);
    const goal = def.x + def.w + 2.2;
    if (t > 7.9) {
      p.facing = 1;
      const step = Math.min(dt * 2.4, goal - p.x);
      p.x += step;
      p.vx = step > 1e-6 ? 2.4 : 0;
      p.y = def.topY;
    }
  }
  if (t >= T.liftSequence) {
    world.state = 'complete';
    world.stateTime = 0;
    p.vx = 0;
    world.events.push({ type: 'complete' });
  }
}

export function step(world, input = NO_INPUT, dt = STEP) {
  switch (world.state) {
    case 'title':
      world.player.anim.takeoffT += dt;
      world.stateTime += dt;
      break;
    case 'play':
      world.stateTime += dt;
      updatePlay(world, input, dt);
      break;
    case 'relayActivation':
      world.stateTime += dt;
      world.time += dt;
      updateShutters(world, dt);
      updatePlayer(world, NO_INPUT, dt, false);
      updatePulse(world, dt);
      if (world.stateTime >= T.relayCinematic) {
        world.state = 'play';
        world.stateTime = 0;
        world.focus = null;
        world.events.push({ type: 'relayDone' });
      }
      break;
    case 'shutdown': {
      world.stateTime += dt;
      const duration = world.shutdownReason === 'retry' ? T.retryShutdownTime : T.shutdownTime;
      if (world.stateTime >= duration) {
        applySnapshot(world, world.checkpoint);
        world.state = 'reboot';
        world.stateTime = 0;
        world.player.anim.rebootT = 0;
        world.events.push({ type: 'reboot', station: world.station });
      }
      break;
    }
    case 'reboot':
      world.stateTime += dt;
      world.player.anim.rebootT += dt;
      if (world.stateTime >= T.rebootTime) {
        world.state = 'play';
        world.stateTime = 0;
        world.events.push({ type: 'recovered' });
      }
      break;
    case 'liftSequence':
      world.stateTime += dt;
      world.time += dt;
      updateLiftSequence(world, dt);
      break;
    default:
      break;
  }
}

export function drainEvents(world) {
  return world.events.splice(0, world.events.length);
}
