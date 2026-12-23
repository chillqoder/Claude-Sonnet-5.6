// Авторский маршрут экспедиции: геометрия и размещение объектов — только данные.
// Все прямоугольники — полуинтервалы [x0, x1) × [y0, y1) в мировых единицах, ось y вверх.
import { Grid, MAT } from './grid.js';

export const LEVEL_WIDTH = 228;
export const LEVEL_HEIGHT = 68;

// Конструктор уровня. Им же пользуются тесты, чтобы собирать маленькие арены.
export function createLevelBuilder(width, height, fill = MAT.ROCK) {
  const grid = new Grid(width, height, fill);
  const data = {
    width,
    height,
    grid,
    spawn: { x: 2, y: 2 },
    startStation: null,
    seams: [],
    shutters: [],
    platforms: [],
    sockets: [],
    cells: [],
    switches: [],
    relays: [],
    stations: [],
    archives: [],
    caches: [],
    enemies: [],
    vents: [],
    presses: [],
    water: [],
    conduits: [],
    signs: [],
    lamps: [],
    cameraZones: [],
    regions: [],
    lift: null,
    killY: -3,
  };

  const api = {
    grid,
    data,
    carve: (x0, y0, x1, y1) => grid.carve(x0, y0, x1, y1),
    block: (x0, y0, x1, y1, mat = MAT.ROCK) => grid.fill(x0, y0, x1, y1, mat),
    grip: (x0, y0, x1, y1) => grid.setGrip(x0, y0, x1, y1),
    seam(id, kind, x0, y0, x1, y1) {
      const index = data.seams.length;
      data.seams.push({ id, kind, x0, y0, x1, y1 });
      grid.setSeam(index, x0, y0, x1, y1, kind === 'amber' ? MAT.SEAM_AMBER : MAT.SEAM_HIDDEN);
    },
    add(kind, item) {
      data[kind].push(item);
      return item;
    },
    build: () => data,
  };
  return api;
}

export function buildExpeditionLevel() {
  const L = createLevelBuilder(LEVEL_WIDTH, LEVEL_HEIGHT);
  const d = L.data;
  d.spawn = { x: 11.5, y: 12 };
  d.startStation = 'S0';

  buildWorkshop(L);
  buildReservoir(L);
  buildFoundry(L);
  buildAscent(L);

  d.regions = [
    { id: 'workshop', name: 'Buried Workshop', x0: 0, x1: 84 },
    { id: 'reservoir', name: 'Crystal Reservoir', x0: 84, x1: 136 },
    { id: 'foundry', name: 'Silent Foundry', x0: 136, x1: 192.5 },
    { id: 'ascent', name: 'Ascent Shaft', x0: 192.5, x1: LEVEL_WIDTH },
  ];

  // Рамки камеры: первая зона, содержащая ноги ILO; left/right/bottom/top — границы видимой области.
  d.cameraZones = [
    { id: 'workshop', x0: 0, x1: 84, y0: -10, y1: 40, left: 6, right: 92, bottom: 7, top: 22 },
    { id: 'reservoirDrop', x0: 84, x1: 90, y0: -10, y1: 40, left: 74, right: 100, bottom: 2, top: 24 },
    { id: 'reservoir', x0: 90, x1: 136, y0: -10, y1: 40, left: 83, right: 140, bottom: 2, top: 30 },
    { id: 'foundry', x0: 136, x1: 170, y0: -10, y1: 40, left: 132, right: 180, bottom: 5, top: 22 },
    { id: 'counterweight', x0: 170, x1: 193, y0: -10, y1: 40, left: 160, right: 198, bottom: 5, top: 23 },
    { id: 'ascent', x0: 193, x1: LEVEL_WIDTH, y0: -10, y1: 52, left: 189, right: 212, bottom: 12, top: 66 },
    { id: 'surface', x0: 193, x1: LEVEL_WIDTH, y0: 52, y1: 80, left: 196, right: 226, bottom: 50, top: 67 },
  ];

  return L.build();
}

