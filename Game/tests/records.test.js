// Локальные рекорды: проверка данных, порядок сравнения, недоступное хранилище.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateRecords, emptyRecords, applyResult, loadRecords, saveRecords, safeStorage, loadSettings, formatTime, RECORDS_KEY,
} from '../src/records.js';

const memory = (initial = {}) => {
  const data = new Map(Object.entries(initial));
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
};

test('повреждённые и чужие данные игнорируются', () => {
  assert.deepEqual(loadRecords(memory({ [RECORDS_KEY]: '{oops' })), emptyRecords());
  assert.deepEqual(validateRecords({ version: 99, bestTime: 10 }), emptyRecords());
  assert.deepEqual(validateRecords({ version: 1, bestTime: -5, bestFullTime: 'x', fewest: { recoveries: -1, time: 3 } }), emptyRecords());
  assert.equal(validateRecords({ version: 1, bestTime: 120.5 }).bestTime, 120.5);
});

test('лучшее время, лучшее полное время и минимум восстановлений (при равенстве — время)', () => {
  let r = emptyRecords();
  ({ records: r } = applyResult(r, { time: 300, recoveries: 2, fullArchive: false }));
  assert.equal(r.bestTime, 300);
  assert.equal(r.bestFullTime, null);
  assert.deepEqual(r.fewest, { recoveries: 2, time: 300 });
  ({ records: r } = applyResult(r, { time: 400, recoveries: 0, fullArchive: true }));
  assert.equal(r.bestTime, 300);
  assert.equal(r.bestFullTime, 400);
  assert.deepEqual(r.fewest, { recoveries: 0, time: 400 });
  const same = applyResult(r, { time: 350, recoveries: 0, fullArchive: false });
  assert.deepEqual(same.records.fewest, { recoveries: 0, time: 350 });
  assert.equal(same.improved.fewest, true);
  assert.equal(same.improved.bestTime, false);
});

test('без хранилища работаем в памяти', () => {
  const broken = { setItem: () => { throw new Error('quota'); }, getItem: () => null, removeItem: () => {} };
  assert.equal(safeStorage(broken), null);
  assert.equal(saveRecords(null, emptyRecords()), false);
  assert.deepEqual(loadRecords(null), emptyRecords());
  assert.equal(loadSettings(null).touch, 'auto');
});

test('формат времени', () => {
  assert.equal(formatTime(0), '0:00.0');
  assert.equal(formatTime(75.45), '1:15.4');
  assert.equal(formatTime(NaN), '—');
});
