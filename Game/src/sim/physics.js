// Столкновения: статические тайлы + динамические тела (заслонки, платформы, прессы).
// Всё движение — «подметающее» по осям, поэтому быстрые перемещения не проходят сквозь стены.
import { MAT } from './grid.js';

export const EPS = 1e-4;

export function tileSolid(world, tx, ty) {
  const grid = world.level.grid;
  if (tx < 0 || tx >= grid.w) return true;
  if (ty < 0 || ty >= grid.h) return false;
  const i = ty * grid.w + tx;
  const seam = grid.seam[i];
  if (seam >= 0) return !world.seams[world.level.seams[seam].id];
  return grid.mat[i] !== MAT.AIR;
}

export function tileGrip(world, tx, ty) {
  const grid = world.level.grid;
  if (!grid.inside(tx, ty) || !tileSolid(world, tx, ty)) return false;
  return grid.grip[ty * grid.w + tx] === 1;
}

export function seamAt(world, tx, ty) {
  const grid = world.level.grid;
  if (!grid.inside(tx, ty)) return null;
  const s = grid.seam[ty * grid.w + tx];
  return s >= 0 ? world.level.seams[s] : null;
}

export function shutterRect(def, open) {
  return { x0: def.x, x1: def.x + def.w, y0: def.y + def.h * open, y1: def.y + def.h };
}

export function platformRect(def, state) {
  return { x0: state.x, x1: state.x + def.w, y0: state.y - 0.5, y1: state.y };
}

export function pressRect(def, state) {
  return { x0: def.x, x1: def.x + def.w, y0: state.bottom, y1: state.bottom + def.h };
}

export function dynamicSolids(world) {
  const out = [];
  const level = world.level;
  for (const def of level.shutters) {
    const st = world.shutters[def.id];
    if (st.open >= 0.999) continue;
    out.push({ ...shutterRect(def, st.open), id: def.id, type: 'shutter' });
  }
  for (const def of level.platforms) {
    out.push({ ...platformRect(def, world.platforms[def.id]), id: def.id, type: 'platform' });
  }
  for (const def of level.presses) {
    out.push({ ...pressRect(def, world.presses[def.id]), id: def.id, type: 'press' });
  }
  const lift = level.lift;
  if (lift && world.lift) {
    out.push({ x0: lift.x, x1: lift.x + lift.w, y0: world.lift.y - 0.5, y1: world.lift.y, id: 'finalLift', type: 'platform' });
  }
  return out;
}

export function overlaps(a, b) {
  return a.x0 < b.x1 - EPS && a.x1 > b.x0 + EPS && a.y0 < b.y1 - EPS && a.y1 > b.y0 + EPS;
}

export function boxBlocked(world, box, ignoreId = null) {
  const tx0 = Math.floor(box.x0 + EPS);
  const tx1 = Math.floor(box.x1 - EPS);
  const ty0 = Math.floor(box.y0 + EPS);
  const ty1 = Math.floor(box.y1 - EPS);
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (tileSolid(world, tx, ty)) return true;
    }
  }
  for (const s of dynamicSolids(world)) {
    if (s.id !== ignoreId && overlaps(box, s)) return true;
  }
  return false;
}

// Возвращает допустимое смещение по X и то, во что упёрлись.
export function sweepX(world, box, dx, ignoreId = null) {
  if (dx === 0) return { d: 0, hit: null };
  const y0 = box.y0 + EPS;
  const y1 = box.y1 - EPS;
  const ty0 = Math.floor(y0);
  const ty1 = Math.floor(y1);
  let best = Math.abs(dx);
  let hit = null;
  const dir = dx > 0 ? 1 : -1;
  const edge = dir > 0 ? box.x1 : box.x0;
  const first = Math.floor(edge - dir * EPS);
  const last = Math.floor(edge + dx);
  for (let tx = first; dir > 0 ? tx <= last : tx >= last; tx += dir) {
    const gap = dir > 0 ? tx - edge : edge - (tx + 1);
    if (gap < -0.02) continue;
    for (let ty = ty0; ty <= ty1; ty++) {
      if (tileSolid(world, tx, ty) && gap < best) {
        best = Math.max(0, gap);
        hit = { type: 'tile', tx, ty };
      }
    }
  }
  for (const s of dynamicSolids(world)) {
    if (s.id === ignoreId || s.y1 <= y0 || s.y0 >= y1) continue;
    const gap = dir > 0 ? s.x0 - edge : edge - s.x1;
    if (gap >= -0.02 && gap < best) {
      best = Math.max(0, gap);
      hit = { type: s.type, id: s.id };
    }
  }
  return { d: dir * best, hit };
}