// ---------------------------------------------------------------------------
// Регион 1: заброшенная мастерская. Обучение бегу, прыжку, рывку, импульсу и ячейкам.
function buildWorkshop(L) {
  const d = L.data;

  // W1 — отсек пробуждения: ступени и первый удерживаемый прыжок.
  L.carve(8, 12, 24, 20);
  L.block(16, 12, 18, 13, MAT.BRICK);
  L.block(18, 12, 20, 14, MAT.BRICK);
  L.block(22, 12, 24, 14, MAT.BRICK);

  // W2/W3 — кабельный зал и галерея скиттера.
  L.carve(24, 12, 64, 20);
  L.block(25, 15, 29, 16, MAT.SLAB); // полка с тайником

  // Маленький провал: безопасный, выход по ступеньке слева.
  L.carve(31, 9, 34, 12);
  L.block(31, 9, 32, 10, MAT.ROCK);

  // Учебный шов под низким потолком — перепрыгнуть нельзя.
  L.block(35, 16, 40, 20, MAT.BRICK);
  L.seam('training', 'amber', 37, 12, 38, 16);

  // Широкий разрыв (7 блоков) для прыжка с рывком; внизу — лестница назад.
  L.carve(41, 8, 48, 12);
  L.block(41, 8, 42, 10, MAT.ROCK);

  // Скрытая ниша обслуживания за трещиной в стенке разрыва.
  L.seam('alcove', 'hidden', 48, 8, 49, 10);
  L.carve(49, 8, 53, 10);

  // Проход в комнату контура.
  L.block(62, 16, 64, 20, MAT.BRICK);
  L.carve(64, 12, 81, 20);
  L.carve(81, 12, 84, 17);

  // home — камера, в пределах которой ячейку можно унести и вернуть без рывка.
  d.cells.push({ id: 'cellWorkshop', x: 66.5, y: 12, home: { x0: 47.9, x1: 81, y0: 11, y1: 22 } });
  d.sockets.push({ id: 'workshop', x: 71.5, y: 12, label: 'shutter' });
  d.shutters.push({
    id: 'workshopShutter', x: 74, y: 12, w: 1, h: 8,
    opens: { any: [{ socket: 'workshop' }, { relay: 'A' }] },
  });
  d.relays.push({ id: 'A', x: 77.5, y: 13.7, station: 'S1', focus: [81.5, 14.5] });
  d.shutters.push({ id: 'gateA', x: 81, y: 12, w: 1, h: 5, opens: { relay: 'A' } });

  d.stations.push({ id: 'S0', x: 11.5, y: 12 }, { id: 'S1', x: 79.5, y: 12 });

  d.enemies.push({ id: 'skitterWorkshop', type: 'skitter', x: 58, y: 12, minX: 55, maxX: 61.5 });

  d.archives.push({
    id: 'archive1', x: 51.4, y: 8, title: 'Maintenance Note',
    text: 'Day 41. The relays hum in three notes. When all three sing together the ascent lift wakes. If they ever fall silent, someone has to wake them one at a time.',
  });
  d.caches.push({ id: 'cache1', x: 27.5, y: 16 });

  d.signs.push(
    { x: 13.4, y: 16.4, text: 'A / D\nMove', touch: '\u25C0 \u25B6\nMove' },
    { x: 20.6, y: 17.6, text: 'SPACE \u2014 Jump\nHold for height', touch: 'JUMP\nHold for height' },
    { x: 31.8, y: 17.9, text: 'SHIFT \u2014 Dash\nShatters cracked amber', touch: 'DASH\nShatters cracked amber' },
    { x: 43.2, y: 17.6, text: 'Jump, then dash\nacross wide gaps' },
    { x: 50.8, y: 17.6, text: 'Q \u2014 Echo Pulse\nStuns machines\n50+ energy shields a hit', touch: 'PULSE\nStuns machines\n50+ energy shields a hit' },
    { x: 57.4, y: 17.6, text: 'Dash a stunned machine\nto disable it' },
    { x: 67.6, y: 17.6, text: 'E \u2014 Carry a cell\nto its socket', touch: 'USE\nCarry a cell to its socket' },
  );

  d.conduits.push(
    { id: 'workshopCircuit', points: [[71.5, 13.2], [71.5, 18.6], [74.5, 18.6]], power: { any: [{ socket: 'workshop' }, { relay: 'A' }] } },
    { id: 'relayA', points: [[77.5, 14.6], [77.5, 19.2], [81.5, 19.2], [84, 19.2]], power: { relay: 'A' } },
  );

  d.lamps.push(
    { x: 12, y: 18.2, color: 'warm' }, { x: 26, y: 19, color: 'warm' }, { x: 44.5, y: 19, color: 'warm' },
    { x: 51, y: 9.4, color: 'cyan' }, { x: 66, y: 18.5, color: 'warm' }, { x: 77.5, y: 16, color: 'cyan' },
  );
}

