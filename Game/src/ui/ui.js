// HUD, подсказки, уведомления, оверлеи и сенсорные кнопки. Весь видимый текст — на английском.
import { TUNING as T } from '../config.js';
import { formatTime } from '../records.js';
import { losClear } from '../sim/physics.js';
import { enemyCenter } from '../sim/enemies.js';

const $ = (id) => document.getElementById(id);
const count = (o) => Object.values(o).filter(Boolean).length;

const KEYS_KEYBOARD = [
  ['A / D', 'Move'], ['Space / Z', 'Jump (hold higher)'], ['Shift / X', 'Dash'], ['Q', 'Echo pulse'],
  ['E', 'Interact / carry'], ['R', 'Retry checkpoint'], ['P / Esc', 'Pause'], ['Walls', 'Hold in, then jump'],
];
const KEYS_TOUCH = [
  ['◀ ▶', 'Move'], ['JUMP', 'Hold to jump higher'], ['DASH', 'Short dash'], ['PULSE', 'Echo pulse'],
  ['USE', 'Interact / carry'], ['Walls', 'Hold toward, then jump'],
];

const SHUTDOWN_REASONS = {
  damage: 'Integrity depleted',
  water: 'Lost in the deep channel',
  fall: 'Fell out of the chamber',
  crush: 'Caught by machinery',
  retry: 'Returning to the last station',
};

export class UI {
  constructor(handlers) {
    this.h = handlers;
    this.cache = {};
    this.toastQueue = [];
    this.toastT = 0;
    this.lastToast = { text: '', at: -9 };
    this.archiveT = 0;
    this.touchMode = false;
    this.settings = { muted: false, reducedMotion: false, touch: 'auto' };
    this.time = 0;
    this.confirmRestart = 0;
    this.bind();
  }

