/**
 * styleTranslator.ts — Waystones layer styles → MapLibre GL style layers for the
 * project's vector tiles (PMTiles).
 *
 * Waystones Cloud keeps a copy of this code in lib/provisioner/style-generator.ts.
 * Keep the two in step: both test suites check their output against the same
 * fixture (utils/__fixtures__/gl-style-parity.json here, lib/provisioner/__fixtures__/
 * in Cloud — byte-identical copies). Change the code and the fixture in both repos.
 */
import { DataModel, Layer, LayerStyle } from '../types';

/** Glyphs of the OpenFreeMap basemaps both Waystones viewers draw on. */
export const GLYPHS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

/** OpenFreeMap serves only Noto Sans; any other font 404s and labels don't render. */
export const LABEL_FONT = ['Noto Sans Bold'];

const FALLBACK_COLOR = '#ccc';

/**
 * MapLibre GL layers for one model layer. `fieldMappings` (model property id →
 * source column, from the layer's source mapping) names the attributes as the tiles
 * carry them; the tile worker keeps the source's column names.
 */
export function translateToGLStyle(
  layer: Layer,
  sourceId: string,
  sourceLayer = toSafeName(layer.name),
  fieldMappings?: Record<string, string>,
): any[] {
  const style = layer.style;
  const isPoint = layer.geometryType.includes('Point');
  const isLine = layer.geometryType.includes('LineString');
  const isPolygon = layer.geometryType.includes('Polygon');
  if (!style || !(isPoint || isLine || isPolygon)) return [];

  const attr = (propertyId: string) => attributeName(layer, propertyId, fieldMappings);
  const base = (id: string, type: string) => ({ id: `${layer.id}-${id}`, type, source: sourceId, 'source-layer': sourceLayer });
  const layers: any[] = [];

  if (isPolygon) {
    layers.push({
      ...base('fill', 'fill'),
      paint: {
        'fill-color': colorExpression(style, attr),
        'fill-opacity': numberExpression(style, 'fillOpacity', 0.5, attr),
      },
    });
    if (style.showOutline !== false) {
      layers.push({
        ...base('outline', 'line'),
        paint: withDash({
          'line-color': colorExpression(style, attr),
          'line-width': numberExpression(style, 'lineWidth', 1, attr),
          'line-opacity': numberExpression(style, 'lineOpacity', 1, attr),
        }, style),
      });
    }
  } else if (isLine) {
    layers.push({
      ...base('line', 'line'),
      paint: withDash({
        'line-color': colorExpression(style, attr),
        'line-width': numberExpression(style, 'lineWidth', 2, attr),
        'line-opacity': numberExpression(style, 'lineOpacity', 1, attr),
      }, style),
    });
  } else {
    // Point outlines are a Waystones Cloud style option; open-source models lack them.
    const outline = style as LayerStyle & { outlineWidth?: number; outlineColor?: string };
    layers.push({
      ...base('point', 'circle'),
      paint: {
        'circle-color': colorExpression(style, attr),
        'circle-radius': numberExpression(style, 'pointSize', 5, attr),
        'circle-opacity': numberExpression(style, 'pointOpacity', 1, attr),
        'circle-stroke-width': outline.outlineWidth ?? 1,
        'circle-stroke-color': outline.outlineColor || '#ffffff',
      },
    });
  }

  const ls = style.labelSettings;
  if (ls?.enabled && ls.propertyId) {
    layers.push({
      ...base('label', 'symbol'),
      layout: {
        'text-field': ['get', attr(ls.propertyId)],
        'text-font': LABEL_FONT,
        'text-size': ls.fontSize || 12,
        'text-anchor': ls.placement === 'over' ? 'center' : 'top',
        'symbol-placement': isLine ? 'line' : 'point',
      },
      paint: {
        'text-color': ls.color || '#000000',
        'text-halo-color': ls.haloEnabled ? (ls.haloColor || '#ffffff') : 'transparent',
        'text-halo-width': ls.haloEnabled ? (ls.haloSize || 1) : 0,
      },
    });
  }

  return layers;
}

/**
 * The tile attribute a style property id refers to: the mapped source column, else
 * the property's name, else the id itself (some older models used names as ids).
 */