// ---------------------------------------------------------------------------
// Регион 2: кристальный резервуар. Стены, платформа над водой, скрытый проход, реле B.
function buildReservoir(L) {
  const d = L.data;

  L.carve(84, 6, 134, 28);
  L.block(84, 6, 86, 10, MAT.ROCK); // ступени спуска
  L.block(86, 6, 88, 8, MAT.ROCK);

  // Первая стенная шахта: безопасный пол под ней.
  L.block(91, 9, 92, 19, MAT.CRYSTAL);
  L.grip(91, 9, 92, 19);
  L.block(95, 9, 97, 16, MAT.CRYSTAL);
  L.grip(95, 9, 97, 16);

  // Верхняя полка с рубильником переправы.
  L.block(97, 15, 104, 16, MAT.SLAB);

  // Необязательная шахта к архиву на верхней полке.
  L.block(96, 18, 97, 27, MAT.CRYSTAL);
  L.grip(96, 18, 97, 27);
  L.block(100, 18, 101, 24, MAT.CRYSTAL);
  L.grip(100, 18, 101, 24);
  L.block(101, 23, 104, 24, MAT.SLAB);

  // Боковой проход за скрытой трещиной (выявляется импульсом).
  L.block(104, 15, 112, 16, MAT.ROCK);
  L.block(104, 19, 112, 21, MAT.ROCK);
  L.block(111, 16, 112, 19, MAT.ROCK);
  L.block(111, 21, 112, 28, MAT.ROCK); // каменный занавес: переправу нельзя перелететь
  L.seam('passage', 'hidden', 104, 16, 105, 19);

  // Глубокий канал с водой.
  L.carve(100, 1, 114, 6);
  d.water.push({ x0: 100, x1: 114, surface: 4.6, kill: 4.2 });

  d.platforms.push({
    id: 'crossing', w: 3, from: [100, 6], to: [111, 6], speed: 2.2, pause: 2.5,
    power: { switch: 'crossing' },
  });

  // Вторая шахта к площадке реле B.
  L.block(119, 9, 120, 15, MAT.CRYSTAL);
  L.grip(119, 9, 120, 15);
  L.block(123, 6, 134, 12, MAT.ROCK);
  L.grip(123, 6, 124, 12);

  // Проход в литейную.
  L.carve(134, 12, 137, 17);

  d.switches.push({ id: 'crossing', x: 102.5, y: 16, kind: 'power', label: 'Power Crossing' });
  d.relays.push({ id: 'B', x: 127.5, y: 13.6, station: 'S2', focus: [134.5, 14.5] });
  d.shutters.push({ id: 'gateB', x: 134, y: 12, w: 1, h: 5, opens: { relay: 'B' } });
  d.stations.push({ id: 'S2', x: 130.5, y: 12 });

  d.enemies.push({
    id: 'droneReservoir', type: 'drone',
    path: [[115.4, 10.5], [118.2, 10.5]], chamber: [113, 6, 126, 17],
  });

  d.archives.push({
    id: 'archive2', x: 102.6, y: 24, title: 'Reservoir Survey',
    text: 'The crystals answer a pulse the way a bell answers a tap. We tuned the little unit to the same note. It hears the station better than we do.',
  });
  d.caches.push({ id: 'cache2', x: 108.5, y: 16 });

  d.signs.push(
    { x: 87.0, y: 11.3, text: 'Ridged walls grip.\nHold toward one, then jump' },
    { x: 99.1, y: 17.0, text: 'Power the crossing' },
    { x: 115.8, y: 15.6, text: 'Pulse interrupts aim' },
  );

  d.conduits.push(
    { id: 'crossingPower', points: [[102.5, 16.9], [101.4, 16.9], [101.4, 12.5], [100.3, 8], [100.3, 6.2]], power: { switch: 'crossing' } },
    { id: 'relayB', points: [[127.5, 14.5], [127.5, 18.4], [134.5, 18.4], [138, 18.4]], power: { relay: 'B' } },
  );

  d.lamps.push(
    { x: 87, y: 14, color: 'cyan' }, { x: 98, y: 10, color: 'cyan' }, { x: 102, y: 21, color: 'cyan' },
    { x: 108.5, y: 18, color: 'cyan' }, { x: 116, y: 14, color: 'cyan' }, { x: 126, y: 17, color: 'cyan' },
  );
}

