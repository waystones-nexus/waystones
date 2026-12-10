import React from 'react';
import type { LegendEntry, LegendLayer } from '../utils/styleTranslator';

// Same drawing as the legend on Waystones Cloud's public map (components/map/MapPage.tsx).
const STAR = '7,0.5 8.6,5 13.2,5 9.5,7.9 10.9,12.5 7,9.7 3.1,12.5 4.5,7.9 0.8,5 5.4,5';
const HATCH_PATHS: Record<string, string> = {
  horizontal: 'M0 3.5H14M0 7.5H14M0 11.5H14',
  vertical: 'M3.5 0V14M7.5 0V14M11.5 0V14',
  cross: 'M0 4.5H14M0 9.5H14M4.5 0V14M9.5 0V14',
  b_diagonal: 'M0 6L6 0M0 12L12 0M2 14L14 2M8 14L14 8',
  f_diagonal: 'M0 8L6 14M0 2L12 14M2 0L14 12M8 0L14 6',
  diagonal_x: 'M0 7L7 0M0 14L14 0M7 14L14 7M0 7L7 14M0 0L14 14M7 0L14 7',
};
const DASHES: Record<string, string> = {
  dashed: '4 3', dotted: '1 2', 'dash-dot': '5 2 1 2', 'dash-dot-dot': '5 2 1 1.5 1 1.5', 'long-dash': '8 3',
};

/** A small picture of one legend row (a category or class), drawn like the map draws it. */
const LegendSwatch: React.FC<{ entry: LegendEntry; geometry: LegendLayer['geometry']; size?: number }> = ({ entry, geometry, size = 14 }) => {
  const c = entry.color;
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" className="shrink-0" aria-hidden="true">
      {geometry === 'polygon' && (entry.hatch
        ? <><rect x="0.5" y="0.5" width="13" height="13" fill="none" stroke={c} strokeOpacity={0.6} /><path d={HATCH_PATHS[entry.hatch]} stroke={c} strokeWidth="1.2" /></>
        : <rect x="0.5" y="0.5" width="13" height="13" rx="2" fill={c} fillOpacity={0.6} stroke={c} />)}
      {geometry === 'line' && <path d="M1 10C4 2 10 12 13 4" fill="none" stroke={c} strokeWidth="2" strokeDasharray={entry.dash ? DASHES[entry.dash] : undefined} strokeLinecap="round" />}
      {geometry === 'point' && (
        entry.shape === 'square' ? <rect x="3" y="3" width="8" height="8" fill={c} stroke="#fff" /> :
        entry.shape === 'triangle' ? <polygon points="7,2 12,12 2,12" fill={c} stroke="#fff" /> :
        entry.shape === 'star' ? <polygon points={STAR} fill={c} stroke="#fff" strokeWidth="0.6" /> :
        <circle cx="7" cy="7" r="4.5" fill={c} stroke="#fff" />
      )}
    </svg>
  );
};

export default LegendSwatch;
