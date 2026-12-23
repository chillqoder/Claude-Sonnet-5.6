/* Unknot — scene.js
   Хореография. Один шнур проходит через всю страницу: прокрутка переносит его из
   области в область и по пути перевязывает; курсор и интерфейс тоже на него влияют.
   Без WebGL2 вместо него показываются плоские SVG-рисунки. */
(function () {
  'use strict';
  const UK = (window.UK = window.UK || {});
  const F = UK.formations;
  const M = F.M;
  const PI = Math.PI;
  const TAU = PI * 2;
  const sin = Math.sin, cos = Math.cos;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  const LAUNCH = ['scribble', 'phone', 'calendar', 'wave', 'rocket'];

  /* по записи на секцию, в порядке страницы */
  const CFG = [
    { shape: 'knot', loose: 1.5, view: (t) => [sin(t * 0.21) * 0.62, sin(t * 0.16) * 0.16] },
    { shape: 'question', loose: 0.8, view: (t) => [sin(t * 0.42) * 0.26, 0.02] },
    { shape: 'suite', loose: 0.5, view: (t) => [-0.26 + sin(t * 0.33) * 0.1, 0.07] },
    { shape: 'gears', loose: 0.25, view: (t) => [sin(t * 0.27) * 0.18, -0.07], beads: { n: 7, speed: 0.028, size: 1.55 } },
    { shape: 'launch', loose: 0.6, view: (t) => [sin(t * 0.36) * 0.22, 0.03] },
    { shape: 'eye', loose: 0.4, view: () => [0, 0] },
    { shape: 'process', loose: 0.35, view: () => [0, -0.04], beads: { marker: true, size: 2.1 } },
    { shape: 'ring', loose: 0.5, view: (t) => [sin(t * 0.4) * 0.2, -0.1] },
  ];
  const N = CFG.length;

  function hexToLinear(hex) {
    const h = hex.trim().replace('#', '');
    const v = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => Math.pow(c / 255, 2.2));
  }

  function createScene() {
    const root = document.documentElement;
    const sections = Array.from(document.querySelectorAll('main > section'));
    const stages = sections.map((s) => s.querySelector('[data-stage]') || s);
    const keepEls = Array.from(sections[0].querySelectorAll('[data-keep-clear]'));
    const palette = sections.map((s) => {
      const cs = getComputedStyle(s);
      const get = (n) => hexToLinear(cs.getPropertyValue(n));
      return {
        bg: get('--bg'), main: get('--cord-a'), accent: get('--cord-b'), fleck: get('--cord-c'),
        css: { main: cs.getPropertyValue('--cord-a').trim(), fleck: cs.getPropertyValue('--cord-c').trim(), accent: cs.getPropertyValue('--cord-b').trim() },
      };
    });

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = motionQuery.matches;

    const anim = {
      time: 0, gear: 0, blink: 0, gazeX: 0, gazeY: 0, gap: 1.05, gapTarget: 1.05,
      week: 0, weekTarget: 0, station: 0, stationTarget: null, boost: 1, boostTarget: 1, flow: 0, spin: 0,
    };
    const state = CFG.map((c) => ({ shape: c.shape, from: null, meta: null, t0: 0, buf: new Float32Array(M * 3), last: null }));
    const listeners = { progress: [], closed: [] };
    let lookEl = null;

    const pointer = { x: -1e4, y: -1e4, vx: 0, vy: 0, moved: 0, down: false, grab: -1, fine: window.matchMedia('(pointer: fine)').matches, nx: 0, ny: 0, sx: 0, sy: 0 };

    /* ---------- общее: что каждая секция хочет нарисовать прямо сейчас ---------- */
    function computeLocal(i) {
      const st = state[i];
      const buf = st.buf;
      let meta;
      if (CFG[i].shape === 'launch') {
        const w = clamp(anim.week, 0, LAUNCH.length - 1);
        const k = Math.min(LAUNCH.length - 2, Math.floor(w));
        const u = w - k;
        const A = F.get(LAUNCH[k]), B = F.get(LAUNCH[k + 1]);
        for (let p = 0; p < M; p++) {
          const l = ease(clamp(u * 1.5 - (0.5 * p) / (M - 1), 0, 1));
          const lift = sin(PI * l) * 0.3;
          for (let c = 0; c < 3; c++) buf[p * 3 + c] = lerp(A.pts[p * 3 + c], B.pts[p * 3 + c], l);
          buf[p * 3 + 2] += lift;
        }
        meta = { hw: lerp(A.hw, B.hw, u), hh: lerp(A.hh, B.hh, u), r: lerp(A.r, B.r, u) };
      } else {
        const f = F.get(st.shape);
        if (f.animate) f.animate(buf, anim);
        else buf.set(f.pts);
        meta = { hw: f.hw, hh: f.hh, r: f.r, fitWidth: st.shape === 'process' };
      }
      if (st.from) {
        const u = (anim.time - st.t0) / 1.25;
        if (u >= 1 || reduced) st.from = null;
        else {
          for (let p = 0; p < M; p++) {
            const l = ease(clamp(u * 1.55 - (0.55 * p) / (M - 1), 0, 1));
            const lift = sin(PI * l) * 0.34;
            for (let c = 0; c < 3; c++) buf[p * 3 + c] = lerp(st.from[p * 3 + c], buf[p * 3 + c], l);
            buf[p * 3 + 2] += lift;
          }
          const e = ease(clamp(u, 0, 1));
          meta = {
            hw: lerp(st.meta.hw, meta.hw, e), hh: lerp(st.meta.hh, meta.hh, e), r: lerp(st.meta.r, meta.r, e),
            fitWidth: meta.fitWidth,
          };
        }
      }
      st.last = meta;
      return meta;
    }

    function setShape(i, name) {
      const st = state[i];
      if (st.shape === name) return;
      const meta = computeLocal(i);
      st.from = st.buf.slice();
      st.meta = meta;
      st.shape = name;
      st.t0 = anim.time;
    }

    /* ================= плоский запасной вариант ================= */
    function createFallback() {
      root.classList.add('no-webgl');
      const NS = 'http://www.w3.org/2000/svg';
      const drawings = stages.map((stage, i) => {
        const svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('class', 'flat-cord');
        svg.setAttribute('aria-hidden', 'true');
        const paths = ['main', 'fleck'].map((k) => {
          const p = document.createElementNS(NS, 'path');
          p.setAttribute('fill', 'none');
          p.setAttribute('stroke', palette[i].css[k]);
          p.setAttribute('stroke-linecap', 'round');
          p.setAttribute('stroke-linejoin', 'round');
          svg.appendChild(p);
          return p;
        });
        stage.appendChild(svg);
        return { svg, paths };
      });
      const draw = (i) => {
        const meta = computeLocal(i);
        const { svg, paths } = drawings[i];
        svg.setAttribute('viewBox', [-meta.hw, -meta.hh, meta.hw * 2, meta.hh * 2].join(' '));
        const d = F.toSVG(state[i].buf);
        paths.forEach((p) => p.setAttribute('d', d));
        paths[0].setAttribute('stroke-width', meta.r * 2);
        paths[1].setAttribute('stroke-width', meta.r * 0.7);
        paths[1].setAttribute('stroke-dasharray', meta.r * 0.5 + ' ' + meta.r * 2.2);
      };
      reduced = true;
      sections.forEach((s, i) => draw(i));
      return {
        webgl: false,
        setKnot(name) { setShape(1, name); draw(1); },
        setWeek(w) { anim.week = anim.weekTarget = w; draw(4); },
        setCompletion(c) { anim.gap = anim.gapTarget = (1 - c) * 1.05; draw(7); },
        setStation() {}, lookAtElement() {}, setBoost() {}, celebrate() {}, poke() {},
        on(type, fn) { (listeners[type] || []).push(fn); },
      };
    }

    /* ================= основной 3D-режим ================= */
    const canvas = document.getElementById('cord');
    const front = document.getElementById('cord-front');
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    const RINGS = small ? M : M * 2 - 1;
    let renderer = null;
    try {
      if (!/[?&]nowebgl/.test(location.search)) {
        renderer = UK.createRenderer(canvas, { front, rings: RINGS, sides: small ? 12 : 18, shadowSize: small ? 768 : 1024 });
      }
    } catch (err) {
      console.warn('Unknot: WebGL unavailable, using flat drawings.', err);
      renderer = null;
    }
    if (!renderer) return createFallback();
    root.classList.add('has-webgl');

    let W = 0, H = 0, scale = 1, quality = 1;
    let tops = [];
    let lost = false, running = false, raf = 0, last = 0, first = true, lastScroll = window.scrollY;
    let intro = reduced ? 1 : 0;
    let slow = 0, frames = 0;

    const world = [new Float32Array(M * 3), new Float32Array(M * 3)];
    const target = new Float32Array(M * 3);
    const pos = new Float32Array(M * 3);
    const vel = new Float32Array(M * 3);
    const disp = new Float32Array(M * 3);
    const dvel = new Float32Array(M * 3);
    const pts = new Float32Array(M * 3);
    const wave = new Float32Array(M);
    const C = new Float32Array(RINGS * 3);
    const S = new Float32Array(RINGS);
    const AO = new Float32Array(RINGS);
    const data = new Float32Array(RINGS * 16);
    const head = new Int32Array(4096);
    const nxt = new Int32Array(RINGS);
    const beads = new Float32Array(renderer.MAX_BEADS * 7);
    const sparks = [];

    function measure() {
      const sy = window.scrollY;
      tops = sections.map((s) => s.getBoundingClientRect().top + sy);
    }
    function resize() {
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      scale = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75) * quality;
      renderer.resize(W, H, scale);
      measure();
      request();
    }

    function progress() {
      const sy = window.scrollY;
      const vh = window.innerHeight;
      let s = 0;
      for (let k = 1; k < N; k++) s += smooth((vh * 0.9 - (tops[k] - sy)) / (vh * 0.74));
      return s;
    }

    /* вписываем фигуру секции i в её область, в мировых координатах (= CSS-пиксели) */
    function place(i, out) {
      const meta = computeLocal(i);
      const buf = state[i].buf;
      const r = stages[i].getBoundingClientRect();
      let unit;
      if (meta.fitWidth) unit = Math.min(r.width / (2 * meta.hw), (r.height * 1.35) / (2 * meta.hh));
      else unit = Math.min(r.width / (2 * meta.hw), r.height / (2 * meta.hh));
      const cx = r.left + r.width / 2 - W / 2;
      const cy = clamp(H / 2 - (r.top + r.height / 2), -H * 0.82, H * 0.82);
      let [yaw, pitch] = reduced ? CFG[i].view(2.2) : CFG[i].view(anim.time);
      if (!reduced) {
        yaw += pointer.sx * 0.16;
        pitch += pointer.sy * 0.1;
        if (i === 7) yaw += anim.spin;
      }
      const cy_ = cos(yaw), sy_ = sin(yaw), cp = cos(pitch), sp = sin(pitch);
      for (let p = 0; p < M; p++) {
        const x = buf[p * 3] * unit, y = buf[p * 3 + 1] * unit, z = buf[p * 3 + 2] * unit;
        const x1 = x * cy_ + z * sy_, z1 = -x * sy_ + z * cy_;
        out[p * 3] = cx + x1;
        out[p * 3 + 1] = cy + y * cp - z1 * sp;
        out[p * 3 + 2] = y * sp + z1 * cp;
      }
      return { cx, cy, unit, radius: clamp(meta.r * unit, small ? 4.6 : 6, 24) };
    }

    function step(dt) {
      anim.time += dt;
      const t = anim.time;
      const k = 1 - Math.exp(-dt * 6);
      anim.boost += (anim.boostTarget - anim.boost) * (1 - Math.exp(-dt * 3));
      if (reduced) {
        anim.week = anim.weekTarget;
        anim.gap = anim.gapTarget;
        anim.blink = 0;
        anim.spin = 0;
      } else {
        anim.gear += dt * 0.32 * anim.boost;
        anim.flow += dt * 14 * (anim.boost - 0.85);
        anim.week += (anim.weekTarget - anim.week) * k;
        const before = anim.gap;
        anim.gap += (anim.gapTarget - anim.gap) * (1 - Math.exp(-dt * 4));
        if (before > 0.025 && anim.gap <= 0.025 && anim.gapTarget === 0) closed();
        anim.spin *= Math.exp(-dt * 2.4);
        const phase = (t + 1.7) % 4.3;
        anim.blink = phase < 0.22 ? sin((PI * phase) / 0.22) : 0;
      }
      pointer.sx += (pointer.nx - pointer.sx) * k;
      pointer.sy += (pointer.ny - pointer.sy) * k;

      /* куда смотрит глаз */
      let gx = pointer.x, gy = pointer.y;
      if (lookEl) { const r = lookEl.getBoundingClientRect(); gx = r.left + r.width / 2; gy = r.top + r.height / 2; }
      const er = stages[5].getBoundingClientRect();
      if (gx > -1e3) {
        anim.gazeX += (clamp((gx - (er.left + er.width / 2)) / (W * 0.34), -1, 1) - anim.gazeX) * k;
        anim.gazeY += (clamp(((er.top + er.height / 2) - gy) / (H * 0.4), -1, 1) - anim.gazeY) * k;
      } else {
        anim.gazeX += (sin(t * 0.7) * 0.6 - anim.gazeX) * k;
        anim.gazeY += (sin(t * 0.43) * 0.3 - anim.gazeY) * k;
      }
    }

    function closed() {
      anim.spin = TAU;
      listeners.closed.forEach((fn) => fn());
      celebrate();
    }

    function celebrate() {
      if (reduced) return;
      const r = stages[7].getBoundingClientRect();
      const x = r.left + r.width / 2 - W / 2 + r.width * 0.2;
      const y = H / 2 - (r.top + r.height / 2) + r.height * 0.3;
      const cols = ['#FFB800', '#FF4D2E', '#FF5AA5', '#CBF53B', '#FFF4E6', '#00B37A'].map(hexToLinear);
      for (let i = 0; i < 44; i++) {
        const a = Math.random() * TAU, v = 160 + Math.random() * 420;
        sparks.push({ x, y, z: 20, vx: cos(a) * v, vy: sin(a) * v + 160, vz: (Math.random() - 0.3) * 260, r: 3 + Math.random() * 7, life: 1.5 + Math.random(), c: cols[i % cols.length] });
      }
      while (sparks.length > 56) sparks.shift();
    }

    function frame(dt) {
      step(dt);
      const t = anim.time;
      const s = progress();
      const a = Math.min(N - 2, Math.max(0, Math.floor(s)));
      const e = clamp(s - a, 0, 1);
      const b = a + 1;

      if (anim.stationTarget !== null) anim.station += (anim.stationTarget - anim.station) * (reduced ? 1 : 1 - Math.exp(-dt * 7));
      else if (a >= 5) {
        const r = sections[6].getBoundingClientRect();
        const want = clamp((window.innerHeight * 0.55 - r.top) / (r.height * 0.5), 0, 1) * 3;
        anim.station += (want - anim.station) * (reduced ? 1 : 1 - Math.exp(-dt * 4));
      }

      /* ---- где должна быть каждая точка ---- */
      let A = null, B = null;
      if (e < 0.999) A = place(a, world[0]);
      if (e > 0.001) B = place(b, world[1]);
      const only = !A ? 1 : !B ? 0 : -1;
      const ee = only === 0 ? 0 : only === 1 ? 1 : e;
      A = A || B;
      B = B || A;
      const twist = reduced ? 0 : sin(PI * ee) * 0.5 * (a % 2 ? -1 : 1);
      const ct = cos(twist), st = sin(twist);
      const mx = lerp(A.cx, B.cx, ee);
      for (let p = 0; p < M; p++) {
        let w = only >= 0 ? only : ease(clamp(e * 1.75 - (0.75 * p) / (M - 1), 0, 1));
        if (reduced && only < 0) w = e < 0.5 ? 0 : 1;
        wave[p] = w;
        const i = p * 3;
        const src0 = only === 1 ? world[1] : world[0];
        const src1 = only === 0 ? world[0] : world[1];
        let x = src0[i] + (src1[i] - src0[i]) * w;
        const y = src0[i + 1] + (src1[i + 1] - src0[i + 1]) * w;
        let z = src0[i + 2] + (src1[i + 2] - src0[i + 2]) * w;
        if (twist) {
          const dx = x - mx;
          x = mx + dx * ct + z * st;
          z = -dx * st + z * ct + sin(PI * w) * 90;
        }
        target[i] = x; target[i + 1] = y; target[i + 2] = z;
      }
      const radius = lerp(A.radius, B.radius, ease(ee));

      /* ---- догоняем на пружинах (упруго, но без заметного отставания от страницы) ---- */
      const sy = window.scrollY;
      const dy = sy - lastScroll;
      lastScroll = sy;
      if (first || reduced) {
        pos.set(target); vel.fill(0); disp.fill(0); dvel.fill(0);
        first = false;
      } else {
        const sub = dt > 0.02 ? 2 : 1, h = dt / sub;
        for (let p = 0; p < M; p++) {
          const i = p * 3;
          pos[i + 1] += dy * 0.9;
          const kk = 230 - (120 * p) / M, cc = 1.45 * Math.sqrt(kk);
          for (let n = 0; n < sub; n++)
            for (let c = 0; c < 3; c++) {
              vel[i + c] += ((target[i + c] - pos[i + c]) * kk - vel[i + c] * cc) * h;
              pos[i + c] += vel[i + c] * h;
            }
        }
        physics(dt);
      }

      /* ---- итоговые контрольные точки с лёгким «дыханием» ---- */
      const loose = lerp(CFG[a].loose, CFG[b].loose, ee) * (reduced ? 0 : 1.5);
      for (let p = 0; p < M; p++) {
        const i = p * 3;
        pts[i] = pos[i] + disp[i] + sin(t * 1.1 + p * 0.043) * loose;
        pts[i + 1] = pos[i + 1] + disp[i + 1] + sin(t * 1.5 + p * 0.031) * loose;
        pts[i + 2] = pos[i + 2] + disp[i + 2] + cos(t * 1.3 + p * 0.05) * loose * 2;
      }

      if (!reduced) intro = Math.min(1, intro + dt / 1.7);
      const bound = buildCord(radius);

      /* ---- цвет и бусины ---- */
      const mix3 = (key) => palette[a][key].map((v, i) => lerp(v, palette[b][key][i], ee));
      const bg = mix3('bg');
      const beadN = buildBeads(a, b, ee, radius, dt);

      let frontCut = null, keepRects = null;
      if (a === 0 && ee < 0.5 && W > 900 && !reduced && intro >= 1) {
        frontCut = lerp(A.unit, B.unit, ee) * 0.24;
        keepRects = keepEls.map((el) => el.getBoundingClientRect());
      }
      canvas.dataset.section = String(Math.round(s));

      renderer.setPath(data);
      const A_ = palette[a], B_ = palette[b];
      renderer.render({
        bg, main: A_.main, accent: A_.accent, fleck: A_.fleck, main2: B_.main, accent2: B_.accent, fleck2: B_.fleck,
        radius, flow: anim.flow * 6, beads, beadN, bound, frontCut, keepRects,
        tint: bg.map((v) => v * 0.2), shadowAlpha: 0.24,
      });
      listeners.progress.forEach((fn) => fn(s));
    }

    function physics(dt) {
      const speed = Math.hypot(pointer.vx, pointer.vy);
      const pushing = pointer.moved > 0 && speed > 0.4 && pointer.grab < 0;
      const camZ = renderer.camZ;
      const h = Math.min(dt, 1 / 40) / 2;
      for (let n = 0; n < 2; n++) {
        for (let p = 0; p < M; p++) {
          const i = p * 3, l = p > 0 ? i - 3 : i, r = p < M - 1 ? i + 3 : i;
          for (let c = 0; c < 3; c++) {
            const acc = -48 * disp[i + c] + 520 * (disp[l + c] + disp[r + c] - 2 * disp[i + c]) - 5.5 * dvel[i + c];
            dvel[i + c] += acc * h;
          }
        }
        for (let i = 0; i < M * 3; i++) disp[i] += dvel[i] * h;
      }
      if (pushing) {
        const R = 62;
        for (let p = 0; p < M; p++) {
          const i = p * 3;
          const f = camZ / (camZ - (pos[i + 2] + disp[i + 2]));
          const sx = W / 2 + (pos[i] + disp[i]) * f, sy = H / 2 - (pos[i + 1] + disp[i + 1]) * f;
          const dx = sx - pointer.x, dy = sy - pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < R) {
            const g = 1 - d / R;
            dvel[i] += (pointer.vx * 9 + (dx / (d || 1)) * 46) * g;
            dvel[i + 1] -= (pointer.vy * 9 + (dy / (d || 1)) * 46) * g;
            dvel[i + 2] += 60 * g;
          }
        }
      }
      if (pointer.grab >= 0) {
        const g0 = pointer.grab;
        const gi = g0 * 3;
        const f = camZ / (camZ - pos[gi + 2]);
        const tx = (pointer.x - W / 2) / f - pos[gi], ty = (H / 2 - pointer.y) / f - pos[gi + 1];
        for (let p = Math.max(0, g0 - 70); p < Math.min(M, g0 + 70); p++) {
          const i = p * 3, w = Math.exp(-Math.pow((p - g0) / 26, 2));
          const q = Math.min(1, dt * 22 * w);
          disp[i] += (tx * w - disp[i]) * q;
          disp[i + 1] += (ty * w - disp[i + 1]) * q;
          dvel[i] *= 1 - w * 0.6; dvel[i + 1] *= 1 - w * 0.6;
        }
      }
      for (let p = 0; p < M * 3; p++) disp[p] = clamp(disp[p], -260, 260);
      pointer.moved = Math.max(0, pointer.moved - dt);
      pointer.vx *= 0.7; pointer.vy *= 0.7;
    }

    function nearest(x, y, max) {
      const camZ = renderer.camZ;
      let best = -1, bd = max;
      for (let p = 0; p < M; p++) {
        const i = p * 3;
        const f = camZ / (camZ - pts[i + 2]);
        const d = Math.hypot(W / 2 + pts[i] * f - x, H / 2 - pts[i + 1] * f - y);
        if (d < bd) { bd = d; best = p; }
      }
      return best;
    }

    /* контрольные точки -> кольца с базисами, длина оплётки, сужение, латунные наконечники и контактная тень */
    function buildCord(radius) {
      if (RINGS === M) C.set(pts);
      else {
        for (let p = 0; p < M; p++) {
          const o = p * 6, i = p * 3;
          C[o] = pts[i]; C[o + 1] = pts[i + 1]; C[o + 2] = pts[i + 2];
          if (p < M - 1) {
            const i0 = p > 0 ? i - 3 : i, i2 = i + 3, i3 = p < M - 2 ? i + 6 : i + 3;
            for (let c = 0; c < 3; c++) C[o + 3 + c] = (-pts[i0 + c] + 9 * pts[i + c] + 9 * pts[i2 + c] - pts[i3 + c]) / 16;
          }
        }
      }
      S[0] = 0;
      for (let i = 1; i < RINGS; i++) {
        const o = i * 3;
        S[i] = S[i - 1] + Math.hypot(C[o] - C[o - 3], C[o + 1] - C[o - 2], C[o + 2] - C[o - 1]);
      }
      const total = S[RINGS - 1];
      contactShadow(radius);

      const shown = total * ease(intro);
      const agl = Math.max(radius * 3.1, 17);
      let nx = 0, ny = 0, nz = 0;
      let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
      for (let i = 0; i < RINGS; i++) {
        const o = i * 3;
        const p = i > 0 ? o - 3 : o, q = i < RINGS - 1 ? o + 3 : o;
        let tx = C[q] - C[p], ty = C[q + 1] - C[p + 1], tz = C[q + 2] - C[p + 2];
        let l = Math.hypot(tx, ty, tz) || 1;
        tx /= l; ty /= l; tz /= l;
        if (i === 0) { nx = 0; ny = 0; nz = 1; if (Math.abs(tz) > 0.9) { ny = 1; nz = 0; } }
        const d = nx * tx + ny * ty + nz * tz;
        nx -= tx * d; ny -= ty * d; nz -= tz * d;
        l = Math.hypot(nx, ny, nz);
        if (l < 1e-4) { nx = -ty; ny = tx; nz = 0; l = Math.hypot(nx, ny) || 1; }
        nx /= l; ny /= l; nz /= l;

        const s = S[i];
        const toEnd = Math.min(s, shown - s);
        let r = radius, metal = 0;
        if (toEnd < 0) r = 0;
        else if (toEnd < agl) {
          metal = 1;
          r = radius * 1.1;
          if (toEnd > agl - radius * 0.55) r = radius * 1.27;
          const tip = radius * 1.25;
          if (toEnd < tip) { const u = 1 - toEnd / tip; r *= Math.sqrt(Math.max(0, 1 - u * u * 0.98)); }
        }
        const w = i * 4;
        data[w] = C[o]; data[w + 1] = C[o + 1]; data[w + 2] = C[o + 2]; data[w + 3] = AO[i];
        const w1 = (RINGS + i) * 4;
        data[w1] = nx; data[w1 + 1] = ny; data[w1 + 2] = nz; data[w1 + 3] = s;
        const w2 = (RINGS * 2 + i) * 4;
        data[w2] = ty * nz - tz * ny; data[w2 + 1] = tz * nx - tx * nz; data[w2 + 2] = tx * ny - ty * nx; data[w2 + 3] = r;
        data[(RINGS * 3 + i) * 4] = metal;
        data[(RINGS * 3 + i) * 4 + 1] = wave[RINGS === M ? i : i >> 1];

        if (C[o] < x0) x0 = C[o]; if (C[o] > x1) x1 = C[o];
        if (C[o + 1] < y0) y0 = C[o + 1]; if (C[o + 1] > y1) y1 = C[o + 1];
        if (C[o + 2] < z0) z0 = C[o + 2]; if (C[o + 2] > z1) z1 = C[o + 2];
      }
      return {
        x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2,
        r: Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + radius * 2, zMin: z0 - radius,
      };
    }

    /* затемняем шнур там, где рядом другие участки (пространственный хеш, каждое 2-е кольцо) */
    function contactShadow(radius) {
      const reach = radius * 2.9, inv = 1 / reach, skip = radius * 4.2;
      head.fill(-1);
      const key = (x, y, z) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 4095;
      for (let i = 0; i < RINGS; i += 2) {
        const o = i * 3;
        const k = key(Math.floor(C[o] * inv), Math.floor(C[o + 1] * inv), Math.floor(C[o + 2] * inv));
        nxt[i] = head[k]; head[k] = i;
      }
      for (let i = 0; i < RINGS; i += 2) {
        const o = i * 3, x = C[o], y = C[o + 1], z = C[o + 2];
        const gx = Math.floor(x * inv), gy = Math.floor(y * inv), gz = Math.floor(z * inv);
        let occ = 0;
        for (let a = -1; a <= 1; a++)
          for (let b = -1; b <= 1; b++)
            for (let c = -1; c <= 1; c++)
              for (let j = head[key(gx + a, gy + b, gz + c)]; j >= 0; j = nxt[j]) {
                if (Math.abs(S[i] - S[j]) < skip) continue;
                const oj = j * 3;
                const dx = C[oj] - x, dy = C[oj + 1] - y, dz = C[oj + 2] - z;
                const d2 = dx * dx + dy * dy + dz * dz;
                if (d2 < reach * reach) {
                  const q = 1 - Math.sqrt(d2) * inv;
                  occ += q * (dz > 0 ? 1.4 : 0.6);
                }
              }
        AO[i] = Math.max(0.4, 1 / (1 + occ * 0.3));
      }
      for (let i = 1; i < RINGS; i += 2) AO[i] = i < RINGS - 1 ? (AO[i - 1] + AO[i + 1]) / 2 : AO[i - 1];
    }

    function buildBeads(a, b, e, radius, dt) {
      let n = 0;
      const put = (x, y, z, r, c) => {
        if (n >= renderer.MAX_BEADS || r < 0.4) return;
        beads.set([x, y, z, r, c[0], c[1], c[2]], n * 7);
        n++;
      };
      const at = (u) => {
        const f = clamp(u, 0, 1) * (RINGS - 1);
        const i = Math.min(RINGS - 2, Math.floor(f)), q = f - i, o = i * 3;
        return [lerp(C[o], C[o + 3], q), lerp(C[o + 1], C[o + 4], q), lerp(C[o + 2], C[o + 5], q)];
      };
      const white = [0.92, 0.86, 0.76];
      [[a, 1 - smooth(e * 2.2)], [b, smooth((e - 0.55) * 2.2)]].forEach(([i, w]) => {
        const spec = CFG[i].beads;
        if (!spec || w <= 0.01 || intro < 1) return;
        if (spec.marker) {
          const st = F.get('process').stations;
          const q = clamp(anim.station, 0, 3), k = Math.min(2, Math.floor(q));
          const p = at(lerp(st[k], st[k + 1], smooth(q - k)));
          put(p[0], p[1], p[2], radius * spec.size * w, hexToLinear('#FF4D2E'));
        } else {
          for (let j = 0; j < spec.n; j++) {
            const u = 0.03 + (((reduced ? 0 : anim.gear * spec.speed * 3.1) + j / spec.n) % 1) * 0.94;
            const p = at(u);
            put(p[0], p[1], p[2], radius * spec.size * w, white);
          }
        }
      });
      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.life -= dt;
        if (p.life <= 0) { sparks.splice(i, 1); continue; }
        p.vy -= 620 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        put(p.x, p.y, p.z, p.r * Math.min(1, p.life * 2), p.c);
      }
      return n;
    }

    /* ---------- цикл отрисовки ---------- */
    function tick(now) {
      raf = 0;
      const dt = clamp((now - last) / 1000, 0.001, 1 / 20);
      const gap = now - last;
      last = now;
      if (lost || document.hidden) { running = false; return; }
      frame(reduced ? 0.016 : dt);
      if (!reduced) {
        frames++;
        if (gap > 27) slow++;
        if (frames >= 120) {
          if (slow > 70 && quality > 0.62) { quality *= 0.82; resize(); }
          frames = 0; slow = 0;
        }
        raf = requestAnimationFrame(tick);
      } else running = false;
    }
    function request() {
      if (lost || running && raf) return;
      running = true;
      last = performance.now() - 16;
      raf = requestAnimationFrame(tick);
    }

    /* ---------- события ---------- */
    const interactive = 'a,button,input,textarea,select,label,summary,[role="button"],[role="slider"]';
    window.addEventListener('pointermove', (ev) => {
      const nx = ev.clientX, ny = ev.clientY;
      if (pointer.x > -1e3) { pointer.vx = clamp(nx - pointer.x, -40, 40); pointer.vy = clamp(ny - pointer.y, -40, 40); }
      pointer.x = nx; pointer.y = ny;
      pointer.moved = 0.08;
      pointer.nx = (nx / W - 0.5) * 2;
      pointer.ny = (ny / H - 0.5) * 2;
      if (pointer.fine && !reduced && pointer.grab < 0) {
        const over = !ev.target.closest(interactive) && nearest(nx, ny, 34) >= 0;
        root.classList.toggle('over-cord', over);
      }
    }, { passive: true });
    window.addEventListener('pointerdown', (ev) => {
      if (reduced || ev.button !== 0 || ev.target.closest(interactive)) return;
      pointer.x = ev.clientX; pointer.y = ev.clientY;
      if (ev.pointerType === 'mouse' || ev.pointerType === 'pen') {
        const p = nearest(ev.clientX, ev.clientY, 34);
        if (p >= 0) {
          pointer.grab = p;
          root.classList.add('grabbing');
          ev.preventDefault();
        }
      } else {
        pluck(ev.clientX, ev.clientY);
      }
    });
    const release = () => { pointer.grab = -1; root.classList.remove('grabbing'); };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
    document.addEventListener('pointerleave', () => { pointer.x = pointer.y = -1e4; pointer.nx = pointer.ny = 0; });

    function pluck(x, y) {
      const p = nearest(x, y, 60);
      if (p < 0) return;
      for (let q = Math.max(0, p - 30); q < Math.min(M, p + 30); q++) {
        const w = Math.exp(-Math.pow((q - p) / 12, 2));
        dvel[q * 3 + 2] += 900 * w;
        dvel[q * 3 + 1] += 420 * w;
      }
    }

    window.addEventListener('scroll', () => request(), { passive: true });
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) request(); });
    motionQuery.addEventListener('change', (ev) => { reduced = ev.matches; intro = 1; first = true; request(); });
    canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); lost = true; cancelAnimationFrame(raf); running = false; });
    canvas.addEventListener('webglcontextrestored', () => { renderer.restore(); lost = false; first = true; request(); });
    if (window.ResizeObserver) new ResizeObserver(() => { measure(); request(); }).observe(document.querySelector('main'));
    window.addEventListener('load', () => { measure(); request(); });
    if (document.fonts) document.fonts.ready.then(() => { measure(); request(); });

    resize();

    return {
      webgl: true,
      setKnot(name) { setShape(1, name); request(); },
      setWeek(w) { anim.weekTarget = w; request(); },
      setCompletion(c) { anim.gapTarget = c >= 1 ? 0 : 0.1 + (1 - c) * 0.95; request(); },
      setStation(i) { anim.stationTarget = i; request(); },
      lookAtElement(el) { lookEl = el; request(); },
      setBoost(v) { anim.boostTarget = v; request(); },
      celebrate() { celebrate(); request(); },
      poke() { for (let p = 0; p < M; p++) dvel[p * 3 + 2] += sin(p * 0.09) * 420; request(); },
      on(type, fn) { (listeners[type] || []).push(fn); },
    };
  }

  UK.createScene = createScene;
})();
