// Личные рекорды и настройки: версионированный формат, проверка данных, работа без хранилища.
export const RECORDS_KEY = 'deepwake.records.v1';
export const SETTINGS_KEY = 'deepwake.settings.v1';
export const RECORDS_VERSION = 1;

export const emptyRecords = () => ({ version: RECORDS_VERSION, bestTime: null, bestFullTime: null, fewest: null });

const isTime = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e6;
const isCount = (v) => Number.isInteger(v) && v >= 0 && v < 1e6;

export function validateRecords(data) {
  const out = emptyRecords();
  if (!data || typeof data !== 'object' || data.version !== RECORDS_VERSION) return out;
  if (isTime(data.bestTime)) out.bestTime = data.bestTime;
  if (isTime(data.bestFullTime)) out.bestFullTime = data.bestFullTime;
  if (data.fewest && isCount(data.fewest.recoveries) && isTime(data.fewest.time)) {
    out.fewest = { recoveries: data.fewest.recoveries, time: data.fewest.time };
  }
  return out;
}

// Хранилище может быть запрещено (приватный режим, квота) — тогда только память.
export function safeStorage(candidate) {
  try {
    const storage = candidate ?? globalThis.localStorage;
    const probe = '__deepwake_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

function read(storage, key) {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(storage, key, value) {
  try {
    if (!storage) return false;
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadRecords(storage) {
  return validateRecords(read(storage, RECORDS_KEY));
}

export function saveRecords(storage, records) {
  return write(storage, RECORDS_KEY, records);
}

// Только завершённые экспедиции. Меньше восстановлений лучше; при равенстве — меньшее время.
export function applyResult(records, result) {
  const next = { ...records, fewest: records.fewest ? { ...records.fewest } : null };
  const improved = { bestTime: false, bestFullTime: false, fewest: false };
  if (!result || !isTime(result.time)) return { records: next, improved };
  if (next.bestTime === null || result.time < next.bestTime) {
    next.bestTime = result.time;
    improved.bestTime = true;
  }
  if (result.fullArchive && (next.bestFullTime === null || result.time < next.bestFullTime)) {
    next.bestFullTime = result.time;
    improved.bestFullTime = true;
  }
  const f = next.fewest;
  if (!f || result.recoveries < f.recoveries || (result.recoveries === f.recoveries && result.time < f.time)) {
    next.fewest = { recoveries: result.recoveries, time: result.time };
    improved.fewest = true;
  }
  return { records: next, improved };
}

export function loadSettings(storage) {
  const data = read(storage, SETTINGS_KEY) ?? {};
  return {
    muted: data.muted === true,
    reducedMotion: typeof data.reducedMotion === 'boolean' ? data.reducedMotion : null,
    touch: ['auto', 'on', 'off'].includes(data.touch) ? data.touch : 'auto',
  };
}

export function saveSettings(storage, settings) {
  return write(storage, SETTINGS_KEY, settings);
}

export function formatTime(seconds) {
  if (!isTime(seconds) && seconds !== 0) return '—';
  const tenths = Math.floor(seconds * 10 + 1e-6);
  const m = Math.floor(tenths / 600);
  const s = Math.floor((tenths % 600) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${tenths % 10}`;
}
