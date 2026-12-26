// GulfDues logo (2026-10-26, own domain gulfdues.com): a gold "G" whose crossbar is a check mark - "your dues,
// settled" (chosen from 4 drafts: it reads as G at a glance and stays clear at 16-32 px). Deep teal tile, gold gradient. One source for the site header, favicon,
// social / YouTube art and the videos.
//   const { mark, wordmark } = require('./logo');   mark({ size, tile }) -> <svg>, wordmark({ dark }) -> <svg>
const GOLD_A = '#f7d77a', GOLD_B = '#e0a93a', TEAL_A = '#11566b', TEAL_B = '#062a36';

// the G: an arc round the left side from the upper right to the middle right, and a check whose long arm is the bar
const ARC = 'M45.5 21.5 A17 17 0 1 0 49 33';
const CHECK = 'M25.5 31 L31.5 37 L49 33';

function mark(opts) {
  const o = opts || {};
  const id = 'gd' + Math.random().toString(36).slice(2, 7);
  const tile = o.tile !== false;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"${o.size ? ` width="${o.size}" height="${o.size}"` : ''} role="img" aria-label="GulfDues">
<defs>
<linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GOLD_A}"/><stop offset="1" stop-color="${GOLD_B}"/></linearGradient>
<linearGradient id="${id}t" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${TEAL_A}"/><stop offset="1" stop-color="${TEAL_B}"/></linearGradient>
</defs>
${tile ? `<rect width="64" height="64" rx="15" fill="url(#${id}t)"/><rect x="1" y="1" width="62" height="62" rx="14" fill="none" stroke="#ffffff" stroke-opacity=".08" stroke-width="2"/>` : ''}
<path d="${ARC}" fill="none" stroke="url(#${id}g)" stroke-width="6.5" stroke-linecap="round"/>
<path d="${CHECK}" fill="none" stroke="url(#${id}g)" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
}

// mark + "GulfDues" in one line (for banners / social art; the site header uses the mark + its own HTML text)
function wordmark(opts) {
  const o = opts || {};
  const text = o.dark === false ? '#062a36' : '#ffffff';
  return `<div style="display:flex;align-items:center;gap:.35em;font-family:'Plus Jakarta Sans','Segoe UI',Arial,sans-serif;font-weight:800;letter-spacing:-.02em;color:${text}">
<span style="display:inline-block;width:1.15em;height:1.15em">${mark()}</span><span>Gulf<span style="color:${GOLD_B}">Dues</span></span></div>`;
}

module.exports = { mark, wordmark, GOLD_A, GOLD_B, TEAL_A, TEAL_B };
