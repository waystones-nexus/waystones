import React from 'react';

interface ZoomRangeInputProps {
  label: string;
  minZoom?: number;
  maxZoom?: number;
  onChange: (range: { minZoom?: number; maxZoom?: number }) => void;
  /** The styling translations (t.styling). */
  st: Record<string, string>;
  /** Theme classes from LayerStyleEditor. */
  cls: Record<string, string>;
}

/** Parses a zoom field: empty means no limit; values are whole zoom levels, 0–24. */
const parseZoom = (value: string): number | undefined => {
  if (value.trim() === '') return undefined;
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(0, Math.min(24, n)) : undefined;
};

/**
 * "Visible from zoom … hidden from zoom …", MapLibre's convention. Whole zoom levels
 * only: QGIS's MapLibre style reader rounds layer zooms to integers.
 */
const ZoomRangeInput: React.FC<ZoomRangeInputProps> = ({ label, minZoom, maxZoom, onChange, st, cls }) => {
  const input = `w-full border rounded-xl px-3 py-2 text-xs font-bold outline-none transition-all ${cls.input}`;
  const microLabel = `text-[9px] font-black uppercase tracking-widest ${cls.label}`;
  const invalid = minZoom !== undefined && maxZoom !== undefined && maxZoom <= minZoom;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className={`text-[10px] font-black uppercase tracking-widest ${cls.label}`}>{label}</label>
        {(minZoom !== undefined || maxZoom !== undefined) && (
          <button onClick={() => onChange({ minZoom: undefined, maxZoom: undefined })} className="text-[9px] font-black uppercase tracking-widest text-indigo-500 hover:text-indigo-400">
            {st.zoomAlways || 'Any zoom'}
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className={microLabel}>{st.zoomFrom || 'From zoom'}</span>
          <input type="number" min={0} max={24} step={1} placeholder="0" value={minZoom ?? ''}
            onChange={e => onChange({ minZoom: parseZoom(e.target.value), maxZoom })} className={input} />
        </label>
        <label className="space-y-1">
          <span className={microLabel}>{st.zoomTo || 'Hidden from zoom'}</span>
          <input type="number" min={0} max={24} step={1} placeholder="–" value={maxZoom ?? ''}
            onChange={e => onChange({ minZoom, maxZoom: parseZoom(e.target.value) })}
            className={`${input} ${invalid ? 'border-red-400' : ''}`} />
        </label>
      </div>
      <p className="text-[10px] text-slate-400 italic px-1 leading-relaxed">{st.zoomHint}</p>
    </div>
  );
};

export default ZoomRangeInput;