  bind() {
    const click = (id, fn) => $(id).addEventListener('click', (e) => {
      fn();
      // Чтобы пробел/Enter после закрытия оверлея не «нажимал» скрытую кнопку.
      if (e.currentTarget instanceof HTMLElement) e.currentTarget.blur();
    });
    click('btn-begin', () => this.h.begin());
    click('btn-resume', () => this.h.resume());
    click('btn-retry', () => this.h.retry());
    click('btn-restart', () => this.restartClicked());
    click('btn-new', () => this.h.begin());
    click('btn-pause', () => this.h.pause());
    click('btn-mute', () => this.h.toggle('sound'));
    click('btn-archive-close', () => this.dismissArchive());
    for (const b of document.querySelectorAll('[data-opt]')) {
      b.addEventListener('click', () => {
        this.h.toggle(b.dataset.opt);
        b.blur();
      });
    }
    for (const b of document.querySelectorAll('#touch button')) {
      const action = b.dataset.action;
      const down = (e) => {
        e.preventDefault();
        try {
          b.setPointerCapture(e.pointerId);
        } catch {
          /* указатель уже отпущен */
        }
        b.classList.add('active');
        this.h.touchDown(e.pointerId, action);
      };
      const up = (e) => {
        b.classList.remove('active');
        this.h.touchUp(e.pointerId);
      };
      b.addEventListener('pointerdown', down);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('lostpointercapture', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  restartClicked() {
    const b = $('btn-restart');
    if (this.confirmRestart > 0) {
      this.resetRestart();
      this.h.restart();
      return;
    }
    this.confirmRestart = 4;
    b.classList.add('confirm');
    b.firstChild.textContent = 'Confirm Restart? ';
  }

  resetRestart() {
    this.confirmRestart = 0;
    const b = $('btn-restart');
    b.classList.remove('confirm');
    b.firstChild.textContent = 'Restart Expedition ';
  }

  releaseTouch() {
    for (const b of document.querySelectorAll('#touch button.active')) b.classList.remove('active');
  }

  setTouchMode(touch) {
    this.touchMode = touch;
    document.body.classList.toggle('touch', touch);
    const rows = (touch ? KEYS_TOUCH : KEYS_KEYBOARD).map(([k, v]) => `<li><b>${k}</b>${v}</li>`).join('');
    $('title-keys').innerHTML = rows;
    $('pause-keys').innerHTML = rows;
    $('carry-text').textContent = touch ? 'Carrying a cell · USE sets it down' : 'Carrying a cell · E sets it down';
    $('archive-hint').textContent = touch ? '✕ to dismiss · read again from the pause menu' : 'Enter to dismiss · read again from the pause menu';
  }

  applySettings(settings) {
    this.settings = settings;
    const labels = {
      sound: settings.muted ? 'Sound: Off' : 'Sound: On',
      motion: settings.reducedMotion ? 'Reduced Motion: On' : 'Reduced Motion: Off',
      touch: `Touch Controls: ${{ auto: 'Auto', on: 'On', off: 'Off' }[settings.touch]}`,
    };
    for (const b of document.querySelectorAll('[data-opt]')) b.textContent = labels[b.dataset.opt];
    const mute = $('btn-mute');
    mute.textContent = settings.muted ? 'Muted' : 'Sound On';
    mute.setAttribute('aria-pressed', String(settings.muted));
  }

  showTitleRecords(records) {
    const rows = [
      ['Best Completion Time', records.bestTime === null ? '—' : formatTime(records.bestTime)],
      ['Best Full-Archive Time', records.bestFullTime === null ? '—' : formatTime(records.bestFullTime)],
      ['Fewest Recoveries', records.fewest === null ? '—' : `${records.fewest.recoveries} (${formatTime(records.fewest.time)})`],
    ];
    $('title-records').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  }

  showPauseArchives(world) {
    $('pause-archives').innerHTML = world.level.archives.map((a, i) => (world.archives[a.id]
      ? `<li class="found"><strong>${i + 1}. ${a.title}</strong>${a.text}</li>`
      : `<li>${i + 1}. Not yet recovered</li>`)).join('');
  }

  showComplete(result, records, improved) {
    const badge = $('complete-badge');
    badge.textContent = result.fullArchive
      ? 'Full Archive Recovery — every memory carried to the surface'
      : `Expedition Complete — ${result.archives} of ${result.archivesTotal} archives recovered`;
    badge.classList.toggle('full', result.fullArchive);
    const relays = Object.entries(result.relays).map(([id, on]) => `${id} ${on ? '●' : '○'}`).join('  ');
    const rows = [
      ['Expedition Time', formatTime(result.time)],
      ['Recoveries', result.recoveries],
      ['Archives Recovered', `${result.archives}/${result.archivesTotal}`],
      ['Salvage Caches', `${result.caches}/${result.cachesTotal}`],
      ['Machines Disabled', `${result.disabled}/${result.machinesTotal}`],
      ['Relays', relays],
    ];
    $('complete-stats').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    const mark = (flag) => (flag ? '<span class="new">New record</span> ' : '');
    const recordRows = [
      ['Best Completion Time', mark(improved.bestTime) + formatTime(records.bestTime ?? NaN)],
      ['Best Full-Archive Time', mark(improved.bestFullTime) + (records.bestFullTime === null ? '—' : formatTime(records.bestFullTime))],
      ['Fewest Recoveries', mark(improved.fewest) + (records.fewest ? records.fewest.recoveries : '—')],
    ];
    $('complete-records').innerHTML = recordRows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  }

  toast(text) {
    if (!text) return;
    if (this.lastToast.text === text && this.time - this.lastToast.at < 2) return;
    this.lastToast = { text, at: this.time };
    this.toastQueue = [text];
    this.toastT = 0;
  }

  showArchive(def) {
    $('archive-title').textContent = def.title;
    $('archive-text').textContent = def.text;
    $('archive-card').hidden = false;
    this.archiveT = 14;
  }

  dismissArchive() {
    this.archiveT = 0;
    $('archive-card').hidden = true;
  }

  get archiveOpen() {
    return !$('archive-card').hidden;
  }

  handleEvent(ev, world) {
    const messages = {
      shield: 'Shield absorbed the hit · −50 resonance',
      damage: 'Integrity damaged',
      lowEnergy: 'Not enough resonance',
      relayUnpowered: 'The relay node has no power',
      placeFail: 'No safe spot to set the cell down',
      cellReturn: 'The cell’s tether pulled it back to its cradle',
      blocked: 'Set the cell down to use the pulse',
      deflect: 'Armor closed — pulse the open core',
    };
    if (messages[ev.type]) this.toast(messages[ev.type]);
    switch (ev.type) {
      case 'lowEnergy': {
        const meter = $('meter');
        meter.classList.remove('shake');
        void meter.offsetWidth;
        meter.classList.add('shake');
        break;
      }
      case 'relay': this.toast(`Relay ${ev.id} online · checkpoint saved`); break;
      case 'station': if (ev.changed) this.toast('Station linked · progress saved'); break;
      case 'switch': this.toast(ev.id === 'latch' ? 'Counterweight latched' : 'Crossing powered'); break;
      case 'insert': this.toast('Socket powered'); break;
      case 'cache': this.toast(ev.gain > 0 ? `Salvage recovered · +${ev.gain} resonance` : 'Salvage recovered · resonance already full'); break;
      case 'disable': this.toast('Machine disabled'); break;
      case 'interactDenied':
        this.toast(ev.reason === 'relays' ? 'The lift needs relays A, B and C' : 'Step onto the lift platform');
        break;
      case 'archive': {
        const def = world.level.archives.find((a) => a.id === ev.id);
        if (def) this.showArchive(def);
        break;
      }
      case 'begin': this.dismissArchive(); this.toastQueue = []; this.toastT = 0; this.resetRestart(); break;
      case 'shutdown': this.dismissArchive(); break;
      case 'liftStart': this.dismissArchive(); $('toast').classList.remove('show'); this.toastQueue = []; this.toastT = 0; break;
      default: break;
    }
  }

  // Контекстная подсказка: только рядом с осмысленным взаимодействием.
  promptFor(world) {
    if (world.state !== 'play') return null;
    const p = world.player;
    const key = (kb, touch) => (this.touchMode ? touch : kb);
    const t = world.target;
    if (t && t.type !== 'place') {
      const quiet = t.type === 'console' && t.label === 'Lift Offline';
      return { key: key('E', 'USE'), text: quiet ? 'Lift Offline — restore all three relays' : t.label, x: t.x, y: t.y + 1.9, quiet };
    }
    if (p.carrying) {
      const relay = world.level.relays.find((r) => r.needsSocket && !world.relays[r.id] && Math.hypot(r.x - p.x, r.y - p.y) < 4);
      if (relay) return { key: '', text: 'Insert the cell to power this relay', x: relay.x, y: relay.y + 1, quiet: true };
      return null;
    }
    const pulseTarget = (x, y) => Math.hypot(x - p.x, y - (p.y + 0.9)) <= T.pulseRadius - 0.3 && losClear(world, p.x, p.y + 0.9, x, y);
    for (const r of world.level.relays) {
      if (world.relays[r.id] || !pulseTarget(r.x, r.y)) continue;
      if (r.needsSocket && !world.sockets[r.needsSocket].cell) return { key: '', text: 'Relay has no power — insert a cell', x: r.x, y: r.y + 1, quiet: true };
      return { key: key('Q', 'PULSE'), text: 'Echo Pulse', x: r.x, y: r.y + 1 };
    }
    for (const def of world.level.enemies) {
      const e = world.enemies[def.id];
      const c = enemyCenter(e, def);
      if (e.state === 'stunned' && Math.abs(c.x - p.x) < 4 && Math.abs(c.y - p.y - 0.75) < 2.5) {
        return { key: key('Shift', 'DASH'), text: 'Dash to disable', x: c.x, y: c.y + 1 };
      }
      if (e.type === 'sentinel' && e.state === 'venting' && pulseTarget(c.x, c.y)) {
        return { key: key('Q', 'PULSE'), text: 'Pulse the open core', x: c.x - 0.6, y: c.y + 1.4 };
      }
    }
    for (const seam of world.level.seams) {
      if (world.seams[seam.id]) continue;
      const near = Math.abs(p.x - (seam.x0 + seam.x1) / 2) < 3 && p.y < seam.y1 && p.y + 1.5 > seam.y0;
      if (near && (seam.kind === 'amber' || world.highlights[`seam:${seam.id}`])) {
        return { key: key('Shift', 'DASH'), text: 'Dash through the seam', x: (seam.x0 + seam.x1) / 2, y: seam.y1 + 0.6 };
      }
    }
    return null;
  }

  set(key, value, apply) {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    apply(value);
  }

  update(world, dt, project) {
    this.time += dt;
    const state = world.state;
    const p = world.player;

    this.set('hud', state !== 'title' && state !== 'complete', (v) => { $('hud').hidden = !v; });
    this.set('title', state === 'title', (v) => { $('title').hidden = !v; });
    this.set('pause', state === 'paused', (v) => {
      $('pause').hidden = !v;
      if (v) {
        this.showPauseArchives(world);
        this.resetRestart();
        // Повтор доступен только из обычной игры (не во время перезагрузки, реле или финала).
        $('btn-retry').disabled = world.pausedFrom !== 'play';
      }
    });
    this.set('complete', state === 'complete', (v) => { $('complete').hidden = !v; });
    this.set('recovery', state === 'shutdown' || state === 'reboot', (v) => { $('recovery').hidden = !v; });
    if (state === 'shutdown' || state === 'reboot') {
      this.set('reason', SHUTDOWN_REASONS[world.shutdownReason] ?? '', (v) => { $('recovery-reason').textContent = v; });
      const total = state === 'shutdown' ? (world.shutdownReason === 'retry' ? T.retryShutdownTime : T.shutdownTime) : T.rebootTime;
      const k = Math.min(1, world.stateTime / total);
      $('recovery-progress').style.width = `${Math.round((state === 'shutdown' ? k * 0.5 : 0.5 + k * 0.5) * 100)}%`;
    }
    if (this.confirmRestart > 0) {
      this.confirmRestart -= dt;
      if (this.confirmRestart <= 0) this.resetRestart();
    }

    this.set('integrity', p.integrity, (v) => {
      const el = $('integrity');
      [...el.children].forEach((seg, i) => seg.classList.toggle('off', i >= v));
      el.setAttribute('aria-label', `${v} of 3`);
    });
    this.set('energy', Math.floor(p.energy), (v) => {
      $('meter-fill').style.width = `${v}%`;
      $('energy-value').textContent = v;
      $('meter').setAttribute('aria-valuenow', v);
      $('meter').classList.toggle('low', v < T.pulseCost);
      $('cost-shield').classList.toggle('ready', v >= T.shieldCost);
    });
    for (const id of ['A', 'B', 'C']) {
      this.set(`relay${id}`, !!world.relays[id], (on) => {
        const el = document.querySelector(`[data-relay="${id}"]`);
        el.classList.toggle('on', on);
        el.setAttribute('aria-label', `Relay ${id} ${on ? 'online' : 'offline'}`);
      });
    }
    this.set('archives', count(world.archives), (v) => { $('archive-count').textContent = `${v}/${world.level.archives.length}`; });
    this.set('clock', formatTime(world.stats.clock), (v) => { $('clock').textContent = v; });
    this.set('carrying', !!p.carrying && state === 'play', (v) => { $('carry').hidden = !v; });
    // Значки способностей: ◆ готово, ◇ нет, приглушены при переноске ячейки.
    const dashState = p.carrying ? 'off' : p.dashAvailable && p.dashCd <= 0 ? 'ready' : 'wait';
    const pulseState = p.carrying ? 'off' : p.energy >= T.pulseCost && p.pulseCd <= 0 ? 'ready' : 'wait';
    for (const [id, value] of [['ab-dash', dashState], ['cost-pulse', pulseState]]) {
      this.set(id, value, (v) => {
        const el = $(id);
        el.classList.toggle('ready', v === 'ready');
        el.classList.toggle('off', v === 'off');
        el.title = v === 'off' ? 'Unavailable while carrying a cell' : '';
      });
    }
    this.set('touchDisabled', !!p.carrying, (v) => {
      for (const b of document.querySelectorAll('#touch [data-action="dash"], #touch [data-action="pulse"]')) b.classList.toggle('disabled', v);
    });

    // Подсказка над объектом, не перекрывая зоны приземления под ним.
    const prompt = this.promptFor(world);
    const el = $('prompt');
    if (!prompt) {
      el.hidden = true;
    } else {
      el.hidden = false;
      const html = prompt.key ? `<kbd>${prompt.key}</kbd>${prompt.text}` : prompt.text;
      this.set('promptHtml', html, (v) => { el.innerHTML = v; });
      el.classList.toggle('quiet', !!prompt.quiet);
      const at = project(prompt.x, prompt.y);
      const half = el.offsetWidth / 2 + 8;
      el.style.left = `${Math.max(half, Math.min(window.innerWidth - half, at.x))}px`;
      el.style.top = `${Math.max(100, Math.min(window.innerHeight - 40, at.y))}px`;
    }

    const toast = $('toast');
    if (this.toastQueue.length) {
      toast.textContent = this.toastQueue.shift();
      toast.classList.add('show');
      this.toastT = 2.4;
    } else if (this.toastT > 0 && state !== 'paused') {
      this.toastT -= dt;
      if (this.toastT <= 0) toast.classList.remove('show');
    }
    if (state === 'complete' || state === 'title') toast.classList.remove('show');

    if (this.archiveT > 0 && state === 'play') {
      this.archiveT -= dt;
      if (this.archiveT <= 0) this.dismissArchive();
    }
  }

  setTouchVisible(visible) {
    $('touch').hidden = !visible;
  }

  fatal(text) {
    $('title').hidden = true;
    $('hud').hidden = true;
    $('fatal').hidden = false;
    $('fatal-text').textContent = text;
  }
}
