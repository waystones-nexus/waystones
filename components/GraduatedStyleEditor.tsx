import React, { useState } from 'react';
import type { GraduatedClass, Layer, LayerStyle } from '../types';
import { equalIntervalClasses } from '../utils/graduated';

interface GraduatedStyleEditorProps {
  layer: Layer;
  onUpdate: (style: Partial<LayerStyle>) => void;
  /** The styling translations (t.styling). */
  st: Record<string, string>;
  /** Theme classes from LayerStyleEditor. */
  cls: Record<string, string>;
  /** Index of the class the preview draws, and a callback when a class row is touched. */
  active?: number;
  onActivate?: (index: number) => void;
  /** DOM id for a class row, so the preview's legend can scroll to it. */
  rowId?: (index: number) => string;
}

/**
 * Graduated renderer: a numeric field and its classes. The editor has no data, so
 * min and max for the equal-interval helper are typed in.
 */
const GraduatedStyleEditor: React.FC<GraduatedStyleEditorProps> = ({ layer, onUpdate, st, cls, active, onActivate, rowId }) => {
  const style = layer.style;
  const classes = style.graduatedClasses ?? [];
  const numericProps = layer.properties.filter(p =>
    p.fieldType.kind === 'primitive' && ['integer', 'number'].includes(p.fieldType.baseType));

  const [min, setMin] = useState('0');
  const [max, setMax] = useState('100');
  const [count, setCount] = useState(5);
  const [rampFrom, setRampFrom] = useState('#FEE2E2');
  const [rampTo, setRampTo] = useState('#B91C1C');

  const setClasses = (next: GraduatedClass[]) => onUpdate({ graduatedClasses: next });
  const updateClass = (i: number, patch: Partial<GraduatedClass>) =>
    setClasses(classes.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  const minN = Number(min), maxN = Number(max);
  const canMake = min.trim() !== '' && max.trim() !== '' && Number.isFinite(minN) && Number.isFinite(maxN) && maxN > minN;
  const numberInput = `w-full border rounded-lg px-2 py-1.5 text-xs font-bold outline-none transition-all ${cls.input}`;
  const microLabel = `text-[9px] font-black uppercase tracking-widest ${cls.label}`;

  return (
    <div className="space-y-5">
      <div>
        <label className={`text-[10px] font-black uppercase tracking-widest ${cls.label} block mb-3`}>{st.graduatedProperty || 'Numeric field'}</label>
        {numericProps.length > 0 ? (
          <select
            value={style.propertyId || ''}
            onChange={e => onUpdate({ propertyId: e.target.value })}
            className={`w-full border rounded-2xl px-5 py-4 text-sm font-bold outline-none focus:border-indigo-500 transition-all ${cls.select}`}
          >
            <option value="">-- {st.graduatedProperty || 'Numeric field'} --</option>
            {numericProps.map(p => <option key={p.id} value={p.id}>{p.title || p.name}</option>)}
          </select>
        ) : (
          <div className={`p-5 rounded-2xl border text-center ${cls.noCodelist}`}>
            <p className="text-xs font-bold italic">{st.noNumericProps || 'No number fields in this layer.'}</p>
          </div>
        )}
      </div>

      {style.propertyId && (
        <div className={`p-4 rounded-2xl border space-y-4 ${cls.categorizedBg}`}>
          {/* Equal-interval helper */}
          <div className="space-y-2">
            <span className={microLabel}>{st.equalInterval || 'Equal intervals'}</span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
              <label className="space-y-1"><span className={microLabel}>{st.intervalMin || 'Min'}</span>
                <input type="number" value={min} onChange={e => setMin(e.target.value)} className={numberInput} /></label>
              <label className="space-y-1"><span className={microLabel}>{st.intervalMax || 'Max'}</span>
                <input type="number" value={max} onChange={e => setMax(e.target.value)} className={numberInput} /></label>
              <label className="space-y-1"><span className={microLabel}>{st.intervalCount || 'Classes'}</span>
                <input type="number" min={1} max={12} value={count} onChange={e => setCount(Math.max(1, Math.min(12, parseInt(e.target.value, 10) || 1)))} className={numberInput} /></label>
              <div className="flex items-center gap-1.5" title={`${st.rampStart || 'From colour'} → ${st.rampEnd || 'To colour'}`}>
                <input type="color" value={rampFrom} onChange={e => setRampFrom(e.target.value)} className="w-8 h-8 rounded-lg bg-transparent border-none cursor-pointer" />
                <input type="color" value={rampTo} onChange={e => setRampTo(e.target.value)} className="w-8 h-8 rounded-lg bg-transparent border-none cursor-pointer" />
              </div>
              <button
                onClick={() => canMake && setClasses(equalIntervalClasses(minN, maxN, count, rampFrom, rampTo))}
                disabled={!canMake}
                className="px-3 py-2 bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-indigo-700 transition-colors disabled:opacity-40"
              >
                {st.makeClasses || 'Make classes'}
              </button>
            </div>
          </div>

          {/* Class table */}
          <div className="space-y-2">
            <span className={microLabel}>{st.graduatedClasses || 'Classes'}</span>
            {classes.map((c, i) => (
              <div
                key={i}
                id={rowId?.(i)}
                onFocusCapture={() => onActivate?.(i)}
                onPointerDownCapture={() => onActivate?.(i)}
                className={`grid grid-cols-[2rem_1fr_1fr_2fr_1.5rem] gap-2 items-center p-2 rounded-xl border ${cls.categorizedItem} ${active === i ? 'ring-2 ring-indigo-400' : ''}`}
              >
                <input type="color" value={c.color || '#6366F1'} onChange={e => updateClass(i, { color: e.target.value })} className="w-8 h-8 rounded-lg bg-transparent border-none cursor-pointer" />
                <input type="number" aria-label={st.classLower || 'From'} placeholder={st.classLower || 'From'} value={c.lower}
                  onChange={e => updateClass(i, { lower: Number(e.target.value) })} className={numberInput} />
                <input type="number" aria-label={st.classUpper || 'To'} placeholder={st.classUpper || 'To'} value={c.upper}
                  onChange={e => updateClass(i, { upper: Number(e.target.value) })} className={numberInput} />
                <input type="text" placeholder={st.classLabel || 'Legend label'} value={c.label ?? ''}
                  onChange={e => updateClass(i, { label: e.target.value || undefined })} className={numberInput} />
                <button
                  onClick={() => setClasses(classes.filter((_, j) => j !== i))}
                  className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors text-xs font-bold"
                  title="Remove"
                >×</button>
              </div>
            ))}
            <button
              onClick={() => {
                const last = classes[classes.length - 1];
                const width = last ? last.upper - last.lower || 1 : 10;
                setClasses([...classes, { lower: last ? last.upper : 0, upper: last ? last.upper + width : 10, color: last?.color || '#6366F1' }]);
              }}
              className="px-3 py-2 bg-indigo-600 text-white text-xs font-black rounded-xl hover:bg-indigo-700 transition-colors"
            >
              {st.addClass || 'Add class'}
            </button>
            <p className="text-[10px] text-slate-400 italic px-1 leading-relaxed">{st.graduatedHint}</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default GraduatedStyleEditor;
