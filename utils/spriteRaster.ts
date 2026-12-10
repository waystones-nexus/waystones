/**
 * spriteRaster.ts — draws the sprite images the GL style refers to (point shapes
 * and hatch patterns, see glImages() in styleTranslator.ts) as RGBA pixels, without
 * a canvas, so the same code runs in the browser and on the server.
 *
 * Waystones Cloud keeps a copy in lib/tiles/spriteRaster.ts; keep the two in step.
 * Geometry follows the QGIS symbols the WMS draws (utils/deploy/qgis.ts): hatch
 * angles are counter-clockwise from horizontal, b_diagonal = 45°, f_diagonal = -45°.
 */
import type { ImageSpec } from './styleTranslator';

export interface RasterImage {
  width: number;
  height: number;
  /** Straight (not premultiplied) RGBA, row by row. */
  data: Uint8ClampedArray;
}

/** Subsamples per pixel along each axis, for anti-aliasing. */
const SS = 4;

const HATCH_ANGLES: Record<string, number[]> = {
  horizontal: [0],
  vertical: [90],
  cross: [0, 90],
  b_diagonal: [45],
  f_diagonal: [-45],
  diagonal_x: [45, -45],
};

export function rasterize(spec: ImageSpec, pixelRatio = 1): RasterImage {
  return spec.kind === 'shape' ? rasterizeShape(spec, pixelRatio) : rasterizeHatch(spec, pixelRatio);
}

type RGBA = [number, number, number, number];

/**
 * Pixels from a sampler that returns the colour at a point (or null for nothing).
 * Colours are averaged premultiplied over SS×SS samples, then un-premultiplied.
 */
function render(width: number, height: number, sample: (x: number, y: number) => RGBA | null): RasterImage {
  const data = new Uint8ClampedArray(width * height * 4);
  const n = SS * SS;
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = sample(px + (sx + 0.5) / SS, py + (sy + 0.5) / SS);
          if (!c) continue;
          const alpha = c[3] / 255;
          r += c[0] * alpha; g += c[1] * alpha; b += c[2] * alpha; a += alpha;
        }
      }
      const i = (py * width + px) * 4;
      if (a > 0) {
        data[i] = Math.round(r / a);
        data[i + 1] = Math.round(g / a);
        data[i + 2] = Math.round(b / a);
        data[i + 3] = Math.round((a / n) * 255);
      }
    }
  }
  return { width, height, data };
}

// ── Point shapes ───────────────────────────────────────────────────────────────

function rasterizeShape(spec: Extract<ImageSpec, { kind: 'shape' }>, ratio: number): RasterImage {
  const radius = Math.max(0.5, spec.radius) * ratio;
  const stroke = Math.max(0, spec.outlineWidth) * ratio;
  const size = Math.max(1, Math.ceil(2 * (radius + stroke / 2 + 1)));
  const c = size / 2;
  const polygon = shapePolygon(spec.shape, radius).map(([x, y]) => [x + c, y + c] as [number, number]);
  const fill = parseColor(spec.color);
  const outline = parseColor(spec.outlineColor);
  return render(size, size, (x, y) => {
    if (stroke > 0 && distanceToEdges(polygon, x, y) <= stroke / 2) return outline;
    return pointInPolygon(polygon, x, y) ? fill : null;
  });
}

/** Outline of a shape around (0, 0), y down, as the QGIS markers draw it. */
function shapePolygon(shape: string, r: number): Array<[number, number]> {
  if (shape === 'square') return [[-r, -r], [r, -r], [r, r], [-r, r]];
  if (shape === 'triangle') return [[0, -r], [r, r], [-r, r]];
  // Five-pointed star, point up; inner radius as QGIS's star marker.
  const points: Array<[number, number]> = [];
  const inner = r * 0.382;
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 === 0 ? r : inner;
    points.push([d * Math.cos(angle), d * Math.sin(angle)]);
  }
  return points;
}

function pointInPolygon(polygon: Array<[number, number]>, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distanceToEdges(polygon: Array<[number, number]>, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[j];
    const [bx, by] = polygon[i];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return best;
}

// ── Hatch patterns ─────────────────────────────────────────────────────────────

/**
 * One repeating tile of parallel lines, transparent between them. Diagonal tiles are
 * spacing·√2 wide (rounded to whole pixels, so the spacing shifts slightly) so the
 * lines meet across tile edges.
 */
function rasterizeHatch(spec: Extract<ImageSpec, { kind: 'hatch' }>, ratio: number): RasterImage {
  const angles = HATCH_ANGLES[spec.hatch] ?? [0];
  const spacing = Math.max(2, spec.spacing) * ratio;
  const half = (Math.max(0.25, spec.thickness) * ratio) / 2;
  const diagonal = angles.some(a => a % 90 !== 0);
  const tile = Math.max(2, Math.round(diagonal ? spacing * Math.SQRT2 : spacing));
  const period = diagonal ? tile / Math.SQRT2 : tile;
  const color = parseColor(spec.color);
  const normals = angles.map(a => [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)]);
  return render(tile, tile, (x, y) => {
    for (const [nx, ny] of normals) {
      const u = x * nx + y * ny;
      const m = ((u % period) + period) % period;
      if (Math.min(m, period - m) <= half) return color;
    }
    return null;
  });
}

// ── Colours ────────────────────────────────────────────────────────────────────

/** #rgb, #rrggbb, #rrggbbaa, rgb() and rgba(); anything else is mid grey. */
export function parseColor(input: string): RGBA {
  const s = (input || '').trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(s);
  if (m) return [...m[1]].map(h => parseInt(h + h, 16)).concat(255) as RGBA;
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
  if (m) {
    const v = m[1];
    return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16), m[2] ? parseInt(m[2], 16) : 255];
  }
  m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) {
    const [r, g, b, a = '1'] = m[1].split(/[\s,/]+/).filter(Boolean);
    return [Number(r), Number(g), Number(b), Math.round(Math.min(1, Number(a)) * 255)].map(v => (Number.isFinite(v) ? v : 0)) as RGBA;
  }
  return [204, 204, 204, 255];
}
