// Процедурные пиксельные текстуры 16×16 с фильтрацией nearest; один тексельный масштаб на весь мир.
import * as THREE from '../../vendor/three/three.module.js';

export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SIZE = 16;

function canvasTexture(paint, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  const rnd = seeded(seed);
  const px = (x, y, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 1, 1);
  };
  const fill = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  paint({ px, fill, rnd });
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const shade = (hex, k) => {
  const r = Math.min(255, Math.max(0, Math.round(((hex >> 16) & 255) * k)));
  const g = Math.min(255, Math.max(0, Math.round(((hex >> 8) & 255) * k)));
  const b = Math.min(255, Math.max(0, Math.round((hex & 255) * k)));
  return `rgb(${r},${g},${b})`;
};

function noisy({ px, rnd }, base, spread = 0.12) {
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) px(x, y, shade(base, 1 + (rnd() - 0.5) * spread));
  }
}

function rock(base, crack = 0.72) {
  return (g) => {
    noisy(g, base, 0.14);
    for (let i = 0; i < 5; i++) {
      const x = Math.floor(g.rnd() * 13);
      const y = Math.floor(g.rnd() * 13);
      g.fill(x, y, 2 + Math.floor(g.rnd() * 3), 1, shade(base, crack));
      g.fill(x, y + 1, 1, 1, shade(base, crack));
      g.fill(x + 1, y - 1, 2, 1, shade(base, 1.14));
    }
  };
}

function brick(base) {
  return (g) => {
    noisy(g, base, 0.1);
    for (let row = 0; row < 2; row++) {
      const y = row * 8;
      g.fill(0, y + 7, 16, 1, shade(base, 0.62));
      g.fill(0, y, 16, 1, shade(base, 1.16));
      g.fill(row ? 4 : 11, y, 1, 7, shade(base, 0.66));
    }
  };
}

function metal(base, rivet = 1.45, rust = 0) {
  return (g) => {
    noisy(g, base, 0.07);
    g.fill(0, 0, 16, 1, shade(base, 1.22));
    g.fill(0, 15, 16, 1, shade(base, 0.62));
    g.fill(0, 0, 1, 16, shade(base, 1.12));
    g.fill(15, 0, 1, 16, shade(base, 0.7));
    for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) {
      g.px(x, y, shade(base, rivet));
      g.px(x, y + 1, shade(base, 0.6));
    }
    for (let i = 0; i < rust; i++) {
      const x = Math.floor(g.rnd() * 15);
      const y = Math.floor(g.rnd() * 15);
      g.fill(x, y, 1 + Math.floor(g.rnd() * 2), 1, shade(0x8a4a2a, 0.8 + g.rnd() * 0.5));
    }
  };
}

function crystalRock(base) {
  return (g) => {
    rock(base)(g);
    let x = Math.floor(g.rnd() * 6) + 3;
    for (let y = 2; y < 15; y += 1) {
      if (g.rnd() < 0.45) x += g.rnd() < 0.5 ? -1 : 1;
      x = Math.max(1, Math.min(14, x));
      g.px(x, y, y % 5 === 0 ? '#9fe8ea' : '#4d8f97');
    }
  };
}

function slab(base) {
  return (g) => {
    noisy(g, base, 0.08);
    g.fill(0, 7, 16, 1, shade(base, 0.7));
    g.fill(8, 0, 1, 7, shade(base, 0.75));
    g.fill(3, 8, 1, 8, shade(base, 0.75));
  };
}

function amberSeam(g) {
  noisy(g, 0x7a4f22, 0.25);
  const facets = [[1, 1, 6, 5], [8, 2, 7, 6], [2, 8, 5, 7], [9, 9, 6, 6]];
  for (const [x, y, w, h] of facets) {
    g.fill(x, y, w, h, shade(0xb8772c, 0.9 + g.rnd() * 0.3));
    g.fill(x, y, w, 1, '#ffd58a');
    g.fill(x, y, 1, h, '#f0a74a');
  }
  let x = 7;
  for (let y = 0; y < 16; y++) {
    if (g.rnd() < 0.5) x += g.rnd() < 0.5 ? -1 : 1;
    x = Math.max(4, Math.min(11, x));
    g.px(x, y, '#fff1c4');
    g.px(x + 1, y, '#3d2410');
  }
}

function hiddenSeam(base) {
  return (g) => {
    rock(base)(g);
    let x = 8;
    for (let y = 0; y < 16; y++) {
      if (g.rnd() < 0.55) x += g.rnd() < 0.5 ? -1 : 1;
      x = Math.max(3, Math.min(12, x));
      g.px(x, y, '#8a6b40');
      g.px(x + 1, y, shade(base, 0.55));
      if (y === 6) g.fill(x - 3, y, 3, 1, '#75603f');
      if (y === 11) g.fill(x + 1, y, 3, 1, '#75603f');
    }
  };
}

export function createTextures() {
  const cache = {
    rock: canvasTexture(rock(0x44525f), 11),
    brick: canvasTexture(brick(0x56606b), 23),
    metal: canvasTexture(metal(0x55636d), 37),
    rust: canvasTexture(metal(0x5a5048, 1.5, 22), 41),
    crystal: canvasTexture(crystalRock(0x3b4f5e), 53),
    slab: canvasTexture(slab(0x596572), 61),
    amber: canvasTexture(amberSeam, 71),
    hidden: canvasTexture(hiddenSeam(0x44525f), 83),
    backRock: canvasTexture(rock(0x222d39, 0.75), 97),
    backBrick: canvasTexture(brick(0x2a323c), 101),
    backMetal: canvasTexture(metal(0x28313a, 1.4, 6), 103),
    dispose() {
      for (const v of Object.values(this)) if (v?.isTexture) v.dispose();
    },
  };
  return cache;
}

// Табличка с английским текстом (до двух строк), читаемая на тёмном фоне.
export function signTexture(text) {
  const lines = text.split('\n');
  const canvas = document.createElement('canvas');
  const scale = 2;
  const ctx = canvas.getContext('2d');
  const font = `${16 * scale}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.font = font;
  const width = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))) + 20 * scale;
  const height = (lines.length * 20 + 12) * scale;
  canvas.width = width;
  canvas.height = height;
  ctx.fillStyle = 'rgba(12, 18, 24, 0.82)';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(255, 179, 71, 0.85)';
  ctx.fillRect(0, 0, width, 2 * scale);
  ctx.fillRect(0, height - 2 * scale, width, 2 * scale);
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#efe8da';
  lines.forEach((l, i) => ctx.fillText(l, width / 2, (16 + i * 20) * scale));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return { tex, aspect: width / height, heightUnits: height / (30 * scale) };
}

// Мягкое круглое свечение для ламп и кристаллов.
export function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Вертикальный градиент (свет из устья шахты, небо рассвета).
export function gradientTexture(stops) {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Плавный шум по решётке: крупные пятна для проёмов и ржавчины.
export function valueNoise(seed) {
  const hash = (x, y) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + seed * 1442695041;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = smooth(x - xi);
    const yf = smooth(y - yi);
    const a = hash(xi, yi) + (hash(xi + 1, yi) - hash(xi, yi)) * xf;
    const b = hash(xi, yi + 1) + (hash(xi + 1, yi + 1) - hash(xi, yi + 1)) * xf;
    return a + (b - a) * yf;
  };
}
