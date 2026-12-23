// Три машины: Cable Skitter, Prism Drone, Shutter Sentinel, и их снаряды.
import { TUNING as T } from '../config.js';
import { losClear, tileSolid, overlaps, dynamicSolids, solidRayDistance } from './physics.js';
import { playerBox, playerCenter } from './player.js';
import { damage } from './abilities.js';

export function enemyBox(e) {
  if (e.type === 'skitter') return { x0: e.x - 0.55, x1: e.x + 0.55, y0: e.y, y1: e.y + 0.6 };
  if (e.type === 'drone') return { x0: e.x - 0.42, x1: e.x + 0.42, y0: e.y - 0.42 - e.sag, y1: e.y + 0.42 - e.sag };
  return null;
}

export function enemyCenter(e, def) {
  if (e.type === 'skitter') return { x: e.x, y: e.y + 0.35 };
  if (e.type === 'drone') return { x: e.x, y: e.y - e.sag };
  return { x: def.core[0], y: def.core[1] };
}

export const isHarmless = (e) => e.state === 'dormant' || e.state === 'stunned' || e.state === 'disabled';

function set(e, state) {
  e.state = state;
  e.t = 0;
}

export function disableEnemy(world, e, how) {
  if (e.state === 'disabled') return false;
  set(e, 'disabled');
  world.events.push({ type: 'disable', id: e.id, kind: e.type, how, x: e.x, y: e.y });
  return true;
}

export function stunEnemy(world, e) {
  if (e.state === 'disabled') return false;
  set(e, 'stunned');
  world.events.push({ type: 'stun', id: e.id, kind: e.type, x: e.x, y: e.y });
  return true;
}

// Шаг скиттера по служебной поверхности: не сходит с уступов и не входит в стены.
function skitterMove(world, e, def, dx) {
  const nx = e.x + dx;
  const front = nx + Math.sign(dx) * 0.55;
  const floorAhead = tileSolid(world, Math.floor(front), Math.floor(e.y - 0.1));
  const wallAhead = tileSolid(world, Math.floor(front), Math.floor(e.y + 0.25));
  if (!floorAhead || wallAhead || nx < def.minX || nx > def.maxX) return false;
  e.x = nx;
  return true;
}

function updateSkitter(world, e, def, dt) {
  const p = world.player;
  const near = Math.abs(p.x - e.x) < T.activationRange && Math.abs(p.y - e.y) < 8;
  e.t += dt;
  e.cool = Math.max(0, e.cool - dt);
  switch (e.state) {
    case 'dormant':
      if (near) set(e, 'patrol');
      break;
    case 'patrol': {
      if (!near) {
        set(e, 'dormant');
        break;
      }
      if (!skitterMove(world, e, def, e.dir * T.skitterSpeed * dt)) e.dir *= -1;
      const c = enemyCenter(e, def);
      const pc = playerCenter(p);
      if (e.cool <= 0 && Math.hypot(pc.x - c.x, pc.y - c.y) <= T.skitterDetect && losClear(world, c.x, c.y + 0.15, pc.x, pc.y)) {
        e.dir = p.x >= e.x ? 1 : -1; // направление броска фиксируется сейчас
        set(e, 'alert');
        world.events.push({ type: 'skitterAlert', x: e.x, y: e.y });
      }
      break;
    }
    case 'alert':
      if (e.t >= T.skitterAlert) {
        set(e, 'lunge');
        world.events.push({ type: 'skitterLunge', x: e.x, y: e.y });
      }
      break;
    case 'lunge':
      if (!skitterMove(world, e, def, e.dir * T.skitterLungeSpeed * dt) || e.t >= T.skitterLunge) set(e, 'recover');
      break;
    case 'recover':
      if (e.t >= T.skitterRecover) {
        set(e, 'patrol');
        e.cool = 0.6;
      }
      break;
    case 'stunned':
      if (e.t >= T.skitterStun) {
        set(e, 'patrol');
        e.cool = 0.5;
      }
      break;
    default:
      break;
  }
}

function inRect(p, r) {
  return p.x >= r[0] && p.x <= r[2] && p.y >= r[1] && p.y <= r[3];
}

