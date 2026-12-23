/* Unknot — cord-renderer.js
   Небольшой WebGL2-рендерер одного плетёного шнура: геометрия трубы строится в
   вершинном шейдере по текстуре с данными, затенение оплётки и латуни, карта теней
   (на себя и на стену), бусины и отдельный проход «перед текстом».
   Единицы мира — CSS-пиксели. */
(function () {
  'use strict';
  const UK = (window.UK = window.UK || {});

  const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\n';

  const TUBE_GEOM = `
  uniform highp sampler2D uPath;
  uniform int uSides;
  void tubeVertex(out vec3 pos, out vec3 nrm, out vec3 tan_, out float theta, out float s, out float ao, out float metal, out float dye) {
    int stride = uSides + 1;
    int ring = gl_VertexID / stride;
    int side = gl_VertexID - ring * stride;
    vec4 c = texelFetch(uPath, ivec2(ring, 0), 0);
    vec4 n = texelFetch(uPath, ivec2(ring, 1), 0);
    vec4 b = texelFetch(uPath, ivec2(ring, 2), 0);
    vec4 m = texelFetch(uPath, ivec2(ring, 3), 0);
    theta = float(side) / float(uSides);
    float a = theta * 6.28318530718;
    nrm = cos(a) * n.xyz + sin(a) * b.xyz;
    pos = c.xyz + nrm * b.w;
    tan_ = cross(n.xyz, b.xyz);
    s = n.w; ao = c.w; metal = m.x; dye = m.y;
  }`;

  const TUBE_VS = HEAD + TUBE_GEOM + `
  uniform mat4 uVP, uLightVP;
  out vec3 vPos, vN, vT;
  out float vTheta, vS, vAO, vMetal, vDye;
  out vec4 vLight;
  void main() {
    tubeVertex(vPos, vN, vT, vTheta, vS, vAO, vMetal, vDye);
    vLight = uLightVP * vec4(vPos, 1.0);
    gl_Position = uVP * vec4(vPos, 1.0);
  }`;

  const DEPTH_VS = HEAD + TUBE_GEOM + `
  uniform mat4 uLightVP;
  void main() {
    vec3 p, n, t; float th, s, ao, m, d;
    tubeVertex(p, n, t, th, s, ao, m, d);
    gl_Position = uLightVP * vec4(p, 1.0);
  }`;

  const DEPTH_FS = HEAD + 'out vec4 o; void main() { o = vec4(1.0); }';

  const LIGHTING = `
  uniform highp sampler2DShadow uShadow;
  uniform float uTexel;
  uniform vec3 uBg, uLight, uCam;
  uniform float uZCut;
  uniform vec4 uKeep[4];
  uniform int uKeepCount;

  void frontMask(vec3 p) {
    if (p.z < uZCut) discard;
    for (int i = 0; i < uKeepCount; i++) {
      vec4 r = uKeep[i];
      if (gl_FragCoord.x > r.x && gl_FragCoord.y > r.y && gl_FragCoord.x < r.z && gl_FragCoord.y < r.w) discard;
    }
  }
  float shadowAt(vec4 lp, float bias) {
    vec3 p = lp.xyz / lp.w * 0.5 + 0.5;
    if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
    float s = 0.0;
    for (int x = -1; x <= 1; x++)
      for (int y = -1; y <= 1; y++)
        s += texture(uShadow, vec3(p.xy + vec2(x, y) * uTexel * 1.4, p.z - bias));
    return s / 9.0;
  }
  vec3 ambient(vec3 N) {
    vec3 sky = mix(uBg, vec3(1.0), 0.55);
    vec3 ground = uBg * 0.55 + 0.02;
    return mix(ground, sky, N.y * 0.5 + 0.5) * 0.36 + 0.07;
  }
  vec3 finish(vec3 c) {
    float m = max(c.r, max(c.g, c.b));
    if (m > 1.0) c = mix(c / m, vec3(1.0), clamp((m - 1.0) * 0.3, 0.0, 0.7));
    vec3 g = pow(max(c, 0.0), vec3(1.0 / 2.2));
    float d = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    return g + (d - 0.5) / 255.0;
  }`;

  const TUBE_FS = HEAD + LIGHTING + `
  in vec3 vPos, vN, vT;
  in float vTheta, vS, vAO, vMetal, vDye;
  in vec4 vLight;
  uniform vec3 uMain, uAccent, uFleck, uMain2, uAccent2, uFleck2;
  uniform float uRadius, uFlow;
  out vec4 outColor;
  const float PI = 3.14159265359;
  const float K = 7.0;

  void main() {
    frontMask(vPos);
    vec3 Ng = normalize(vN);
    vec3 T = normalize(vT);
    vec3 B = normalize(cross(T, Ng));
    vec3 V = normalize(uCam - vPos);
    vec3 L = uLight;
    float bias = 0.0016 + 0.005 * (1.0 - max(dot(Ng, L), 0.0));
    float sh = shadowAt(vLight, bias);

    if (vMetal > 0.5) {
      vec3 R = reflect(-V, Ng);
      vec3 env = mix(uBg * 0.45 + 0.05, vec3(1.0, 0.95, 0.86), smoothstep(-0.45, 0.6, R.y));
      env *= 1.0 - 0.3 * smoothstep(0.28, 0.0, abs(R.y + 0.12));
      env += vec3(2.4) * smoothstep(0.8, 0.98, dot(R, normalize(vec3(-0.5, 0.55, 0.66))));
      env += vec3(1.1) * smoothstep(0.88, 1.0, dot(R, normalize(vec3(0.82, 0.05, 0.55))));
      vec3 brass = vec3(0.93, 0.66, 0.24);
      vec3 col = brass * (env + 0.16) * (0.68 + 0.32 * sh) * mix(0.8, 1.0, vAO);
      outColor = vec4(finish(col), 1.0);
      return;
    }

    float circ = 2.0 * PI * uRadius;
    float pitch = circ / K * 1.2;
    float s = (vS + uFlow) / pitch;
    float a = vTheta * K + s;
    float b = vTheta * K - s;
    float ia = floor(a), ib = floor(b);
    float fa = a - ia, fb = b - ib;
    bool overA = mod(ia + ib, 2.0) < 0.5;
    float sa = sin(PI * fa), sb = sin(PI * fb), ca = cos(PI * fa), cb = cos(PI * fb);
    float h, dha, dhb;
    if (overA) { h = sa * (0.68 + 0.32 * sb); dha = PI * ca * (0.68 + 0.32 * sb); dhb = sa * 0.32 * PI * cb; }
    else       { h = sb * (0.68 + 0.32 * sa); dhb = PI * cb * (0.68 + 0.32 * sa); dha = sb * 0.32 * PI * ca; }

    float fw = max(fwidth(a), fwidth(b));
    float flat_ = smoothstep(0.28, 0.7, fw);
    float dhds = (dha - dhb) / pitch;
    float dhdc = (dha + dhb) * K / circ;
    float amp = uRadius * 0.17 * (1.0 - flat_);
    vec3 N = normalize(Ng - amp * (dhds * T + dhdc * B));

    /* по мере перевязывания по шнуру бежит цвет следующей секции */
    float dye = smoothstep(0.4, 0.6, vDye);
    vec3 cMain = mix(uMain, uMain2, dye), cAccent = mix(uAccent, uAccent2, dye), cFleck = mix(uFleck, uFleck2, dye);
    vec3 base = overA ? cMain : cAccent;
    if (overA && mod(ia, K) < 0.5) base = cFleck;
    if (!overA && mod(ib, K) > 2.5 && mod(ib, K) < 3.5) base = cFleck;
    base = mix(base, mix(cMain, cAccent, 0.5), flat_ * 0.85);
    float cav = mix(mix(0.5, 1.0, smoothstep(0.0, 0.6, h)), 0.88, flat_);

    float ndl = dot(N, L);
    float wrap = clamp((ndl + 0.38) / 1.38, 0.0, 1.0);
    vec3 sun = vec3(1.16, 1.09, 0.98);
    vec3 col = base * (ambient(N) + sun * wrap * wrap * 1.05 * mix(0.34, 1.0, sh)) * cav * vAO;

    float fres = pow(1.0 - clamp(dot(Ng, V), 0.0, 1.0), 2.8);
    col += mix(uBg, vec3(1.0), 0.32) * fres * 0.42 * vAO * mix(0.7, 1.0, cav);

    vec3 sdir = normalize(overA ? (T - B * 0.85) : (T + B * 0.85));
    vec3 H = normalize(L + V);
    float th = dot(sdir, H);
    float sheen = pow(max(0.0, 1.0 - th * th), 22.0) * clamp(ndl * 1.6, 0.0, 1.0);
    float spec = pow(max(dot(N, H), 0.0), 60.0);
    col += vec3(1.0, 0.96, 0.9) * (sheen * 0.1 + spec * 0.34) * sh * cav * vAO;

    outColor = vec4(finish(col), 1.0);
  }`;

  const WALL_VS = HEAD + `
  in vec2 aCorner;
  uniform mat4 uVP, uLightVP;
  uniform vec3 uCenter;
  uniform float uHalf;
  out vec4 vLight;
  void main() {
    vec3 p = vec3(uCenter.xy + aCorner * uHalf, uCenter.z);
    vLight = uLightVP * vec4(p, 1.0);
    gl_Position = uVP * vec4(p, 1.0);
  }`;

  const WALL_FS = HEAD + `
  uniform highp sampler2DShadow uShadow;
  uniform vec3 uTint;
  uniform float uAlpha, uSoft;
  in vec4 vLight;
  out vec4 outColor;
  const vec2 P[12] = vec2[](
    vec2(-0.326,-0.406), vec2(-0.840,-0.074), vec2(-0.696, 0.457), vec2(-0.203, 0.621),
    vec2( 0.962,-0.195), vec2( 0.473,-0.480), vec2( 0.519, 0.767), vec2( 0.185,-0.893),
    vec2( 0.507, 0.064), vec2( 0.896, 0.412), vec2(-0.322,-0.933), vec2(-0.792,-0.598));
  void main() {
    vec3 p = vLight.xyz / vLight.w * 0.5 + 0.5;
    if (p.x < 0.02 || p.x > 0.98 || p.y < 0.02 || p.y > 0.98) discard;
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.28318;
    mat2 rot = mat2(cos(n), -sin(n), sin(n), cos(n));
    float lit = 0.0;
    for (int i = 0; i < 12; i++) lit += texture(uShadow, vec3(p.xy + rot * P[i] * uSoft, p.z - 0.002));
    float occ = 1.0 - lit / 12.0;
    float a = occ * uAlpha;
    if (a < 0.004) discard;
    outColor = vec4(uTint * a, a);
  }`;

  const BEAD_VS = HEAD + `
  in vec3 aPos;
  in vec4 iPos;
  in vec3 iCol;
  uniform mat4 uVP, uLightVP;
  out vec3 vPos, vN, vCol;
  out vec4 vLight;
  void main() {
    vPos = iPos.xyz + aPos * iPos.w;
    vN = aPos; vCol = iCol;
    vLight = uLightVP * vec4(vPos, 1.0);
    gl_Position = uVP * vec4(vPos, 1.0);
  }`;

  const BEAD_FS = HEAD + LIGHTING + `
  in vec3 vPos, vN, vCol;
  in vec4 vLight;
  out vec4 outColor;
  void main() {
    frontMask(vPos);
    vec3 N = normalize(vN);
    vec3 V = normalize(uCam - vPos);
    float sh = shadowAt(vLight, 0.004);
    float ndl = dot(N, uLight);
    float wrap = clamp((ndl + 0.4) / 1.4, 0.0, 1.0);
    vec3 col = vCol * (ambient(N) + vec3(1.12, 1.06, 0.98) * wrap * mix(0.4, 1.0, sh));
    vec3 H = normalize(uLight + V);
    col += vec3(1.0) * pow(max(dot(N, H), 0.0), 90.0) * 0.8 * sh;
    col += mix(uBg, vec3(1.0), 0.4) * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * 0.45;
    outColor = vec4(finish(col), 1.0);
  }`;

  /* ---------- матрицы (по столбцам) ---------- */
  function mul(out, a, b) {
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return out;
  }
  function perspective(out, fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2);
    out.fill(0);
    out[0] = f / aspect; out[5] = f;
    out[10] = (far + near) / (near - far); out[11] = -1;
    out[14] = (2 * far * near) / (near - far);
    return out;
  }
  function ortho(out, h, near, far) {
    out.fill(0);
    out[0] = 1 / h; out[5] = 1 / h; out[10] = -2 / (far - near);
    out[14] = -(far + near) / (far - near); out[15] = 1;
    return out;
  }
  function lookAt(out, eye, at) {
    let zx = eye[0] - at[0], zy = eye[1] - at[1], zz = eye[2] - at[2];
    let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    let xx = zz, xy = 0, xz = -zx;
    l = Math.hypot(xx, xy, xz) || 1; xx /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    out[0] = xx; out[4] = xy; out[8] = xz; out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[1] = yx; out[5] = yy; out[9] = yz; out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[2] = zx; out[6] = zy; out[10] = zz; out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[3] = 0; out[7] = 0; out[11] = 0; out[15] = 1;
    return out;
  }

  function compile(gl, vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }

  function sphere(lat, lon) {
    const pos = [], idx = [];
    for (let i = 0; i <= lat; i++) {
      const a = (i / lat) * Math.PI - Math.PI / 2;
      for (let j = 0; j <= lon; j++) {
        const b = (j / lon) * Math.PI * 2;
        pos.push(Math.cos(a) * Math.cos(b), Math.sin(a), Math.cos(a) * Math.sin(b));
      }
    }
    for (let i = 0; i < lat; i++)
      for (let j = 0; j < lon; j++) {
        const a = i * (lon + 1) + j, c = a + lon + 1;
        idx.push(a, c, a + 1, a + 1, c, c + 1);
      }
    return { pos: new Float32Array(pos), idx: new Uint16Array(idx) };
  }

  const MAX_BEADS = 64;

  function createRenderer(canvas, opts) {
    const gl = canvas.getContext('webgl2', {
      antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance',
    });
    if (!gl) return null;

    const rings = opts.rings, sides = opts.sides, shadowSize = opts.shadowSize;
    const front = opts.front || null;
    const frontCtx = front ? front.getContext('2d') : null;
    let prog, vaoEmpty, tubeIndex, tubeCount, vaoWall, vaoBead, beadCount, beadInst, pathTex, shadowTex, shadowFbo;

    function init() {
      prog = {
        tube: compile(gl, TUBE_VS, TUBE_FS),
        depth: compile(gl, DEPTH_VS, DEPTH_FS),
        wall: compile(gl, WALL_VS, WALL_FS),
        bead: compile(gl, BEAD_VS, BEAD_FS),
      };

      /* труба: только индексы, всё остальное берётся из текстуры */
      vaoEmpty = gl.createVertexArray();
      gl.bindVertexArray(vaoEmpty);
      const idx = new Uint32Array((rings - 1) * sides * 6);
      let k = 0;
      for (let i = 0; i < rings - 1; i++)
        for (let j = 0; j < sides; j++) {
          const a = i * (sides + 1) + j, b = a + sides + 1;
          idx[k++] = a; idx[k++] = a + 1; idx[k++] = b;
          idx[k++] = b; idx[k++] = a + 1; idx[k++] = b + 1;
        }
      tubeIndex = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tubeIndex);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      tubeCount = idx.length;

      vaoWall = gl.createVertexArray();
      gl.bindVertexArray(vaoWall);
      const quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const aC = gl.getAttribLocation(prog.wall.p, 'aCorner');
      gl.enableVertexAttribArray(aC);
      gl.vertexAttribPointer(aC, 2, gl.FLOAT, false, 0, 0);

      const sph = sphere(12, 18);
      vaoBead = gl.createVertexArray();
      gl.bindVertexArray(vaoBead);
      const vb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, sph.pos, gl.STATIC_DRAW);
      const aP = gl.getAttribLocation(prog.bead.p, 'aPos');
      gl.enableVertexAttribArray(aP);
      gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
      beadInst = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, beadInst);
      gl.bufferData(gl.ARRAY_BUFFER, MAX_BEADS * 7 * 4, gl.DYNAMIC_DRAW);
      const iP = gl.getAttribLocation(prog.bead.p, 'iPos'), iC = gl.getAttribLocation(prog.bead.p, 'iCol');
      gl.enableVertexAttribArray(iP);
      gl.vertexAttribPointer(iP, 4, gl.FLOAT, false, 28, 0);
      gl.vertexAttribDivisor(iP, 1);
      gl.enableVertexAttribArray(iC);
      gl.vertexAttribPointer(iC, 3, gl.FLOAT, false, 28, 16);
      gl.vertexAttribDivisor(iC, 1);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sph.idx, gl.STATIC_DRAW);
      beadCount = sph.idx.length;
      gl.bindVertexArray(null);

      pathTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, pathTex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, rings, 4);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

      shadowTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, shadowSize, shadowSize);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      shadowFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    init();

    let W = 1, H = 1, dpr = 1, camZ = 1;
    const FOV = (26 * Math.PI) / 180;
    const proj = new Float32Array(16), view = new Float32Array(16), vp = new Float32Array(16);
    const lview = new Float32Array(16), lproj = new Float32Array(16), lvp = new Float32Array(16);
    const L = (() => { const v = [-0.44, 0.62, 0.86], l = Math.hypot(...v); return v.map((x) => x / l); })();
    const keep = new Float32Array(16);
    let frontDirty = false;

    function resize(w, h, ratio) {
      W = w; H = h; dpr = ratio;
      const bw = Math.round(w * ratio), bh = Math.round(h * ratio);
      if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
      if (front && (front.width !== bw || front.height !== bh)) { front.width = bw; front.height = bh; }
      camZ = H / 2 / Math.tan(FOV / 2);
      perspective(proj, FOV, W / H, camZ * 0.25, camZ * 3);
      view.fill(0); view[0] = view[5] = view[10] = view[15] = 1; view[14] = -camZ;
      mul(vp, proj, view);
    }

    function setPath(data) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, pathTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, rings, 4, gl.RGBA, gl.FLOAT, data);
    }

    function lightUniforms(p, o) {
      gl.uniformMatrix4fv(p.u.uVP, false, vp);
      gl.uniformMatrix4fv(p.u.uLightVP, false, lvp);
      gl.uniform1i(p.u.uShadow, 1);
      gl.uniform1f(p.u.uTexel, 1 / shadowSize);
      gl.uniform3fv(p.u.uBg, o.bg);
      gl.uniform3f(p.u.uLight, L[0], L[1], L[2]);
      gl.uniform3f(p.u.uCam, 0, 0, camZ);
      gl.uniform1f(p.u.uZCut, o.zCut);
      gl.uniform1i(p.u.uKeepCount, o.keepCount || 0);
      if (o.keepCount) gl.uniform4fv(p.u.uKeep, keep);
    }

    function drawSolids(o) {
      const t = prog.tube;
      gl.useProgram(t.p);
      lightUniforms(t, o);
      gl.uniform1i(t.u.uPath, 0);
      gl.uniform1i(t.u.uSides, sides);
      gl.uniform3fv(t.u.uMain, o.main);
      gl.uniform3fv(t.u.uAccent, o.accent);
      gl.uniform3fv(t.u.uFleck, o.fleck);
      gl.uniform3fv(t.u.uMain2, o.main2);
      gl.uniform3fv(t.u.uAccent2, o.accent2);
      gl.uniform3fv(t.u.uFleck2, o.fleck2);
      gl.uniform1f(t.u.uRadius, o.radius);
      gl.uniform1f(t.u.uFlow, o.flow);
      gl.bindVertexArray(vaoEmpty);
      gl.drawElements(gl.TRIANGLES, tubeCount, gl.UNSIGNED_INT, 0);
      if (o.beadN) {
        const b = prog.bead;
        gl.useProgram(b.p);
        lightUniforms(b, o);
        gl.bindVertexArray(vaoBead);
        gl.drawElementsInstanced(gl.TRIANGLES, beadCount, gl.UNSIGNED_SHORT, 0, o.beadN);
      }
    }

    /* o: {bg, main, accent, fleck, main2, accent2, fleck2, radius, flow, beads, beadN, bound:{x,y,z,r}, frontCut, keepRects, tint, shadowAlpha} */
    function render(o) {
      const b = o.bound;
      const wallGap = Math.max(20, b.r * 0.07);
      /* стена держится близко к шнуру: тени не уезжают, даже когда петли уходят далеко назад */
      const wallZ = Math.max(b.zMin, b.z - 56) - wallGap;
      const half = b.r + (b.z - wallZ) * 0.95 + 24;
      const dist = half * 3;
      lookAt(lview, [b.x + L[0] * dist, b.y + L[1] * dist, b.z + L[2] * dist], [b.x, b.y, b.z]);
      ortho(lproj, half * 1.08, dist - half * 2.2, dist + half * 2.6);
      mul(lvp, lproj, lview);

      if (o.beadN) {
        gl.bindBuffer(gl.ARRAY_BUFFER, beadInst);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, o.beads, 0, o.beadN * 7);
      }

      /* 1. карта теней (пока пишем в неё, из unit 1 читать нельзя) */
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
      gl.viewport(0, 0, shadowSize, shadowSize);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(prog.depth.p);
      gl.uniform1i(prog.depth.u.uPath, 0);
      gl.uniform1i(prog.depth.u.uSides, sides);
      gl.uniformMatrix4fv(prog.depth.u.uLightVP, false, lvp);
      gl.bindVertexArray(vaoEmpty);
      gl.drawElements(gl.TRIANGLES, tubeCount, gl.UNSIGNED_INT, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.activeTexture(gl.TEXTURE0);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);

      /* 2. отдельный проход для участков, которые идут перед заголовком */
      if (frontCtx) {
        if (o.frontCut !== null && o.frontCut !== undefined) {
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          let n = 0;
          for (const r of o.keepRects || []) {
            if (n > 3) break;
            keep.set([r.left * dpr, (H - r.bottom) * dpr, r.right * dpr, (H - r.top) * dpr], n * 4);
            n++;
          }
          drawSolids(Object.assign({}, o, { zCut: o.frontCut, keepCount: n }));
          frontCtx.clearRect(0, 0, front.width, front.height);
          frontCtx.drawImage(canvas, 0, 0);
          frontDirty = true;
        } else if (frontDirty) {
          frontCtx.clearRect(0, 0, front.width, front.height);
          frontDirty = false;
        }
      }

      /* 3. сцена: тень на стене, затем шнур */
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (o.shadowAlpha > 0.01) {
        const w = prog.wall;
        gl.useProgram(w.p);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniformMatrix4fv(w.u.uVP, false, vp);
        gl.uniformMatrix4fv(w.u.uLightVP, false, lvp);
        gl.uniform3f(w.u.uCenter, b.x + 0, b.y, wallZ);
        gl.uniform1f(w.u.uHalf, half * 1.5);
        gl.uniform1i(w.u.uShadow, 1);
        gl.uniform3fv(w.u.uTint, o.tint);
        gl.uniform1f(w.u.uAlpha, o.shadowAlpha);
        gl.uniform1f(w.u.uSoft, Math.min(0.03, 15 / (half * 2)));
        gl.bindVertexArray(vaoWall);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
      }
      drawSolids(Object.assign({}, o, { zCut: -1e9, keepCount: 0 }));
      gl.bindVertexArray(null);
    }

    function clearAll() {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (frontCtx) frontCtx.clearRect(0, 0, front.width, front.height);
    }

    return {
      gl, resize, setPath, render, clearAll, restore: init,
      MAX_BEADS,
      get camZ() { return camZ; },
    };
  }

  UK.createRenderer = createRenderer;
})();
