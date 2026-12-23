// Эхо-импульс, аварийный щит, урон и отключение.
import { TUNING as T } from '../config.js';
import { losClear, boxBlocked } from './physics.js';

export function emitPulse(world) {
  const p = world.player;
  if (p.carrying) {
    world.events.push({ type: 'blocked', reason: 'carrying' });
    return false;
  }
  if (p.pulseCd > 0) return false;
  if (p.energy < T.pulseCost) {
    world.events.push({ type: 'lowEnergy' });
    return false;
  }
  p.energy -= T.pulseCost;
  p.pulseCd = T.pulseCooldown;
  p.regenWait = T.regenDelay;
  p.anim.pulseT = 0;
  world.pulse = { x: p.x, y: p.y + 0.9, t: 0, r: 0, hit: {} };
  world.events.push({ type: 'pulse', x: world.pulse.x, y: world.pulse.y });
  return true;
}

// Дошла ли волна до точки: радиус и прямая видимость.
export function pulseReaches(world, tx, ty, ignoreId = null) {
  const q = world.pulse;
  if (!q) return false;
  if (Math.hypot(tx - q.x, ty - q.y) > q.r) return false;
  return losClear(world, q.x, q.y, tx, ty, ignoreId);
}

export function updateEnergy(world, dt) {
  const p = world.player;
  if (p.regenWait > 0) p.regenWait = Math.max(0, p.regenWait - dt);
  else p.energy = Math.min(T.energyMax, p.energy + T.regenRate * dt);
}

export function startShutdown(world, reason) {
  if (world.state !== 'play') return false;
  const p = world.player;
  world.state = 'shutdown';
  world.stateTime = 0;
  world.shutdownReason = reason;
  world.stats.recoveries += 1;
  p.vx = 0;
  p.vy = 0;
  p.dashT = 0;
  world.pulse = null;
  world.events.push({ type: 'shutdown', reason, x: p.x, y: p.y });
  return true;
}

// Отбрасывание не должно уносить в канал или с уступа: впереди нужна опора.
export function knockbackSafe(world, p, dir) {
  return [0.5, 1.0, 1.4].every((d) => {
    const x = p.x + dir * d;
    return boxBlocked(world, { x0: x - 0.1, x1: x + 0.1, y0: p.y - 2.5, y1: p.y - 0.01 });
  });
}

// Один удар — ровно один исход: щит ИЛИ потеря целостности.
export function damage(world, sourceX, source) {
  const p = world.player;
  if (world.state !== 'play' || p.immuneT > 0) return false;
  if (p.energy >= T.shieldCost) {
    p.energy -= T.shieldCost;
    p.regenWait = T.regenDelay;
    p.immuneT = T.shieldImmunity;
    p.shieldT = 0.45;
    world.events.push({ type: 'shield', source, x: p.x, y: p.y });
    return true;
  }
  p.integrity -= 1;
  p.immuneT = T.hurtImmunity;
  p.anim.recoilT = 0;
  const dir = p.x >= sourceX ? 1 : -1;
  p.vx = knockbackSafe(world, p, dir) ? dir * T.knockbackX : 0;
  p.vy = T.knockbackY;
  p.knockT = T.knockbackTime;
  p.dashT = 0;
  p.cuttable = false;
  p.grounded = false;
  p.groundId = null;
  world.events.push({ type: 'damage', source, x: p.x, y: p.y, integrity: p.integrity });
  if (p.integrity <= 0) startShutdown(world, 'damage');
  return true;
}
