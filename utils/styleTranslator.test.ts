import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateGLLayers, tileLayerNames, translateToGLStyle, LABEL_FONT } from './styleTranslator';

// Waystones Cloud tests its copy of this translator against a byte-identical copy of
// this fixture (lib/provisioner/__fixtures__/gl-style-parity.json).
type ParityCase = { name: string; excludedLayerIds: string[]; model: any; expected: any[] };
const fixture: { sourceId: string; cases: ParityCase[] } = JSON.parse(
  readFileSync(join(__dirname, '__fixtures__', 'gl-style-parity.json'), 'utf8'),
);

describe('GL style parity fixture (shared with Waystones Cloud)', () => {
  it.each(fixture.cases)('$name', (c) => {
    const layers = generateGLLayers(c.model, fixture.sourceId, new Set(c.excludedLayerIds));
    expect(JSON.parse(JSON.stringify(layers))).toEqual(c.expected);
  });
});

const layer = (extra: Record<string, unknown>) =>
  ({ id: 'l', name: 'L', geometryType: 'Point', properties: [], style: { type: 'simple', simpleColor: '#123' }, ...extra }) as any;

describe('translateToGLStyle', () => {
  it('compares category codes as strings, since tiles keep numbers as numbers', () => {
    const [point] = translateToGLStyle(layer({
      properties: [{ id: 'p1', name: 'kind' }],
      style: { type: 'categorized', simpleColor: '#123', propertyId: 'p1', categorizedSettings: { '1': { color: '#f00' } } },
    }), 's');
    expect(point.paint['circle-color']).toEqual(['match', ['to-string', ['get', 'kind']], '1', '#f00', '#123']);
  });

  it('uses the plain value when a categorized style has no categories (a match needs at least one)', () => {
    const [point] = translateToGLStyle(layer({ style: { type: 'categorized', simpleColor: '#123', propertyId: 'p1' } }), 's');
    expect(point.paint['circle-color']).toBe('#123');
  });

  it('reads attributes by their mapped source column, then property name, then the raw id', () => {
    const style = { type: 'simple', simpleColor: '#123', labelSettings: { enabled: true, propertyId: 'p1' } };
    const label = (l: any, mappings?: Record<string, string>) => translateToGLStyle(l, 's', 'x', mappings)[1].layout['text-field'];
    expect(label(layer({ style, properties: [{ id: 'p1', name: 'road_name' }] }), { p1: 'ROAD_NAME' })).toEqual(['get', 'ROAD_NAME']);
    expect(label(layer({ style, properties: [{ id: 'p1', name: 'road_name' }] }))).toEqual(['get', 'road_name']);
    expect(label(layer({ style }))).toEqual(['get', 'p1']);
  });

  it('labels with a font the OpenFreeMap glyph server has', () => {
    const style = { type: 'simple', simpleColor: '#123', labelSettings: { enabled: true, propertyId: 'p1' } };
    expect(translateToGLStyle(layer({ style }), 's')[1].layout['text-font']).toEqual(LABEL_FONT);
    expect(LABEL_FONT).toEqual(['Noto Sans Bold']);
  });

  it('draws nothing for a layer without geometry', () => {
    expect(translateToGLStyle(layer({ geometryType: 'None' }), 's')).toEqual([]);
  });
});

describe('tileLayerNames', () => {
  it('suffixes names that collide after sanitizing, like the tile worker', () => {
    const names = tileLayerNames([layer({ id: 'a', name: 'Roads' }), layer({ id: 'b', name: 'roads!' })]);
    expect([...names.values()]).toEqual(['roads', 'roads_2']);
  });
});
