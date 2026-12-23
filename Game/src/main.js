// Точка входа: цикл с фиксированным шагом, связь симуляции с рендером, звуком, интерфейсом и вводом.
import { STEP, MAX_ACCUMULATED } from './config.js';
import { buildExpeditionLevel } from './sim/level.js';
import { createWorld } from './sim/world.js';
import { step, beginExpedition, pauseGame, resumeGame, retryCheckpoint, drainEvents, NO_INPUT } from './sim/game.js';
import { GameView } from './render/view.js';
import { AudioEngine } from './audio/audio.js';
import { UI } from './ui/ui.js';
import { Input } from './input.js';
import {
  safeStorage, loadRecords, saveRecords, loadSettings, saveSettings, applyResult,
} from './records.js';

const canvas = document.getElementById('game');
const level = buildExpeditionLevel();
const world = createWorld(level);
const storage = safeStorage();
let records = loadRecords(storage);
const settings = loadSettings(storage);
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
if (settings.reducedMotion === null) settings.reducedMotion = motionQuery.matches;

const input = new Input();
const audio = new AudioEngine();
let view = null;
let manual = false;
let sawTouch = window.matchMedia('(pointer: coarse)').matches;
let pendingResult = null;

const isTouch = () => settings.touch === 'on' || (settings.touch === 'auto' && sawTouch);

const ui = new UI({
  begin() {
    audio.unlock();
    audio.setPaused(false);
    input.releaseAll();
    ui.releaseTouch();
    beginExpedition(world);
    dispatch();
  },
  resume() {
    audio.setPaused(false);
    audio.unlock();
    input.releaseAll();
    resumeGame(world);
    dispatch();
  },
  pause() {
    if (pauseGame(world)) {
      input.releaseAll();
      ui.releaseTouch();
      audio.setPaused(true);
      dispatch();
    }
  },
  retry() {
    audio.setPaused(false);
    input.releaseAll();
    resumeGame(world);
    retryCheckpoint(world);
    dispatch();
  },
  restart() {
    this.begin();
  },
  toggle(option) {
    audio.unlock();
    if (option === 'sound') settings.muted = !settings.muted;
    if (option === 'motion') settings.reducedMotion = !settings.reducedMotion;
    if (option === 'touch') settings.touch = { auto: 'on', on: 'off', off: 'auto' }[settings.touch];
    applySettings();
    saveSettings(storage, settings);
  },
  touchDown(id, action) {
    audio.unlock();
    if (!sawTouch) {
      sawTouch = true;
      applySettings();
    }
    if (world.state === 'play') input.pointerDown(id, action);
  },
  touchUp(id) {
    input.pointerUp(id);
  },
});

function applySettings() {
  audio.setMuted(settings.muted);
  const touch = isTouch();
  ui.applySettings(settings);
  ui.setTouchMode(touch);
  if (view) {
    view.reducedMotion = settings.reducedMotion;
    view.setTouch(touch);
  }
  updateTouchVisibility();
}

function updateTouchVisibility() {
  ui.setTouchVisible(isTouch() && ['play', 'relayActivation', 'shutdown', 'reboot'].includes(world.state));
}

function dispatch() {
  for (const ev of drainEvents(world)) {
    view?.handleEvent(ev, world);
    audio.handleEvent(ev, world);
    ui.handleEvent(ev, world);
    if (ev.type === 'result') {
      const outcome = applyResult(records, ev.result);
      records = outcome.records;
      saveRecords(storage, records);
      pendingResult = { result: ev.result, improved: outcome.improved };
    }
    if (ev.type === 'complete' && pendingResult) {
      ui.showComplete(pendingResult.result, records, pendingResult.improved);
      ui.showTitleRecords(records);
    }
    // Переходы сцен отпускают удерживаемый ввод.
    if (['shutdown', 'relay', 'liftStart', 'complete', 'begin'].includes(ev.type)) {
      input.releaseAll();
      ui.releaseTouch();
    }
  }
}

const primaryButtons = { title: 'btn-begin', paused: 'btn-resume', complete: 'btn-new' };

