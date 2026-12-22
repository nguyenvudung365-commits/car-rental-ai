import { useId } from 'react';
import { normalizeCarType } from '../utils/carLabels';

// Side profiles illustrate a category, never a particular vehicle or its condition.
const roofs = {
  Sedan: 'M97 84 Q143 47 182 47 L218 47 Q239 47 292 80 L338 86',
  SUV: 'M99 82 L142 44 Q149 38 161 38 L289 38 Q307 38 325 75 L341 83',
  Hatchback: 'M99 84 Q141 47 170 47 L252 47 Q276 48 309 77 L326 86',
  MPV: 'M91 84 Q138 39 159 39 L302 39 Q321 39 330 72 L341 86',
  Pickup: 'M99 84 L144 43 Q149 38 162 38 H232 L243 79 H342',
  Luxury: 'M97 84 Q149 51 189 51 Q232 51 279 76 L342 86',
};

export default function VehicleIllustration({ type, variant = 0 }) {
  const id = useId();
  const roof = roofs[normalizeCarType(type)] || roofs.Sedan;
  const paint = ['#31675f', '#465b76', '#a55a39', '#747d80'][Number(variant) % 4] || '#31675f';
  return (
    <svg className="vehicle-art" viewBox="0 0 380 180" aria-hidden="true" style={{ color: paint }}>
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor="#fff" stopOpacity=".6" />
          <stop offset=".52" stopColor="#fff" stopOpacity=".1" />
          <stop offset=".58" stopColor="#000" stopOpacity=".23" />
          <stop offset=".83" stopColor="#fff" stopOpacity=".14" />
          <stop offset="1" stopColor="#000" stopOpacity=".45" />
        </linearGradient>
        <path id={`${id}-body`} d={`${roof} Q355 91 354 118 L349 129 L37 130 Q19 126 26 114 L31 101 Q38 88 97 84Z`} />
      </defs>
      <ellipse cx="191" cy="150" rx="170" ry="6" fill="#13252b" opacity=".12" />
      <use href={`#${id}-body`} fill="currentColor" />
      <use href={`#${id}-body`} fill={`url(#${id})`} />
      <path d={`${roof} L98 86Z`} fill="#233339" stroke="currentColor" strokeWidth="4" transform="translate(14 9) scale(.925 .85)" />
      <path d="M191 52 184 84" stroke="currentColor" strokeWidth="6" />
      <path d="M49 104 310 90 M117 122H253" stroke="white" opacity=".38" />
      <path d="M115 87H308M191 87V121" stroke="#142227" opacity=".45" />
      <path d="M38 98 70 93 58 101 33 104Z" fill="#faffff" />
      <path d="M327 91 352 92 354 101 335 98Z" fill="#ad3024" />
      <path d="M162 93h12m72-1h12" stroke="white" strokeWidth="3" strokeLinecap="round" />
      {[84,292].map(x => (
        <g key={x} transform={`translate(${x} 125)`}>
          <circle r="27" fill="#17242a" />
          <circle r="17" fill="#526067" stroke="#dae1df" strokeWidth="3" />
          {[0,45,90,135].map(angle => <path key={angle} transform={`rotate(${angle})`} d="M-15 0H15" stroke="#d5dcde" strokeWidth="3" />)}
          <circle r="5" fill="#243237" />
        </g>
      ))}
    </svg>
  );
}
