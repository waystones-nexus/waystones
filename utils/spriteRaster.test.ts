import { describe, it, expect } from 'vitest';
import { parseColor, rasterize, type RasterImage } from './spriteRaster';

const alphaAt = (img: RasterImage, x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];
const rgbAt = (img: RasterImage, x: number, y: number) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3)];

describe('rasterize: point shapes', () => {
  const square = { kind: 'shape', shape: 'square', radius: 5, color: '#ff0000', outlineColor: '#0000ff', outlineWidth: 1 } as const;

  it('sizes the image to the shape plus its outline, scaled by the pixel ratio', () => {
    // 2 × (radius + half the outline + 1 px margin)
    expect(rasterize(square, 1).width).toBe(13);
    expect(rasterize(square, 2).width).toBe(24);
    expect(rasterize(square, 2).data.length).toBe(24 * 24 * 4);
  });

  it('fills the inside, draws the outline on the edge and leaves the corners clear', () => {
    const img = rasterize(square, 1);
    expect(rgbAt(img, 6, 6)).toEqual([255, 0, 0]);
    expect(alphaAt(img, 6, 6)).toBe(255);
    expect(rgbAt(img, 6, 1)).toEqual([0, 0, 255]); // top edge at y = 6.5 − 5
    expect(rgbAt(img, 6, 2)).toEqual([255, 0, 0]);
    expect(alphaAt(img, 0, 0)).toBe(0);
  });

  it('draws a star point up: the top centre is set, the top corners are not', () => {
    const img = rasterize({ ...square, shape: 'star', radius: 10, outlineWidth: 0 }, 1);
    const c = img.width / 2;
    expect(alphaAt(img, Math.floor(c), Math.floor(c - 8))).toBeGreaterThan(0);
    expect(alphaAt(img, Math.floor(c - 8), Math.floor(c - 8))).toBe(0);
  });

  it('draws a triangle point up', () => {
    const img = rasterize({ ...square, shape: 'triangle', radius: 10, outlineWidth: 0 }, 1);
    const c = Math.floor(img.width / 2);
    expect(alphaAt(img, c, c + 8)).toBe(255);
    expect(alphaAt(img, c - 8, c - 8)).toBe(0);
  });
});

describe('rasterize: hatch patterns', () => {
  const hatch = (h: string, spacing = 8, thickness = 1) =>
    rasterize({ kind: 'hatch', hatch: h as any, color: '#008000', spacing, thickness }, 1);

  it('repeats horizontal lines once per spacing, transparent between them', () => {
    const img = hatch('horizontal');
    expect([img.width, img.height]).toEqual([8, 8]);
    expect(alphaAt(img, 3, 0)).toBeGreaterThan(0);
    expect(alphaAt(img, 3, 4)).toBe(0);
    expect(rgbAt(img, 3, 0)).toEqual([0, 128, 0]);
  });

  it('draws vertical lines for vertical and both for cross', () => {
    expect(alphaAt(hatch('vertical'), 0, 3)).toBeGreaterThan(0);
    expect(alphaAt(hatch('vertical'), 4, 3)).toBe(0);
    const cross = hatch('cross');
    expect(alphaAt(cross, 0, 3)).toBeGreaterThan(0);
    expect(alphaAt(cross, 3, 0)).toBeGreaterThan(0);
    expect(alphaAt(cross, 4, 4)).toBe(0);
  });

  it('makes diagonal tiles spacing·√2 wide so the lines continue across tiles', () => {
    const img = hatch('b_diagonal');
    expect(img.width).toBe(11);
    // b_diagonal is "/": x + y constant. The pixel at (0, 0) and the one at the
    // opposite corner lie on lines.
    expect(alphaAt(img, 0, 0)).toBeGreaterThan(0);
    expect(alphaAt(img, 10, 10)).toBeGreaterThan(0);
    const f = hatch('f_diagonal');
    // f_diagonal is "\": y − x constant, so the main diagonal is one line.
    expect(alphaAt(f, 5, 5)).toBeGreaterThan(0);
    expect(alphaAt(f, 0, 5)).toBe(0);
  });
});

describe('parseColor', () => {
  it('reads the colour forms the editor and the QGIS plugin write', () => {
    expect(parseColor('#f00')).toEqual([255, 0, 0, 255]);
    expect(parseColor('#00ff0080')).toEqual([0, 255, 0, 128]);
    expect(parseColor('rgba(1, 2, 3, 0.5)')).toEqual([1, 2, 3, 128]);
    expect(parseColor('nonsense')).toEqual([204, 204, 204, 255]);
  });
});
