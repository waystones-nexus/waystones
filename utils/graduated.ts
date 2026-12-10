/** Helpers for graduated styles in the editor (components/GraduatedStyleEditor.tsx). */
import type { GraduatedClass } from '../types';
import { hexToRgb } from './colorUtils';

const toHex = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');

/** `count` colours from `from` to `to`, evenly spaced in RGB. */
export function colorRamp(from: string, to: string, count: number): string[] {
  const a = hexToRgb(from), b = hexToRgb(to);
  return Array.from({ length: count }, (_, i) => {
    const t = count === 1 ? 0 : i / (count - 1);
    return `#${toHex(a.r + (b.r - a.r) * t)}${toHex(a.g + (b.g - a.g) * t)}${toHex(a.b + (b.b - a.b) * t)}`;
  });
}

/** `count` classes of equal width between min and max, coloured along a ramp. */
export function equalIntervalClasses(min: number, max: number, count: number, from: string, to: string): GraduatedClass[] {
  const width = (max - min) / count;
  const round = (v: number) => Number(v.toPrecision(6));
  return colorRamp(from, to, count).map((color, i) => ({
    lower: round(min + width * i),
    upper: i === count - 1 ? max : round(min + width * (i + 1)),
    color,
  }));
}
