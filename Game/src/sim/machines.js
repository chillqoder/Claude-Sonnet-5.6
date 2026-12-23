// Заслонки, платформы и лифты, паровые сопла, прессы, вода и границы падения.
import { TUNING as T } from '../config.js';
import { dynamicSolids, overlaps, shutterRect, platformRect, pressRect, boxBlocked, sweepX, sweepY } from './physics.js';
import { evalCondition } from './world.js';
import { playerBox, carriedCellBox, HALF_W } from './player.js';
import { damage, startShutdown } from './abilities.js';

const SHUTTER_SPEED = 2.6; // единиц в секунду

export function cellBox(cell) {
  return { x0: cell.x - 0.35, x1: cell.x + 0.35, y0: cell.y, y1: cell.y + 0.7 };
}

export function updateShutters(world, dt) {
  const p = world.player;
  for (const def of world.level.shutters) {
    const st = world.shutters[def.id];
    const want = evalCondition(world, def.opens) ? 1 : 0;
    if (st.open === want) {
      st.moving = false;
      st.blocked = false;
      continue;
    }
    const rate = (SHUTTER_SPEED / def.h) * dt;
    const next = want > st.open ? Math.min(want, st.open + rate) : Math.max(want, st.open - rate);
    if (next < st.open) {
      // Закрытие не должно проходить сквозь ILO или ячейку.
      const rect = shutterRect(def, next);
      const guard = { x0: rect.x0 - 0.05, x1: rect.x1 + 0.05, y0: rect.y0 - 0.05, y1: rect.y1 };
      let obstructed = overlaps(guard, playerBox(p)) || (p.carrying && overlaps(guard, carriedCellBox(p)));
      for (const cell of Object.values(world.cells)) {
        if (!cell.carried && !cell.socket && overlaps(guard, cellBox(cell))) obstructed = true;
      }
      if (obstructed) {
        st.blocked = true;
        st.moving = false;
        continue;
      }
    }
    if (!st.moving) world.events.push({ type: 'shutter', id: def.id, opening: want === 1, x: def.x, y: def.y });
    st.moving = true;
    st.blocked = false;
    st.open = next;
  }
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function updatePlatforms(world, dt) {
  const p = world.player;
  for (const def of world.level.platforms) {
    const st = world.platforms[def.id];
    const powered = evalCondition(world, def.power);
    if (powered && !st.powered) world.events.push({ type: 'platformPower', id: def.id, x: st.x, y: st.y });
    st.powered = powered;

    const len = Math.hypot(def.to[0] - def.from[0], def.to[1] - def.from[1]);
    let { t, dir, wait } = st;
    if (powered) {
      if (wait > 0) wait = Math.max(0, wait - dt);
      else {
        t += (dir * def.speed * dt) / len;
        if (t >= 1) {
          t = 1;
          dir = -1;
          wait = def.pause;
        } else if (t <= 0) {
          t = 0;
          dir = 1;
          wait = def.pause;
        }
      }
    } else if (def.returnHome) {
      // Без питания платформа возвращается домой и заново даёт окно посадки.
      t = Math.max(0, t - (def.speed * dt) / len);
      dir = 1;
      wait = def.pause;
    }

    const nx = lerp(def.from[0], def.to[0], t);
    const ny = lerp(def.from[1], def.to[1], t);
    const dx = nx - st.x;
    const dy = ny - st.y;
    st.moving = dx !== 0 || dy !== 0;
    if (!st.moving) {
      st.t = t;
      st.dir = dir;
      st.wait = wait;
      continue;
    }

    const riding = p.grounded && p.groundId === def.id;
    const next = platformRect(def, { x: nx, y: ny });
    let ok = true;
    if (riding) {
      const save = { x: p.x, y: p.y };
      if (dy > 0) {
        const r = sweepY(world, playerBox(p), dy, def.id);
        p.y += r.d;
        if (r.d < dy - 1e-6) ok = false; // упёрлись в потолок — платформа ждёт
      } else if (dy < 0) {
        p.y += sweepY(world, playerBox(p), dy, def.id).d;
      }
      if (ok && dx) p.x += sweepX(world, playerBox(p), dx, def.id).d;
      if (ok && overlaps(next, playerBox(p))) ok = false;
      if (!ok) {
        p.x = save.x;
        p.y = save.y;
      }
    } else if (overlaps(next, playerBox(p))) {
      // Поймать того, кто приземляется на поднимающуюся платформу; иначе ждать.
      const lifted = { ...playerBox(p), y0: ny, y1: ny + T.playerH };
      if (dy > 0 && p.vy <= 0 && p.y >= st.y - 0.15 && !boxBlocked(world, lifted, def.id)) {
        p.y = ny;
        p.vy = 0;
        p.grounded = true;
        p.groundId = def.id;
      } else {
        ok = false;
      }
    }
    if (ok) {
      st.x = nx;
      st.y = ny;
      st.t = t;
      st.dir = dir;
      st.wait = wait;
    } else {
      st.moving = false;
    }
  }
}

export function ventPhaseAt(time, def) {
  const period = T.ventDormant + T.ventWarning + T.ventActive;
  const u = (time + def.offset) % period;
  if (u < T.ventDormant) return { phase: 'dormant', u };
  if (u < T.ventDormant + T.ventWarning) return { phase: 'warning', u: u - T.ventDormant };
  return { phase: 'active', u: u - T.ventDormant - T.ventWarning };
}

export function ventRect(def) {
  return { x0: def.x, x1: def.x + def.w, y0: def.y, y1: def.y + def.h };
}

export function updateVents(world) {
  for (const def of world.level.vents) {
    const st = world.vents[def.id];
    const { phase, u } = ventPhaseAt(world.time, def);
    if (phase !== st.phase && Math.abs(world.player.x - def.x) < 14) {
      if (phase === 'warning') world.events.push({ type: 'ventWarn', x: def.x, y: def.y });
      if (phase === 'active') world.events.push({ type: 'ventActive', x: def.x, y: def.y });
    }
    st.phase = phase;
    st.u = u;
  }
}

export function pressStateAt(t, def) {
  const { pressUp: up, pressWarning: warn, pressDrop: drop, pressDown: down, pressRise: rise } = T;
  const u = t % (up + warn + drop + down + rise);
  if (u < up) return { phase: 'up', bottom: def.yUp, k: u / up };
  if (u < up + warn) return { phase: 'warning', bottom: def.yUp, k: (u - up) / warn };
  if (u < up + warn + drop) {
    const k = (u - up - warn) / drop;
    return { phase: 'drop', bottom: lerp(def.yUp, def.yDown, k * k), k };
  }
  if (u < up + warn + drop + down) return { phase: 'down', bottom: def.yDown, k: (u - up - warn - drop) / down };
  const k = (u - up - warn - drop - down) / rise;
  return { phase: 'rise', bottom: lerp(def.yDown, def.yUp, k), k };
}

export function updatePresses(world, dt) {
  for (const def of world.level.presses) {
    const st = world.presses[def.id];
    const near = Math.abs(world.player.x - (def.x + def.w / 2)) < 16 && world.player.y < def.yUp + 2;
    const t = near ? st.t + dt : 0;
    const next = pressStateAt(t, def);
    if (next.phase !== st.phase && near) {
      if (next.phase === 'warning') world.events.push({ type: 'pressWarn', x: def.x + 1.5, y: def.yUp });
      if (next.phase === 'down') world.events.push({ type: 'pressSlam', x: def.x + 1.5, y: def.yDown });
    }
    st.t = t;
    st.phase = next.phase;
    st.bottom = next.bottom;
  }
}

// Раздавливание: только устойчивое смыкание, из которого нельзя выйти в сторону.
export function updateCrush(world, dt) {
  if (world.state !== 'play') return;
  const p = world.player;
  let pinned = false;
  for (const def of world.level.presses) {
    const rect = pressRect(def, world.presses[def.id]);
    if (!overlaps(rect, playerBox(p))) continue;
    const options = [
      { x: p.x, y: rect.y0 - T.playerH - 1e-3 },
      { x: rect.x0 - HALF_W - 1e-3, y: p.y },
      { x: rect.x1 + HALF_W + 1e-3, y: p.y },
    ];
    let freed = false;
    for (const o of options) {
      if (Math.abs(o.x - p.x) > 0.35 || Math.abs(o.y - p.y) > 0.35) continue;
      const box = { x0: o.x - HALF_W, x1: o.x + HALF_W, y0: o.y, y1: o.y + T.playerH };
      if (boxBlocked(world, box)) continue;
      p.x = o.x;
      p.y = o.y;
      if (p.vy > 0) p.vy = 0;
      freed = true;
      break;
    }
    if (!freed) pinned = true;
  }
  p.crushT = pinned ? p.crushT + dt : 0;
  if (p.crushT >= T.crushTime) {
    p.crushT = 0;
    world.events.push({ type: 'crush', x: p.x, y: p.y });
    startShutdown(world, 'crush');
  }
}

export function updateHazards(world) {
  if (world.state !== 'play') return;
  const p = world.player;
  const box = playerBox(p);

  for (const def of world.level.water) {
    if (p.x > def.x0 && p.x < def.x1 && p.y < def.kill) {
      world.events.push({ type: 'splash', x: p.x, y: def.surface });
      startShutdown(world, 'water');
      return;
    }
  }
  if (p.y < world.level.killY) {
    startShutdown(world, 'fall');
    return;
  }
  for (const def of world.level.vents) {
    if (world.vents[def.id].phase === 'active' && overlaps(box, ventRect(def))) {
      damage(world, def.x + def.w / 2, 'vent');
    }
  }
}

export function hasSolidOverlap(world) {
  return dynamicSolids(world).some((s) => overlaps(s, playerBox(world.player)));
}
