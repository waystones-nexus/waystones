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

type Shape = 'circle' | 'square' | 'triangle' | 'star';
type Hatch = 'horizontal' | 'vertical' | 'cross' | 'b_diagonal' | 'f_diagonal' | 'diagonal_x';

/**
 * An image the style refers to: a point shape other than a circle, or a polygon
 * hatch pattern. Sizes are CSS pixels; the sprite rasterizer draws them.
 */
export type ImageSpec =
  | { kind: 'shape'; shape: Exclude<Shape, 'circle'>; radius: number; color: string; outlineColor: string; outlineWidth: number }
  | { kind: 'hatch'; hatch: Hatch; color: string; spacing: number; thickness: number };

/** One legend row: a class of a categorized or graduated style, or the single symbol. */
export interface LegendEntry {
  label: string;
  color: string;
  shape?: Shape;
  hatch?: Hatch;
  dash?: string;
}

export interface LegendLayer {
  layerId: string;
  sourceLayer: string;
  title: string;
  geometry: 'point' | 'line' | 'polygon';
  entries: LegendEntry[];
}

/** The symbol settings that apply to one class of a layer (or to the whole layer). */
interface Resolved {
  color: string;
  shape: Shape;
  radius: number;
  outlineColor: string;
  outlineWidth: number;
  hatch: Hatch | 'solid';
  spacing: number;
  thickness: number;
  dash: string;
}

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
  const geometry = geometryKind(layer);
  if (!style || !geometry) return [];

  const attr = (propertyId: string) => attributeName(layer, propertyId, fieldMappings);
  const zoom = zoomRange(style.minZoom, style.maxZoom);
  const base = (id: string, type: string, filter: any = true) => ({
    id: `${layer.id}-${id}`, type, source: sourceId, 'source-layer': sourceLayer, ...zoom,
    ...(filter === true ? {} : { filter }),
  });
  const layers: any[] = [];

  if (geometry === 'polygon') {
    // Hatched classes draw their lines from a pattern image with no background, as
    // QGIS's line pattern fill does; the others keep a plain fill. Each pattern gets
    // its own layer with a fixed fill-pattern: QGIS's GL converter turns only a fixed
    // pattern into a raster fill, not one chosen by an expression.
    const solid = classFilter(style, attr, r => r.hatch === 'solid');
    if (solid !== false) {
      layers.push({
        ...base('fill', 'fill', solid),
        paint: {
          'fill-color': colorExpression(style, attr),
          'fill-opacity': numberExpression(style, 'fillOpacity', 0.5, attr),
        },
      });
    }
    hatchImages(style).forEach((id, i) => {
      layers.push({
        ...base(i === 0 ? 'hatch' : `hatch-${i + 1}`, 'fill',
          classFilter(style, attr, r => r.hatch !== 'solid' && imageId(hatchSpec(r)) === id)),
        paint: {
          'fill-pattern': id,
          'fill-opacity': numberExpression(style, 'fillOpacity', 0.5, attr),
        },
      });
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
  } else if (geometry === 'line') {
    layers.push({
      ...base('line', 'line'),
      paint: withDash({
        'line-color': colorExpression(style, attr),
        'line-width': numberExpression(style, 'lineWidth', 2, attr),
        'line-opacity': numberExpression(style, 'lineOpacity', 1, attr),
      }, style),
    });
  } else {
    // Circles stay circle layers; squares, triangles and stars are sprite images.
    const circles = classFilter(style, attr, r => r.shape === 'circle');
    const shaped = classFilter(style, attr, r => r.shape !== 'circle');
    if (circles !== false) {
      const outline = resolve(style);
      layers.push({
        ...base('point', 'circle', circles),
        paint: {
          'circle-color': colorExpression(style, attr),
          'circle-radius': numberExpression(style, 'pointSize', 5, attr),
          'circle-opacity': numberExpression(style, 'pointOpacity', 1, attr),
          'circle-stroke-width': outline.outlineWidth,
          'circle-stroke-color': outline.outlineColor,
        },
      });
    }
    if (shaped !== false) {
      layers.push({
        ...base('icon', 'symbol', shaped),
        layout: {
          'icon-image': classify(style, attr, r => (r.shape === 'circle' ? '' : imageId(shapeSpec(r)))),
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': numberExpression(style, 'pointOpacity', 1, attr),
        },
      });
    }
  }

  const ls = style.labelSettings;
  if (ls?.enabled && ls.propertyId) {
    const labelZoom = zoomRange(
      maxDefined(style.minZoom, ls.minZoom),
      minDefined(style.maxZoom, ls.maxZoom),
    );
    layers.push({
      ...base('label', 'symbol'),
      ...labelZoom,
      layout: {
        'text-field': ['get', attr(ls.propertyId)],
        'text-font': LABEL_FONT,
        'text-size': ls.fontSize || 12,
        ...labelPlacement(geometry, ls.placement),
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

function geometryKind(layer: Layer): LegendLayer['geometry'] | undefined {
  const g = layer.geometryType;
  if (g.includes('Polygon')) return 'polygon';
  if (g.includes('LineString')) return 'line';
  if (g.includes('Point')) return 'point';
  return undefined;
}

/**
 * Label layout per geometry and the editor's placement modes. Lines: "curved" follows
 * the line; "parallel" (the default) only takes near-straight stretches. Points:
 * "over" centres the label on the point, "around" puts it below. Polygons: centred.
 */
function labelPlacement(geometry: LegendLayer['geometry'], placement?: string): Record<string, any> {
  if (geometry === 'line') {
    return placement === 'curved'
      ? { 'symbol-placement': 'line' }
      : { 'symbol-placement': 'line', 'text-max-angle': 15 };
  }
  if (geometry === 'polygon') return { 'symbol-placement': 'point', 'text-anchor': 'center' };
  return { 'symbol-placement': 'point', 'text-anchor': placement === 'over' ? 'center' : 'top' };
}

/** MapLibre layer zoom range (minzoom shown, maxzoom hidden); omitted when unset. */
function zoomRange(min?: number, max?: number): Record<string, number> {
  const range: Record<string, number> = {};
  if (typeof min === 'number' && min > 0) range.minzoom = min;
  if (typeof max === 'number' && max < 24) range.maxzoom = max;
  return range;
}

const maxDefined = (a?: number, b?: number) => (a === undefined ? b : b === undefined ? a : Math.max(a, b));
const minDefined = (a?: number, b?: number) => (a === undefined ? b : b === undefined ? a : Math.min(a, b));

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

/** Graduated classes with numeric bounds, in ascending order. */
function graduatedClasses(style: LayerStyle): Array<Record<string, any> & { lower: number; upper: number }> {
  if (style.type !== 'graduated' || !style.propertyId) return [];
  return (style.graduatedClasses ?? [])
    .map(c => ({ ...c, lower: Number(c.lower), upper: Number(c.upper) }))
    .filter(c => Number.isFinite(c.lower) && Number.isFinite(c.upper))
    .sort((a, b) => a.lower - b.lower);
}

/** The classes of a style's renderer (none for a simple style). */
function classList(style: LayerStyle): Array<Record<string, any>> {
  return style.type === 'graduated' ? graduatedClasses(style) : categories(style).map(([, c]) => c);
}

/**
 * Symbol settings for a class: its own values, else the layer's, else the defaults the
 * GL layers have always used. Without a class, the layer's own (unclassified) symbol.
 */
function resolve(style: LayerStyle, cls?: Record<string, any>): Resolved {
  const s = style as LayerStyle & { outlineWidth?: number; outlineColor?: string };
  const c = cls ?? {};
  return {
    color: (cls ? c.color : s.simpleColor) || FALLBACK_COLOR,
    shape: c.pointIcon || s.pointIcon || 'circle',
    radius: c.pointSize ?? s.pointSize ?? 5,
    // Point outlines are a Waystones Cloud style option; open-source models lack them.
    outlineColor: s.outlineColor || '#ffffff',
    outlineWidth: s.outlineWidth ?? 1,
    hatch: c.hatchStyle || s.hatchStyle || 'solid',
    spacing: c.hatchSpacing ?? s.hatchSpacing ?? 6,
    thickness: c.hatchThickness ?? s.hatchThickness ?? 1,
    // GL draws the layer's dash for every class (see withDash), so the legend does too.
    dash: s.lineDash || 'solid',
  };
}

/**
 * An expression giving each feature its class's output, the unclassified symbol's
 * output for features in no class. Categorized: a ['match', …] over the codes, which
 * are strings while MVT keeps numbers as numbers, so the attribute is compared as a
 * string. Graduated: a ['case', …] over the class bounds, QGIS-style (lower < v <= upper,
 * the first class also takes v == lower); values that aren't numbers fall outside.
 * With no classes there is nothing to match (and a match needs at least one), so the
 * plain value is used.
 */
function classify(style: LayerStyle, attr: (id: string) => string, output: (r: Resolved, cls?: Record<string, any>) => any): any {
  const fallback = output(resolve(style));
  if (style.type === 'graduated') {
    const classes = graduatedClasses(style);
    if (classes.length === 0) return fallback;
    const a = attr(style.propertyId!);
    const value = ['to-number', ['get', a], classes[0].lower - 1];
    const expression: any[] = ['case', ['!', ['has', a]], fallback, ['<', value, classes[0].lower], fallback];
    for (const c of classes) expression.push(['<=', value, c.upper], output(resolve(style, c), c));
    expression.push(fallback);
    return expression;
  }
  const cats = categories(style);
  if (cats.length === 0) return fallback;
  const expression: any[] = ['match', ['to-string', ['get', attr(style.propertyId!)]]];
  for (const [code, cat] of cats) expression.push(code, output(resolve(style, cat), cat));
  expression.push(fallback);
  return expression;
}

/**
 * A filter for the features whose class passes `test`: true or false when all agree.
 * Written in forms QGIS's GL converter reads too (checked with QGIS 4.0.3): it drops
 * ['!', ['match', …]] and loses the attribute of a ['match', ['to-string', …]] filter,
 * but converts ['in', …], ['!', ['in', …]] and ['case', …]. Categorized: the codes
 * whose result differs from the unclassified features'. Graduated: the class case.
 */
function classFilter(style: LayerStyle, attr: (id: string) => string, test: (r: Resolved) => boolean): any {
  const results = [test(resolve(style)), ...classList(style).map(c => test(resolve(style, c)))];
  if (results.every(Boolean)) return true;
  if (!results.some(Boolean)) return false;
  if (style.type === 'graduated') return classify(style, attr, r => test(r));
  const others = test(resolve(style));
  const codes = categories(style).filter(([, cat]) => test(resolve(style, cat)) !== others).map(([code]) => code);
  const listed = ['in', ['to-string', ['get', attr(style.propertyId!)]], ['literal', codes]];
  return others ? ['!', listed] : listed;
}

/** The hatch images of a polygon style's classes (the unclassified symbol first), once each. */
function hatchImages(style: LayerStyle): string[] {
  const ids = [resolve(style), ...classList(style).map(c => resolve(style, c))]
    .filter(r => r.hatch !== 'solid')
    .map(r => imageId(hatchSpec(r)));
  return [...new Set(ids)];
}

function colorExpression(style: LayerStyle, attr: (id: string) => string): any {
  return classify(style, attr, r => r.color);
}

function numberExpression(style: LayerStyle, prop: keyof LayerStyle, defaultValue: number, attr: (id: string) => string): any {
  const plain = (style as any)[prop] ?? defaultValue;
  return classify(style, attr, (_r, cls) => (cls ? cls[prop] ?? plain : plain));
}

function withDash(paint: Record<string, any>, style: LayerStyle): Record<string, any> {
  const dash = dashArray(style.lineDash);
  return dash ? { ...paint, 'line-dasharray': dash } : paint;
}

function dashArray(lineDash?: string): number[] | undefined {
  switch (lineDash || 'solid') {
    case 'dashed': return [4, 4];
    case 'dotted': return [1, 2];
    case 'dash-dot': return [6, 2, 1, 2];
    case 'dash-dot-dot': return [6, 2, 1, 1.5, 1, 1.5];
    case 'long-dash': return [10, 4];
    default: return undefined;
  }
}

function shapeSpec(r: Resolved): ImageSpec {
  return { kind: 'shape', shape: r.shape as Exclude<Shape, 'circle'>, radius: r.radius, color: r.color, outlineColor: r.outlineColor, outlineWidth: r.outlineWidth };
}

function hatchSpec(r: Resolved): ImageSpec {
  return { kind: 'hatch', hatch: r.hatch as Hatch, color: r.color, spacing: r.spacing, thickness: r.thickness };
}

/** Deterministic sprite id for an image, e.g. "ws-star-5-e11d48-ffffff-1". */
export function imageId(spec: ImageSpec): string {
  const parts = spec.kind === 'shape'
    ? [spec.shape, spec.radius, spec.color, spec.outlineColor, spec.outlineWidth]
    : [spec.hatch, spec.spacing, spec.thickness, spec.color];
  return ['ws', ...parts].map(p => String(p).toLowerCase().replace(/[^a-z0-9.]/g, '')).join('-');
}

/** Non-abstract, non-excluded layers in the model's renderingOrder (others last). */
function drawnLayers(model: DataModel, excludedLayerIds?: Set<string>): Layer[] {
  const order = model.renderingOrder;
  const sorted = [...model.layers];
  if (order) {
    const rank = (id: string) => (order.indexOf(id) === -1 ? 999 : order.indexOf(id));
    sorted.sort((a, b) => rank(a.id) - rank(b.id));
  }
  return sorted.filter(l => !l.isAbstract && !excludedLayerIds?.has(l.id));
}

/**
 * All GL layers for a model, in its renderingOrder (layers not in it last), without
 * abstract or excluded layers. Source-layer names match what the tile worker writes.
 */
export function generateGLLayers(model: DataModel, sourceId: string, excludedLayerIds?: Set<string>): any[] {
  const sourceLayers = tileLayerNames(model.layers);
  const mappings = model.sourceConnection?.layerMappings ?? {};
  return drawnLayers(model, excludedLayerIds).flatMap(l =>
    translateToGLStyle(l, sourceId, sourceLayers.get(l.id), mappings[l.id]?.fieldMappings),
  );
}

/** The sprite images the model's GL layers refer to, keyed by imageId(). */
export function glImages(model: DataModel, excludedLayerIds?: Set<string>): Record<string, ImageSpec> {
  const images: Record<string, ImageSpec> = {};
  for (const layer of drawnLayers(model, excludedLayerIds)) {
    const geometry = geometryKind(layer);
    if (!layer.style || (geometry !== 'point' && geometry !== 'polygon')) continue;
    for (const r of [resolve(layer.style), ...classList(layer.style).map(c => resolve(layer.style, c))]) {
      const spec = geometry === 'point'
        ? (r.shape !== 'circle' ? shapeSpec(r) : undefined)
        : (r.hatch !== 'solid' ? hatchSpec(r) : undefined);
      if (spec) images[imageId(spec)] = spec;
    }
  }
  return images;
}

/**
 * Legend rows per drawn layer: one per class (categories labelled from an inline
 * codelist when there is one, graduated classes by their label or bounds), or a
 * single row for a simple style.
 */
export function glLegend(model: DataModel, excludedLayerIds?: Set<string>): LegendLayer[] {
  const sourceLayers = tileLayerNames(model.layers);
  const legend: LegendLayer[] = [];
  for (const layer of drawnLayers(model, excludedLayerIds)) {
    const geometry = geometryKind(layer);
    if (!layer.style || !geometry) continue;
    const entry = (label: string, r: Resolved): LegendEntry => ({
      label,
      color: r.color,
      ...(geometry === 'point' ? { shape: r.shape } : {}),
      ...(geometry === 'polygon' && r.hatch !== 'solid' ? { hatch: r.hatch } : {}),
      ...(geometry !== 'point' && r.dash !== 'solid' ? { dash: r.dash } : {}),
    });
    const style = layer.style;
    let entries: LegendEntry[];
    if (style.type === 'graduated' && graduatedClasses(style).length > 0) {
      entries = graduatedClasses(style).map(c => entry(c.label || `${c.lower} – ${c.upper}`, resolve(style, c)));
    } else if (categories(style).length > 0) {
      const property = layer.properties?.find(p => p.id === style.propertyId);
      const codelist = property?.fieldType?.kind === 'codelist' && property.fieldType.mode === 'inline' ? property.fieldType.values : [];
      const labelOf = (code: string) => codelist.find(v => v.code === code)?.label || code;
      entries = categories(style).map(([code, cat]) => entry(labelOf(code), resolve(style, cat)));
    } else {
      entries = [entry('', resolve(style))];
    }
    legend.push({ layerId: layer.id, sourceLayer: sourceLayers.get(layer.id)!, title: layer.title || layer.name, geometry, entries });
  }
  return legend;
}

/**
 * The tile attributes the GL layers read (the classified property and the label
 * property of each drawn layer), so tile generation can keep them.
 */
export function styledAttributes(model: DataModel, excludedLayerIds?: Set<string>): string[] {
  const mappings = model.sourceConnection?.layerMappings ?? {};
  const names = new Set<string>();
  for (const layer of drawnLayers(model, excludedLayerIds)) {
    const style = layer.style;
    if (!style) continue;
    const fields = mappings[layer.id]?.fieldMappings;
    if (classList(style).length > 0 && style.propertyId) names.add(attributeName(layer, style.propertyId, fields));
    if (style.labelSettings?.enabled && style.labelSettings.propertyId) names.add(attributeName(layer, style.labelSettings.propertyId, fields));
  }
  return [...names].sort();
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