function attributeName(layer: Layer, propertyId: string, fieldMappings?: Record<string, string>): string {
  return fieldMappings?.[propertyId] || layer.properties?.find(p => p.id === propertyId)?.name || propertyId;
}

/** Categories with their settings; colors from the legacy categorizedColors fill in, as in the editor. */
function categories(style: LayerStyle): Array<[string, Record<string, any>]> {
  if (style.type !== 'categorized' || !style.propertyId) return [];
  const settings: Record<string, any> = style.categorizedSettings ?? {};
  const legacy = style.categorizedColors ?? {};
  const codes = [...new Set([...Object.keys(settings), ...Object.keys(legacy)])];
  return codes.map(code => [code, { ...settings[code], color: settings[code]?.color || legacy[code] }]);
}

/**
 * ['match', …] over the category codes. Codes are strings, while MVT keeps numbers as
 * numbers, so the attribute is compared as a string. With no categories there is
 * nothing to match (and a match needs at least one), so the plain value is used.
 */
function categoryMatch(style: LayerStyle, attr: (id: string) => string, output: (cat: Record<string, any>) => any, fallback: any): any {
  const cats = categories(style);
  if (cats.length === 0) return fallback;
  const expression: any[] = ['match', ['to-string', ['get', attr(style.propertyId!)]]];
  for (const [code, cat] of cats) expression.push(code, output(cat));
  expression.push(fallback);
  return expression;
}

function colorExpression(style: LayerStyle, attr: (id: string) => string): any {
  return categoryMatch(style, attr, cat => cat.color || FALLBACK_COLOR, style.simpleColor || FALLBACK_COLOR);
}

function numberExpression(style: LayerStyle, prop: keyof LayerStyle, defaultValue: number, attr: (id: string) => string): any {
  const plain = (style as any)[prop] ?? defaultValue;
  return categoryMatch(style, attr, cat => cat[prop] ?? plain, plain);
}

function withDash(paint: Record<string, any>, style: LayerStyle): Record<string, any> {
  const dash = dashArray(style);
  return dash ? { ...paint, 'line-dasharray': dash } : paint;
}

function dashArray(style: LayerStyle): number[] | undefined {
  switch (style.lineDash || 'solid') {
    case 'dashed': return [4, 4];
    case 'dotted': return [1, 2];
    case 'dash-dot': return [6, 2, 1, 2];
    case 'dash-dot-dot': return [6, 2, 1, 1.5, 1, 1.5];
    case 'long-dash': return [10, 4];
    default: return undefined;
  }
}

/**
 * All GL layers for a model, in its renderingOrder (layers not in it last), without
 * abstract or excluded layers. Source-layer names match what the tile worker writes.
 */
export function generateGLLayers(model: DataModel, sourceId: string, excludedLayerIds?: Set<string>): any[] {
  const sourceLayers = tileLayerNames(model.layers);
  const mappings = model.sourceConnection?.layerMappings ?? {};
  const order = model.renderingOrder;
  const sorted = [...model.layers];
  if (order) {
    const rank = (id: string) => (order.indexOf(id) === -1 ? 999 : order.indexOf(id));
    sorted.sort((a, b) => rank(a.id) - rank(b.id));
  }
  return sorted.flatMap(l =>
    l.isAbstract || excludedLayerIds?.has(l.id)
      ? []
      : translateToGLStyle(l, sourceId, sourceLayers.get(l.id), mappings[l.id]?.fieldMappings),
  );
}

/**
 * MVT layer name for each (non-abstract) model layer, keyed by layer id. Names that
 * sanitize to the same value get a numeric suffix, as the tile worker does.
 */
export function tileLayerNames(layers: Layer[]): Map<string, string> {
  const names = new Map<string, string>();
  const used = new Set<string>();
  for (const l of layers) {
    if (l.isAbstract) continue;
    const base = toSafeName(l.name);
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base}_${i}`;
    used.add(name);
    names.set(l.id, name);
  }
  return names;
}

/** Same as the tile worker's to_safe_name(). */
export function toSafeName(name: string): string {
  let safe = name.toLowerCase().replace(/[^a-z0-9]/g, '_');
  safe = safe.replace(/_+/g, '_');
  return safe.replace(/^_+|_+$/g, '') || 'layer';
}
