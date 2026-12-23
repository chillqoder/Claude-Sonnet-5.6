// Статическая сетка уровня: материал тайла, признак «цепкой» стены и принадлежность к шву.
// Тайл (x, y) занимает [x, x+1] × [y, y+1], ось y направлена вверх.
export const MAT = Object.freeze({
  AIR: 0,
  ROCK: 1,
  BRICK: 2,
  METAL: 3,
  CRYSTAL: 4,
  RUST: 5,
  SLAB: 6,
  SEAM_AMBER: 7,
  SEAM_HIDDEN: 8,
});

export class Grid {
  constructor(w, h, fill = MAT.ROCK) {
    this.w = w;
    this.h = h;
    this.mat = new Uint8Array(w * h).fill(fill);
    this.grip = new Uint8Array(w * h);
    this.seam = new Int16Array(w * h).fill(-1);
  }

  index(x, y) {
    return y * this.w + x;
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  material(x, y) {
    return this.inside(x, y) ? this.mat[this.index(x, y)] : MAT.AIR;
  }

  // Прямоугольники задаются полуинтервалами [x0, x1) × [y0, y1).
  rect(x0, y0, x1, y1, fn) {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        if (this.inside(x, y)) fn(this.index(x, y), x, y);
      }
    }
  }

  carve(x0, y0, x1, y1) {
    this.rect(x0, y0, x1, y1, (i) => {
      this.mat[i] = MAT.AIR;
      this.grip[i] = 0;
      this.seam[i] = -1;
    });
  }

  fill(x0, y0, x1, y1, mat = MAT.ROCK) {
    this.rect(x0, y0, x1, y1, (i) => {
      this.mat[i] = mat;
    });
  }

  setGrip(x0, y0, x1, y1) {
    this.rect(x0, y0, x1, y1, (i) => {
      this.grip[i] = 1;
    });
  }

  setSeam(seamIndex, x0, y0, x1, y1, mat) {
    this.rect(x0, y0, x1, y1, (i) => {
      this.mat[i] = mat;
      this.seam[i] = seamIndex;
    });
  }
}