function updateDrone(world, e, def, dt) {
  const p = world.player;
  e.t += dt;
  e.cool = Math.max(0, e.cool - dt);
  const targetSag = e.state === 'stunned' ? 0.7 : 0;
  e.sag += Math.max(-dt * 2.5, Math.min(dt * 2.5, targetSag - e.sag));
  if (e.state === 'disabled') {
    e.fallY = Math.min(e.fallY + dt * 6, 6);
    return;
  }
  const c = enemyCenter(e, def);
  const pc = playerCenter(p);
  const chamber = inRect(p, def.chamber);
  const sees = () => Math.hypot(pc.x - c.x, pc.y - c.y) <= T.droneRange && losClear(world, c.x, c.y, pc.x, pc.y);
  switch (e.state) {
    case 'patrol': {
      const [a, b] = def.path;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len > 0) {
        e.u += (e.dir * T.droneSpeed * dt) / len;
        if (e.u >= 1) {
          e.u = 1;
          e.dir = -1;
        } else if (e.u <= 0) {
          e.u = 0;
          e.dir = 1;
        }
        e.x = a[0] + (b[0] - a[0]) * e.u;
        e.y = a[1] + (b[1] - a[1]) * e.u;
      }
      if (e.cool <= 0 && chamber && sees()) {
        set(e, 'aim');
        e.aim = Math.atan2(pc.y - c.y, pc.x - c.x);
        world.events.push({ type: 'droneAim', x: e.x, y: e.y });
      }
      break;
    }
    case 'aim':
      // Прицел следит, затем фиксируется перед выстрелом.
      if (e.t < T.droneAim - T.droneAimLock) {
        if (!chamber || !sees()) {
          set(e, 'patrol');
          e.cool = 0.4;
          break;
        }
        e.aim = Math.atan2(pc.y - c.y, pc.x - c.x);
      }
      if (e.t >= T.droneAim) {
        world.bolts.push({
          id: ++world.boltSerial,
          x: c.x + Math.cos(e.aim) * 0.5,
          y: c.y + Math.sin(e.aim) * 0.5,
          vx: Math.cos(e.aim) * T.boltSpeed,
          vy: Math.sin(e.aim) * T.boltSpeed,
          life: T.boltLife,
        });
        set(e, 'cooldown');
        world.events.push({ type: 'droneFire', x: e.x, y: e.y });
      }
      break;
    case 'cooldown':
      if (e.t >= T.droneCooldown) set(e, 'patrol');
      break;
    case 'stunned':
      if (e.t >= T.droneStun) {
        set(e, 'patrol');
        e.cool = 0.6;
      }
      break;
    default:
      break;
  }
}

export function sentinelBeamRect(e, def) {
  if (e.beam <= 0) return null;
  const x0 = def.dir < 0 ? def.x - e.beam : def.x;
  const x1 = def.dir < 0 ? def.x : def.x + e.beam;
  return { x0, x1, y0: def.y - T.beamHalf, y1: def.y + T.beamHalf };
}

function updateSentinel(world, e, def, dt) {
  const p = world.player;
  if (e.state === 'disabled') {
    e.beam = 0;
    return;
  }
  const active = inRect(p, def.chamber);
  if (!active) {
    e.state = 'closed';
    e.t = 0;
    e.beam = 0;
    return;
  }
  e.t += dt;
  switch (e.state) {
    case 'closed':
      if (e.t >= T.sentinelClosed) {
        set(e, 'warning');
        world.events.push({ type: 'sentinelWarning', x: e.x, y: e.y });
      }
      break;
    case 'warning':
      if (e.t >= T.sentinelWarning) {
        set(e, 'firing');
        world.events.push({ type: 'sentinelFire', x: e.x, y: e.y });
      }
      break;
    case 'firing':
      if (e.t >= T.sentinelFiring) {
        set(e, 'venting');
        world.events.push({ type: 'sentinelVent', x: e.x, y: e.y });
      }
      break;
    case 'venting':
      if (e.t >= T.sentinelVenting) set(e, 'closed');
      break;
    default:
      break;
  }
  // Луч предупреждения и выстрела останавливается твёрдыми укрытиями.
  if (e.state === 'warning' || e.state === 'firing') {
    const angle = def.dir < 0 ? Math.PI : 0;
    e.beam = solidRayDistance(world, def.x + def.dir * 0.02, def.y, angle, def.range);
  } else {
    e.beam = 0;
  }
}

export function updateEnemies(world, dt) {
  for (const def of world.level.enemies) {
    const e = world.enemies[def.id];
    if (e.type === 'skitter') updateSkitter(world, e, def, dt);
    else if (e.type === 'drone') updateDrone(world, e, def, dt);
    else updateSentinel(world, e, def, dt);
  }
}

// Контакты и лучи. Рывок в оглушённую машину отключает её; в активную — вредит.
export function updateEnemyContacts(world) {
  if (world.state !== 'play') return;
  const p = world.player;
  const box = playerBox(p);
  for (const def of world.level.enemies) {
    const e = world.enemies[def.id];
    if (e.type === 'sentinel') {
      if (e.state === 'firing') {
        const rect = sentinelBeamRect(e, def);
        if (rect && overlaps(rect, box)) damage(world, def.x, 'beam');
      }
      continue;
    }
    const eb = enemyBox(e);
    if (e.state === 'disabled' || !overlaps(eb, box)) continue;
    if (e.state === 'stunned') {
      if (p.dashT > 0) disableEnemy(world, e, 'dash');
    } else if (!isHarmless(e)) {
      damage(world, e.x, 'contact');
    }
  }
}

export function updateBolts(world, dt) {
  if (!world.bolts.length) return;
  const solids = dynamicSolids(world);
  const p = world.player;
  const keep = [];
  for (const b of world.bolts) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    if (b.life <= 0) continue;
    const blocked = tileSolid(world, Math.floor(b.x), Math.floor(b.y))
      || solids.some((s) => b.x > s.x0 && b.x < s.x1 && b.y > s.y0 && b.y < s.y1);
    if (blocked) {
      world.events.push({ type: 'boltHit', x: b.x, y: b.y });
      continue;
    }
    const box = playerBox(p);
    const nx = Math.max(box.x0, Math.min(b.x, box.x1));
    const ny = Math.max(box.y0, Math.min(b.y, box.y1));
    if (world.state === 'play' && Math.hypot(b.x - nx, b.y - ny) <= T.boltRadius) {
      damage(world, b.x - b.vx * 0.2, 'bolt');
      world.events.push({ type: 'boltHit', x: b.x, y: b.y });
      continue;
    }
    keep.push(b);
  }
  world.bolts = keep;
}
