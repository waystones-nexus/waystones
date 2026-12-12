import React from 'react';
import type { Translations } from '../i18n/index';
import { Zap } from 'lucide-react';
import { DataModel, Layer } from '../types';
import { glLegend } from '../utils/styleTranslator';
import LegendSwatch from './LegendSwatch';

/** The class being edited: a category code, or an index into style.graduatedClasses. */
export type ActiveClass = { kind: 'category'; code: string } | { kind: 'graduated'; index: number };

interface StylePreviewProps {
  layer: Layer;
  t: Translations;
  /** Draw this class; without it, or when it no longer exists, the first class. */
  active?: ActiveClass;
  /** Called when a legend row is clicked. */
  onSelect?: (active: ActiveClass) => void;
}

const getDashArray = (type: string, width: number) => {
  const w = width || 2;
  switch (type) {
    case 'dashed': return `${w * 4}, ${w * 4}`;
    case 'dotted': return `${w}, ${w * 2}`;
    case 'dash-dot': return `${w * 6}, ${w * 2}, ${w}, ${w * 2}`;
    case 'dash-dot-dot': return `${w * 6}, ${w * 2}, ${w}, ${w * 1.5}, ${w}, ${w * 1.5}`;
    case 'long-dash': return `${w * 10}, ${w * 4}`;
    default: return 'none';
  }
};

