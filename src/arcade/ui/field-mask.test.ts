import { describe, expect, it } from 'vitest';
import { maskOutsideField, OUTSIDE_FILL } from './numbers';

describe('T-386: маска вокруг поля аркады', () => {
  it('закрывает четыре полосы вне поля и не трогает поле', () => {
    const rects: [number, number, number, number][] = [];
    const ctx = { fillStyle: '', fillRect: (x: number, y: number, w: number, h: number) => rects.push([x, y, w, h]) } as unknown as CanvasRenderingContext2D;
    const cell = 40;
    // поле 8×8, клетка (0,0) по центру в (60,160)
    maskOutsideField(ctx, 400, 600, (x, y) => ({ x: 60 + x * cell, y: 160 + y * cell }), cell, { w: 8, h: 8 });
    expect(ctx.fillStyle).toBe(OUTSIDE_FILL);
    expect(rects).toEqual([
      [0, 0, 400, 140],
      [0, 460, 400, 140],
      [0, 140, 40, 320],
      [360, 140, 40, 320],
    ]);
  });

  it('с отступом pad не обрезает края спрайтов по рамке поля', () => {
    const rects: [number, number, number, number][] = [];
    const ctx = { fillStyle: '', fillRect: (x: number, y: number, w: number, h: number) => rects.push([x, y, w, h]) } as unknown as CanvasRenderingContext2D;
    const cell = 40;
    maskOutsideField(ctx, 400, 600, (x, y) => ({ x: 60 + x * cell, y: 160 + y * cell }), cell, { w: 8, h: 8 }, 12);
    expect(rects).toEqual([
      [0, 0, 400, 128],
      [0, 472, 400, 128],
      [0, 128, 28, 344],
      [372, 128, 28, 344],
    ]);
  });
});
