// Сборка воксельных моделей: список боксов → одна геометрия с цветами вершин.
import * as THREE from '../../vendor/three/three.module.js';

const FACES = [
  { n: [1, 0, 0], v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], v: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
const ORDER = [0, 1, 2, 0, 2, 3];
const UVS = [[0, 0], [1, 0], [1, 1], [0, 1]];

const tmp = new THREE.Color();

// Бокс: [cx, cy, cz, w, h, d, color]
export function boxesGeometry(boxes, { uv = false } = {}) {
  const positions = [];
  const normals = [];
  const colors = [];
  const uvs = [];
  for (const [cx, cy, cz, w, h, d, color] of boxes) {
    tmp.set(color);
    for (const face of FACES) {
      for (const i of ORDER) {
        const [x, y, z] = face.v[i];
        positions.push(cx + (x - 0.5) * w, cy + (y - 0.5) * h, cz + (z - 0.5) * d);
        normals.push(...face.n);
        colors.push(tmp.r, tmp.g, tmp.b);
        if (uv) uvs.push(...UVS[i]);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeBoundingSphere();
  return geo;
}

// Общие материалы для воксельных объектов (не уничтожаются при перезапуске).
export function createModelMaterials() {
  return {
    solid: new THREE.MeshLambertMaterial({ vertexColors: true }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    dim: new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x6a6f78 }),
  };
}

export function voxelMesh(boxes, material) {
  return new THREE.Mesh(boxesGeometry(boxes), material);
}

// Фасетный силуэт: ступенчатые боксы, имитирующие скруглённые/гранёные формы.
export function chamfered(cx, cy, cz, w, h, d, color, c = 0.04) {
  return [
    [cx, cy, cz, w, h - 2 * c, d - 2 * c, color],
    [cx, cy, cz, w - 2 * c, h, d - 2 * c, color],
    [cx, cy, cz, w - 2 * c, h - 2 * c, d, color],
  ];
}
