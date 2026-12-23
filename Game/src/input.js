// Клавиатура и сенсорные кнопки. Свежие нажатия — отдельно от удержаний.
// Коды клавиш физические (e.code), поэтому раскладка не важна.
export const KEYMAP = Object.freeze({
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', KeyZ: 'jump',
  ShiftLeft: 'dash', ShiftRight: 'dash', KeyX: 'dash',
  KeyQ: 'pulse',
  KeyE: 'interact',
  KeyP: 'pause', Escape: 'pause',
  KeyR: 'retry',
  Enter: 'confirm', NumpadEnter: 'confirm',
});

export class Input {
  constructor() {
    this.codes = new Set(); // физически удерживаемые клавиши
    this.blocked = new Set(); // удержаны во время перехода — игнорируются до отпускания
    this.pointers = new Map(); // pointerId → действие сенсорной кнопки
    this.queue = new Set(); // свежие нажатия, ещё не переданные симуляции
    this.onPress = null; // интерфейсные действия (пауза, подтверждение)
    this.lastDevice = 'keyboard';
  }

  attach(target) {
    target.addEventListener('keydown', (e) => this.keyDown(e));
    target.addEventListener('keyup', (e) => this.keyUp(e));
  }

  keyDown(e) {
    const action = KEYMAP[e.code];
    if (!action || e.ctrlKey || e.metaKey || e.altKey) return;
    const onControl = e.target instanceof Element && e.target.closest('button, [role="button"], input');
    // Пробел на кнопке меню оставляем браузеру; на кнопках HUD он не должен «нажимать» их во время игры.
    const menuButton = onControl && !e.target.closest('#hud, #touch, #archive-card');
    if (!(menuButton && e.code === 'Space')) e.preventDefault();
    this.lastDevice = 'keyboard';
    if (e.repeat || this.codes.has(e.code)) return;
    this.codes.add(e.code);
    this.blocked.delete(e.code);
    if (action === 'pause' || action === 'confirm' || action === 'retry') this.onPress?.(action, e);
    else this.queue.add(action);
  }

  keyUp(e) {
    this.codes.delete(e.code);
    this.blocked.delete(e.code);
  }

  pointerDown(id, action) {
    this.lastDevice = 'touch';
    this.pointers.set(id, action);
    this.queue.add(action);
  }

  pointerUp(id) {
    this.pointers.delete(id);
  }

  isHeld(action) {
    for (const code of this.codes) if (!this.blocked.has(code) && KEYMAP[code] === action) return true;
    for (const a of this.pointers.values()) if (a === action) return true;
    return false;
  }

  // Ввод для одного шага симуляции; свежие нажатия расходуются один раз.
  sample() {
    const q = this.queue;
    const input = {
      left: this.isHeld('left') || q.has('left'),
      right: this.isHeld('right') || q.has('right'),
      jump: this.isHeld('jump') || q.has('jump'),
      jumpPressed: q.has('jump'),
      dashPressed: q.has('dash'),
      pulsePressed: q.has('pulse'),
      interactPressed: q.has('interact'),
      retryPressed: false,
    };
    q.clear();
    return input;
  }

  // Пауза, потеря фокуса, рестарт: всё отпускается, удерживаемое не «срабатывает» снова.
  releaseAll() {
    for (const code of this.codes) this.blocked.add(code);
    this.pointers.clear();
    this.queue.clear();
  }

  forgetKeys() {
    this.codes.clear();
    this.blocked.clear();
    this.pointers.clear();
    this.queue.clear();
  }
}