// ---------------------------------------------------------------------------
// Регион 3: безмолвная литейная. Заслонки с паром, пресс, страж, противовесный лифт, реле C.
function buildFoundry(L) {
  const d = L.data;

  // F1 — дорожка с паровыми соплами и прессом.
  L.carve(137, 12, 152, 20);
  d.vents.push(
    { id: 'vent1', x: 141, y: 12, w: 1, h: 3, offset: 0 },
    { id: 'vent2', x: 145, y: 12, w: 1, h: 3, offset: 1.65 },
  );
  d.presses.push({ id: 'press1', x: 148, w: 3, h: 3, yUp: 17, yDown: 12, offset: 0 });

  // F2 — коридор стража: укрытие, ниша, спуск в нижний проход.
  L.carve(152, 12, 165, 20);
  L.block(155, 12, 156, 14, MAT.METAL); // блок-укрытие
  L.block(157, 15, 159, 16, MAT.SLAB); // полка с тайником
  L.carve(158, 11, 160, 12); // безопасная ниша в полу
  L.block(165, 12, 167, 15, MAT.METAL); // корпус стража в стене
  d.enemies.push({
    id: 'sentinel', type: 'sentinel', x: 165, y: 12.85, dir: -1, range: 14,
    core: [164.75, 12.85], chamber: [150, 8, 166, 20],
  });
  L.carve(162, 8, 164, 12);
  L.block(162, 8, 163, 10, MAT.METAL);
  L.carve(164, 8, 172, 11);

  // F3 — противовесный зал.
  L.carve(170, 8, 172, 14);
  L.carve(172, 8, 175, 20); // шахта лифта
  L.carve(172, 7, 175, 8); // гнездо платформы
  L.carve(175, 8, 184, 14);
  L.carve(172, 15, 194, 20); // верхняя галерея

  d.sockets.push({ id: 'lift', x: 170.6, y: 8, label: 'lift' });
  d.cells.push({ id: 'cellFoundry', x: 179.5, y: 8, home: { x0: 162, x1: 192, y0: 6.5, y1: 22 } });
  d.platforms.push({
    id: 'counterweightLift', w: 3, from: [172, 8], to: [172, 15], speed: 2.0, pause: 2.5,
    power: { any: [{ socket: 'lift' }, { switch: 'latch' }] }, returnHome: true,
  });
  d.switches.push({ id: 'latch', x: 177, y: 15, kind: 'latch', label: 'Latch Counterweight' });
  d.shutters.push({
    id: 'galleryShutter', x: 180, y: 15, w: 1, h: 5,
    opens: { any: [{ switch: 'latch' }, { relay: 'C' }] },
  });
  d.sockets.push({ id: 'relay', x: 183.5, y: 15, label: 'relay' });
  d.relays.push({ id: 'C', x: 187, y: 16.6, station: 'S3', needsSocket: 'relay', focus: [192.5, 17.5] });
  d.shutters.push({ id: 'gateC', x: 192, y: 15, w: 1, h: 5, opens: { relay: 'C' } });

  // Служебная комната: открывается вторичной линией питания после защёлки.
  L.carve(184, 8, 189, 11);
  d.shutters.push({ id: 'serviceShutter', x: 183, y: 8, w: 1, h: 6, opens: { switch: 'latch' } });

  d.stations.push({ id: 'S3', x: 189.5, y: 15 });

  d.archives.push({
    id: 'archive3', x: 187, y: 8, title: 'Final Entry',
    text: 'Collapse at 03:10. Everyone rode up before the power failed. Leave the small one asleep on its charger. It knows what to do. Follow the light, ILO.',
  });
  d.caches.push({ id: 'cache3', x: 158, y: 16 }, { id: 'cache4', x: 185.2, y: 8 });

  d.signs.push(
    { x: 139, y: 17.6, text: 'Jets cycle:\nwait for the gap' },
    { x: 144.6, y: 18.6, text: 'Press ahead' },
    { x: 153.3, y: 17.7, text: 'Sentry: use cover.\nPulse its open core' },
    { x: 176, y: 12.4, text: 'Counterweight lift\nneeds power' },
  );

  d.conduits.push(
    { id: 'liftPower', points: [[170.6, 9], [170.6, 13.4], [172.2, 13.4]], power: { any: [{ socket: 'lift' }, { switch: 'latch' }] } },
    { id: 'latchLine', points: [[177, 16.4], [177, 19.3], [180.5, 19.3]], power: { switch: 'latch' } },
    { id: 'serviceLine', points: [[176.5, 15.9], [175.6, 13.4], [183.5, 13.4], [183.5, 12]], power: { switch: 'latch' } },
    { id: 'relayPower', points: [[183.5, 16.2], [183.5, 17.8], [187, 17.8]], power: { socket: 'relay' } },
    { id: 'relayC', points: [[187, 17.6], [187, 19.3], [192.5, 19.3], [196, 19.3]], power: { relay: 'C' } },
  );

  d.lamps.push(
    { x: 139, y: 18.5, color: 'warm' }, { x: 150, y: 16, color: 'hazard' }, { x: 160, y: 18.5, color: 'warm' },
    { x: 172, y: 12, color: 'warm' }, { x: 181, y: 12.5, color: 'warm' }, { x: 187, y: 10, color: 'cyan' },
    { x: 187, y: 18.5, color: 'cyan' },
  );
}

