/** LOCUS visual identity — cartographic / wayfinding, not the Demir Kervan mood. */
export const C = {
  void: '#0b0c0e',
  panel: '#141518',
  line: '#2c2d31',
  paper: '#ece8de',
  ink: '#f3f1ea',
  mute: '#8a8a84',
  accent: '#3e8f86',
};

/** 48×48 mark: circle (a locus), crosshair, origin disc, axis ticks. */
export function markSvg(size = 48) {
  const p = C.paper, a = C.accent;
  return `<svg viewBox="0 0 48 48" width="${size}" height="${size}" fill="none" aria-hidden="true">
    <line x1="24" y1="3" x2="24" y2="11" stroke="${p}" stroke-width="1.2"/>
    <line x1="24" y1="37" x2="24" y2="45" stroke="${p}" stroke-width="1.2"/>
    <line x1="3" y1="24" x2="11" y2="24" stroke="${p}" stroke-width="1.2"/>
    <line x1="37" y1="24" x2="45" y2="24" stroke="${p}" stroke-width="1.2"/>
    <circle cx="24" cy="24" r="11" stroke="${p}" stroke-width="1.5"/>
    <line x1="24" y1="15.2" x2="24" y2="32.8" stroke="${p}" stroke-width="1"/>
    <line x1="15.2" y1="24" x2="32.8" y2="24" stroke="${p}" stroke-width="1"/>
    <circle cx="24" cy="24" r="1.7" fill="${a}" stroke="none"/>
  </svg>`;
}

/** Wordmark paths, viewBox 0 0 172 40. The O is a true circle. Even spacing. */
export const WORD_VB = '0 0 172 40';
export const WORD_PATHS = [
  // L
  'M2 8h3.6v20.4H21V32.4H2z',
  '',
  // C is a stroke arc, rendered separately
  '',
  // U
  'M96 8h3.6v11.2c0 6.2 3.6 9.4 9.2 9.4s9.2-3.2 9.2-9.4V8h3.6v11.4c0 8.2-5.8 12.6-12.8 12.6S96 27.6 96 19.4z',
  // S
  'M154.2 13.4c-.8-3.2-3.6-5.2-7.6-5.2-4.6 0-7.8 2.6-7.8 6.2 0 3.2 2 5 7.2 6.4l2.2.6c4.2 1.1 6.4 2.8 6.4 6.2 0 4.4-4 7.2-9.4 7.2-5.4 0-9.2-2.8-10.2-7h3.5c.8 2.6 3.6 4 6.8 4 3.8 0 6-1.8 6-4.2 0-2.4-1.6-3.6-6.2-4.8l-2.2-.6c-5.2-1.4-8.2-3.6-8.2-8 0-5 4.2-8.4 10.8-8.4 5.6 0 9.4 2.8 10.4 7z',
];
export const WORD_O = { cx: 37.5, cy: 20, r: 12 };
export const WORD_C = { cx: 73.5, cy: 20, r: 12, start: 'M81.2 10.8', end: '81.2 29.2' };

export const SUB = 'MEKÂN KATALOĞU · CİLT 01';

/** Full wordmark SVG (currentColor). */
export function wordmarkSvg(width = 172, height = 40) {
  const o = WORD_O;
  return `<svg viewBox="${WORD_VB}" width="${width}" height="${height}" fill="currentColor" aria-hidden="true">
    <path d="${WORD_PATHS[0]}"/>
    <circle cx="${o.cx}" cy="${o.cy}" r="${o.r}" fill="none" stroke="currentColor" stroke-width="3.2"/>
    <path d="M81.2 10.8A12 12 0 1 0 81.2 29.2" fill="none" stroke="currentColor" stroke-width="3.2"/>
    <path d="${WORD_PATHS[3]}"/>
    <path d="${WORD_PATHS[4]}"/>
  </svg>`;
}