const StylePreview: React.FC<StylePreviewProps> = ({ layer, t, active, onSelect }) => {
  if (!layer) return null;
  const style = layer.style;

  // Base properties
  let color = style.simpleColor || '#6366F1';
  let fillOpacity = style.fillOpacity !== undefined ? style.fillOpacity : 0.5;
  let pointOpacity = style.pointOpacity !== undefined ? style.pointOpacity : 1;
  let lineOpacity = style.lineOpacity !== undefined ? style.lineOpacity : 1;
  let lineWidth = style.lineWidth || 2;
  let pointSize = style.pointSize || 8;
  let pointShape = style.pointIcon || 'circle';
  let lineDash = style.lineDash || 'solid';
  let hatchStyle = style.hatchStyle || 'solid';
  let hatchSpacing = style.hatchSpacing || 6;
  let hatchThickness = style.hatchThickness || 1;
  const showOutline = style.showOutline !== false;

  // The legend lists every class in the order the map's legend uses (styleTranslator's
  // categories() and graduatedClasses()); `keys` says which class each row is.
  const legend = glLegend({ layers: [layer] } as unknown as DataModel)[0];
  let keys: ActiveClass[] = [];
  let cls: Record<string, any> | undefined;
  let drawn: ActiveClass | undefined;
  if (style.type === 'categorized' && style.propertyId) {
    const settings: Record<string, any> = style.categorizedSettings || {};
    const legacy = style.categorizedColors || {};
    const codes = [...new Set([...Object.keys(settings), ...Object.keys(legacy)])];
    keys = codes.map(code => ({ kind: 'category' as const, code }));
    const code = active?.kind === 'category' ? active.code : codes[0];
    if (code !== undefined) {
      cls = { ...settings[code], color: settings[code]?.color || legacy[code] || '#6366F1' };
      drawn = { kind: 'category', code };
    }
  } else if (style.type === 'graduated' && style.propertyId) {
    const classes = style.graduatedClasses ?? [];
    const order = classes.map((c, i) => ({ i, lower: Number(c.lower), upper: Number(c.upper) }))
      .filter(c => Number.isFinite(c.lower) && Number.isFinite(c.upper))
      .sort((a, b) => a.lower - b.lower)
      .map(c => c.i);
    keys = order.map(index => ({ kind: 'graduated' as const, index }));
    const index = active?.kind === 'graduated' && classes[active.index] ? active.index : order[0];
    if (index !== undefined) {
      cls = classes[index];
      drawn = { kind: 'graduated', index };
    }
  }
  const isDrawn = (k: ActiveClass) =>
    k.kind === 'category' ? drawn?.kind === 'category' && drawn.code === k.code
      : drawn?.kind === 'graduated' && drawn.index === k.index;
  if (cls) {
    if (cls.color) color = cls.color;
    if (cls.fillOpacity !== undefined) fillOpacity = cls.fillOpacity;
    if (cls.pointOpacity !== undefined) pointOpacity = cls.pointOpacity;
    if (cls.lineOpacity !== undefined) lineOpacity = cls.lineOpacity;
    if (cls.lineWidth !== undefined) lineWidth = cls.lineWidth;
    if (cls.pointSize !== undefined) pointSize = cls.pointSize;
    if (cls.pointIcon) pointShape = cls.pointIcon;
    if (cls.lineDash) lineDash = cls.lineDash;
    if (cls.hatchStyle) hatchStyle = cls.hatchStyle;
    if (cls.hatchSpacing !== undefined) hatchSpacing = cls.hatchSpacing;
    if (cls.hatchThickness !== undefined) hatchThickness = cls.hatchThickness;
  }
  const entries = legend && legend.entries.length > 1 && legend.entries.length === keys.length ? legend.entries : [];

  const isPoint = layer.geometryType.includes('Point');
  const isLine = layer.geometryType.includes('LineString');
  const isPolygon = layer.geometryType.includes('Polygon');
  const isCollection = layer.geometryType === 'GeometryCollection';

  const dashArray = getDashArray(lineDash, lineWidth);
  const s = hatchSpacing;
  const t_val = hatchThickness;



  return (
    <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 h-full flex flex-col items-center justify-center relative group min-h-[140px] md:min-h-[160px] shadow-inner">
      <div className="absolute top-3 left-3 flex items-center gap-1.5">
        <Zap size={10} className="text-indigo-500" />
        <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">{t.styling.preview}</span>
      </div>
      <svg viewBox="0 0 100 100" className="w-20 h-20 sm:w-32 sm:h-32 overflow-visible">
        <defs>
          {/* Straight patterns extended slightly past the box to avoid 1px anti-alias gaps */}
          <pattern id={`hatch-horizontal-${layer.id}`} width={s} height={s} patternUnits="userSpaceOnUse">
            <path d={`M -2 ${s / 2} H ${s + 2}`} stroke={color} strokeWidth={t_val} />
          </pattern>
          <pattern id={`hatch-vertical-${layer.id}`} width={s} height={s} patternUnits="userSpaceOnUse">
            <path d={`M ${s / 2} -2 V ${s + 2}`} stroke={color} strokeWidth={t_val} />
          </pattern>
          <pattern id={`hatch-cross-${layer.id}`} width={s} height={s} patternUnits="userSpaceOnUse">
            <path d={`M -2 ${s / 2} H ${s + 2} M ${s / 2} -2 V ${s + 2}`} stroke={color} strokeWidth={t_val} />
          </pattern>
          
          {/* Diagonal patterns rotated cleanly using patternTransform */}
          <pattern id={`hatch-b_diagonal-${layer.id}`} width={s} height={s} patternTransform="rotate(-45)" patternUnits="userSpaceOnUse">
            <path d={`M -2 ${s / 2} H ${s + 2}`} stroke={color} strokeWidth={t_val} />
          </pattern>
          <pattern id={`hatch-f_diagonal-${layer.id}`} width={s} height={s} patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
            <path d={`M -2 ${s / 2} H ${s + 2}`} stroke={color} strokeWidth={t_val} />
          </pattern>
          <pattern id={`hatch-diagonal_x-${layer.id}`} width={s} height={s} patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
            <path d={`M -2 ${s / 2} H ${s + 2} M ${s / 2} -2 V ${s + 2}`} stroke={color} strokeWidth={t_val} />
          </pattern>
        </defs>
        
        {(isPolygon || isCollection) && (
          <g transform={isCollection ? "translate(10,10) scale(0.8)" : ""}>
            <path d="M 20 20 L 80 20 L 90 80 L 10 90 Z" fill={hatchStyle !== 'solid' ? `url(#hatch-${hatchStyle}-${layer.id})` : color} fillOpacity={fillOpacity} />
            {showOutline && <path d="M 20 20 L 80 20 L 90 80 L 10 90 Z" fill="none" stroke={color} strokeWidth={lineWidth} strokeDasharray={dashArray} strokeLinejoin="round" strokeLinecap="round" />}
          </g>
        )}

        {(isLine || isCollection) && (
          <path d={isCollection ? "M 5 50 Q 50 10 95 50" : "M 10 70 Q 50 10 90 70"} fill="none" stroke={color} strokeWidth={lineWidth} strokeDasharray={dashArray} strokeLinecap="round" strokeLinejoin="round" opacity={lineOpacity} />
        )}
        {(isPoint || isCollection) && (
          <g transform={isCollection ? "translate(35,35) scale(0.3)" : ""} opacity={pointOpacity}>
            {pointShape === 'circle' && <circle cx="50" cy="50" r={pointSize} fill={color} />}
            {pointShape === 'square' && <rect x={50 - pointSize} y={50 - pointSize} width={pointSize * 2} height={pointSize * 2} fill={color} />}
            {pointShape === 'triangle' && <path d={`M 50 ${50 - (pointSize + 2)} L ${50 + (pointSize + 2)} ${50 + (pointSize + 2)} L ${50 - (pointSize + 2)} ${50 + (pointSize + 2)} Z`} fill={color} />}
            {pointShape === 'star' && <path d="M 50 35 L 53.09 43.1 L 62.36 43.1 L 54.81 48.2 L 57.9 56.3 L 50 51.2 L 42.1 56.3 L 45.19 48.2 L 37.64 43.1 L 46.91 43.1 Z" fill={color} transform={`translate(50, 50) scale(${pointSize / 8}) translate(-50, -50)`} />}
          </g>
        )}
        {style.labelSettings?.enabled && (
          <g>
            {/* Define a path for curved label preview if needed */}
            <defs>
              <path id="label-path-line" d="M 10 70 Q 50 10 90 70" />
            </defs>

            {(() => {
              const ls = style.labelSettings!;
              const mode = ls.placement || 'around';
              
              // Determine Y position based on placement and geometry
              let yPos = "95";
              if (isPoint && mode === 'over') yPos = "55";
              if (isPolygon) yPos = "60"; // Always inside for polygons in preview
              if (isCollection && mode === 'over') yPos = "50";

              const labelStyles: React.CSSProperties = {
                fontFamily: ls.fontFamily || 'Arial',
                fontSize: `${Math.min((ls.fontSize || 10) * 0.8, 14)}px`,
                fontWeight: 'bold',
              };

              const isCurved = isLine && mode === 'curved';

              return (
                <g>
                  {/* Halo / Buffer */}
                  {ls.haloEnabled && (
                    <text
                      x={isCurved ? undefined : "50"}
                      y={isCurved ? undefined : yPos}
                      textAnchor="middle"
                      style={{
                        ...labelStyles,
                        fill: ls.haloColor || '#ffffff',
                        stroke: ls.haloColor || '#ffffff',
                        strokeWidth: (ls.haloSize || 1) * 0.4,
                        strokeLinejoin: 'round'
                      }}
                    >
                      {isCurved ? (
                        <textPath href="#label-path-line" startOffset="50%">Label</textPath>
                      ) : 'Label'}
                    </text>
                  )}
                  {/* Main Label Text */}
                  <text
                    x={isCurved ? undefined : "50"}
                    y={isCurved ? undefined : yPos}
                    textAnchor="middle"
                    style={{
                      ...labelStyles,
                      fill: ls.color || '#000000'
                    }}
                  >
                    {isCurved ? (
                      <textPath href="#label-path-line" startOffset="50%">Label</textPath>
                    ) : 'Label'}
                  </text>
                </g>
              );
            })()}
          </g>
        )}
      </svg>

      {entries.length > 0 && (
        <ul className="mt-3 w-full max-h-32 overflow-y-auto custom-scrollbar space-y-1">
          {entries.map((e, i) => {
            const current = isDrawn(keys[i]);
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => onSelect?.(keys[i])}
                  aria-pressed={current}
                  className={`w-full flex items-center gap-2 px-1.5 py-0.5 rounded-md text-left text-[10px] font-bold transition-colors ${current ? 'bg-indigo-50 text-indigo-ink' : 'text-slate-500 hover:bg-slate-100'}`}
                >
                  <LegendSwatch entry={e} geometry={legend!.geometry} />
                  <span className="truncate" title={e.label}>{e.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default React.memo(StylePreview);