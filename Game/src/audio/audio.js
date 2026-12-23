// Один владелец Web Audio: синтезированная музыка по регионам и эффекты.
// Инициализация только после жеста; любые ошибки звука не мешают игре.

const MAX_VOICES = 28;
// Музыке — не все голоса: сигналы врагов и опасностей всегда должны прозвучать.
const MUSIC_VOICES = 20;
const LOOKAHEAD = 0.2;

const midi = (n) => 440 * 2 ** ((n - 69) / 12);

// Общая ладовая палитра (минорная пентатоника), разные тональности и ритмы регионов.
export const ARRANGEMENTS = Object.freeze({
  title: { bpm: 60, root: 45, drone: [0, 7], melody: [12, null, null, 19, null, null, 15, null, null, null, 22, null, null, null, null, null], bell: true, kick: [], tick: [] },
  workshop: { bpm: 72, root: 45, drone: [0, 7], melody: [12, null, null, null, 15, null, 19, null, null, null, 17, null, null, null, null, null], bell: false, kick: [0], tick: [6, 14] },
  reservoir: { bpm: 66, root: 50, drone: [0, 7, 14], melody: [24, null, 31, null, null, 27, null, null, 36, null, null, 29, null, null, null, null], bell: true, kick: [], tick: [10] },
  foundry: { bpm: 84, root: 40, drone: [0, 1], melody: [12, null, null, 12, null, null, 15, null, null, null, 13, null, 12, null, null, null], bell: false, kick: [0, 6, 8], tick: [2, 4, 10, 12, 14], clank: [12] },
  ascent: { bpm: 96, root: 45, drone: [0, 7, 12], melody: [12, 15, 19, 24, 19, 15, 17, 22, 12, 15, 19, 27, 24, 22, 19, 15], bell: true, kick: [0, 4, 8, 12], tick: [2, 6, 10, 14] },
  surface: { bpm: 54, root: 48, drone: [0, 7, 16], melody: [24, null, null, null, 28, null, null, null, 31, null, null, null, 36, null, null, null], bell: true, kick: [], tick: [] },
});

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.failed = false;
    this.muted = false;
    this.paused = false;
    this.voices = new Set();
    this.region = 'title';
    this.step = 0;
    this.nextNote = 0;
    this.loops = {};
  }

  unlock() {
    if (this.failed) return false;
    try {
      if (!this.ctx) {
        const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Ctor) {
          this.failed = true;
          return false;
        }
        this.ctx = new Ctor();
        this.build();
      }
      if (this.ctx.state === 'suspended' && !this.paused) this.ctx.resume().catch(() => {});
      return true;
    } catch {
      this.failed = true;
      this.ctx = null;
      return false;
    }
  }

  build() {
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    this.master.connect(comp);
    comp.connect(c.destination);
    this.music = c.createGain();
    this.music.gain.value = 0.42;
    this.sfx = c.createGain();
    this.sfx.gain.value = 0.75;
    this.music.connect(this.master);
    this.sfx.connect(this.master);
    // Короткое эхо для кристаллов и колокольчиков.
    this.echo = c.createDelay(1);
    this.echo.delayTime.value = 0.37;
    const feedback = c.createGain();
    feedback.gain.value = 0.34;
    const echoOut = c.createGain();
    echoOut.gain.value = 0.35;
    this.echo.connect(feedback);
    feedback.connect(this.echo);
    this.echo.connect(echoOut);
    echoOut.connect(this.music);
    const length = c.sampleRate;
    this.noiseBuffer = c.createBuffer(1, length, c.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < length; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = (seed / 2147483647) * 2 - 1;
    }
    this.nextNote = c.currentTime + 0.1;
  }

  setMuted(muted) {
    this.muted = muted;
    if (!this.ctx) return;
    const g = this.master.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setTargetAtTime(muted ? 0 : 0.8, this.ctx.currentTime, 0.02);
  }

  // Пауза и скрытая вкладка: уже запланированные звуки замолкают, очередь не копится.
  setPaused(paused) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!this.ctx) return;
    try {
      if (paused) {
        this.stopAll();
        this.ctx.suspend().catch(() => {});
      } else {
        this.ctx.resume().catch(() => {});
        this.nextNote = this.ctx.currentTime + 0.08;
      }
    } catch {
      this.failed = true;
    }
  }

  stopAll() {
    for (const v of this.voices) {
      try {
        v.stop();
      } catch {
        /* уже остановлен */
      }
    }
    this.voices.clear();
    for (const loop of Object.values(this.loops)) loop.gain.gain.value = 0;
  }

  get ready() {
    return !!this.ctx && !this.failed && !this.paused && this.ctx.state === 'running';
  }

  track(source, nodes) {
    this.voices.add(source);
    source.onended = () => {
      this.voices.delete(source);
      for (const n of nodes) n.disconnect();
    };
  }

  full(bus) {
    return this.voices.size >= (bus === this.music ? MUSIC_VOICES : MAX_VOICES);
  }

  tone({ freq, to, type = 'sine', dur = 0.2, gain = 0.2, attack = 0.005, when = 0, bus = this.sfx, pan = 0, echo = false, filter }) {
    if (!this.ready || this.full(bus)) return;
    const c = this.ctx;
    const t = Math.max(c.currentTime, when || c.currentTime);
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const nodes = [osc, g];
    let head = osc;
    if (filter) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filter;
      head.connect(f);
      head = f;
      nodes.push(f);
    }
    head.connect(g);
    let tail = g;
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      tail = p;
      nodes.push(p);
    }
    tail.connect(bus);
    if (echo) tail.connect(this.echo);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    this.track(osc, nodes);
  }

  noise({ dur = 0.2, gain = 0.2, type = 'lowpass', freq = 1000, to, q = 1, attack = 0.004, when = 0, bus = this.sfx, pan = 0 }) {
    if (!this.ready || this.full(bus)) return;
    const c = this.ctx;
    const t = Math.max(c.currentTime, when || c.currentTime);
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    const nodes = [src, f, g];
    let tail = g;
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      tail = p;
      nodes.push(p);
    }
    tail.connect(bus);
    src.start(t, (t * 0.37) % 0.9);
    src.stop(t + dur + 0.05);
    this.track(src, nodes);
  }

  // Ослабление и панорама по расстоянию до ILO.
  place(x, px) {
    const d = x - px;
    return { pan: Math.max(-0.8, Math.min(0.8, d / 11)), k: Math.max(0.12, Math.min(1, 1 - (Math.abs(d) - 6) / 14)) };
  }

  play(name, at = { k: 1, pan: 0 }) {
    if (!this.ready) return;
    const { k, pan } = at;
    const now = this.ctx.currentTime;
    const t = (freq, o) => this.tone({ freq, pan, ...o, gain: (o.gain ?? 0.2) * k });
    const n = (o) => this.noise({ pan, ...o, gain: (o.gain ?? 0.2) * k });
    switch (name) {
      case 'stepStone': n({ dur: 0.07, gain: 0.11, freq: 900 }); break;
      case 'stepMetal': n({ dur: 0.05, gain: 0.08, type: 'bandpass', freq: 2600, q: 4 }); t(640, { dur: 0.06, gain: 0.03, type: 'square', filter: 1800 }); break;
      case 'stepCrystal': n({ dur: 0.06, gain: 0.07, freq: 1400 }); t(1500, { dur: 0.09, gain: 0.025 }); break;
      case 'stepBrick': n({ dur: 0.08, gain: 0.11, type: 'bandpass', freq: 650, q: 1.4 }); break;
      case 'jump': t(230, { to: 430, dur: 0.13, gain: 0.12, type: 'triangle' }); n({ dur: 0.08, gain: 0.05, freq: 1600 }); break;
      case 'walljump': t(300, { to: 560, dur: 0.14, gain: 0.13, type: 'triangle' }); n({ dur: 0.09, gain: 0.1, type: 'bandpass', freq: 2200 }); break;
      case 'land': n({ dur: 0.14, gain: 0.2, freq: 420 }); t(110, { to: 60, dur: 0.14, gain: 0.14 }); break;
      case 'dash': n({ dur: 0.2, gain: 0.22, type: 'bandpass', freq: 600, to: 3400, q: 1.5 }); t(170, { to: 80, dur: 0.18, gain: 0.08, type: 'sawtooth', filter: 900 }); break;
      case 'dashStop': n({ dur: 0.12, gain: 0.16, freq: 500 }); break;
      case 'pulse':
        t(190, { to: 760, dur: 0.38, gain: 0.2 });
        t(1320, { dur: 0.5, gain: 0.05, when: now + 0.04, echo: true });
        t(1760, { dur: 0.45, gain: 0.035, when: now + 0.09, echo: true });
        break;
      case 'lowEnergy': t(190, { dur: 0.09, gain: 0.07, type: 'square', filter: 700 }); t(150, { dur: 0.12, gain: 0.07, type: 'square', filter: 700, when: now + 0.11 }); break;
      case 'shield': n({ dur: 0.25, gain: 0.18, type: 'highpass', freq: 3200 }); t(980, { to: 420, dur: 0.3, gain: 0.16, type: 'triangle' }); t(1480, { dur: 0.18, gain: 0.08 }); break;
      case 'damage': t(210, { to: 55, dur: 0.35, gain: 0.26, type: 'sawtooth', filter: 1200 }); n({ dur: 0.2, gain: 0.2, freq: 900 }); break;
      case 'pickup': t(330, { to: 520, dur: 0.14, gain: 0.14, type: 'triangle' }); n({ dur: 0.06, gain: 0.08, type: 'bandpass', freq: 1500 }); break;
      case 'place': n({ dur: 0.12, gain: 0.18, freq: 600 }); t(130, { to: 90, dur: 0.14, gain: 0.14 }); break;
      case 'insert': t(220, { to: 440, dur: 0.6, gain: 0.16, type: 'triangle' }); t(660, { dur: 0.5, gain: 0.08, when: now + 0.18 }); n({ dur: 0.08, gain: 0.14, freq: 800 }); break;
      case 'remove': t(440, { to: 180, dur: 0.35, gain: 0.13, type: 'triangle' }); break;
      case 'switch': n({ dur: 0.04, gain: 0.22, type: 'highpass', freq: 1800 }); t(200, { to: 320, dur: 0.2, gain: 0.14, type: 'square', filter: 1400, when: now + 0.05 }); break;
      case 'relay':
        [57, 61, 64, 69, 73].forEach((m, i) => t(midi(m), { dur: 2.2 - i * 0.15, gain: 0.1, attack: 0.12, type: i < 2 ? 'triangle' : 'sine', when: now + i * 0.14, echo: true }));
        break;
      case 'relayUnpowered': t(120, { dur: 0.25, gain: 0.12, type: 'square', filter: 500 }); break;
      case 'archive': [81, 85, 88, 93].forEach((m, i) => t(midi(m), { dur: 0.9, gain: 0.07, when: now + i * 0.11, echo: true })); break;
      case 'cache': [1900, 2450, 1600].forEach((f, i) => t(f, { dur: 0.09, gain: 0.06, type: 'square', filter: 4000, when: now + i * 0.06 })); break;
      case 'station': t(midi(64), { dur: 0.7, gain: 0.1, echo: true }); t(midi(71), { dur: 0.9, gain: 0.09, when: now + 0.16, echo: true }); break;
      case 'skitterAlert': [0, 0.13, 0.26].forEach((d) => t(900, { to: 1500, dur: 0.09, gain: 0.09, type: 'square', filter: 3000, when: now + d })); break;
      case 'skitterLunge': t(260, { to: 900, dur: 0.22, gain: 0.12, type: 'sawtooth', filter: 2200 }); break;
      case 'droneAim': t(380, { to: 940, dur: 0.8, gain: 0.08, type: 'triangle' }); break;
      case 'droneFire': t(1300, { to: 180, dur: 0.24, gain: 0.14, type: 'square', filter: 2600 }); break;
      case 'boltHit': n({ dur: 0.1, gain: 0.12, type: 'bandpass', freq: 1900 }); break;
      case 'sentinelWarning': [0, 0.3, 0.6].forEach((d) => t(660, { dur: 0.14, gain: 0.11, type: 'square', filter: 2000, when: now + d })); break;
      case 'sentinelFire': t(92, { dur: 0.9, gain: 0.2, type: 'sawtooth', filter: 900, attack: 0.02 }); n({ dur: 0.9, gain: 0.12, type: 'bandpass', freq: 1300, attack: 0.02 }); break;
      case 'sentinelVent': n({ dur: 1.4, gain: 0.07, type: 'highpass', freq: 3000, attack: 0.1 }); break;
      case 'deflect': t(1500, { dur: 0.16, gain: 0.1, type: 'triangle' }); t(2230, { dur: 0.12, gain: 0.05 }); break;
      case 'stun': [0, 0.07, 0.14].forEach((d) => t(1100, { to: 140, dur: 0.07, gain: 0.1, type: 'square', filter: 3000, when: now + d })); break;
      case 'disable': t(620, { to: 42, dur: 0.75, gain: 0.16, type: 'sawtooth', filter: 1500 }); n({ dur: 0.3, gain: 0.1, freq: 1100 }); break;
      case 'shutdown': t(480, { to: 55, dur: 0.95, gain: 0.18, type: 'triangle' }); break;
      case 'reboot': t(110, { to: 620, dur: 0.6, gain: 0.13, type: 'triangle' }); [0.55, 0.68].forEach((d, i) => t(880 + i * 220, { dur: 0.1, gain: 0.07, when: now + d })); break;
      case 'ventWarn': n({ dur: 0.65, gain: 0.09, type: 'highpass', freq: 1200, to: 4200, attack: 0.4 }); break;
      case 'ventActive': n({ dur: 1.05, gain: 0.17, freq: 1500, attack: 0.05 }); break;
      case 'pressWarn': t(92, { to: 118, dur: 0.75, gain: 0.12, type: 'sawtooth', filter: 700, attack: 0.2 }); break;
      case 'pressSlam': n({ dur: 0.35, gain: 0.3, freq: 300 }); t(70, { to: 36, dur: 0.35, gain: 0.3 }); break;
      case 'shutter': n({ dur: 1.0, gain: 0.1, type: 'bandpass', freq: 380, q: 2, attack: 0.15 }); t(64, { dur: 0.9, gain: 0.1, type: 'square', filter: 300 }); break;
      case 'seamBreak': n({ dur: 0.35, gain: 0.22, type: 'highpass', freq: 2400 }); [2100, 2700, 3300, 1800].forEach((f, i) => t(f, { dur: 0.22, gain: 0.06, when: now + i * 0.035, echo: true })); break;
      case 'platformPower': t(90, { to: 180, dur: 0.8, gain: 0.14, type: 'sawtooth', filter: 600, attack: 0.1 }); break;
      case 'liftStart': t(52, { to: 74, dur: 3.5, gain: 0.22, type: 'sawtooth', filter: 260, attack: 0.4 }); n({ dur: 3.5, gain: 0.08, freq: 240, attack: 0.5 }); break;
      case 'liftMove': t(70, { to: 96, dur: 5.6, gain: 0.18, type: 'triangle', attack: 0.6 }); n({ dur: 5.6, gain: 0.05, type: 'bandpass', freq: 600, attack: 0.5 }); break;
      case 'surface':
        [48, 55, 60, 64, 67, 72].forEach((m, i) => t(midi(m), { dur: 4.5, gain: 0.07, attack: 0.9, when: now + i * 0.22, type: i < 3 ? 'triangle' : 'sine', echo: true }));
        break;
      case 'splash': n({ dur: 0.6, gain: 0.25, freq: 2200, to: 300 }); break;
      case 'crush': n({ dur: 0.4, gain: 0.3, freq: 500 }); t(120, { to: 30, dur: 0.45, gain: 0.3, type: 'square', filter: 400 }); break;
      default: break;
    }
  }

  handleEvent(ev, world) {
    if (!this.ready) return;
    const px = world.player.x;
    const at = ev.x === undefined ? undefined : this.place(ev.x, px);
    switch (ev.type) {
      case 'step': {
        const mat = ev.mat === 'metal' || ev.mat === 3 || ev.mat === 5 ? 'Metal' : ev.mat === 4 ? 'Crystal' : ev.mat === 2 || ev.mat === 6 ? 'Brick' : 'Stone';
        this.play(`step${mat}`);
        break;
      }
      case 'land': if (ev.speed > 4) this.play('land'); break;
      case 'shutter': this.play('shutter', at); break;
      case 'station': if (ev.changed) this.play('station'); break;
      case 'walljump': case 'jump': case 'dash': case 'dashStop': case 'pulse': case 'lowEnergy': case 'shield': case 'damage':
      case 'pickup': case 'place': case 'insert': case 'remove': case 'switch': case 'relay': case 'relayUnpowered':
      case 'archive': case 'cache': case 'skitterAlert': case 'skitterLunge': case 'droneAim': case 'droneFire': case 'boltHit':
      case 'sentinelWarning': case 'sentinelFire': case 'sentinelVent': case 'deflect': case 'stun': case 'disable':
      case 'shutdown': case 'reboot': case 'ventWarn': case 'ventActive': case 'pressWarn': case 'pressSlam': case 'seamBreak':
      case 'platformPower': case 'liftStart': case 'liftMove': case 'surface': case 'splash': case 'crush':
        this.play(ev.type, at);
        break;
      case 'placeFail': case 'blocked': case 'interactDenied': this.play('lowEnergy'); break;
      case 'cellReturn': this.play('remove', at); break;
      default: break;
    }
  }

  regionFor(world) {
    if (world.state === 'title') return 'title';
    if (world.state === 'complete' || (world.state === 'liftSequence' && world.stateTime > 4.5)) return 'surface';
    const x = world.player.x;
    return world.level.regions.find((r) => x >= r.x0 && x < r.x1)?.id ?? 'workshop';
  }

  loop(name, type, freq, q = 1) {
    if (!this.loops[name]) {
      const c = this.ctx;
      const src = c.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const gain = c.createGain();
      gain.gain.value = 0;
      src.connect(f);
      f.connect(gain);
      gain.connect(this.sfx);
      src.start();
      this.loops[name] = { src, gain };
    }
    return this.loops[name];
  }

  // Вызывается каждый кадр: непрерывные шумы и планирование музыки с ограниченным горизонтом.
  update(world) {
    if (!this.ready) return;
    const c = this.ctx;
    const p = world.player;
    const playing = world.state === 'play';
    const set = (loop, v) => loop.gain.gain.setTargetAtTime(v, c.currentTime, 0.08);
    set(this.loop('slide', 'bandpass', 1700, 1.2), playing && p.sliding ? 0.09 : 0);
    const region = this.regionFor(world);
    const nearWater = region === 'reservoir' && world.state !== 'title' ? Math.max(0, 1 - Math.abs(p.x - 107) / 18) : 0;
    set(this.loop('water', 'lowpass', 520), nearWater * 0.07);
    set(this.loop('machines', 'bandpass', 140, 3), region === 'foundry' ? 0.12 : 0);

    if (region !== this.region) {
      this.region = region;
      this.step = 0;
      this.nextNote = c.currentTime + 0.15;
    }
    const a = ARRANGEMENTS[region];
    const sixteenth = 60 / a.bpm / 2;
    if (this.nextNote < c.currentTime) this.nextNote = c.currentTime + 0.05; // без накопившейся очереди
    while (this.nextNote < c.currentTime + LOOKAHEAD) {
      this.schedule(a, this.step, this.nextNote, sixteenth);
      this.nextNote += sixteenth;
      this.step = (this.step + 1) % 64;
    }
  }

  schedule(a, step, when, len) {
    const bus = this.music;
    const i = step % 16;
    if (step % 32 === 0) {
      for (const semi of a.drone) {
        this.tone({ freq: midi(a.root + semi), type: 'triangle', dur: len * 33, gain: 0.085, attack: len * 6, when, bus, filter: 620 });
        this.tone({ freq: midi(a.root + semi) * 1.004, type: 'sine', dur: len * 33, gain: 0.05, attack: len * 8, when, bus });
      }
    }
    const note = a.melody[i];
    if (note !== null && note !== undefined && (step % 32 < 24 || a.melody.every((m) => m !== null))) {
      const freq = midi(a.root + note + (step >= 48 ? 2 : 0));
      if (a.bell) {
        this.tone({ freq: freq * 2, type: 'sine', dur: 1.2, gain: 0.045, when, bus, echo: true });
        this.tone({ freq: freq * 5.4, type: 'sine', dur: 0.4, gain: 0.008, when, bus });
      } else {
        this.tone({ freq, type: 'triangle', dur: len * 3, gain: 0.07, when, bus, filter: 1400, echo: true });
      }
    }
    if (a.kick.includes(i)) this.tone({ freq: 90, to: 40, dur: 0.22, gain: 0.16, when, bus });
    if (a.tick.includes(i)) this.noise({ dur: 0.04, gain: 0.035, type: 'highpass', freq: 5200, when, bus });
    if (a.clank?.includes(i) && step >= 32) this.tone({ freq: 523, type: 'square', dur: 0.18, gain: 0.025, when, bus, filter: 2400, echo: true });
  }
}