// ---------------------------------------------------------------------------
// Финальная шахта: стены, сервисная платформа, сопло, необязательный дрон и главный лифт.
function buildAscent(L) {
  const d = L.data;

  L.carve(194, 15, 207, 50);
  L.carve(201, 50, 205, 68);
  L.carve(205, 56, 228, 68);
  L.carve(188, 59, 201, 68);

  // Первая стенная секция.
  L.block(197, 18, 198, 28, MAT.METAL);
  L.grip(197, 18, 198, 28);
  L.block(201, 18, 202, 25, MAT.METAL);
  L.grip(201, 18, 202, 25);
  L.block(202, 24, 204, 25, MAT.SLAB);

  // Сервисная платформа и мостик.
  d.platforms.push({
    id: 'service', w: 3, from: [204, 25], to: [204, 33], speed: 2.0, pause: 2.2,
    power: { relay: 'C' },
  });
  L.block(194, 32, 204, 33, MAT.SLAB);
  d.vents.push({ id: 'vent3', x: 201.5, y: 33, w: 1, h: 3, offset: 0.8 });
  d.enemies.push({
    id: 'droneAscent', type: 'drone',
    path: [[198.4, 36.6], [200.6, 36.6]], chamber: [194, 33, 206, 40],
  });

  // Последний подъём по стенам к главному лифту.
  L.grip(193, 34, 194, 42);
  L.block(197, 35, 198, 42, MAT.METAL);
  L.grip(197, 35, 198, 42);
  L.block(198, 41, 201, 42, MAT.SLAB);
  L.block(205, 41, 207, 42, MAT.SLAB);

  d.lift = {
    x: 201, w: 4, y: 42, topY: 56,
    consoleX: 200.3, consoleY: 42,
    boarding: { x0: 200.7, x1: 204.8, y0: 41.5, y1: 43 },
  };

  d.stations.push({ id: 'S4', x: 195.8, y: 15 });

  d.signs.push(
    { x: 195.6, y: 18.8, text: 'Ascent' },
  );

  d.conduits.push(
    { id: 'ascentLine', points: [[194.4, 19.3], [194.4, 40], [199.8, 43.6], [200.3, 43.2]], power: { relay: 'C' } },
  );

  d.lamps.push(
    { x: 196, y: 22, color: 'warm' }, { x: 204.5, y: 29, color: 'warm' }, { x: 196, y: 37, color: 'warm' },
    { x: 203, y: 46, color: 'warm' }, { x: 203, y: 55, color: 'dawn' },
  );
}
