/* Unknot — formations.js
   Все фигуры, в которые складывается шнур. Каждая — одна непрерывная линия из M точек
   в «единицах фигуры» (примерно -1.5..1.5): ось y вверх, ось z к зрителю. */
(function () {
  'use strict';
  const UK = (window.UK = window.UK || {});
  const M = 512;
  const PI = Math.PI;
  const TAU = PI * 2;
  const sin = Math.sin;
  const cos = Math.cos;

  /* ---------- маленькое перо, чтобы рисовать одной линией ---------- */
  function Path() { this.pts = []; this.grp = []; this.g = 0; }
  const P = Path.prototype;
  P.group = function (g) { this.g = g; return this; };
  P.at = function (x, y, z) { this.pts.push([x, y, z || 0]); this.grp.push(this.g); return this; };
  P.end = function () { return this.pts[this.pts.length - 1]; };
  P.to = function (x, y, z) {
    const a = this.end();
    const ax = a[0], ay = a[1], az = a[2];
    const bz = z === undefined ? az : z;
    const n = Math.max(2, Math.ceil(Math.hypot(x - ax, y - ay, bz - az) / 0.02));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      this.at(ax + (x - ax) * t, ay + (y - ay) * t, az + (bz - az) * t);
    }
    return this;
  };
  P.curve = function (x1, y1, x2, y2, x, y, z) {
    const a = this.end();
    const ax = a[0], ay = a[1], az = a[2];
    const bz = z === undefined ? az : z;
    for (let i = 1; i <= 48; i++) {
      const t = i / 48, u = 1 - t;
      const b0 = u * u * u, b1 = 3 * u * u * t, b2 = 3 * u * t * t, b3 = t * t * t;
      this.at(b0 * ax + b1 * x1 + b2 * x2 + b3 * x, b0 * ay + b1 * y1 + b2 * y2 + b3 * y, az + (bz - az) * t);
    }
    return this;
  };
  P.arc = function (cx, cy, rx, ry, from, to, z) {
    const a = this.end();
    const az = a ? a[2] : z || 0;
    const bz = z === undefined ? az : z;
    const n = Math.max(10, Math.ceil((Math.abs(to - from) * Math.max(rx, ry)) / 0.02));
    for (let i = 0; i <= n; i++) {
      const t = i / n, ang = from + (to - from) * t;
      this.at(cx + cos(ang) * rx, cy + sin(ang) * ry, az + (bz - az) * t);
    }
    return this;
  };
  /* сглаженный Catmull-Rom по списку точек [x, y, z], начиная с текущего конца */
  P.through = function (list) {
    const all = [this.end() || list[0]].concat(list);
    for (let i = 0; i < all.length - 1; i++) {
      const p0 = all[Math.max(0, i - 1)], p1 = all[i], p2 = all[i + 1], p3 = all[Math.min(all.length - 1, i + 2)];
      for (let s = 1; s <= 24; s++) {
        const t = s / 24, t2 = t * t, t3 = t2 * t;
        const c = [0, 1, 2].map((k) => {
          const a = p0[k] || 0, b = p1[k] || 0, d = p2[k] || 0, e = p3[k] || 0;
          return 0.5 * (2 * b + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (-a + 3 * b - 3 * d + e) * t3);
        });
        this.at(c[0], c[1], c[2]);
      }
    }
    return this;
  };

  /* ---------- равномерная переразбивка по длине ---------- */
  function smoothPass(a, w) {
    let px = a[0], py = a[1], pz = a[2];
    for (let i = 1; i < M - 1; i++) {
      const o = i * 3;
      const x = a[o], y = a[o + 1], z = a[o + 2];
      a[o] = x + ((px + a[o + 3]) * 0.5 - x) * w;
      a[o + 1] = y + ((py + a[o + 4]) * 0.5 - y) * w;
      a[o + 2] = z + ((pz + a[o + 5]) * 0.5 - z) * w;
      px = x; py = y; pz = z;
    }
  }

  function resample(path, smooth) {
    const p = path.pts, n = p.length;
    const cum = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      cum[i] = cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]);
    }
    const total = cum[n - 1];
    const pts = new Float32Array(M * 3);
    const grp = new Uint8Array(M);
    let j = 1;
    for (let k = 0; k < M; k++) {
      const s = (total * k) / (M - 1);
      while (j < n - 1 && cum[j] < s) j++;
      const seg = cum[j] - cum[j - 1] || 1;
      const t = Math.min(1, Math.max(0, (s - cum[j - 1]) / seg));
      for (let c = 0; c < 3; c++) pts[k * 3 + c] = p[j - 1][c] + (p[j][c] - p[j - 1][c]) * t;
      grp[k] = path.grp[j];
    }
    for (let i = 0; i < (smooth || 0); i++) smoothPass(pts, 0.5);
    return { pts, grp };
  }

  /* центрируем по габаритам и запоминаем половинные размеры */
  function finish(f, r) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let k = 0; k < M; k++) {
      const x = f.pts[k * 3], y = f.pts[k * 3 + 1];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const ox = (x0 + x1) / 2, oy = (y0 + y1) / 2;
    for (let k = 0; k < M; k++) { f.pts[k * 3] -= ox; f.pts[k * 3 + 1] -= oy; }
    f.ox = ox; f.oy = oy;
    f.r = r;
    f.hw = (x1 - x0) / 2 + r * 1.3;
    f.hh = (y1 - y0) / 2 + r * 1.3;
    return f;
  }
  const shape = (path, r, smooth) => finish(resample(path, smooth), r);

  function spin(f, ang) {
    const c = cos(ang), s = sin(ang);
    for (const p of f.pts) {
      const x = p[0], y = p[1];
      p[0] = x * c - y * s;
      p[1] = x * s + y * c;
    }
    return f;
  }

  /* раздвигаем несоседние участки, чтобы узел не проходил сам сквозь себя */
  function relax(a, minD, iterations) {
    let len = 0;
    for (let i = 1; i < M; i++) len += Math.hypot(a[i * 3] - a[i * 3 - 3], a[i * 3 + 1] - a[i * 3 - 2], a[i * 3 + 2] - a[i * 3 - 1]);
    const win = Math.ceil((minD * 1.7) / (len / (M - 1)));
    const min2 = minD * minD;
    for (let it = 0; it < iterations; it++) {
      for (let i = 0; i < M; i++) {
        for (let j = i + win; j < M; j++) {
          const dx = a[j * 3] - a[i * 3], dy = a[j * 3 + 1] - a[i * 3 + 1], dz = a[j * 3 + 2] - a[i * 3 + 2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < min2 && d2 > 1e-9) {
            const d = Math.sqrt(d2), push = ((minD - d) / d) * 0.24;
            a[i * 3] -= dx * push; a[i * 3 + 1] -= dy * push; a[i * 3 + 2] -= dz * push;
            a[j * 3] += dx * push; a[j * 3 + 1] += dy * push; a[j * 3 + 2] += dz * push;
          }
        }
      }
      smoothPass(a, 0.22);
    }
  }

  /* ---------- фигуры ---------- */
  const shapes = {};

  shapes.knot = function () {
    const core = (t) => [
      0.72 * sin(TAU * 3 * t) + 0.34 * sin(TAU * 8 * t + 0.7),
      0.66 * sin(TAU * 4 * t + 1.3) + 0.28 * cos(TAU * 7 * t + 2.0),
      0.5 * sin(TAU * 5 * t + 0.6) + 0.16 * cos(TAU * 9 * t + 1.0),
    ];
    const s = core(0);
    const p = new Path();
    p.at(-1.42, -0.98, 0.2).curve(-1.22, -1.22, -0.5, -0.2, s[0], s[1], s[2]);
    for (let i = 1; i <= 900; i++) { const c = core((i / 900) * 0.958); p.at(c[0], c[1], c[2]); }
    const e = p.end();
    p.curve(e[0] + 0.35, e[1] - 0.2, 0.9, -1.2, 1.46, -0.92, 0.15);
    const f = resample(p, 1);
    relax(f.pts, 0.158, 46);
    return finish(f, 0.068);
  };

  shapes.question = function () {
    const p = new Path();
    p.at(-0.56, 0.36, 0.1)
      .curve(-0.68, 0.98, -0.2, 1.08, 0.06, 1.05, 0.22)
      .curve(0.5, 1.02, 0.68, 0.76, 0.63, 0.5, 0.05)
      .curve(0.57, 0.18, 0.12, 0.18, 0.03, -0.1, -0.14)
      .curve(-0.02, -0.22, 0, -0.3, 0, -0.42, 0)
      .curve(0, -0.54, -0.14, -0.6, -0.14, -0.77, 0.1)
      .arc(0, -0.77, 0.14, 0.14, PI, PI + TAU * 1.7, -0.1);
    return shape(p, 0.078, 1);
  };

  shapes.infinity = function () {
    const p = new Path();
    for (let i = 0; i <= 700; i++) {
      const u = 0.16 + (i / 700) * (TAU * 2 - 0.32);
      const k = 1 + 0.13 * sin(u / 2);
      p.at(1.2 * sin(u) * k, 0.6 * sin(2 * u) * k, 0.26 * cos(u) + 0.16 * sin(u / 2));
    }
    return shape(p, 0.072, 0);
  };

  function drawWindow(p, ox, oy, s, z, rich) {
    const X = (v) => ox + v * s;
    const Y = (v) => oy + v * s;
    const W = 1.18, H = 0.86, R = 0.17;
    const wavy = (x0, x1, y, amp, waves) => {
      /* рисуется в направлении x0 -> x1: строки можно чередовать, и они не пересекаются */
      for (let i = 0; i <= 80; i++) {
        const t = i / 80;
        p.at(X(x0 + (x1 - x0) * t), Y(y + amp * sin(t * waves * TAU)), z + 0.2);
      }
    };
    const line = (x, y, dz) => p.to(X(x), Y(y), z + (dz || 0));
    const arc = (x, y, r, a, b, dz) => p.arc(X(x), Y(y), r * s, r * s, a, b, z + (dz || 0));

    line(W, 0.52);
    line(W, H - R); arc(W - R, H - R, R, 0, PI / 2);
    line(-W + R, H); arc(-W + R, H - R, R, PI / 2, PI);
    line(-W, -H + R); arc(-W + R, -H + R, R, PI, PI * 1.5);
    line(W - R, -H); arc(W - R, -H + R, R, PI * 1.5, TAU);
    line(W, 0.52);
    line(0.84, 0.69, 0.05); line(-0.36, 0.69, 0.05);
    arc(-0.55, 0.69, 0.055, 0, TAU, 0.08);
    arc(-0.73, 0.69, 0.055, 0, TAU, 0.08);
    arc(-0.91, 0.69, 0.055, 0, TAU, 0.08);
    line(-0.96, 0.27, 0.2);
    wavy(-0.96, -0.06, 0.25, 0.06, 3.5);
    line(-0.24, 0.03, 0.2);
    wavy(-0.24, -0.94, 0.02, 0.028, 5);
    line(-0.9, -0.24, 0.24);
    line(-0.54, -0.24, 0.24); p.arc(X(-0.54), Y(-0.36), 0.12 * s, 0.12 * s, PI / 2, -PI / 2);
    line(-0.86, -0.48, 0.24); p.arc(X(-0.86), Y(-0.36), 0.12 * s, 0.12 * s, -PI / 2, -PI * 1.5);
    line(-0.54, -0.24, 0.24);
    if (rich) {
      line(0.12, -0.62, 0.14); line(0.12, 0.3, 0.14); line(0.94, 0.3, 0.14); line(0.94, -0.62, 0.14); line(0.12, -0.62, 0.14);
      line(0.4, -0.2, 0.2); line(0.56, -0.42, 0.2); line(0.7, -0.14, 0.2); line(0.94, -0.46, 0.2);
      line(0.76, 0.1, 0.22); arc(0.66, 0.1, 0.1, 0, TAU, 0.22);
    }
  }

  function drawPhone(p, ox, oy, s, z) {
    const X = (v) => ox + v * s;
    const Y = (v) => oy + v * s;
    const w = 0.56, h = 1.08, r = 0.18;
    const line = (x, y, dz) => p.to(X(x), Y(y), z + (dz || 0));
    const arc = (x, y, rr, a, b) => p.arc(X(x), Y(y), rr * s, rr * s, a, b);
    line(-0.14, 0.92); line(0.14, 0.92); line(0.22, h);
    line(w - r, h); arc(w - r, h - r, r, PI / 2, 0);
    line(w, -h + r); arc(w - r, -h + r, r, 0, -PI / 2);
    line(-w + r, -h); arc(-w + r, -h + r, r, -PI / 2, -PI);
    line(-w, h - r); arc(-w + r, h - r, r, PI, PI / 2);
    line(-0.2, h);
    line(-0.38, 0.68, 0.12); line(0.38, 0.68, 0.12); line(0.38, 0.44, 0.12); line(-0.38, 0.44, 0.12); line(-0.38, 0.68, 0.12);
    line(-0.38, 0.22, 0.12); line(0.38, 0.22, 0.12); line(0.38, -0.02, 0.12); line(-0.38, -0.02, 0.12); line(-0.38, 0.22, 0.12);
    line(-0.41, -0.43, 0.18); arc(-0.28, -0.43, 0.13, PI, PI / 2);
    line(0.28, -0.3, 0.18); arc(0.28, -0.43, 0.13, PI / 2, -PI / 2);
    line(-0.28, -0.56, 0.18); arc(-0.28, -0.43, 0.13, -PI / 2, -PI);
    line(-0.2, -0.88, 0.08); line(0.2, -0.88, 0.08);
  }

  shapes.window = function () {
    const p = new Path();
    p.at(-1.18, 0.52, 0);
    drawWindow(p, 0, 0, 1, 0, true);
    return shape(p, 0.043, 0);
  };

  shapes.phone = function () {
    const p = new Path();
    p.at(-0.3, 0.92, 0);
    drawPhone(p, 0, 0, 1, 0);
    return shape(p, 0.048, 0);
  };

  /* сайты и веб-приложения: окно браузера и телефон перед ним */
  shapes.suite = function () {
    const p = new Path();
    const s = 0.92;
    p.at(-0.3 - 1.18 * s, 0.14 + 0.52 * s, -0.22);
    drawWindow(p, -0.3, 0.14, s, -0.22, false);
    p.curve(0.1, -0.5, 0.45, -0.2, 0.76, -0.28 + 0.92 * 0.74, 0.3);
    drawPhone(p, 0.86, -0.28, 0.74, 0.34);
    return shape(p, 0.042, 0);
  };

  shapes.rocket = function () {
    const p = new Path();
    p.at(-0.2, -0.56, 0)
      .to(-0.13, -0.88).to(-0.06, -0.73).to(0, -1.12).to(0.07, -0.75).to(0.13, -0.92).to(0.2, -0.56)
      .to(0.37, -0.52)
      .to(0.72, -0.8, -0.08).curve(0.76, -0.5, 0.62, -0.22, 0.38, -0.1, 0)
      .curve(0.44, 0.44, 0.26, 0.84, 0, 1.1)
      .curve(-0.26, 0.84, -0.44, 0.44, -0.38, -0.1)
      .curve(-0.62, -0.22, -0.76, -0.5, -0.72, -0.8, -0.08)
      .to(-0.37, -0.52, 0)
      .to(0.34, -0.5, 0.06)
      .curve(0.34, -0.2, 0.22, 0, 0.21, 0.24, 0.16)
      .arc(0, 0.25, 0.21, 0.21, 0, TAU, 0.18)
      .arc(0, 0.25, 0.11, 0.11, 0, TAU * 0.9, 0.22);
    const f = resample(p, 0);
    const c = cos(-0.5), s = sin(-0.5);
    for (let k = 0; k < M; k++) {
      const x = f.pts[k * 3], y = f.pts[k * 3 + 1];
      f.pts[k * 3] = x * c - y * s;
      f.pts[k * 3 + 1] = x * s + y * c;
    }
    return finish(f, 0.056);
  };

  /* два звена цепи, сцепленные по-настоящему (их плоскости под прямым углом) */
  shapes.chain = function () {
    const p = new Path();
    const pw = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
    const W = 0.68, H = 0.57;
    const at = (cx, tilt, a) => {
      const q = H * pw(sin(a), 0.84);
      return [cx + W * pw(cos(a), 0.72), q * cos(tilt), q * sin(tilt)];
    };
    const link = (cx, tilt, from, to) => {
      for (let i = 0; i <= 320; i++) { const v = at(cx, tilt, from + ((to - from) * i) / 320); p.at(v[0], v[1], v[2]); }
    };
    const TA = 0.42, TB = -1.15;
    p.at(-1.66, -0.46, 0.1).curve(-1.5, -0.5, -1.3, -0.2, -0.42 - W, 0, 0);
    link(-0.43, TA, PI, PI * 3.5);
    const b0 = at(0.43, TB, PI * 1.5);
    p.curve(-0.2, -0.82, 0.3, -0.62, b0[0], b0[1], b0[2]);
    link(0.43, TB, PI * 1.5, PI * 4);
    p.curve(1.32, 0.1, 1.38, 0.5, 1.7, 0.52, 0.1);
    return shape(p, 0.07, 1);
  };

  shapes.key = function () {
    const p = new Path();
    const cx = -0.72, R = 0.48;
    const a0 = Math.asin(0.12 / R);
    p.at(cx + R * cos(a0), 0.12, 0)
      .arc(cx, 0, R, R, a0, TAU - a0, 0)
      .to(0.48, -0.12).to(0.48, -0.42).to(0.68, -0.42).to(0.68, -0.23).to(0.83, -0.23).to(0.83, -0.48).to(1.05, -0.48).to(1.05, -0.12)
      .to(1.22, -0.12).curve(1.34, -0.12, 1.34, 0.12, 1.22, 0.12)
      .to(cx + R * cos(a0), 0.12)
      .curve(cx + 0.24, 0.3, cx + 0.02, 0.28, cx - 0.06, 0.23, 0.12)
      .arc(cx - 0.06, 0, 0.23, 0.23, PI / 2, PI / 2 + TAU * 0.94, 0.14);
    const f = resample(p, 0);
    const c = cos(0.5), s = sin(0.5);
    for (let k = 0; k < M; k++) {
      const x = f.pts[k * 3], y = f.pts[k * 3 + 1];
      f.pts[k * 3] = x * c - y * s;
      f.pts[k * 3 + 1] = x * s + y * c;
    }
    return finish(f, 0.062);
  };

  /* спираль, свёрнутая в кольцо: то, что повторяется по кругу */
  shapes.coil = function () {
    const p = new Path();
    const R = 0.8, r = 0.28, n = 14;
    for (let i = 0; i <= 1600; i++) {
      const t = (i / 1600) * TAU * 0.972 + 0.62;
      const q = R + r * cos(n * t);
      p.at(q * cos(t), q * sin(t), r * sin(n * t));
    }
    return shape(p, 0.05, 0);
  };

  /* ---------- шестерни, которые действительно зацепляются и крутятся ---------- */
  shapes.gears = function () {
    const G1 = { x: -0.44, y: 0.16, ro: 0.67, ri: 0.51, n: 11, hub: 0.18 };
    const G2 = { x: 0.47, y: -0.23, ro: 0.45, ri: 0.31, n: 7, hub: 0.12 };
    const phi = Math.atan2(G2.y - G1.y, G2.x - G1.x);
    G1.phase = phi - PI / (2 * G1.n);
    G2.phase = phi + PI + PI / (2 * G2.n);
    const rad = (G, a) => (G.ro + G.ri) / 2 + ((G.ro - G.ri) / 2) * Math.max(-1, Math.min(1, 1.9 * sin(G.n * (a - G.phase))));
    const teeth = (p, G, from) => {
      for (let i = 0; i <= 520; i++) {
        const a = from + (TAU * i) / 520, r = rad(G, a);
        p.at(G.x + r * cos(a), G.y + r * sin(a), 0);
      }
    };
    const p = new Path();
    const back = phi + PI;
    p.group(1);
    teeth(p, G1, back);
    p.to(G1.x + G1.hub * cos(back), G1.y + G1.hub * sin(back), 0.06);
    p.arc(G1.x, G1.y, G1.hub, G1.hub, back, back + TAU * 1.0, 0.14);
    p.group(3).to(G2.x + G2.hub * cos(back), G2.y + G2.hub * sin(back), 0.14);
    p.group(2).arc(G2.x, G2.y, G2.hub, G2.hub, back, back + TAU, 0.14);
    p.arc(G2.x, G2.y, G2.hub, G2.hub, back, phi + TAU, 0.06);
    p.to(G2.x + rad(G2, phi) * cos(phi), G2.y + rad(G2, phi) * sin(phi), 0);
    teeth(p, G2, phi);
    const f = shape(p, 0.04, 0);
    const c1 = [G1.x - f.ox, G1.y - f.oy];
    const c2 = [G2.x - f.ox, G2.y - f.oy];
    let b0 = -1, b1 = -1;
    for (let k = 0; k < M; k++) if (f.grp[k] === 3) { if (b0 < 0) b0 = k; b1 = k; }
    f.animate = function (out, st) {
      const a1 = st.gear, a2 = (-st.gear * G1.n) / G2.n;
      const rot = [null, [c1, cos(a1), sin(a1)], [c2, cos(a2), sin(a2)]];
      for (let k = 0; k < M; k++) {
        const o = k * 3, g = f.grp[k];
        if (g === 1 || g === 2) {
          const [c, ca, sa] = rot[g];
          const x = f.pts[o] - c[0], y = f.pts[o + 1] - c[1];
          out[o] = c[0] + x * ca - y * sa;
          out[o + 1] = c[1] + x * sa + y * ca;
        } else {
          out[o] = f.pts[o]; out[o + 1] = f.pts[o + 1];
        }
        out[o + 2] = f.pts[o + 2];
      }
      bridge(out, b0 - 1, b1 + 1, -0.12);
    };
    return f;
  };

  function bridge(a, i0, i1, sag) {
    if (i0 < 0 || i1 >= M || i1 <= i0 + 1) return;
    for (let k = i0 + 1; k < i1; k++) {
      const t = (k - i0) / (i1 - i0);
      for (let c = 0; c < 3; c++) a[k * 3 + c] = a[i0 * 3 + c] + (a[i1 * 3 + c] - a[i0 * 3 + c]) * t;
      a[k * 3 + 2] += sag * sin(PI * t);
    }
  }

  shapes.scribble = function () {
    const p = new Path();
    for (let i = 0; i <= 1100; i++) {
      const t = i / 1100, env = 0.5 + 0.5 * sin(PI * t);
      p.at(
        (0.74 * sin(TAU * 5 * t) + 0.2 * sin(TAU * 13 * t + 1)) * env + (t - 0.5) * 0.9,
        (0.62 * cos(TAU * 4 * t + 0.5) + 0.2 * sin(TAU * 11 * t)) * env,
        0.32 * sin(TAU * 7 * t)
      );
    }
    return shape(p, 0.04, 1);
  };

  shapes.calendar = function () {
    const p = new Path();
    p.at(-1.08, 0.42, 0).to(1.08, 0.42).to(1.08, 0.6)
      .arc(0.92, 0.6, 0.16, 0.16, 0, PI / 2)
      .to(0.6, 0.76).arc(0.52, 0.76, 0.08, 0.2, 0, TAU, 0.14)
      .to(-0.44, 0.76, 0).arc(-0.52, 0.76, 0.08, 0.2, 0, TAU, 0.14)
      .to(-0.92, 0.76, 0).arc(-0.92, 0.6, 0.16, 0.16, PI / 2, PI)
      .to(-1.08, -0.62).arc(-0.92, -0.62, 0.16, 0.16, PI, PI * 1.5)
      .to(0.92, -0.78).arc(0.92, -0.62, 0.16, 0.16, PI * 1.5, TAU)
      .to(1.08, 0.04).to(-1.08, 0.04).to(-1.08, -0.37).to(1.08, -0.37)
      .to(0.54, -0.6, 0.06).to(0.54, -0.78).to(0.54, 0.42).to(0, 0.42).to(0, -0.78).to(-0.54, -0.78).to(-0.54, 0.42)
      .to(-0.38, 0.23, 0.14).arc(-0.27, 0.23, 0.11, 0.11, PI, PI + TAU * 1.6, 0.2);
    return shape(p, 0.04, 0);
  };

  shapes.wave = function () {
    const p = new Path();
    p.at(-1.4, -0.34, 0).through([
      [-0.9, -0.3, 0], [-0.55, 0.02, 0.05], [-0.24, 0.5, 0.1], [0.18, 0.78, 0.14], [0.66, 0.78, 0.12],
      [0.96, 0.52, 0.06], [0.95, 0.2, 0], [0.7, 0.05, -0.04], [0.46, 0.14, 0], [0.44, 0.36, 0.08], [0.6, 0.47, 0.14],
      [0.74, 0.38, 0.14], [0.66, 0.27, 0.12], [0.42, 0.12, 0.1], [0.14, -0.18, 0.08], [0.14, -0.45, 0.05],
      [0.46, -0.58, 0], [1.0, -0.48, -0.05], [1.38, -0.56, -0.1],
    ]);
    for (let i = 0; i <= 160; i++) {
      const t = i / 160;
      p.at(1.34 - 2.74 * t, -0.86 + 0.11 * sin(t * TAU * 3), 0.16 * sin(t * PI));
    }
    return shape(p, 0.058, 1);
  };

  /* процесс: натянутая линия с петлёй на каждом из четырёх этапов */
  shapes.process = function () {
    const p = new Path();
    const r = 0.36, base = -0.3;
    const xs = [-1.8375, -0.6125, 0.6125, 1.8375];
    p.at(-2.42, base, 0);
    xs.forEach((xc) => {
      p.curve(xc - 0.5, base, xc - 0.26, base - 0.02, xc - 0.05, base, -0.09);
      for (let i = 1; i <= 140; i++) {
        const u = i / 140, a = -PI / 2 + TAU * u;
        p.at(xc + r * cos(a) + 0.1 * (u - 0.5), base + r + r * sin(a), -0.09 + 0.18 * u);
      }
    });
    p.curve(2.1, base - 0.03, 2.26, base, 2.42, base, 0);
    const f = shape(p, 0.05, 0);
    f.hw = 2.45;
    /* в каком месте шнура находится верх каждой петли */
    f.stations = xs.map((xc) => {
      let best = 0, by = -1e9;
      for (let k = 0; k < M; k++) {
        const x = f.pts[k * 3] + f.ox, y = f.pts[k * 3 + 1] + f.oy;
        if (Math.abs(x - xc) < 0.45 && y > by) { by = y; best = k; }
      }
      return best / (M - 1);
    });
    return f;
  };

  /* глаз из шнура: следит за курсором и моргает */
  shapes.eye = function () {
    const cubic = (a, b, c, d, t) => {
      const u = 1 - t;
      return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
    };
    const p = new Path();
    p.group(0).at(-1.66, -0.26, 0).curve(-1.52, -0.34, -1.4, -0.1, -1.25, 0, 0);
    p.group(1);
    const lashes = [0.27, 0.5, 0.73];
    let li = 0;
    for (let i = 1; i <= 360; i++) {
      const t = i / 360;
      const x = cubic(-1.25, -0.62, 0.62, 1.25, t), y = cubic(0, 0.9, 0.9, 0, t);
      p.at(x, y, 0);
      if (li < lashes.length && t >= lashes[li]) {
        const nx = x * 0.3, ny = 1;
        const l = Math.hypot(nx, ny);
        p.to(x + (nx / l) * 0.27, y + (ny / l) * 0.27, 0.05).to(x + 0.05, y, 0);
        li++;
      }
    }
    p.group(2);
    for (let i = 1; i <= 300; i++) {
      const t = i / 300;
      p.at(cubic(1.25, 0.62, -0.62, -1.25, t), cubic(0, -0.78, -0.78, 0, t), 0);
    }
    for (let i = 1; i <= 160; i++) {
      const t = 1 - (0.5 * i) / 160;
      p.at(cubic(1.25, 0.62, -0.62, -1.25, t), cubic(0, -0.78, -0.78, 0, t), -0.1);
    }
    p.group(5).to(0, -0.45, 0.02);
    p.group(3).arc(0, 0, 0.45, 0.45, PI * 1.5, PI * 3.5, 0.14);
    for (let i = 1; i <= 90; i++) {
      const u = i / 90, a = PI * 3.5 + PI * u, r = 0.45 - 0.23 * u;
      p.at(r * cos(a), r * sin(a), 0.16);
    }
    p.group(4);
    for (let i = 1; i <= 220; i++) {
      const u = i / 220, a = PI * 4.5 + TAU * 2.1 * u, r = 0.22 - 0.19 * u;
      p.at(r * cos(a), r * sin(a), 0.16 + 0.14 * u);
    }
    const f = shape(p, 0.046, 0);
    let b0 = -1, b1 = -1;
    for (let k = 0; k < M; k++) if (f.grp[k] === 5) { if (b0 < 0) b0 = k; b1 = k; }
    const lidU = (x) => 0.675 * Math.max(0, 1 - (x / 1.25) * (x / 1.25));
    const lidL = (x) => -0.585 * Math.max(0, 1 - (x / 1.25) * (x / 1.25));
    f.animate = function (out, st) {
      const b = st.blink, gx = st.gazeX, gy = st.gazeY;
      for (let k = 0; k < M; k++) {
        const o = k * 3, g = f.grp[k];
        let x = f.pts[o] + f.ox, y = f.pts[o + 1] + f.oy;
        const z = f.pts[o + 2];
        if (g === 1) {
          const u = lidU(x);
          y = u + (lidL(x) - u) * b + (y - u) * (1 - 0.75 * b);
        } else if (g === 3 || g === 4) {
          x += gx * (g === 4 ? 0.34 : 0.27);
          y += gy * (g === 4 ? 0.17 : 0.13);
          y = y + (lidL(x) * 0.9 - y) * b;
        }
        out[o] = x - f.ox; out[o + 1] = y - f.oy; out[o + 2] = z;
      }
      bridge(out, b0 - 1, b1 + 1, -0.05);
    };
    return f;
  };

  /* тривиальный узел: петля, концы которой сходятся, когда распутывать больше нечего */
  shapes.ring = function () {
    const f = { pts: new Float32Array(M * 3), grp: new Uint8Array(M), r: 0.074, hw: 1.3, hh: 1.3, ox: 0, oy: 0 };
    f.animate = function (out, st) {
      const gap = st.gap, loose = Math.min(1, gap / 1.0), t = st.time;
      const mid = 1.0;
      for (let k = 0; k < M; k++) {
        const u = k / (M - 1);
        const a = mid + gap / 2 + (TAU - gap) * u;
        const endness = Math.exp(-Math.min(u, 1 - u) * 16);
        const R = 1.06 * (1 + loose * endness * (u < 0.5 ? 0.14 : -0.14));
        out[k * 3] = cos(a) * R;
        out[k * 3 + 1] = sin(a) * R;
        out[k * 3 + 2] = loose * (0.2 * sin(2 * a + t * 0.7) + (u < 0.5 ? 0.1 : -0.1) * endness);
      }
    };
    f.animate(f.pts, { gap: 0.9, time: 0 });
    return f;
  };

  /* ---------- кэш ---------- */
  const cache = {};
  function get(name) {
    if (!cache[name]) cache[name] = shapes[name]();
    return cache[name];
  }

  /* плоский SVG-контур на случай, когда WebGL недоступен */
  function toSVG(pts) {
    let d = '';
    for (let k = 0; k < M; k += 2) d += (k ? 'L' : 'M') + pts[k * 3].toFixed(3) + ' ' + (-pts[k * 3 + 1]).toFixed(3);
    return d + 'L' + pts[M * 3 - 3].toFixed(3) + ' ' + (-pts[M * 3 - 2]).toFixed(3);
  }

  UK.formations = { M, get, toSVG, names: Object.keys(shapes) };
  void spin;
})();