export function sweepY(world, box, dy, ignoreId = null) {
  if (dy === 0) return { d: 0, hit: null };
  const x0 = box.x0 + EPS;
  const x1 = box.x1 - EPS;
  const tx0 = Math.floor(x0);
  const tx1 = Math.floor(x1);
  let best = Math.abs(dy);
  let hit = null;
  const dir = dy > 0 ? 1 : -1;
  const edge = dir > 0 ? box.y1 : box.y0;
  const first = Math.floor(edge - dir * EPS);
  const last = Math.floor(edge + dy);
  for (let ty = first; dir > 0 ? ty <= last : ty >= last; ty += dir) {
    const gap = dir > 0 ? ty - edge : edge - (ty + 1);
    if (gap < -0.02) continue;
    for (let tx = tx0; tx <= tx1; tx++) {
      if (tileSolid(world, tx, ty) && gap < best) {
        best = Math.max(0, gap);
        hit = { type: 'tile', tx, ty };
      }
    }
  }
  for (const s of dynamicSolids(world)) {
    if (s.id === ignoreId || s.x1 <= x0 || s.x0 >= x1) continue;
    const gap = dir > 0 ? s.y0 - edge : edge - s.y1;
    if (gap >= -0.02 && gap < best) {
      best = Math.max(0, gap);
      hit = { type: s.type, id: s.id };
    }
  }
  return { d: dir * best, hit };
}

// Опора прямо под ногами (для grounded и переноса платформой).
export function supportBelow(world, box) {
  const probe = { x0: box.x0 + 0.01, x1: box.x1 - 0.01, y0: box.y0 - 0.02, y1: box.y0 - EPS };
  for (const s of dynamicSolids(world)) {
    if (overlaps(probe, s)) return { type: s.type, id: s.id };
  }
  const ty = Math.floor(probe.y0);
  for (let tx = Math.floor(probe.x0); tx <= Math.floor(probe.x1); tx++) {
    if (tileSolid(world, tx, ty)) return { type: 'tile', tx, ty, mat: world.level.grid.material(tx, ty) };
  }
  return null;
}

// Непрозрачность для импульса и зрения машин: тонкие кристаллические швы пропускают волну.
export function opaqueAt(world, x, y, solids) {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (tileSolid(world, tx, ty) && !seamAt(world, tx, ty)) return true;
  for (const s of solids) {
    if (x > s.x0 && x < s.x1 && y > s.y0 && y < s.y1) return true;
  }
  return false;
}

export function losClear(world, ax, ay, bx, by, ignoreId = null) {
  const solids = dynamicSolids(world).filter((s) => s.id !== ignoreId);
  const dist = Math.hypot(bx - ax, by - ay);
  const steps = Math.ceil(dist / 0.1);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (opaqueAt(world, ax + (bx - ax) * t, ay + (by - ay) * t, solids)) return false;
  }
  return true;
}

// Длина луча до первой непрозрачной преграды — та же логика, что и у функционального импульса.
export function rayDistance(world, ox, oy, angle, maxDist, solids = dynamicSolids(world), step = 0.08) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  for (let d = step; d <= maxDist; d += step) {
    if (opaqueAt(world, ox + cos * d, oy + sin * d, solids)) return d;
  }
  return maxDist;
}

// Луч, который останавливает любое твёрдое тело (снаряды, лазер стража).
export function solidRayDistance(world, ox, oy, angle, maxDist, step = 0.05) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const solids = dynamicSolids(world);
  for (let d = 0; d <= maxDist; d += step) {
    const x = ox + cos * d;
    const y = oy + sin * d;
    if (tileSolid(world, Math.floor(x), Math.floor(y))) return d;
    for (const s of solids) {
      if (x > s.x0 && x < s.x1 && y > s.y0 && y < s.y1) return d;
    }
  }
  return maxDist;
}