input.onPress = (action, event) => {
  audio.unlock();
  if (action === 'pause') {
    if (world.state === 'paused') ui.h.resume();
    else ui.h.pause();
    return;
  }
  if (action === 'retry') {
    if (world.state === 'play') {
      retryCheckpoint(world);
      dispatch();
    }
    return;
  }
  // Enter: сфокусированная кнопка или главное действие оверлея.
  const focused = event.target instanceof HTMLButtonElement && event.target.offsetParent !== null ? event.target : null;
  if (focused && !focused.closest('#touch')) focused.click();
  else if (primaryButtons[world.state]) document.getElementById(primaryButtons[world.state]).click();
  else if (ui.archiveOpen) ui.dismissArchive();
};

input.attach(window);

function loseFocus() {
  input.forgetKeys();
  ui.releaseTouch();
  if (world.state !== 'title' && world.state !== 'complete') ui.h.pause();
}
window.addEventListener('blur', loseFocus);
window.addEventListener('pagehide', loseFocus);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    loseFocus();
    audio.setPaused(true);
  } else if (world.state !== 'paused') {
    audio.setPaused(false);
  }
});
window.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (e.pointerType === 'touch' && !sawTouch) {
    sawTouch = true;
    applySettings();
  }
});
window.addEventListener('keydown', () => audio.unlock());

function resize() {
  view?.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
}

try {
  view = new GameView(canvas, level);
} catch (error) {
  console.error(error);
  ui.fatal('DEEPWAKE needs WebGL. Enable hardware acceleration or try another browser.');
}

canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  ui.h.pause();
});

window.addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);

let last = performance.now();
let accumulator = 0;

function stepOnce(stepInput) {
  view.capture(world);
  step(world, stepInput);
  if (world.events.length) dispatch();
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  if (!manual && world.state !== 'paused' && world.state !== 'complete') {
    accumulator = Math.min(MAX_ACCUMULATED, accumulator + dt);
    while (accumulator >= STEP) {
      accumulator -= STEP;
      // Свежие нажатия вне обычной игры отбрасываются, чтобы не «сработать» позже.
      if (world.state === 'play') stepOnce(input.sample());
      else {
        input.queue.clear();
        stepOnce(NO_INPUT);
      }
      if (world.state === 'paused' || world.state === 'complete') break;
    }
  } else {
    accumulator = 0;
    input.queue.clear();
  }
  updateTouchVisibility();
  view.render(world, manual ? 1 : accumulator / STEP, dt);
  audio.update(world);
  ui.update(world, dt, project);
}

function project(x, y) {
  const v = view.rig.camera.position.clone().set(x, y, 0).project(view.rig.camera);
  return { x: ((v.x + 1) / 2) * canvas.clientWidth, y: ((1 - v.y) / 2) * canvas.clientHeight };
}

if (view) {
  applySettings();
  resize();
  view.reset(world);
  ui.showTitleRecords(records);
  requestAnimationFrame(frame);
}

// Детерминированный API для проверок; в интерфейсе игрока не показывается.
window.DEEPWAKE = Object.freeze({
  version: '1.0.0',
  world,
  get view() {
    return view;
  },
  audio,
  snapshot() {
    const p = world.player;
    return {
      state: world.state,
      x: +p.x.toFixed(3),
      y: +p.y.toFixed(3),
      energy: +p.energy.toFixed(1),
      integrity: p.integrity,
      carrying: p.carrying,
      relays: { ...world.relays },
      station: world.station,
      clock: +world.stats.clock.toFixed(2),
      recoveries: world.stats.recoveries,
    };
  },
  setManual(value) {
    manual = !!value;
  },
  step(n = 1, stepInput = NO_INPUT) {
    for (let i = 0; i < n; i++) stepOnce(typeof stepInput === 'function' ? stepInput(world) : stepInput);
  },
  // Прогоняет генератор ввода (например, tests/bot.js) синхронно, пока не выполнится until().
  drive(iterator, { maxSteps = 120000, until } = {}) {
    let steps = 0;
    while (steps < maxSteps) {
      const next = iterator.next();
      if (next.done) return { done: true, steps };
      stepOnce(next.value);
      steps += 1;
      if (until && until(world)) break;
    }
    return { done: false, steps };
  },
  begin: () => ui.h.begin(),
  pause: () => ui.h.pause(),
  resume: () => ui.h.resume(),
});
