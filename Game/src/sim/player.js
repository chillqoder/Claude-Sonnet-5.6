// Движение ILO: бег, переменный прыжок, coyote/buffer, стены, рывок.
import { TUNING as T } from '../config.js';
import { sweepX, sweepY, supportBelow, tileGrip, seamAt, tileSolid } from './physics.js';

export const HALF_W = T.playerW / 2;

export function playerBox(p) {
  return { x0: p.x - HALF_W, x1: p.x + HALF_W, y0: p.y, y1: p.y + T.playerH };
}

export function playerCenter(p) {
  return { x: p.x, y: p.y + T.playerH / 2 };
}

// Бокс переносимой ячейки (только визуальная проверка для заслонок).
export function carriedCellBox(p) {
  const cx = p.x + p.facing * 0.5;
  return { x0: cx - 0.3, x1: cx + 0.3, y0: p.y + 0.55, y1: p.y + 1.15 };
}

const approach = (v, target, step) => (v < target ? Math.min(v + step, target) : Math.max(v - step, target));

// Касается ли ILO «цепкой» стены с указанной стороны.
function gripTouch(world, p, dir) {
  const edge = p.x + dir * HALF_W;
  const probeX = edge + dir * T.wallReach;
  const tx = Math.floor(dir > 0 ? probeX - 1e-4 : probeX + 1e-4);
  const ty0 = Math.floor(p.y + 0.15);
  const ty1 = Math.floor(p.y + T.playerH - 0.15);
  for (let ty = ty0; ty <= ty1; ty++) {
    if (!tileGrip(world, tx, ty)) continue;
    const face = dir > 0 ? tx : tx + 1;
    if (Math.abs(face - edge) <= T.wallReach + 1e-3) return true;
  }
  return false;
}

// Рывок разрушает швы, в которые врезается ILO.
function breakSeams(world, box, dx) {
  if (dx === 0) return;
  const x0 = Math.floor(Math.min(box.x0, box.x0 + dx) + 1e-4);
  const x1 = Math.floor(Math.max(box.x1, box.x1 + dx) - 1e-4 + (dx > 0 ? 0.02 : 0));
  const y0 = Math.floor(box.y0 + 1e-4);
  const y1 = Math.floor(box.y1 - 1e-4);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const seam = seamAt(world, tx, ty);
      if (seam && !world.seams[seam.id]) {
        world.seams[seam.id] = true;
        world.events.push({ type: 'seamBreak', id: seam.id, x: tx + 0.5, y: ty + 0.5, kind: seam.kind, rect: seam });
      }
    }
  }
}

