// Ввод: свежие нажатия, отпускание при переходах, сенсорные указатели.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.Element ??= class {};
const { Input } = await import('../src/input.js');

const key = (code, extra = {}) => ({ code, repeat: false, target: null, preventDefault() { this.prevented = true; }, ...extra });

test('нажатие учитывается один раз, автоповтор игнорируется, клавиша не прокручивает страницу', () => {
  const input = new Input();
  const e = key('Space');
  input.keyDown(e);
  assert.equal(e.prevented, true);
  input.keyDown(key('Space', { repeat: true }));
  const first = input.sample();
  assert.equal(first.jumpPressed, true);
  assert.equal(first.jump, true);
  const second = input.sample();
  assert.equal(second.jumpPressed, false);
  assert.equal(second.jump, true, 'удержание остаётся');
  input.keyUp(key('Space'));
  assert.equal(input.sample().jump, false);
});

test('releaseAll отпускает удерживаемое, пока клавишу не нажмут заново', () => {
  const input = new Input();
  input.keyDown(key('KeyD'));
  assert.equal(input.sample().right, true);
  input.releaseAll();
  assert.equal(input.sample().right, false);
  input.keyUp(key('KeyD'));
  input.keyDown(key('KeyD'));
  assert.equal(input.sample().right, true);
});

test('пауза, подтверждение и повтор уходят в интерфейс, а не в симуляцию', () => {
  const input = new Input();
  const seen = [];
  input.onPress = (a) => seen.push(a);
  for (const code of ['KeyP', 'Escape', 'Enter', 'KeyR']) input.keyDown(key(code));
  assert.deepEqual(seen, ['pause', 'pause', 'confirm', 'retry']);
  const s = input.sample();
  assert.equal(s.retryPressed, false);
});

test('мультитач: кнопки независимы, отмена указателя отпускает', () => {
  const input = new Input();
  input.pointerDown(1, 'right');
  input.pointerDown(2, 'jump');
  const s = input.sample();
  assert.ok(s.right && s.jump && s.jumpPressed);
  input.pointerUp(2);
  assert.ok(input.sample().right);
  assert.equal(input.sample().jump, false);
  input.pointerUp(1);
  assert.equal(input.sample().right, false);
});