export function updatePlayer(world, input, dt, control = true) {
  const p = world.player;
  const a = p.anim;
  for (const k of Object.keys(a)) if (k.endsWith('T')) a[k] += dt;

  const dirInput = control ? (input.right ? 1 : 0) - (input.left ? 1 : 0) : 0;
  const jumpPressed = control && !!input.jumpPressed;
  const jumpHeld = control && !!input.jump;
  const dashPressed = control && !!input.dashPressed;

  p.dashCd = Math.max(0, p.dashCd - dt);
  p.pulseCd = Math.max(0, p.pulseCd - dt);
  p.immuneT = Math.max(0, p.immuneT - dt);
  p.shieldT = Math.max(0, p.shieldT - dt);
  p.wallLock = Math.max(0, p.wallLock - dt);
  p.knockT = Math.max(0, p.knockT - dt);
  p.buffer = jumpPressed ? T.jumpBuffer : Math.max(0, p.buffer - dt);
  p.dashBuffer = dashPressed ? 0.1 : Math.max(0, p.dashBuffer - dt);

  if (dirInput && p.wallLock <= 0 && p.knockT <= 0 && p.dashT <= 0) p.facing = dirInput;

  // --- Рывок ---
  if (p.dashBuffer > 0 && p.dashT <= 0 && p.knockT <= 0 && !p.carrying && p.dashCd <= 0 && p.dashAvailable) {
    if (p.sliding) p.facing = -p.wallDir;
    else if (dirInput && p.wallLock <= 0) p.facing = dirInput;
    p.dashT = T.dashTime;
    p.dashDir = p.facing;
    p.dashCd = T.dashCooldown;
    p.dashAvailable = false;
    p.dashBuffer = 0;
    p.wallLock = 0;
    p.cuttable = false;
    world.events.push({ type: 'dash', x: p.x, y: p.y, dir: p.dashDir });
  }
  const dashing = p.dashT > 0;

  // --- Горизонталь ---
  if (dashing) {
    p.vx = p.dashDir * T.dashSpeed;
    p.vy = 0;
  } else if (p.knockT > 0) {
    p.vx = approach(p.vx, 0, T.airBrake * dt);
  } else if (p.wallLock <= 0) {
    const max = p.carrying ? T.carrySpeed : T.maxSpeed;
    if (dirInput !== 0) {
      const over = Math.abs(p.vx) > max && Math.sign(p.vx) === dirInput;
      const rate = over ? (p.grounded ? T.groundBrake : T.airBrake) : p.grounded ? T.groundAccel : T.airAccel;
      p.vx = approach(p.vx, dirInput * max, rate * dt);
    } else {
      p.vx = approach(p.vx, 0, (p.grounded ? T.groundBrake : T.airBrake) * dt);
    }
  }

  // --- Контакт со стеной ---
  p.wallDir = 0;
  if (!p.grounded && !p.carrying && !dashing) {
    const prefer = dirInput || p.facing;
    if (gripTouch(world, p, prefer)) p.wallDir = prefer;
    else if (gripTouch(world, p, -prefer)) p.wallDir = -prefer;
  }
  if (p.wallDir) {
    p.wallSide = p.wallDir;
    p.wallT = T.wallCoyote;
  } else {
    p.wallT = Math.max(0, p.wallT - dt);
  }
  if (p.grounded) p.wallT = 0;

  // --- Прыжок ---
  if (p.buffer > 0 && !dashing && p.knockT <= 0) {
    if (p.grounded || p.coyote > 0) {
      p.vy = T.jumpSpeed;
      p.jumpT = 0;
      p.cuttable = true;
      p.buffer = 0;
      p.coyote = 0;
      p.grounded = false;
      p.groundId = null;
      a.takeoffT = 0;
      world.events.push({ type: 'jump', x: p.x, y: p.y });
    } else if (p.wallT > 0 && !p.carrying) {
      const side = p.wallSide;
      p.vx = -side * T.wallJumpVx;
      p.vy = T.wallJumpVy;
      p.facing = -side;
      p.wallLock = T.wallJumpLock;
      p.dashAvailable = true;
      p.cuttable = false;
      p.buffer = 0;
      p.wallT = 0;
      p.wallDir = 0;
      a.wallJumpT = 0;
      world.events.push({ type: 'walljump', x: p.x, y: p.y, side });
    }
  }

  p.sliding = p.wallDir !== 0 && !p.grounded && dirInput === p.wallDir && p.vy <= 0 && !dashing;
  if (p.sliding) p.facing = -p.wallDir;

  // --- Вертикаль (трапеции: точные параболы на шагах) ---
  let dy = 0;
  if (!dashing) {
    if (p.cuttable) {
      if (p.vy <= 0) p.cuttable = false;
      else if (!jumpHeld && p.jumpT >= T.minJumpHold) {
        if (p.vy > T.jumpCutSpeed) p.vy = T.jumpCutSpeed;
        p.cuttable = false;
      }
    }
    let v0 = p.vy;
    let v1 = v0 - T.gravity * dt;
    if (p.sliding) {
      v0 = Math.max(v0, -T.wallSlideMax);
      v1 = Math.max(v1, -T.wallSlideMax);
    }
    v1 = Math.max(v1, -T.maxFall);
    v0 = Math.max(v0, -T.maxFall);
    dy = ((v0 + v1) / 2) * dt;
    p.vy = v1;
  }
  p.jumpT += dt;

  const wasGrounded = p.grounded;
  const fallSpeed = -p.vy;

  // --- Перемещение с разрешением столкновений ---
  const dx = p.vx * dt;
  if (dashing) breakSeams(world, playerBox(p), dx);
  const rx = sweepX(world, playerBox(p), dx);
  p.x += rx.d;
  if (rx.hit) {
    p.vx = 0;
    if (dashing) {
      p.dashT = 0; // камень и металл безопасно останавливают рывок
      world.events.push({ type: 'dashStop', x: p.x, y: p.y });
    }
  }
  const ry = sweepY(world, playerBox(p), dy);
  p.y += ry.d;
  if (ry.hit) {
    if (dy > 0) world.events.push({ type: 'bonk', x: p.x, y: p.y });
    p.vy = 0;
    p.cuttable = false;
  }

  if (dashing && p.dashT > 0) {
    p.dashT = Math.max(0, p.dashT - dt);
    if (p.dashT <= 1e-9) {
      p.dashT = 0;
      p.vx = p.dashDir * T.dashExitSpeed;
      world.events.push({ type: 'dashEnd', x: p.x, y: p.y });
    }
  }

  // --- Опора ---
  const support = p.vy <= 0.0001 ? supportBelow(world, playerBox(p)) : null;
  p.grounded = !!support;
  p.groundId = support && support.type !== 'tile' ? support.id : null;
  if (p.grounded) {
    if (!wasGrounded) {
      a.landT = 0;
      a.landImpact = Math.max(0, fallSpeed);
      world.events.push({ type: 'land', x: p.x, y: p.y, speed: fallSpeed });
    }
    p.coyote = T.coyoteTime;
    p.wallT = 0;
    p.sliding = false;
    if (p.dashT <= 0) p.dashAvailable = true;
  } else {
    p.coyote = Math.max(0, p.coyote - dt);
  }

  // --- Шаги ---
  if (p.grounded && Math.abs(rx.d) > 1e-4) {
    p.stepDist += Math.abs(rx.d);
    if (p.stepDist >= 1.15) {
      p.stepDist = 0;
      world.events.push({ type: 'step', mat: support.type === 'tile' ? support.mat : 'metal', x: p.x, y: p.y });
    }
  }
}

// Свободна ли точка для стоящего ILO (используется при проверках выталкивания).
export function standingFree(world, x, y) {
  for (let ty = Math.floor(y + 1e-4); ty <= Math.floor(y + T.playerH - 1e-4); ty++) {
    for (let tx = Math.floor(x - HALF_W + 1e-4); tx <= Math.floor(x + HALF_W - 1e-4); tx++) {
      if (tileSolid(world, tx, ty)) return false;
    }
  }
  return true;
}
