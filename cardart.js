'use strict';
// Генератор сюрреалистичных иллюстраций для карт «Грёз».
// Каждое число-зерно даёт свою картинку: место действия + сюжет + герои + атмосфера.

function rng(seed) {
  let a = (Math.imul(seed >>> 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ——— палитры ———
const PAL = [
  { sky: ['#2b1d4e', '#e07a5f'], dark: '#1a1330', mid: '#5b3f7a', light: '#f6d6a8', accent: '#f2a65a', night: 1 },
  { sky: ['#0b1d3a', '#3a5a8c'], dark: '#06101f', mid: '#1f3a5f', light: '#f3f0d7', accent: '#ffd166', night: 1 },
  { sky: ['#a8e6cf', '#ffd3b6'], dark: '#2d4a53', mid: '#69a297', light: '#fffaf0', accent: '#ff8b94' },
  { sky: ['#f4a261', '#e9c46a'], dark: '#3d2c29', mid: '#b5654a', light: '#fff3d6', accent: '#e76f51' },
  { sky: ['#023e8a', '#48cae4'], dark: '#03045e', mid: '#0077b6', light: '#caf0f8', accent: '#ffb703' },
  { sky: ['#ffafcc', '#cdb4db'], dark: '#4a2c4f', mid: '#a2779e', light: '#fff0f6', accent: '#ff6f91' },
  { sky: ['#cad2c5', '#84a98c'], dark: '#2f3e46', mid: '#52796f', light: '#f1f5ee', accent: '#e9c46a' },
  { sky: ['#3d405b', '#81b29a'], dark: '#1d1e2c', mid: '#4f5d75', light: '#f4f1de', accent: '#e07a5f' },
  { sky: ['#370617', '#dc2f02'], dark: '#1a0309', mid: '#6a040f', light: '#ffba08', accent: '#faa307', night: 1 },
  { sky: ['#240046', '#9d4edd'], dark: '#10002b', mid: '#5a189a', light: '#e0aaff', accent: '#ffd60a', night: 1 },
  { sky: ['#fefae0', '#dda15e'], dark: '#283618', mid: '#606c38', light: '#fffdf5', accent: '#bc6c25' },
  { sky: ['#004e64', '#25a18e'], dark: '#00222d', mid: '#00a5cf', light: '#e9fff9', accent: '#ffd166', night: 1 },
  { sky: ['#ffcdb2', '#e5989b'], dark: '#3e2a35', mid: '#b5838d', light: '#fff4ec', accent: '#6d6875' },
  { sky: ['#e0fbfc', '#98c1d9'], dark: '#293241', mid: '#3d5a80', light: '#ffffff', accent: '#ee6c4d' },
  { sky: ['#14213d', '#fca311'], dark: '#000814', mid: '#3c3c58', light: '#fff1d0', accent: '#e5e5e5', night: 1 },
  { sky: ['#b8f2e6', '#5e6472'], dark: '#22223b', mid: '#4a4e69', light: '#faf3dd', accent: '#ffa69e' },
  { sky: ['#1b263b', '#778da9'], dark: '#0d1b2a', mid: '#415a77', light: '#e0e1dd', accent: '#f4d35e', night: 1 },
  { sky: ['#ff9a8b', '#ffd6a5'], dark: '#3b1f2b', mid: '#c9707d', light: '#fff5e6', accent: '#6a4c93' },
  { sky: ['#2d6a4f', '#b7e4c7'], dark: '#081c15', mid: '#40916c', light: '#f1faee', accent: '#ffb4a2' },
  { sky: ['#5f0f40', '#fb8b24'], dark: '#2b0a1d', mid: '#9a031e', light: '#ffe8c2', accent: '#e36414', night: 1 },
  { sky: ['#caf0f8', '#90e0ef'], dark: '#03045e', mid: '#0096c7', light: '#ffffff', accent: '#ff6b6b' },
  { sky: ['#f7d6e0', '#b2f7ef'], dark: '#3c3c64', mid: '#7bdff2', light: '#ffffff', accent: '#f2a5c4' },
  { sky: ['#0f0c29', '#302b63'], dark: '#050414', mid: '#24243e', light: '#c7f9cc', accent: '#80ffdb', night: 1 },
  { sky: ['#ffe5b4', '#ffb347'], dark: '#4a2511', mid: '#c46a2b', light: '#fffaf0', accent: '#8b1e3f' },
  { sky: ['#e9d8a6', '#94d2bd'], dark: '#001219', mid: '#0a9396', light: '#fefae0', accent: '#ae2012' },
  { sky: ['#22223b', '#c9ada7'], dark: '#0f0f1e', mid: '#4a4e69', light: '#f2e9e4', accent: '#e63946', night: 1 },
  { sky: ['#8ecae6', '#fdfcdc'], dark: '#023047', mid: '#219ebc', light: '#ffffff', accent: '#fb8500' },
  { sky: ['#390099', '#ff0054'], dark: '#14002e', mid: '#9e0059', light: '#ffbd00', accent: '#ff5400', night: 1 },
];

function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), L = (mx + mn) / 2;
  let H = 0, S = 0;
  if (mx !== mn) {
    const d = mx - mn;
    S = L > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    H = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    H *= 60;
  }
  return [H, S, L];
}
function hslToHex(H, S, L) {
  H = ((H % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * L - 1)) * S, x = c * (1 - Math.abs(((H / 60) % 2) - 1)), m = L - c / 2;
  const [r, g, b] = H < 60 ? [c, x, 0] : H < 120 ? [x, c, 0] : H < 180 ? [0, c, x] : H < 240 ? [0, x, c] : H < 300 ? [x, 0, c] : [c, 0, x];
  const to = (v) => Math.round(Math.min(1, Math.max(0, v + m)) * 255).toString(16).padStart(2, '0');
  return '#' + to(r) + to(g) + to(b);
}
const hue = (hex, dh) => { const [h, s, l] = hexToHsl(hex); return hslToHex(h + dh, s, l); };

function cardSvg(seed, opts = {}) {
  seed = Math.floor(Math.abs(Number(seed) || 0));
  const R = rng(seed);
  const r = (a, b) => a + R() * (b - a);
  const ri = (a, b) => Math.floor(r(a, b + 1));
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const chance = (p) => R() < p;
  const f = (n) => (Math.round(n * 10) / 10).toString();
  const W = (o) => {
    const e = Object.entries(o).filter(([, w]) => w > 0);
    let t = e.reduce((s, [, w]) => s + w, 0) * R();
    for (const [k, w] of e) if ((t -= w) <= 0) return k;
    return e[0][0];
  };
  const K = 'k' + seed.toString(36) + '_';
  let uid = 0;
  const id = (p) => K + p + (uid++);

  // палитра со сдвигом оттенка — так из 28 палитр получаются сотни
  const palPool = opts.pal ? PAL.filter(opts.pal) : PAL;
  const base = palPool[Math.floor(R() * palPool.length)];
  const dh = opts.pal ? r(-14, 14) : chance(0.22) ? r(0, 360) : r(-16, 16);
  const P = {};
  for (const k of ['dark', 'mid', 'light', 'accent']) P[k] = hue(base[k], dh);
  P.sky = base.sky.map((c) => hue(c, dh));
  P.night = !!base.night;
  const dk = P.dark;

  let defs = '';
  let bg = '', far = '', mid = '', near = '', front = '', top = '', fx = '';

  const SKY = id('sky'), GLOW = id('glow'), SHAD = id('shad'), SIL = id('sil'), BLUR = id('blur');
  defs += `<radialGradient id="${GLOW}"><stop offset="0" stop-color="${P.light}" stop-opacity=".9"/><stop offset="1" stop-color="${P.light}" stop-opacity="0"/></radialGradient>`;
  defs += `<filter id="${SHAD}" x="-50%" y="-50%" width="200%" height="200%"><feFlood flood-color="#000" flood-opacity=".38"/><feComposite in2="SourceAlpha" operator="in"/></filter>`;
  defs += `<filter id="${SIL}" x="-50%" y="-50%" width="200%" height="200%"><feFlood flood-color="${P.light}"/><feComposite in2="SourceAlpha" operator="in"/></filter>`;
  defs += `<filter id="${BLUR}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>`;

  const T = (x, y, s, rot, body, extra = '') => `<g transform="translate(${f(x)} ${f(y)})${rot ? ` rotate(${f(rot)})` : ''}${s !== 1 ? ` scale(${f(s)})` : ''}"${extra}>${body}</g>`;
  const flipX = (b) => `<g transform="scale(-1 1)">${b}</g>`;
  const glowAt = (x, y, rad, op = 0.5) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="url(#${GLOW})" opacity="${f(op)}"/>`;
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const star5 = (rad, fill) => {
    let pts = '';
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? rad * 0.45 : rad; pts += `${f(Math.cos(a) * rr)},${f(Math.sin(a) * rr)} `; }
    return `<polygon points="${pts}" fill="${fill}"/>`;
  };
  const cloud = (w, fill, op) => {
    let c = '';
    for (let k = 0; k < 6; k++) c += `<ellipse cx="${f(r(-w, w))}" cy="${f(r(-8, 6))}" rx="${f(w * r(0.45, 0.8))}" ry="${f(w * r(0.25, 0.4))}"/>`;
    return `<g fill="${fill}" opacity="${f(op)}">${c}</g>`;
  };

  // ——— сюжет и место действия ———
  let comp = W(opts.comps || {
    classic: 36, moonFisher: 5, swing: 4, shadow: 5, reflection: 5, giant: 4, container: 8, climb: 4,
    carry: 6, lift: 4, rain: 4, doorSky: 4, hand: 4, tinyPlanet: 5, kite: 4, puzzle: 4,
  });
  const ALL = { hills: 14, sea: 13, dunes: 6, flat: 4, snow: 7, forest: 8, city: 6, mountains: 7, clouds: 8, underwater: 6, space: 4, room: 6 };
  const ONLY = (...keys) => Object.fromEntries(keys.map((k) => [k, ALL[k] || 6]));
  const SET = {
    classic: ALL,
    moonFisher: ONLY('hills', 'sea', 'clouds', 'space', 'mountains', 'city', 'snow', 'forest'),
    swing: ONLY('hills', 'sea', 'clouds', 'snow', 'dunes', 'forest', 'mountains'),
    shadow: ONLY('snow', 'dunes', 'room'),
    reflection: ONLY('sea'),
    giant: ONLY('hills', 'snow', 'dunes', 'mountains', 'forest', 'sea'),
    container: ONLY('hills', 'sea', 'dunes', 'flat', 'snow', 'forest', 'room', 'mountains', 'underwater'),
    climb: ONLY('hills', 'sea', 'snow', 'dunes', 'flat', 'city', 'mountains', 'forest'),
    carry: ONLY('hills', 'dunes', 'snow', 'flat', 'forest', 'sea', 'underwater'),
    lift: ONLY('hills', 'sea', 'clouds', 'city', 'snow', 'dunes', 'mountains'),
    rain: ONLY('hills', 'flat', 'dunes', 'snow', 'sea', 'city', 'forest'),
    doorSky: ONLY('clouds', 'hills', 'sea', 'space', 'dunes'),
    hand: ONLY('sea', 'hills', 'dunes', 'clouds', 'underwater', 'snow'),
    tinyPlanet: { planet: 1 },
    kite: ONLY('hills', 'dunes', 'sea', 'snow', 'flat', 'mountains'),
    puzzle: ONLY('hills', 'sea', 'dunes', 'snow', 'city', 'flat', 'mountains'),
  };
  let setting;
  if (opts.settings) {
    const both = Object.fromEntries(Object.entries(opts.settings).filter(([k]) => SET[comp][k]));
    if (Object.keys(both).length) setting = W(both); else { comp = 'classic'; setting = W(opts.settings); }
  } else setting = W(SET[comp]);
  const dark = P.night || setting === 'space' || setting === 'planet';

  const mainX = r(120, 280);

  // ——— небо ———
  let skyStops = P.sky;
  if (setting === 'underwater') skyStops = [P.sky[1], P.dark];
  if (setting === 'space' || setting === 'planet') skyStops = [P.dark, P.mid];
  defs += `<linearGradient id="${SKY}" x1="0" y1="0" x2="${f(r(-0.3, 0.3))}" y2="1"><stop offset="0" stop-color="${skyStops[0]}"/><stop offset="1" stop-color="${skyStops[1]}"/></linearGradient>`;
  bg += `<rect width="400" height="600" fill="url(#${SKY})"/>`;

  const starField = (n, y1 = 430, op = 1) => {
    let s = '';
    for (let i = 0; i < n; i++) s += `<circle cx="${f(r(0, 400))}" cy="${f(r(0, y1))}" r="${f(r(0.5, 2))}" fill="${P.light}" opacity="${f(r(0.3, 0.9) * op)}"/>`;
    return s;
  };
  if (setting === 'space' || setting === 'planet') {
    bg += starField(ri(90, 150), 600);
    for (let i = 0; i < 3; i++) bg += `<ellipse cx="${f(r(0, 400))}" cy="${f(r(60, 420))}" rx="${f(r(80, 160))}" ry="${f(r(40, 90))}" fill="${pick([P.accent, P.light, P.mid])}" opacity="${f(r(0.15, 0.3))}" filter="url(#${BLUR})"/>`;
  } else if (setting !== 'underwater' && (dark || chance(0.15))) bg += starField(ri(25, 80));

  if (setting !== 'underwater' && setting !== 'room' && dark && chance(0.18)) {
    // северное сияние
    for (let i = 0; i < 3; i++) {
      const y0 = r(60, 220);
      let d = `M-20 ${f(y0)}`;
      for (let x = 0; x <= 420; x += 40) d += ` Q${x + 20} ${f(y0 + r(-40, 40))} ${x + 40} ${f(y0 + r(-25, 25))}`;
      bg += `<path d="${d}" stroke="${pick([P.accent, P.light])}" stroke-width="${f(r(20, 45))}" fill="none" opacity=".35" filter="url(#${BLUR})"/>`;
    }
  }
  if (setting !== 'underwater' && setting !== 'room' && chance(0.1)) {
    const cx = r(80, 320), cy = r(120, 300);
    let d = `M${f(cx)} ${f(cy)}`;
    for (let t = 0; t < 26; t += 0.15) d += ` L${f(cx + Math.cos(t) * t * 7)} ${f(cy + Math.sin(t) * t * 7)}`;
    bg += `<path d="${d}" fill="none" stroke="${P.light}" stroke-width="2.5" opacity=".3"/>`;
  }

  // ——— светило ———
  let cel = pick(['sun', 'moon', 'crescent', 'planet', 'none', 'crescent', 'sun', 'eclipse', 'moon']);
  if (['moonFisher', 'swing'].includes(comp)) cel = 'none';
  if (comp === 'climb') cel = pick(['moon', 'crescent', 'sun', 'moon']);
  if (comp === 'rain') cel = 'sun';
  if (setting === 'underwater') cel = 'none';
  let sx = r(70, 330), sy = r(70, 220), sr = r(24, 60);
  // окно комнаты
  let win = null;
  if (setting === 'room') {
    const ww = r(110, 150), wh = r(150, 200);
    const wx = mainX < 200 ? r(200, 380 - ww) : r(20, 200 - ww);
    win = { x: wx, y: r(70, 150), w: ww, h: wh };
    sx = win.x + win.w * r(0.3, 0.7); sy = win.y + win.h * r(0.25, 0.45); sr = r(14, 24);
    if (cel === 'none') cel = 'moon';
  }
  if (comp === 'climb') { sx = mainX + r(-10, 10); sy = r(70, 120); sr = r(34, 50); }
  const drawCelestial = (kind, x, y, rad) => {
    let s = '';
    if (kind !== 'none') s += glowAt(x, y, rad * 3, 0.55);
    if (kind === 'sun' || kind === 'moon') s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="${kind === 'sun' ? P.accent : P.light}"/>`;
    if (kind === 'moon' && chance(0.6)) for (let i = 0; i < 3; i++) s += `<circle cx="${f(x + r(-rad, rad) * 0.5)}" cy="${f(y + r(-rad, rad) * 0.5)}" r="${f(rad * r(0.1, 0.22))}" fill="${P.mid}" opacity=".18"/>`;
    if (kind === 'crescent') {
      const m = id('m');
      defs += `<mask id="${m}"><rect width="400" height="600" fill="#fff"/><circle cx="${f(x + rad * 0.45)}" cy="${f(y - rad * 0.2)}" r="${f(rad * 0.9)}" fill="#000"/></mask>`;
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="${P.light}" mask="url(#${m})"/>`;
    }
    if (kind === 'eclipse') s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad * 1.08)}" fill="${P.light}"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="${P.dark}"/>`;
    if (kind === 'planet') {
      const rot = r(-35, 35);
      s += `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})"><ellipse rx="${f(rad * 1.9)}" ry="${f(rad * 0.45)}" fill="none" stroke="${P.light}" stroke-width="4" opacity=".8"/><circle r="${f(rad)}" fill="${P.accent}"/><path d="M${f(-rad * 1.9)} 0 A${f(rad * 1.9)} ${f(rad * 0.45)} 0 0 0 ${f(rad * 1.9)} 0" fill="none" stroke="${P.light}" stroke-width="4"/></g>`;
    }
    return s;
  };
  bg += drawCelestial(cel, sx, sy, sr);
  if (!['space', 'planet', 'underwater', 'room'].includes(setting)) for (let i = ri(0, 3); i > 0; i--) bg += T(r(0, 400), r(150, 380), 1, 0, cloud(r(40, 90), P.light, r(0.15, 0.35)));

  // ——— земля ———
  let hz = r(415, 470), amp = 0, freq = 1, ph = r(0, 6);
  let onGround = true, isSea = false, groundLight = false;
  let gyFn = null, grot = () => 0;
  const wave = (y, a, n, p) => {
    let d = `M0 600 L0 ${f(y + Math.sin(p) * a)}`;
    for (let i = 1; i <= 40; i++) d += ` L${i * 10} ${f(y + Math.sin((i / 40) * Math.PI * n + p) * a)}`;
    return d + ' L400 600 Z';
  };
  const pine = (x, y, h, c, op = 1) => {
    const w = h * 0.36;
    let s = `<g fill="${c}" opacity="${f(op)}"><rect x="${f(x - h * 0.03)}" y="${f(y - h * 0.16)}" width="${f(h * 0.06)}" height="${f(h * 0.17)}"/>`;
    for (let i = 0; i < 3; i++) { const yb = y - h * 0.12 - i * h * 0.24, ww = w * (1 - i * 0.24); s += `<polygon points="${f(x - ww)},${f(yb)} ${f(x + ww)},${f(yb)} ${f(x)},${f(yb - h * 0.42)}"/>`; }
    return s + '</g>';
  };
  const skyline = (b, hmin, hmax, c, lit) => {
    let s = '', x = -10;
    while (x < 410) {
      const w = r(22, 50), h = r(hmin, hmax);
      s += `<rect x="${f(x)}" y="${f(b - h)}" width="${f(w)}" height="${f(h + 2)}" fill="${c}"/>`;
      if (chance(0.25)) s += `<rect x="${f(x + w / 2 - 1)}" y="${f(b - h - 22)}" width="2" height="24" fill="${c}"/>`;
      if (lit) for (let yy = b - h + 8; yy < b - 8; yy += 12) for (let xx = x + 5; xx < x + w - 6; xx += 9) if (chance(0.25)) s += `<rect x="${f(xx)}" y="${f(yy)}" width="4" height="6" fill="${P.accent}" opacity="${f(r(0.6, 1))}"/>`;
      x += w + r(0, 6);
    }
    return s;
  };
  const mountainRange = (b, minH, maxH, fill, cap) => {
    const n = ri(2, 4), pts = [[-20, b - r(20, 60)]];
    for (let i = 0; i < n; i++) {
      pts.push([(i + 0.5) * 440 / n - 20 + r(-25, 25), b - r(minH, maxH)]);
      if (i < n - 1) pts.push([(i + 1) * 440 / n - 20 + r(-15, 15), b - r(minH * 0.15, minH * 0.45)]);
    }
    pts.push([420, b - r(20, 60)], [420, 600], [-20, 600]);
    let s = `<polygon points="${pts.map((p) => f(p[0]) + ',' + f(p[1])).join(' ')}" fill="${fill}"/>`;
    if (cap) for (let k = 1; k < pts.length - 3; k += 2) {
      const pk = pts[k], L = lerp(pk, pts[k - 1], 0.26), Rr = lerp(pk, pts[k + 1], 0.26);
      const m1 = lerp(L, Rr, 0.33), m2 = lerp(L, Rr, 0.66);
      s += `<polygon points="${f(pk[0])},${f(pk[1])} ${f(Rr[0])},${f(Rr[1])} ${f(m2[0])},${f(m2[1] - 8)} ${f(m1[0])},${f(m1[1] + 4)} ${f(L[0])},${f(L[1])}" fill="${P.light}" opacity=".9"/>`;
    }
    return s;
  };

  if (setting === 'hills' || setting === 'forest') {
    far += `<path d="${wave(hz - 30, r(15, 30), r(1.5, 3), r(0, 6))}" fill="${P.mid}" opacity=".85"/>`;
    if (setting === 'forest') for (let x = -10; x < 420; x += r(14, 26)) far += pine(x, hz - 18 + r(-6, 6), r(50, 85), P.mid, 0.9);
    amp = r(8, 20); freq = r(1, 2.2);
    near += `<path d="${wave(hz, amp, freq, ph)}" fill="${P.dark}"/>`;
  } else if (setting === 'dunes') {
    far += `<path d="${wave(hz - 20, r(20, 35), r(0.8, 1.6), r(0, 6))}" fill="${P.accent}" opacity=".6"/>`;
    amp = r(10, 22); freq = r(0.6, 1.4);
    near += `<path d="${wave(hz, amp, freq, ph)}" fill="${P.mid}"/>`;
    if (chance(0.5)) for (let i = 0; i < ri(1, 3); i++) { const x = r(20, 380); if (Math.abs(x - mainX) > 70) near += T(x, hz + Math.sin((x / 400) * Math.PI * freq + ph) * amp + 4, r(0.6, 1), 0, `<g fill="${P.dark}"><rect x="-5" y="-50" width="10" height="50" rx="5"/><path d="M-5 -24 H-14 V-38 a4 4 0 0 1 8 0 V-30 H-5 Z"/><path d="M5 -30 H14 V-44 a4 4 0 0 0 -8 0 V-36 H5 Z"/></g>`); }
  } else if (setting === 'snow') {
    far += `<path d="${wave(hz - 30, r(15, 30), r(1.5, 3), r(0, 6))}" fill="${P.light}" opacity=".55"/>`;
    amp = r(8, 20); freq = r(1, 2.2);
    near += `<path d="${wave(hz, amp, freq, ph)}" fill="${P.light}"/><path d="${wave(hz + 40, amp * 0.6, freq * 1.3, ph + 1)}" fill="${P.mid}" opacity=".12"/>`;
    groundLight = true;
  } else if (setting === 'flat') {
    near += `<rect y="${f(hz)}" width="400" height="${f(600 - hz)}" fill="${P.dark}"/><line x1="0" x2="400" y1="${f(hz)}" y2="${f(hz)}" stroke="${P.light}" stroke-width="1.5" opacity=".5"/>`;
    for (let i = 1; i < 6; i++) { const yy = hz + Math.pow(i / 6, 2) * (600 - hz); near += `<line x1="0" x2="400" y1="${f(yy)}" y2="${f(yy)}" stroke="${P.light}" opacity=".12"/>`; }
    for (let i = -6; i <= 6; i++) near += `<line x1="${200 + i * 12}" y1="${f(hz)}" x2="${200 + i * 110}" y2="600" stroke="${P.light}" opacity=".12"/>`;
  } else if (setting === 'city') {
    far += `<g opacity=".45">${skyline(hz, 80, 190, P.mid, false)}</g>`;
    far += skyline(hz, 30, 120, P.mid, true);
    near += `<rect y="${f(hz)}" width="400" height="${f(600 - hz)}" fill="${P.dark}"/><line x1="0" x2="400" y1="${f(hz)}" y2="${f(hz)}" stroke="${P.light}" opacity=".3"/>`;
  } else if (setting === 'mountains') {
    far += mountainRange(hz - 10, 140, 250, P.mid, true);
    amp = r(6, 14); freq = r(1, 2);
    near += `<path d="${wave(hz, amp, freq, ph)}" fill="${P.dark}"/>`;
  } else if (setting === 'sea') {
    isSea = true;
    const g = id('sea');
    defs += `<linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.mid}"/><stop offset="1" stop-color="${P.dark}"/></linearGradient>`;
    if (chance(0.3)) far += `<path d="${wave(hz - 4, r(4, 10), r(2, 4), r(0, 6))}" fill="${P.dark}" opacity=".5" transform="translate(${f(r(-200, 200))} 0)"/>`;
    near += `<rect y="${f(hz)}" width="400" height="${f(600 - hz)}" fill="url(#${g})"/>`;
    for (let i = 0; i < 14; i++) { const yy = hz + 6 + Math.pow(R(), 1.5) * (590 - hz); const w = r(20, 70); const x = r(-20, 400); near += `<line x1="${f(x)}" x2="${f(x + w)}" y1="${f(yy)}" y2="${f(yy)}" stroke="${P.light}" stroke-width="2" stroke-linecap="round" opacity=".25"/>`; }
    if (cel !== 'none') for (let i = 0; i < 8; i++) { const yy = hz + 8 + i * 14; const w = r(15, 45) * (1 - i / 12); near += `<line x1="${f(sx - w)}" x2="${f(sx + w)}" y1="${f(yy)}" y2="${f(yy)}" stroke="${P.light}" stroke-width="3" stroke-linecap="round" opacity="${f(0.5 - i * 0.05)}"/>`; }
  } else if (setting === 'clouds') {
    hz = r(470, 510);
    far += T(200, hz - 25, 1, 0, cloud(220, P.light, 0.35));
    let c = '';
    for (let i = 0; i < 10; i++) c += `<ellipse cx="${f(i * 45 + r(-15, 15))}" cy="${f(hz + r(10, 40))}" rx="${f(r(50, 80))}" ry="${f(r(30, 45))}"/>`;
    near += `<g fill="${P.light}" opacity=".85">${c}</g>`;
    let c2 = '';
    for (let i = 0; i < 9; i++) c2 += `<ellipse cx="${f(i * 50 + r(-20, 20))}" cy="${f(r(560, 600))}" rx="${f(r(50, 80))}" ry="${f(r(25, 40))}"/>`;
    fx += `<g fill="${P.light}" opacity=".9">${c2}</g>`;
    groundLight = true;
  } else if (setting === 'underwater') {
    for (let i = 0; i < ri(3, 6); i++) { const x = r(-40, 400), w = r(15, 40); bg += `<polygon points="${f(x)},0 ${f(x + w)},0 ${f(x + w + 120)},600 ${f(x + 60)},600" fill="${P.light}" opacity="${f(r(0.05, 0.1))}"/>`; }
    let d = 'M0 18'; for (let x = 0; x <= 400; x += 20) d += ` Q${x + 10} ${f(r(10, 26))} ${x + 20} 18`;
    bg += `<path d="${d}" stroke="${P.light}" stroke-width="2" fill="none" opacity=".35"/>`;
    far += `<path d="${wave(hz - 15, r(10, 20), r(1, 2), r(0, 6))}" fill="${P.mid}" opacity=".5"/>`;
    amp = r(6, 14); freq = r(0.8, 1.6);
    near += `<path d="${wave(hz, amp, freq, ph)}" fill="${P.mid}"/>`;
    for (let i = 0; i < ri(4, 9); i++) {
      const x = r(0, 400); if (Math.abs(x - mainX) < 50) continue;
      const h = r(40, 140); let p = `M${f(x)} ${f(hz + 10)}`;
      for (let y = 0; y < h; y += 16) p += ` Q${f(x + (y % 32 ? -10 : 10))} ${f(hz - y - 8)} ${f(x)} ${f(hz - y - 16)}`;
      far += `<path d="${p}" stroke="${P.dark}" stroke-width="${f(r(3, 6))}" fill="none" stroke-linecap="round" opacity=".8"/>`;
    }
    for (let i = 0; i < ri(10, 22); i++) fx += `<circle cx="${f(r(10, 390))}" cy="${f(r(40, hz))}" r="${f(r(2, 7))}" fill="none" stroke="${P.light}" stroke-width="1.3" opacity="${f(r(0.3, 0.7))}"/>`;
  } else if (setting === 'room') {
    hz = r(425, 460);
    const m = id('wall');
    defs += `<mask id="${m}"><rect width="400" height="600" fill="#fff"/><rect x="${f(win.x)}" y="${f(win.y)}" width="${f(win.w)}" height="${f(win.h)}" rx="${chance(0.4) ? f(win.w / 2) : 0}" fill="#000"/></mask>`;
    let paper = '';
    if (chance(0.5)) for (let x = 10; x < 400; x += 28) paper += `<rect x="${x}" y="0" width="10" height="${f(hz)}" fill="${P.light}" opacity=".06"/>`;
    else for (let y = 20; y < hz; y += 30) for (let x = (y / 30) % 2 ? 15 : 30; x < 400; x += 30) paper += `<circle cx="${x}" cy="${y}" r="2.5" fill="${P.light}" opacity=".12"/>`;
    far += `<g mask="url(#${m})"><rect width="400" height="${f(hz)}" fill="${P.mid}"/>${paper}<rect x="${f(win.x - 6)}" y="${f(win.y - 6)}" width="${f(win.w + 12)}" height="${f(win.h + 12)}" fill="none" stroke="${P.dark}" stroke-width="10"/></g>`;
    far += `<line x1="${f(win.x + win.w / 2)}" x2="${f(win.x + win.w / 2)}" y1="${f(win.y)}" y2="${f(win.y + win.h)}" stroke="${P.dark}" stroke-width="5"/><line x1="${f(win.x)}" x2="${f(win.x + win.w)}" y1="${f(win.y + win.h * 0.45)}" y2="${f(win.y + win.h * 0.45)}" stroke="${P.dark}" stroke-width="5"/><rect x="${f(win.x - 14)}" y="${f(win.y + win.h)}" width="${f(win.w + 28)}" height="9" fill="${P.dark}"/>`;
    if (chance(0.6)) far += `<path d="M${f(win.x - 10)} ${f(win.y - 14)} Q${f(win.x + 14)} ${f(win.y + win.h * 0.5)} ${f(win.x - 4)} ${f(win.y + win.h + 20)} L${f(win.x - 34)} ${f(win.y + win.h + 20)} L${f(win.x - 30)} ${f(win.y - 14)} Z" fill="${P.accent}" opacity=".85"/><path d="M${f(win.x + win.w + 10)} ${f(win.y - 14)} Q${f(win.x + win.w - 14)} ${f(win.y + win.h * 0.5)} ${f(win.x + win.w + 4)} ${f(win.y + win.h + 20)} L${f(win.x + win.w + 34)} ${f(win.y + win.h + 20)} L${f(win.x + win.w + 30)} ${f(win.y - 14)} Z" fill="${P.accent}" opacity=".85"/>`;
    if (chance(0.5)) { // картина на стене
      const px = win.x > 200 ? r(30, 90) : r(290, 340), py = r(130, 220);
      far += `<rect x="${f(px - 26)}" y="${f(py - 32)}" width="52" height="64" fill="${P.light}" stroke="${P.dark}" stroke-width="5"/>${star5(10, P.accent).replace('<polygon', `<polygon transform="translate(${f(px)} ${f(py)})"`)}`;
    }
    near += `<rect y="${f(hz)}" width="400" height="${f(600 - hz)}" fill="${P.dark}"/><rect y="${f(hz - 8)}" width="400" height="8" fill="${P.dark}" opacity=".7"/>`;
    for (let i = -7; i <= 7; i++) near += `<line x1="${200 + i * 30}" y1="${f(hz)}" x2="${200 + i * 140}" y2="600" stroke="${P.light}" opacity=".07"/>`;
    if (chance(0.5)) near += `<ellipse cx="${f(mainX)}" cy="${f(hz + 70)}" rx="140" ry="34" fill="${P.accent}" opacity=".35"/>`;
  } else if (setting === 'planet') {
    const PR = r(240, 330), pcx = 200, pcy = 600 + PR - r(150, 200);
    hz = pcy - PR;
    near += `<circle cx="${pcx}" cy="${f(pcy)}" r="${f(PR)}" fill="${P.mid}"/><circle cx="${pcx}" cy="${f(pcy)}" r="${f(PR)}" fill="none" stroke="${P.light}" stroke-width="3" opacity=".4"/>`;
    for (let i = 0; i < 6; i++) near += `<ellipse cx="${f(pcx + r(-PR * 0.7, PR * 0.7))}" cy="${f(pcy - PR * r(0.55, 0.9))}" rx="${f(r(8, 22))}" ry="${f(r(3, 7))}" fill="${P.dark}" opacity=".35"/>`;
    gyFn = (x) => pcy - Math.sqrt(Math.max(0, PR * PR - (x - pcx) * (x - pcx))) + 2;
    grot = (x) => (Math.asin(Math.max(-1, Math.min(1, (x - pcx) / PR))) * 180) / Math.PI;
  } else { // space
    onGround = false;
  }
  const gy = gyFn || ((x) => {
    if (['hills', 'forest', 'dunes', 'snow', 'mountains', 'underwater'].includes(setting)) return hz + Math.sin((x / 400) * Math.PI * freq + ph) * amp + 3;
    return hz + 2;
  });
  const rock = (w = 48) => (isSea ? `<ellipse cx="0" cy="4" rx="${w}" ry="${f(w * 0.25)}" fill="${P.dark}"/>` : '');
  const at = (x, s, body, layer = 'front') => {
    const g = T(x, gy(x), s, grot(x), body);
    if (layer === 'near') near += g; else front += g;
  };
  if (setting === 'forest') for (let x = -5; x < 410; x += r(30, 60)) if (Math.abs(x - mainX) > 75) near += pine(x, gy(x) + 4, r(90, 150), P.dark);

  // ——— персонажи ———
  const person = (kind = 'plain', hold = 'none', c = dk) => {
    const head = (y = -40, rr = 5.5) => `<circle cx="0" cy="${y}" r="${rr}"/>`;
    const legs = `<path d="M-6 -33 Q0 -35 6 -33 L8 -13 L3.5 -13 L3 0 L-3 0 L-3.5 -13 L-8 -13 Z"/>`;
    let s;
    switch (kind) {
      case 'dress': s = head() + `<path d="M-5 -33 Q0 -35 5 -33 L11 -9 L-11 -9 Z"/><rect x="-4" y="-10" width="2.4" height="10"/><rect x="1.6" y="-10" width="2.4" height="10"/><path d="M-3 -45 C-12 -42 -18 -32 -26 -28 C-16 -28 -9 -33 -5 -37 Z"/>`; break;
      case 'traveller': s = head(-40, 5) + `<rect x="-5" y="-55" width="10" height="9"/><rect x="-8.5" y="-46.5" width="17" height="2"/><path d="M-6.5 -34 Q0 -36 6.5 -34 L9 -7 L3 -7 L3 0 L-3 0 L-3 -7 L-9 -7 Z"/><rect x="10" y="-15" width="13" height="10" rx="1.5"/><line x1="8" y1="-20" x2="13" y2="-15" stroke="${c}" stroke-width="1.5"/>`; break;
      case 'king': s = head() + `<path d="M-6 -33 Q0 -35 6 -33 L12 0 L-12 0 Z"/><polygon points="-5,-45 -5,-52 -2.5,-48 0,-54 2.5,-48 5,-52 5,-45" fill="${P.accent}"/>`; break;
      case 'wizard': s = head() + `<path d="M-6 -33 Q0 -35 6 -33 L10 0 L-10 0 Z"/><polygon points="-10,-44 10,-44 3,-68"/><line x1="-12" y1="0" x2="-12" y2="-52" stroke="${c}" stroke-width="2"/><circle cx="-12" cy="-55" r="10" fill="${P.accent}" opacity=".3"/><circle cx="-12" cy="-55" r="3.5" fill="${P.accent}"/>`; break;
      case 'astronaut': s = `<g fill="${P.light}"><circle cx="0" cy="-41" r="8"/><path d="M-8 -33 Q0 -36 8 -33 L10 -12 L4 -12 L4 0 L-4 0 L-4 -12 L-10 -12 Z"/><rect x="-14" y="-32" width="6" height="16" rx="2"/></g><ellipse cx="1.5" cy="-41" rx="5.5" ry="4" fill="${P.dark}"/><ellipse cx="3" cy="-42.5" rx="1.6" ry="1" fill="#fff" opacity=".7"/>`; break;
      case 'child': s = `<g transform="scale(.75)">${head(-38, 6.5)}${legs}</g>`; break;
      case 'sit': s = head(-30, 5.5) + `<path d="M-5 -24 Q0 -26 5 -24 L6 -9 L18 -9 L20 0 L15 0 L14 -4 L-4 -4 Z"/>`; break;
      default: s = head() + legs;
    }
    const hy = kind === 'child' ? 0.75 : 1;
    const hand = (dx, dy) => `translate(${dx} ${f(dy * (1 - hy) * -30)})`;
    let h = '';
    if (hold === 'balloon') h = `<path d="M6 -24 Q14 -60 10 -86" stroke="${c}" fill="none" stroke-width="1"/><ellipse cx="10" cy="-98" rx="9" ry="11" fill="${P.accent}"/><ellipse cx="7" cy="-102" rx="2.2" ry="3.4" fill="#fff" opacity=".45"/>`;
    if (hold === 'lantern') h = `<line x1="7" y1="-22" x2="12" y2="-14" stroke="${c}" stroke-width="1.2"/><circle cx="12" cy="-10" r="12" fill="${P.accent}" opacity=".22"/><rect x="9.5" y="-13.5" width="5" height="7" rx="1" fill="${P.accent}"/>`;
    if (hold === 'umbrella') h = `<path d="M-19 -50 Q0 -72 19 -50 Q14 -53 9.5 -50 Q4.75 -53 0 -50 Q-4.75 -53 -9.5 -50 Q-14 -53 -19 -50 Z" fill="${P.accent}"/><line x1="0" y1="-61" x2="3" y2="-28" stroke="${c}" stroke-width="1.5"/>`;
    if (hold === 'flower') h = `<line x1="7" y1="-24" x2="10" y2="-40" stroke="${c}" stroke-width="1.2"/><circle cx="10" cy="-43" r="4" fill="${P.accent}"/>`;
    return `<g fill="${c}">${s}${h ? `<g transform="${hand(0, 1)}">${h}</g>` : ''}</g>`;
  };
  const randPerson = (extra = []) => pick(['plain', 'dress', 'traveller', 'king', 'wizard', 'child', 'plain', 'dress', ...extra]);
  const randHold = () => pick(['none', 'balloon', 'lantern', 'umbrella', 'none', 'flower', 'lantern']);

  const branchTree = (len0, depth, w0, c, leaf) => {
    let out = '';
    const br = (x1, y1, len, ang, d, w) => {
      const x2 = x1 + Math.cos(ang) * len, y2 = y1 + Math.sin(ang) * len;
      out += `<path d="M${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)}" stroke="${c}" stroke-width="${f(w)}" stroke-linecap="round"/>`;
      if (d > 0) { br(x2, y2, len * r(0.66, 0.8), ang - r(0.25, 0.6), d - 1, w * 0.68); br(x2, y2, len * r(0.66, 0.8), ang + r(0.25, 0.6), d - 1, w * 0.68); } else if (leaf) out += leaf(x2, y2);
    };
    br(0, 0, len0, -Math.PI / 2 + r(-0.15, 0.15), depth, w0);
    return out;
  };

  const A = { // животные; основание — (0,0)
    cat: (c = dk) => `<g fill="${c}"><path d="M-17 0 C-25 -18 -22 -38 -10 -46 L10 -46 C22 -38 25 -18 17 0 Z"/><circle cx="0" cy="-54" r="13"/><polygon points="-12.5,-58 -10,-75 -2,-65"/><polygon points="12.5,-58 10,-75 2,-65"/></g><path d="M15 -3 C36 -2 40 -24 28 -34" stroke="${c}" stroke-width="5" fill="none" stroke-linecap="round"/><ellipse cx="-5" cy="-55" rx="2.6" ry="3.2" fill="${P.accent}"/><ellipse cx="5" cy="-55" rx="2.6" ry="3.2" fill="${P.accent}"/>`,
    fox: () => `<path d="M12 -4 C42 0 52 -32 34 -48 C40 -26 28 -14 12 -14 Z" fill="${P.accent}"/><path d="M34 -48 C42 -40 42 -30 40 -26 C38 -34 34 -42 30 -46 Z" fill="${P.light}"/><g fill="${P.accent}"><path d="M-14 0 C-20 -18 -16 -36 -6 -44 L6 -44 C16 -36 20 -18 14 0 Z"/><path d="M-14 -58 L-12 -78 L-4 -66 L4 -66 L12 -78 L14 -58 L0 -42 Z"/></g><path d="M-6 -44 L0 -14 L6 -44 Z" fill="${P.light}" opacity=".9"/><circle cx="0" cy="-43" r="2" fill="${dk}"/><circle cx="-5" cy="-58" r="1.6" fill="${dk}"/><circle cx="5" cy="-58" r="1.6" fill="${dk}"/>`,
    rabbit: (c = dk) => `<g fill="${c}"><ellipse cx="0" cy="-18" rx="17" ry="19"/><circle cx="3" cy="-44" r="11"/><ellipse cx="-2" cy="-68" rx="4" ry="15" transform="rotate(-12 -2 -68)"/><ellipse cx="8" cy="-67" rx="4" ry="15" transform="rotate(14 8 -67)"/></g><circle cx="-16" cy="-12" r="5" fill="${P.light}"/><circle cx="7" cy="-46" r="1.8" fill="${P.light}"/>`,
    owl: (c = dk) => `<rect x="-17" y="-24" width="34" height="24" fill="${c}"/><ellipse cx="0" cy="-24" rx="17" ry="4" fill="${P.mid}"/><g fill="${c}"><path d="M-16 -24 C-20 -50 -14 -70 0 -70 C14 -70 20 -50 16 -24 Z"/><polygon points="-14,-62 -12,-80 -5,-67"/><polygon points="14,-62 12,-80 5,-67"/></g><circle cx="-7" cy="-55" r="6.5" fill="${P.light}"/><circle cx="7" cy="-55" r="6.5" fill="${P.light}"/><circle cx="-7" cy="-55" r="3" fill="${c}"/><circle cx="7" cy="-55" r="3" fill="${c}"/><polygon points="-2,-49 2,-49 0,-44" fill="${P.accent}"/>`,
    bear: (c = dk) => `<g fill="${c}"><ellipse cx="0" cy="-30" rx="30" ry="32"/><circle cx="0" cy="-70" r="18"/><circle cx="-14" cy="-84" r="6"/><circle cx="14" cy="-84" r="6"/><ellipse cx="-18" cy="-4" rx="11" ry="6"/><ellipse cx="18" cy="-4" rx="11" ry="6"/></g><ellipse cx="0" cy="-64" rx="7" ry="5" fill="${P.mid}"/><ellipse cx="0" cy="-30" rx="15" ry="18" fill="${P.mid}" opacity=".35"/>`,
    deer: (c = dk) => {
      let s = `<g fill="${c}"><ellipse cx="0" cy="-56" rx="30" ry="14"/><path d="M-20 -50 L-23 0 M-12 -50 L-10 0 M16 -50 L13 0 M24 -50 L27 0" stroke="${c}" stroke-width="4.5" stroke-linecap="round" fill="none"/><path d="M18 -64 L30 -92 L39 -90 L30 -58 Z"/><ellipse cx="39" cy="-93" rx="11" ry="6" transform="rotate(15 39 -93)"/><polygon points="-29,-62 -37,-52 -27,-56"/></g>`;
      const ant = (x0, dir) => { let o = ''; const g = (x, y, len, a, d) => { const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len; o += `<path d="M${f(x)} ${f(y)} L${f(x2)} ${f(y2)}" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>`; if (d > 0) { g(x2, y2, len * 0.75, a - 0.45, d - 1); g(x2, y2, len * 0.7, a + 0.45, d - 1); } }; g(x0, -98, 14, -Math.PI / 2 + dir * 0.35, 2); return o; };
      return s + ant(33, -1) + ant(37, 1);
    },
    elephant: (c = dk) => `<g fill="${c}"><ellipse cx="0" cy="-52" rx="42" ry="28"/><rect x="-34" y="-40" width="13" height="40" rx="3"/><rect x="-12" y="-40" width="13" height="40" rx="3"/><rect x="14" y="-40" width="13" height="40" rx="3"/><circle cx="40" cy="-62" r="20"/><path d="M52 -58 C64 -40 60 -14 50 -6 L44 -9 C52 -20 52 -38 44 -50 Z"/></g><path d="M-42 -54 Q-52 -40 -48 -30" stroke="${c}" stroke-width="3" fill="none"/><path d="M32 -78 C16 -78 16 -46 32 -46 C36 -56 36 -68 32 -78 Z" fill="${P.mid}" opacity=".6"/><circle cx="47" cy="-66" r="2.5" fill="${P.light}"/>`,
    turtle: (c = dk) => {
      let s = `<g fill="${c}"><ellipse cx="68" cy="-18" rx="14" ry="10"/><rect x="-42" y="-14" width="14" height="14" rx="4"/><rect x="28" y="-14" width="14" height="14" rx="4"/><polygon points="-55,-14 -70,-8 -55,-8"/></g><path d="M-55 -10 C-50 -60 50 -60 55 -10 Z" fill="${c}"/><path d="M-50 -12 C-44 -52 44 -52 50 -12" fill="none" stroke="${P.accent}" stroke-width="2.5" opacity=".7"/>`;
      for (const [x, y] of [[-28, -22], [0, -30], [28, -22], [-14, -40], [14, -40]]) s += `<circle cx="${x}" cy="${y}" r="8" fill="none" stroke="${P.accent}" stroke-width="2.2" opacity=".55"/>`;
      return s + `<circle cx="73" cy="-21" r="2" fill="${P.light}"/>`;
    },
    snail: (c = dk, shell) => `<path d="M-48 0 C-48 -8 -40 -12 -28 -12 L36 -12 C44 -14 46 -26 50 -36 L57 -36 C58 -20 56 -4 46 0 Z" fill="${c}"/><path d="M51 -36 L46 -54 M55 -36 L60 -52" stroke="${c}" stroke-width="2"/><circle cx="46" cy="-55" r="2.5" fill="${c}"/><circle cx="60" cy="-53" r="2.5" fill="${c}"/>` + (shell || `<circle cx="0" cy="-40" r="30" fill="${P.accent}"/><path d="M0 -40 m-4 0 a4 4 0 1 1 8 0 a9 9 0 1 1 -17 0 a14 14 0 1 1 27 0 a20 20 0 1 1 -38 3" stroke="${c}" stroke-width="2.5" fill="none" opacity=".7"/>`),
  };

  // ——— предметы на земле ———
  const G = {
    door() {
      return rock() + `<polygon points="-26,0 26,0 80,45 -10,45" fill="${P.light}" opacity=".3"/><path d="M-34 0 V-110 A34 34 0 0 1 34 -110 V0 Z" fill="${dk}"/><path d="M-26 0 V-108 A26 26 0 0 1 26 -108 V0 Z" fill="${P.light}"/><polygon points="-26,0 -26,-130 -2,-120 -2,8" fill="${P.mid}"/><circle cx="-7" cy="-56" r="2.5" fill="${P.accent}"/>`;
    },
    stairs() {
      const n = ri(8, 14), w = 16, h = 18;
      let d = 'M0 0';
      for (let i = 0; i < n; i++) d += ` v${-h} h${w}`;
      d += ' v16 L16 18 L0 18 Z';
      const topper = chance(0.5) ? `<g transform="translate(${n * w - 8} ${-n * h})"><path d="M-14 0 V-40 A14 14 0 0 1 14 -40 V0 Z" fill="${P.light}"/></g>` : '';
      return `<g transform="scale(${chance(0.5) ? 1 : -1} 1)"><path d="${d}" fill="${dk}"/>${topper}</g>`;
    },
    tree() {
      const fruit = pick(['none', 'lantern', 'leaf', 'leaf', 'moon', 'leaf']);
      const leaf = (x, y) => {
        if (fruit === 'leaf') return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r(6, 12))}" fill="${P.mid}" opacity=".85"/>`;
        if (fruit === 'lantern' && chance(0.35)) return `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x)}" y2="${f(y + 10)}" stroke="${dk}"/><circle cx="${f(x)}" cy="${f(y + 14)}" r="5" fill="${P.accent}"/>`;
        if (fruit === 'moon' && chance(0.2)) return `<circle cx="${f(x)}" cy="${f(y)}" r="7" fill="${P.light}"/>`;
        return '';
      };
      return rock() + branchTree(r(55, 75), ri(5, 6), 12, dk, leaf);
    },
    house() {
      const lit = P.accent;
      let s = rock() + `<rect x="-30" y="-52" width="60" height="52" fill="${dk}"/><polygon points="-40,-50 0,-88 40,-50" fill="${dk}"/><rect x="14" y="-84" width="10" height="22" fill="${dk}"/><rect x="-20" y="-40" width="14" height="14" fill="${lit}"/><rect x="6" y="-40" width="14" height="14" fill="${chance(0.5) ? lit : P.mid}"/><rect x="-6" y="-20" width="12" height="20" fill="${P.mid}"/>`;
      for (let i = 0; i < 4; i++) s += `<circle cx="${f(19 + i * 6 + r(-2, 2))}" cy="${f(-92 - i * 12)}" r="${f(4 + i * 2)}" fill="${P.light}" opacity="${f(0.5 - i * 0.1)}"/>`;
      if (chance(0.3)) s = `<g transform="translate(0 -40)">${s}</g><path d="M-20 -40 L-24 0 M20 -40 L24 0 M0 -40 L0 0" stroke="${dk}" stroke-width="4"/>`;
      return s;
    },
    lighthouse() {
      let s = rock() + `<polygon points="-4,-160 -300,${f(r(-260, -140))} -300,${f(r(-110, -60))}" fill="${P.light}" opacity=".22"/><polygon points="-20,0 20,0 11,-150 -11,-150" fill="${P.light}"/>`;
      for (let i = 0; i < 3; i++) { const y1 = -20 - i * 45, y2 = y1 - 20; const w1 = 20 - (-y1 / 150) * 9, w2 = 20 - (-y2 / 150) * 9; s += `<polygon points="${f(-w1)},${y1} ${f(w1)},${y1} ${f(w2)},${y2} ${f(-w2)},${y2}" fill="${P.accent}"/>`; }
      return s + `<rect x="-15" y="-156" width="30" height="6" fill="${dk}"/><rect x="-10" y="-174" width="20" height="18" fill="${P.accent}" opacity=".9"/><circle cx="0" cy="-165" r="6" fill="${P.light}"/><polygon points="-13,-174 13,-174 0,-190" fill="${dk}"/>`;
    },
    mushroom() {
      let s = rock() + `<path d="M-12 0 Q-16 -40 -8 -70 L8 -70 Q16 -40 12 0 Z" fill="${P.light}"/><path d="M-60 -64 Q-50 -120 0 -124 Q50 -120 60 -64 Q0 -76 -60 -64 Z" fill="${P.accent}"/>`;
      for (let i = 0; i < 5; i++) s += `<circle cx="${f(r(-40, 40))}" cy="${f(r(-112, -82))}" r="${f(r(3, 7))}" fill="${P.light}" opacity=".9"/>`;
      if (chance(0.5)) s += `<path d="M-4 0 V-16 A4 4 0 0 1 4 -16 V0 Z" fill="${dk}"/><circle cx="0" cy="-40" r="3.5" fill="${P.accent}"/>`;
      return s;
    },
    chair() {
      return rock(30) + `<g fill="none" stroke="${dk}" stroke-width="5" stroke-linecap="round"><path d="M-20 0 V-40 H20 V0 M20 -40 V-95 M-20 -40 V-95 M-20 -95 H20 M-20 -70 H20"/></g>`;
    },
    piano() {
      return rock(70) + `<g fill="${dk}"><path d="M-60 -58 H30 C60 -58 70 -78 52 -88 C40 -94 26 -84 10 -80 L-60 -76 Z"/><rect x="-60" y="-58" width="9" height="58"/><rect x="34" y="-58" width="9" height="58"/><rect x="-8" y="-58" width="8" height="52"/><polygon points="-56,-78 40,-92 46,-150"/></g><line x1="20" y1="-84" x2="34" y2="-128" stroke="${dk}" stroke-width="2"/><rect x="-66" y="-64" width="30" height="6" fill="${P.light}"/>${[0, 1, 2, 3, 4].map((i) => `<rect x="${-64 + i * 6}" y="-64" width="2.5" height="3.5" fill="${dk}"/>`).join('')}`;
    },
    candle() {
      return rock(30) + glowAt(0, -122, 70, 0.6) + `<rect x="-14" y="-100" width="28" height="100" rx="3" fill="${P.light}"/><path d="M-14 -100 Q-14 -92 -10 -88 Q-8 -80 -6 -88 Q-2 -96 6 -94 Q10 -86 12 -92 L14 -100 Z" fill="${P.light}"/><rect x="-14" y="-100" width="28" height="6" fill="${P.mid}" opacity=".25"/><line x1="0" y1="-100" x2="0" y2="-108" stroke="${dk}" stroke-width="2"/><path d="M0 -136 C8 -122 8 -110 0 -106 C-8 -110 -8 -122 0 -136 Z" fill="${P.accent}"/><path d="M0 -124 C3 -118 3 -112 0 -110 C-3 -112 -3 -118 0 -124 Z" fill="#fff" opacity=".7"/>`;
    },
    king() {
      return rock(36) + `<g fill="${dk}"><path d="M-30 0 H30 V-10 Q30 -16 22 -16 H-22 Q-30 -16 -30 -10 Z"/><path d="M-20 -16 Q-12 -60 -16 -80 H16 Q12 -60 20 -16 Z"/><ellipse cx="0" cy="-84" rx="22" ry="7"/><path d="M-16 -88 Q-20 -112 0 -116 Q20 -112 16 -88 Z"/><rect x="-3" y="-136" width="6" height="22"/><rect x="-10" y="-130" width="20" height="6"/></g><ellipse cx="-6" cy="-50" rx="3" ry="22" fill="${P.light}" opacity=".15"/>`;
    },
    rook() {
      return rock(40) + `<g fill="${dk}"><path d="M-32 0 H32 V-10 Q32 -16 24 -16 H-24 Q-32 -16 -32 -10 Z"/><path d="M-22 -16 L-18 -96 H18 L22 -16 Z"/><path d="M-26 -96 H26 V-122 H16 V-110 H6 V-122 H-6 V-110 H-16 V-122 H-26 Z"/></g><path d="M-5 -60 V-72 A5 5 0 0 1 5 -72 V-60 Z" fill="${P.accent}"/>`;
    },
    mirror() {
      const g = id('mir'), c = id('mc');
      const other = PAL[Math.floor(R() * PAL.length)];
      defs += `<linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hue(other.sky[0], dh)}"/><stop offset="1" stop-color="${hue(other.sky[1], dh)}"/></linearGradient><clipPath id="${c}"><ellipse cx="0" cy="-90" rx="34" ry="52"/></clipPath>`;
      let inside = `<rect x="-40" y="-150" width="80" height="120" fill="url(#${g})"/>`;
      for (let i = 0; i < 12; i++) inside += `<circle cx="${f(r(-34, 34))}" cy="${f(r(-140, -60))}" r="${f(r(0.6, 1.6))}" fill="#fff" opacity=".8"/>`;
      inside += `<circle cx="${f(r(-12, 12))}" cy="-110" r="9" fill="${hue(other.light, dh)}"/><path d="M-40 -60 Q-20 -72 0 -64 T40 -66 V-30 H-40 Z" fill="${hue(other.dark, dh)}" opacity=".8"/>`;
      return rock(36) + `<line x1="-20" y1="0" x2="-10" y2="-50" stroke="${dk}" stroke-width="4"/><line x1="20" y1="0" x2="10" y2="-50" stroke="${dk}" stroke-width="4"/><ellipse cx="0" cy="-90" rx="40" ry="58" fill="${dk}"/><g clip-path="url(#${c})">${inside}</g><ellipse cx="0" cy="-90" rx="40" ry="58" fill="none" stroke="${P.accent}" stroke-width="2.5"/>`;
    },
    bicycle() {
      return `<g fill="none" stroke="${dk}" stroke-width="3.5"><circle cx="-32" cy="-24" r="22"/><circle cx="32" cy="-24" r="22"/><path d="M-32 -24 L-8 -24 L14 -54 L-14 -54 Z M-8 -24 L-18 -62 M32 -24 L18 -66 L26 -70"/></g><rect x="-26" y="-66" width="16" height="4" rx="2" fill="${dk}"/>` + (chance(0.5) ? `<path d="M30 -70 Q44 -80 40 -94" stroke="${dk}" fill="none"/><ellipse cx="40" cy="-104" rx="8" ry="10" fill="${P.accent}"/>` : '');
    },
    tent() {
      return glowAt(0, -20, 60, 0.4) + `<polygon points="-55,0 0,-80 55,0" fill="${dk}"/><polygon points="-14,0 0,-40 14,0" fill="${P.accent}"/><line x1="0" y1="-80" x2="0" y2="-96" stroke="${dk}" stroke-width="2"/><polygon points="0,-96 14,-91 0,-86" fill="${P.accent}"/>`;
    },
    windmill() {
      const a = r(0, 90);
      let blades = '';
      for (let i = 0; i < 4; i++) blades += `<g transform="rotate(${f(a + i * 90)})"><rect x="-2" y="-78" width="4" height="78" fill="${dk}"/><rect x="2" y="-74" width="16" height="56" fill="${P.light}" stroke="${dk}" stroke-width="2"/></g>`;
      return `<polygon points="-24,0 24,0 14,-110 -14,-110" fill="${dk}"/><path d="M-7 0 V-18 A7 7 0 0 1 7 -18 V0 Z" fill="${P.accent}"/><rect x="-5" y="-70" width="10" height="12" fill="${P.accent}"/><g transform="translate(0 -110)">${blades}<circle r="6" fill="${P.accent}"/></g>`;
    },
    hat() {
      const what = pick(['ears', 'flowers', 'ladder', 'stars']);
      let s = `<rect x="-30" y="-70" width="60" height="66" rx="4" fill="${dk}"/><ellipse cx="0" cy="-4" rx="48" ry="8" fill="${dk}"/><rect x="-30" y="-26" width="60" height="10" fill="${P.accent}"/>`;
      if (what === 'ears') s = `<g fill="${dk}"><ellipse cx="-8" cy="-92" rx="6" ry="24" transform="rotate(-10 -8 -92)"/><ellipse cx="9" cy="-90" rx="6" ry="24" transform="rotate(12 9 -90)"/></g><ellipse cx="-8" cy="-92" rx="2.5" ry="16" fill="${P.accent}" opacity=".6" transform="rotate(-10 -8 -92)"/>` + s;
      if (what === 'flowers') for (let i = 0; i < 6; i++) { const x = r(-24, 24), y = r(-120, -84); s += `<line x1="${f(x * 0.5)}" y1="-70" x2="${f(x)}" y2="${f(y)}" stroke="${dk}" stroke-width="2"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r(5, 9))}" fill="${pick([P.accent, P.light])}"/>`; }
      if (what === 'ladder') { s += `<g transform="translate(0 -70)">${G.ladder(r(200, 320), true)}</g>`; }
      if (what === 'stars') { s += glowAt(0, -90, 70, 0.6); for (let i = 0; i < 7; i++) s += T(r(-40, 40), r(-170, -80), r(0.4, 0.9), r(0, 60), star5(10, P.accent)); }
      return s;
    },
    apple() {
      return `<path d="M0 -92 C-20 -104 -58 -96 -58 -56 C-58 -20 -30 2 -14 0 C-8 -1 -4 -4 0 -4 C4 -4 8 -1 14 0 C30 2 58 -20 58 -56 C58 -96 20 -104 0 -92 Z" fill="${P.accent}"/><path d="M0 -92 Q2 -110 10 -118" stroke="${dk}" stroke-width="4" fill="none"/><path d="M6 -108 Q22 -124 34 -110 Q20 -100 6 -108 Z" fill="${P.mid}"/><path d="M-9 0 V-26 A9 9 0 0 1 9 -26 V0 Z" fill="${dk}"/><rect x="-36" y="-64" width="14" height="14" rx="2" fill="${P.light}"/><rect x="22" y="-64" width="14" height="14" rx="2" fill="${P.light}"/><ellipse cx="-30" cy="-80" rx="6" ry="12" fill="#fff" opacity=".2" transform="rotate(30 -30 -80)"/>`;
    },
    rocket() {
      const flying = chance(0.4);
      return (flying ? `<path d="M-10 4 Q0 60 10 4 Z" fill="${P.accent}"/><path d="M-5 4 Q0 34 5 4 Z" fill="${P.light}"/>` + glowAt(0, 20, 50, 0.6) : '') +
        `<path d="M0 -130 C22 -110 24 -60 18 -14 H-18 C-24 -60 -22 -110 0 -130 Z" fill="${P.light}"/><path d="M0 -130 C10 -122 15 -110 17 -98 H-17 C-15 -110 -10 -122 0 -130 Z" fill="${P.accent}"/><path d="M-18 -40 L-34 -4 L-18 -14 Z M18 -40 L34 -4 L18 -14 Z" fill="${P.accent}"/><circle cy="-70" r="9" fill="${P.mid}" stroke="${dk}" stroke-width="3"/><rect x="-10" y="-14" width="20" height="8" fill="${dk}"/>`;
    },
    ladder(h = r(260, 420), noTop) {
      let s = `<line x1="-14" y1="0" x2="-10" y2="${f(-h)}" stroke="${dk}" stroke-width="5"/><line x1="14" y1="0" x2="10" y2="${f(-h)}" stroke="${dk}" stroke-width="5"/>`;
      for (let y = -18; y > -h; y -= 22) s += `<line x1="-13" x2="13" y1="${y}" y2="${y}" stroke="${dk}" stroke-width="4"/>`;
      if (!noTop) s += `<ellipse cx="0" cy="${f(-h)}" rx="60" ry="18" fill="${P.light}" opacity=".7"/>`;
      return s;
    },
  };

  // ——— летающие предметы ———
  const FLY = {
    eye() {
      let s = `<path d="M-62 0 Q0 -48 62 0 Q0 48 -62 0 Z" fill="${P.light}"/><circle r="24" fill="${P.accent}"/><circle r="11" fill="${P.dark}"/><circle cx="6" cy="-7" r="4" fill="#fff"/>`;
      for (let i = -3; i <= 3; i++) { const a = -Math.PI / 2 + i * 0.28; s += `<line x1="${f(Math.cos(a) * 38)}" y1="${f(Math.sin(a) * 30 - 2)}" x2="${f(Math.cos(a) * 52)}" y2="${f(Math.sin(a) * 46 - 4)}" stroke="${P.dark}" stroke-width="3" stroke-linecap="round"/>`; }
      return s;
    },
    key() {
      return `<g fill="none" stroke="${P.accent}" stroke-width="9" stroke-linecap="round"><circle r="24"/><line x1="24" y1="0" x2="120" y2="0"/><line x1="100" y1="0" x2="100" y2="20"/><line x1="116" y1="0" x2="116" y2="16"/></g><circle r="8" fill="${P.light}" opacity=".6"/>`;
    },
    fish(c) {
      c = c || pick([P.accent, P.light]);
      return `<ellipse rx="34" ry="15" fill="${c}"/><polygon points="28,0 56,-18 50,0 56,18" fill="${c}"/><circle cx="-18" cy="-3" r="3" fill="${P.dark}"/><path d="M-6 -12 Q0 0 -6 12" stroke="${P.dark}" stroke-width="2" fill="none" opacity=".5"/>`;
    },
    whale(withHouse) {
      let s = `<path d="M-120 0 C-120 -50 -40 -70 40 -50 C80 -40 110 -20 128 -38 L150 -70 L146 -32 L172 -22 L134 -14 C110 10 60 30 0 30 C-60 30 -120 25 -120 0 Z" fill="${P.dark}"/><path d="M-115 10 C-80 26 -20 30 40 22" stroke="${P.light}" stroke-width="3" fill="none" opacity=".35"/><circle cx="-88" cy="-6" r="3.5" fill="${P.light}"/>`;
      if (withHouse === true || (withHouse !== false && chance(0.35))) s += `<g transform="translate(-10 -58) scale(.45)"><rect x="-30" y="-52" width="60" height="52" fill="${P.mid}"/><polygon points="-40,-50 0,-88 40,-50" fill="${P.mid}"/><rect x="-10" y="-38" width="20" height="16" fill="${P.accent}"/></g>`;
      else for (let i = 0; i < 4; i++) s += `<circle cx="${f(-70 + r(-8, 8))}" cy="${f(-56 - i * 12)}" r="${f(3 + i)}" fill="${P.light}" opacity=".6"/>`;
      return s;
    },
    balloons() {
      let s = '';
      for (let i = ri(3, 7); i > 0; i--) {
        const bx = r(-50, 50), by = r(-150, -80), c = pick([P.accent, P.light, P.mid]);
        s += `<path d="M0 0 Q${f(bx * 0.4)} ${f(by * 0.5)} ${f(bx)} ${f(by + 22)}" stroke="${P.dark}" fill="none" stroke-width="1.5"/><ellipse cx="${f(bx)}" cy="${f(by)}" rx="17" ry="21" fill="${c}"/><ellipse cx="${f(bx - 6)}" cy="${f(by - 8)}" rx="4" ry="6" fill="#fff" opacity=".4"/>`;
      }
      const tied = pick(['fish', 'chair', 'none', 'key', 'cat']);
      if (tied === 'fish') s += `<g transform="scale(.6)">${FLY.fish()}</g>`;
      if (tied === 'chair') s += `<g transform="translate(0 40) scale(.5)">${G.chair()}</g>`;
      if (tied === 'key') s += `<g transform="rotate(90) scale(.45)">${FLY.key()}</g>`;
      if (tied === 'cat') s += `<g transform="translate(0 60) scale(.7)">${A.cat()}</g>`;
      return s;
    },
    hotair() {
      return `<path d="M-50 -60 C-50 -130 50 -130 50 -60 C50 -30 20 -10 14 10 L-14 10 C-20 -10 -50 -30 -50 -60 Z" fill="${P.accent}"/><path d="M-16 -118 C-30 -80 -20 -30 -8 10 M16 -118 C30 -80 20 -30 8 10" stroke="${P.light}" stroke-width="5" fill="none" opacity=".7"/><line x1="-12" y1="10" x2="-10" y2="28" stroke="${P.dark}" stroke-width="2"/><line x1="12" y1="10" x2="10" y2="28" stroke="${P.dark}" stroke-width="2"/><rect x="-13" y="28" width="26" height="18" fill="${P.dark}"/>`;
    },
    island() {
      let s = `<rect x="38" y="4" width="10" height="${f(r(120, 260))}" fill="${P.light}" opacity=".45"/><path d="M-75 0 Q0 16 75 0 L36 48 L6 120 L-22 60 Z" fill="${P.dark}"/><path d="M-78 0 Q0 -12 78 0 Q0 14 -78 0 Z" fill="${P.mid}"/>`;
      const what = pick(['tree', 'house', 'door', 'lighthouse', 'windmill', 'tent']);
      return s + `<g transform="translate(${f(r(-25, 15))} 2) scale(.55)">${G[what]()}</g>`;
    },
    clock() {
      let s = `<circle r="46" fill="${P.light}" stroke="${P.dark}" stroke-width="6"/>`;
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; s += `<line x1="${f(Math.cos(a) * 36)}" y1="${f(Math.sin(a) * 36)}" x2="${f(Math.cos(a) * 41)}" y2="${f(Math.sin(a) * 41)}" stroke="${P.dark}" stroke-width="3"/>`; }
      const a1 = r(0, 6.28), a2 = r(0, 6.28);
      s += `<line x2="${f(Math.cos(a1) * 24)}" y2="${f(Math.sin(a1) * 24)}" stroke="${P.dark}" stroke-width="5" stroke-linecap="round"/><line x2="${f(Math.cos(a2) * 34)}" y2="${f(Math.sin(a2) * 34)}" stroke="${P.accent}" stroke-width="3" stroke-linecap="round"/><circle r="4" fill="${P.dark}"/>`;
      if (chance(0.4)) s += `<path d="M-30 30 Q-34 60 -26 90 Q-22 70 -16 40 Z" fill="${P.light}"/>`; // «тающие» часы
      return s;
    },
    jellyfish() {
      let s = `<path d="M-40 0 C-40 -55 40 -55 40 0 Q30 -6 20 0 Q10 -6 0 0 Q-10 -6 -20 0 Q-30 -6 -40 0 Z" fill="${P.light}" opacity=".85"/>`;
      for (let i = -3; i <= 3; i++) { let d = `M${i * 10} 0`; for (let k = 1; k <= 6; k++) d += ` Q${f(i * 10 + (k % 2 ? 8 : -8))} ${k * 14 - 7} ${f(i * 10)} ${k * 14}`; s += `<path d="${d}" stroke="${P.light}" stroke-width="2" fill="none" opacity=".6"/>`; }
      return s;
    },
    umbrella() {
      return `<path d="M-60 0 Q-60 -55 0 -58 Q60 -55 60 0 Q45 -12 30 0 Q15 -12 0 0 Q-15 -12 -30 0 Q-45 -12 -60 0 Z" fill="${P.accent}"/><path d="M0 -58 V60 Q0 74 -12 70" stroke="${P.dark}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
    },
    cage() {
      let s = `<g stroke="${P.dark}" stroke-width="3" fill="none"><path d="M-40 0 V-60 Q-40 -100 0 -104 Q40 -100 40 -60 V0 Z"/><line x1="0" y1="-104" x2="0" y2="-120"/><circle cx="0" cy="-126" r="6"/>`;
      for (let x = -26; x <= 26; x += 13) s += `<path d="M${x} 0 V-60 Q${x} -96 0 -104"/>`;
      s += `<line x1="-44" x2="44" y1="0" y2="0" stroke-width="6"/></g>`;
      const inner = pick(['bird', 'bird', 'moon', 'heart', 'fish']);
      const bird = `<path d="M-10 0 Q0 -14 12 -4 L20 -6 L13 1 Q4 10 -10 0 Z" fill="${P.accent}"/>`;
      if (inner === 'bird') s += chance(0.5) ? `<g transform="translate(0 -30)">${bird}</g>` : `<g transform="translate(70 -90) scale(1.2)">${bird}</g>`;
      if (inner === 'moon') s += glowAt(0, -48, 50, 0.6) + `<circle cx="0" cy="-48" r="20" fill="${P.light}"/>`;
      if (inner === 'heart') s += T(0, -50, 0.7, 0, FLY.heart());
      if (inner === 'fish') s += T(0, -45, 0.6, 0, FLY.fish());
      return s;
    },
    hourglass() {
      return `<g><polygon points="-30,-60 30,-60 4,0 30,60 -30,60 -4,0" fill="${P.light}" opacity=".5"/><polygon points="-20,-40 20,-40 2,-4 -2,-4" fill="${P.accent}"/><polygon points="0,10 24,58 -24,58" fill="${P.accent}"/><line x1="0" y1="-4" x2="0" y2="50" stroke="${P.accent}" stroke-width="2"/><rect x="-38" y="-68" width="76" height="9" fill="${P.dark}"/><rect x="-38" y="59" width="76" height="9" fill="${P.dark}"/></g>`;
    },
    boat() {
      return `<polygon points="-60,-10 60,-10 40,16 -40,16" fill="${P.light}"/><polygon points="-30,-10 0,-58 30,-10" fill="${P.light}"/><polygon points="0,-58 30,-10 0,-10" fill="${P.mid}" opacity=".5"/><polygon points="-60,-10 -40,16 -20,-10" fill="${P.mid}" opacity=".4"/>`;
    },
    lanterns() {
      let s = '';
      for (let i = ri(6, 14); i > 0; i--) { const x = r(-120, 120), y = r(-180, 60), k = r(0.5, 1.2); s += `<g transform="translate(${f(x)} ${f(y)}) scale(${f(k)})"><circle r="16" fill="${P.accent}" opacity=".25"/><polygon points="-7,-9 7,-9 5,9 -5,9" fill="${P.accent}"/></g>`; }
      return s;
    },
    book() {
      let s = `<path d="M0 0 Q-30 -14 -70 -6 V30 Q-30 22 0 36 Z" fill="${P.light}"/><path d="M0 0 Q30 -14 70 -6 V30 Q30 22 0 36 Z" fill="${P.light}" opacity=".85"/><line x1="0" y1="0" x2="0" y2="36" stroke="${P.dark}" stroke-width="2"/>`;
      for (let i = ri(3, 7); i > 0; i--) s += `<g transform="translate(${f(r(-60, 80))} ${f(r(-160, -30))}) rotate(${f(r(-40, 40))})"><path d="M-10 0 Q0 -6 10 0 L10 16 Q0 10 -10 16 Z" fill="${P.light}" opacity=".9"/></g>`;
      return s;
    },
    heart() {
      return `<path d="M0 30 C-50 0 -50 -40 -24 -44 C-10 -46 -2 -36 0 -28 C2 -36 10 -46 24 -44 C50 -40 50 0 0 30 Z" fill="${P.accent}"/><ellipse cx="-22" cy="-26" rx="6" ry="10" fill="#fff" opacity=".3" transform="rotate(-30 -22 -26)"/>`;
    },
    crown() {
      return `<path d="M-50 20 L-56 -30 L-28 -6 L0 -44 L28 -6 L56 -30 L50 20 Z" fill="${P.accent}"/><rect x="-50" y="14" width="100" height="12" fill="${P.accent}"/><circle cx="0" cy="4" r="7" fill="${P.light}"/><circle cx="-28" cy="8" r="5" fill="${P.light}"/><circle cx="28" cy="8" r="5" fill="${P.light}"/>`;
    },
    mask() {
      return `<path d="M-50 -30 Q0 -46 50 -30 Q54 20 0 46 Q-54 20 -50 -30 Z" fill="${P.light}"/><path d="M-32 -10 Q-20 -22 -8 -10 Q-20 -4 -32 -10 Z M32 -10 Q20 -22 8 -10 Q20 -4 32 -10 Z" fill="${P.dark}"/><path d="M-18 18 Q0 ${chance(0.5) ? 32 : 6} 18 18" stroke="${P.dark}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M-50 -30 Q-70 -50 -60 -70 M50 -30 Q70 -50 60 -70" stroke="${P.accent}" stroke-width="4" fill="none"/>`;
    },
    feather() {
      let s = `<path d="M0 60 Q-6 0 4 -70" stroke="${P.dark}" stroke-width="3" fill="none"/><path d="M4 -70 C40 -40 34 20 0 50 C-30 20 -30 -40 4 -70 Z" fill="${P.light}" opacity=".9"/>`;
      for (let i = 0; i < 9; i++) { const y = -56 + i * 12; s += `<path d="M${f(1 + i * 0.1)} ${y} L${f(18 - Math.abs(i - 4) * 2)} ${y - 10}" stroke="${P.mid}" stroke-width="1.5" opacity=".6"/>`; }
      return s;
    },
    bird() {
      return `<path d="M-60 -10 Q-30 -40 0 -4 Q30 -44 64 -14 Q30 -24 8 8 Q0 14 -8 8 Q-30 -20 -60 -10 Z" fill="${P.dark}"/><circle cx="0" cy="2" r="7" fill="${P.dark}"/><polygon points="6,2 14,4 6,6" fill="${P.accent}"/>`;
    },
    paperplane() {
      return `<polygon points="-50,10 60,-20 -10,30" fill="${P.light}"/><polygon points="-10,30 60,-20 0,16" fill="${P.mid}" opacity=".6"/><path d="M-60 16 Q-120 30 -160 10" stroke="${P.light}" stroke-width="2" stroke-dasharray="6 7" fill="none" opacity=".6"/>`;
    },
    train() {
      let s = '';
      const car = (x) => `<rect x="${x}" y="-30" width="54" height="30" rx="4" fill="${P.dark}"/><rect x="${x + 6}" y="-24" width="12" height="10" fill="${P.accent}"/><rect x="${x + 22}" y="-24" width="12" height="10" fill="${P.accent}"/><rect x="${x + 38}" y="-24" width="10" height="10" fill="${P.accent}"/><circle cx="${x + 12}" cy="2" r="6" fill="${P.dark}"/><circle cx="${x + 42}" cy="2" r="6" fill="${P.dark}"/>`;
      s += car(-120) + car(-60);
      s += `<rect x="0" y="-40" width="56" height="40" rx="4" fill="${P.dark}"/><rect x="30" y="-58" width="26" height="20" fill="${P.dark}"/><rect x="6" y="-58" width="10" height="20" fill="${P.dark}"/><rect x="34" y="-54" width="14" height="10" fill="${P.accent}"/><polygon points="56,-6 74,4 56,4" fill="${P.dark}"/><circle cx="14" cy="2" r="8" fill="${P.dark}"/><circle cx="40" cy="2" r="8" fill="${P.dark}"/>`;
      for (let i = 0; i < 6; i++) s += `<circle cx="${f(10 - i * 22 + r(-5, 5))}" cy="${f(-66 - i * 8 + r(-5, 5))}" r="${f(7 + i * 3)}" fill="${P.light}" opacity="${f(0.7 - i * 0.1)}"/>`;
      return s;
    },
    kite() {
      let s = `<polygon points="0,-50 30,0 0,40 -30,0" fill="${P.accent}"/><polygon points="0,-50 30,0 0,0" fill="${P.light}" opacity=".35"/><polygon points="0,0 0,40 -30,0" fill="${P.dark}" opacity=".2"/><path d="M0 40 Q14 70 -6 96 Q-20 120 4 150" stroke="${P.dark}" fill="none" stroke-width="1.5"/>`;
      for (let i = 0; i < 4; i++) s += `<polygon points="-6,${62 + i * 26} 6,${56 + i * 26} 6,${68 + i * 26}" fill="${P.light}"/>`;
      return s;
    },
  };

  // мини-сцены для «сосудов» (центр 0,0, радиус около 40)
  const mini = (kind) => {
    switch (kind) {
      case 'tree': return `<ellipse cx="0" cy="34" rx="50" ry="14" fill="${P.mid}"/>` + T(0, 30, 0.42, 0, branchTree(r(55, 70), 5, 12, dk, (x, y) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r(7, 12))}" fill="${P.accent}" opacity=".85"/>`));
      case 'house': return `<ellipse cx="0" cy="34" rx="50" ry="14" fill="${P.mid}"/>` + T(0, 30, 0.5, 0, G.house());
      case 'whale': return T(-4, 4, 0.3, r(-10, 10), FLY.whale(false));
      case 'moon': return glowAt(0, -4, 40, 0.7) + `<circle cx="0" cy="-4" r="14" fill="${P.light}"/>` + starField(8, 0).replace(/cy="[\d.]+"/g, () => `cy="${f(r(-36, 30))}"`).replace(/cx="[\d.]+"/g, () => `cx="${f(r(-36, 36))}"`);
      case 'storm': return T(0, -16, 1, 0, cloud(26, P.light, 0.9)) + `<polygon points="-2,-6 10,-6 2,10 10,10 -6,36 -1,16 -8,16" fill="${P.accent}"/>` + [-18, -10, 16, 24].map((x) => `<line x1="${x}" y1="0" x2="${x - 4}" y2="30" stroke="${P.light}" stroke-width="1.5" opacity=".7"/>`).join('');
      case 'boat': return `<path d="M-50 18 Q-25 10 0 18 T50 18 V60 H-50 Z" fill="${P.mid}"/>` + T(0, 14, 0.4, 0, FLY.boat());
      case 'fireflies': { let s = ''; for (let i = 0; i < 16; i++) { const x = r(-34, 34), y = r(-34, 34); s += `<circle cx="${f(x)}" cy="${f(y)}" r="5" fill="${P.accent}" opacity=".25"/><circle cx="${f(x)}" cy="${f(y)}" r="1.8" fill="${P.accent}"/>`; } return s; }
      case 'fox': return `<ellipse cx="0" cy="34" rx="50" ry="14" fill="${P.mid}"/>` + T(0, 30, 0.6, 0, A.fox());
      default: return T(0, 0, 0.7, 0, FLY.fish());
    }
  };
  const container = (kind, inner) => {
    const c = id('ct');
    if (kind === 'bowl') {
      defs += `<clipPath id="${c}"><circle cx="0" cy="-58" r="52"/></clipPath>`;
      return `<ellipse cx="0" cy="0" rx="40" ry="7" fill="${dk}"/><g clip-path="url(#${c})"><rect x="-60" y="-80" width="120" height="80" fill="${P.mid}" opacity=".55"/>${T(0, -50, 1, 0, inner)}</g><circle cx="0" cy="-58" r="52" fill="${P.light}" opacity=".1"/><circle cx="0" cy="-58" r="52" fill="none" stroke="${P.light}" stroke-width="3" opacity=".7"/><path d="M-30 -96 A40 40 0 0 1 -6 -106" stroke="#fff" stroke-width="4" fill="none" opacity=".5"/><ellipse cx="0" cy="-108" rx="22" ry="5" fill="none" stroke="${P.light}" stroke-width="3" opacity=".7"/>`;
    }
    if (kind === 'bulb') {
      defs += `<clipPath id="${c}"><circle cx="0" cy="-96" r="48"/></clipPath>`;
      return glowAt(0, -96, 110, 0.55) + `<rect x="-17" y="-40" width="34" height="40" rx="4" fill="${dk}"/>${[0, 1, 2].map((i) => `<rect x="-19" y="${-36 + i * 11}" width="38" height="4" fill="${P.mid}"/>`).join('')}<path d="M-17 -40 Q-20 -54 -32 -62 L32 -62 Q20 -54 17 -40 Z" fill="${P.light}" opacity=".2"/><g clip-path="url(#${c})"><rect x="-50" y="-150" width="100" height="110" fill="${P.dark}" opacity=".35"/>${T(0, -96, 1, 0, inner)}</g><circle cx="0" cy="-96" r="48" fill="none" stroke="${P.light}" stroke-width="3"/><path d="M-30 -118 A36 36 0 0 1 -10 -134" stroke="#fff" stroke-width="4" fill="none" opacity=".6"/>`;
    }
    if (kind === 'jar') {
      defs += `<clipPath id="${c}"><rect x="-40" y="-110" width="80" height="108" rx="16"/></clipPath>`;
      return glowAt(0, -56, 90, 0.4) + `<g clip-path="url(#${c})"><rect x="-40" y="-110" width="80" height="110" fill="${P.dark}" opacity=".3"/>${T(0, -56, 1.05, 0, inner)}</g><rect x="-40" y="-110" width="80" height="108" rx="16" fill="${P.light}" opacity=".08" stroke="${P.light}" stroke-width="3"/><rect x="-34" y="-124" width="68" height="16" rx="3" fill="${P.accent}"/><path d="M-28 -90 V-30" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".3"/>`;
    }
    // чашка с морем внутри
    let s = `<ellipse cx="0" cy="-2" rx="72" ry="10" fill="${dk}"/><path d="M-56 -78 Q-56 -4 0 -6 Q56 -4 56 -78 Z" fill="${P.light}"/><path d="M54 -64 C86 -66 86 -26 46 -28" stroke="${P.light}" stroke-width="9" fill="none"/><ellipse cx="0" cy="-78" rx="56" ry="13" fill="${P.mid}"/><path d="M-50 -78 Q-36 -86 -22 -78 T6 -78 T34 -78 T56 -78" stroke="${P.light}" stroke-width="2" fill="none" opacity=".6"/><path d="M-56 -60 Q0 -48 56 -60" stroke="${P.accent}" stroke-width="5" fill="none" opacity=".8"/>`;
    s += chance(0.6) ? T(r(-18, 18), -80, 0.32, 0, FLY.boat()) : T(0, -78, 0.18, 0, FLY.whale(false));
    for (let i = 0; i < 3; i++) s += `<path d="M${-20 + i * 20} -100 q-10 -20 0 -40 t0 -40" stroke="${P.light}" stroke-width="4" fill="none" opacity=".35" stroke-linecap="round"/>`;
    return s;
  };

  const fishingLine = (x1, y1, x2, y2) => `<path d="M${f(x1)} ${f(y1)} Q${f(x2 + 6)} ${f((y1 + y2) / 2)} ${f(x2)} ${f(y2)}" stroke="${P.light}" stroke-width="1.2" fill="none" opacity=".8"/>`;
  const hanging = () => {
    const w = pick(['star', 'star', 'fish', 'key', 'heart', 'moon']);
    if (w === 'star') return glowAt(0, 0, 36, 0.6) + T(0, 0, 1, r(-15, 15), star5(14, P.accent));
    if (w === 'fish') return T(0, 0, 0.5, 90, FLY.fish());
    if (w === 'key') return T(0, 0, 0.35, 90, FLY.key());
    if (w === 'heart') return T(0, 12, 0.45, 0, FLY.heart());
    return glowAt(0, 0, 36, 0.6) + `<circle r="12" fill="${P.light}"/>`;
  };
  const birds = () => {
    let s = '';
    const bx = r(40, 360), by = r(60, 300);
    for (let i = ri(3, 9); i > 0; i--) { const x = bx + r(-60, 60), y = by + r(-40, 40), k = r(0.6, 1.3); s += `<path d="M${f(x - 8 * k)} ${f(y - 3 * k)} Q${f(x - 3 * k)} ${f(y - 6 * k)} ${f(x)} ${f(y)} Q${f(x + 3 * k)} ${f(y - 6 * k)} ${f(x + 8 * k)} ${f(y - 3 * k)}" stroke="${P.dark}" stroke-width="1.8" fill="none"/>`; }
    return s;
  };
  const crescentShape = (x, y, rad, up) => {
    const m = id('cm');
    const mx = up ? x : x + rad * 0.45, my = up ? y - rad * 0.42 : y - rad * 0.2;
    defs += `<mask id="${m}"><rect width="400" height="600" fill="#fff"/><circle cx="${f(mx)}" cy="${f(my)}" r="${f(rad * 0.92)}" fill="#000"/></mask>`;
    return glowAt(x, y, rad * 2.6, 0.5) + `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="${P.light}" mask="url(#${m})"/>`;
  };

  const ANIMALS = ['cat', 'fox', 'rabbit', 'owl', 'bear', 'deer', 'elephant', 'turtle', 'snail'];
  const HS = { cat: 1.7, fox: 1.6, rabbit: 1.7, owl: 1.6, bear: 1.4, deer: 1.25, elephant: 1.2, turtle: 1.2, snail: 1.3, piano: 1.2, candle: 1.1, king: 1.3, rook: 1.3, mirror: 1.3, bicycle: 1.3, tent: 1.3, windmill: 1.1, hat: 1.3, apple: 1.3, rocket: 1.2 };
  const groundBody = (name) => (A[name] ? (name === 'fox' ? A.fox() : A[name]()) : G[name]());
  let groundList = ['door', 'stairs', 'tree', 'house', 'lighthouse', 'mushroom', 'ladder', 'tree', 'door', 'chair', 'piano', 'candle', 'king', 'rook', 'mirror', 'bicycle', 'tent', 'windmill', 'hat', 'apple', 'rocket', ...ANIMALS, ...ANIMALS];
  if (isSea) groundList = ['door', 'tree', 'house', 'lighthouse', 'mushroom', 'chair', 'piano', 'candle', 'mirror', 'king', 'rook', 'cat', 'owl', 'deer', 'fox'];
  if (setting === 'room') groundList = ['chair', 'piano', 'candle', 'mirror', 'cat', 'fox', 'owl', 'rabbit', 'tree', 'door', 'ladder', 'hat', 'king', 'rook', 'apple', 'mushroom', 'bear'];
  if (setting === 'underwater') groundList = ['door', 'house', 'lighthouse', 'chair', 'piano', 'mirror', 'tree', 'king', 'rook', 'turtle', 'snail', 'candle'];
  if (setting === 'planet') groundList = ['house', 'tree', 'lighthouse', 'door', 'mushroom', 'rocket', 'cat', 'fox', 'rabbit', 'tent', 'windmill', 'rook'];
  let flyList = Object.keys(FLY).filter((n) => n !== 'kite');
  if (setting === 'room') flyList = ['fish', 'whale', 'clock', 'cage', 'hourglass', 'book', 'lanterns', 'balloons', 'jellyfish', 'eye', 'key', 'heart', 'feather', 'paperplane', 'crown', 'mask'];
  if (setting === 'underwater') flyList = ['fish', 'whale', 'jellyfish', 'key', 'clock', 'book', 'eye', 'umbrella', 'cage', 'heart', 'hotair', 'crown', 'train'];

  const addFlyer = (avoidX, yMin = 140, yMax = 300) => {
    const name = pick(flyList.filter((n) => n !== 'island' && n !== 'lanterns'));
    const fx2 = avoidX < 200 ? r(240, 330) : r(70, 160);
    top += T(fx2, r(yMin, yMax), r(0.5, 0.85), name === 'key' ? r(-40, 40) : r(-20, 20), FLY[name]());
  };
  const addPerson = (avoidX, kind, hold, s) => {
    let px = r(40, 360);
    if (Math.abs(px - avoidX) < 70) px = px < 200 ? Math.min(380, px + 140) : Math.max(20, px - 140);
    if (kind === undefined) kind = setting === 'planet' || setting === 'space' ? pick(['astronaut', 'plain', 'dress', 'child']) : randPerson();
    const body = (isSea ? `<ellipse cx="0" cy="3" rx="16" ry="5" fill="${P.dark}"/>` : '') + person(kind, hold === undefined ? randHold() : hold);
    at(px, s || r(1.05, 1.4) * (setting === 'room' ? 1.25 : 1) * (setting === 'planet' ? 0.85 : 1), body);
    return px;
  };

  // ——— сюжеты ———
  if (opts.groundList === 'animals') groundList = ANIMALS.filter((n) => setting !== 'room' || !['deer', 'elephant'].includes(n));
  if (comp === 'classic') {
    if (onGround && setting !== 'clouds' && !opts.fly && (opts.ground || chance(0.75))) {
      const name = pick(groundList);
      const s = name === 'ladder' ? 1 : (HS[name] || 1.2) * r(0.85, 1.25) * (setting === 'room' ? 1.15 : 1) * (setting === 'planet' ? 0.8 : 1);
      at(mainX, s, chance(0.5) && name !== 'stairs' ? flipX(groundBody(name)) : groundBody(name));
      if (chance(0.45)) addFlyer(mainX);
      if (chance(0.5)) addPerson(mainX);
    } else {
      const name = pick(flyList);
      const rot = name === 'key' ? r(-60, 60) : name === 'fish' || name === 'whale' ? r(-15, 15) : r(-10, 10);
      const s = name === 'whale' ? r(0.8, 1.1) : r(0.9, 1.5);
      const body = (name === 'fish' || name === 'whale') && chance(0.5) ? flipX(FLY[name]()) : FLY[name]();
      top += T(mainX, r(220, 340), s, rot, body);
      if (name === 'fish' && chance(0.6)) for (let i = ri(4, 9); i > 0; i--) top += T(r(30, 370), r(80, 420), r(0.2, 0.4), r(-15, 15), FLY.fish());
      if (onGround && chance(0.55)) addPerson(mainX, undefined, undefined, setting === 'clouds' ? 1.1 : undefined);
    }
  } else if (comp === 'moonFisher') {
    const mx = r(140, 260), my = r(140, 200), mr = r(58, 74);
    top += crescentShape(mx, my, mr, true);
    const dir = chance(0.5) ? 1 : -1;
    const fxs = mx + dir * 10, fys = my + mr * 0.52;
    top += T(fxs, fys, 1.3, 0, dir > 0 ? person('sit') : flipX(person('sit')));
    const tipX = mx + dir * mr * 1.35, tipY = my - mr * 0.35;
    top += `<line x1="${f(fxs + dir * 8)}" y1="${f(fys - 20)}" x2="${f(tipX)}" y2="${f(tipY)}" stroke="${dk}" stroke-width="2.5"/>`;
    const hy = r(330, 430);
    top += fishingLine(tipX, tipY, tipX, hy) + T(tipX, hy + 14, 1, 0, hanging());
    if (onGround && chance(0.5)) addPerson(tipX, undefined, 'lantern');
  } else if (comp === 'swing') {
    const anchor = pick(['moon', 'cloud', 'none', 'moon']);
    const ax = mainX, ay = anchor === 'none' ? -10 : r(70, 110);
    if (anchor === 'moon') top += crescentShape(ax, ay - 10, r(40, 52), false);
    const len = r(230, 320), ang = r(-22, 22);
    let sw = `<line x1="-24" y1="0" x2="-24" y2="${f(len)}" stroke="${dk}" stroke-width="2"/><line x1="24" y1="0" x2="24" y2="${f(len)}" stroke="${dk}" stroke-width="2"/><rect x="-30" y="${f(len)}" width="60" height="6" rx="2" fill="${dk}"/>`;
    sw += T(-4, len + 1, 1.5, 0, person(pick(['sit', 'sit']), 'none'));
    top += T(ax, ay + (anchor === 'moon' ? 20 : 0), 1, ang, sw);
    if (anchor === 'cloud') top += T(ax, ay, 1, 0, cloud(r(60, 80), P.light, 0.95));
    if (chance(0.4)) top += birds();
  } else if (comp === 'shadow') {
    const kind = randPerson(['child']);
    const creature = pick(['cat', 'fox', 'bear', 'deer', 'elephant', 'rabbit', 'owl', 'king', 'rook']);
    const cbody = (A[creature] ? A[creature](dk) : G[creature]()).replace(/fill="[^"]*"/g, `fill="${dk}"`);
    if (setting === 'room') {
      const lx = mainX + (chance(0.5) ? -1 : 1) * r(60, 90);
      mid += T(mainX + (mainX - lx) * 0.6, hz - 4, r(2.6, 3.4), 0, cbody, ` filter="url(#${SHAD})"`);
      at(lx, 1, G.candle(), 'front');
      at(mainX, 1.6, person(kind, 'none'));
    } else {
      const sk = r(-55, -30) * (chance(0.5) ? 1 : -1);
      near += `<g transform="translate(${f(mainX)} ${f(gy(mainX))}) skewX(${f(sk)}) scale(1.7 -0.55)" filter="url(#${SHAD})">${cbody}</g>`;
      at(mainX, 1.5, person(kind, pick(['none', 'balloon', 'lantern'])));
      if (cel === 'none') bg += drawCelestial('sun', mainX - sk * 3, r(90, 160), r(26, 40));
    }
  } else if (comp === 'reflection') {
    const items = ['person', 'tree', 'house', 'lighthouse', 'cat', 'deer', 'door', 'king', 'fox', 'owl', 'rook'];
    const a = pick(items);
    let b = pick(items.filter((x) => x !== a));
    const body = (n, refl) => n === 'person' ? person(randPerson(), refl ? 'none' : randHold()) : groundBody(n);
    const y0 = hz + r(35, 70), sA = a === 'person' ? 1.7 : (HS[a] || 1.1) * 0.95, sB = b === 'person' ? 1.7 : (HS[b] || 1.1) * 0.95;
    near += T(mainX, y0 + 1, 1, 0, `<g transform="scale(${f(sB)} ${f(-sB * 0.9)})" filter="url(#${SIL})" opacity=".28">${body(b, true)}</g>`);
    for (let i = 0; i < 10; i++) { const yy = y0 + 6 + i * r(8, 14); const w = r(20, 60); near += `<line x1="${f(mainX + r(-60, 40))}" x2="${f(mainX + r(-60, 40) + w)}" y1="${f(yy)}" y2="${f(yy)}" stroke="${P.mid}" stroke-width="3" stroke-linecap="round" opacity=".8"/>`; }
    front += T(mainX, y0, 1, 0, `<ellipse cx="0" cy="3" rx="${a === 'person' ? 22 : 50}" ry="7" fill="${P.dark}"/>` + `<g transform="scale(${f(sA)})">${body(a)}</g>`);
  } else if (comp === 'giant') {
    const kind = isSea ? 'whaleTail' : pick(['cat', 'owl', 'bear', 'cat', 'fox']);
    const gx = r(140, 260);
    if (kind === 'whaleTail') {
      mid += T(gx, hz + 10, r(1.6, 2.2), r(-10, 10), `<path d="M-14 0 C-12 -60 -6 -100 0 -120 C-30 -140 -80 -130 -100 -150 C-70 -170 -20 -160 0 -140 C20 -160 70 -170 100 -150 C80 -130 30 -140 0 -120 C6 -100 12 -60 14 0 Z" fill="${P.dark}"/>` + [0, 1, 2, 3, 4].map(() => `<circle cx="${f(r(-80, 80))}" cy="${f(r(-150, -60))}" r="${f(r(2, 4))}" fill="${P.light}" opacity=".7"/>`).join(''));
    } else {
      const s = r(2.6, 3.4);
      const c = dk;
      let head;
      if (kind === 'cat') head = `<g fill="${c}"><circle cx="0" cy="-40" r="42"/><polygon points="-38,-56 -30,-104 -8,-76"/><polygon points="38,-56 30,-104 8,-76"/></g><ellipse cx="-15" cy="-46" rx="7" ry="9" fill="${P.accent}"/><ellipse cx="15" cy="-46" rx="7" ry="9" fill="${P.accent}"/><ellipse cx="-15" cy="-46" rx="1.8" ry="7" fill="${c}"/><ellipse cx="15" cy="-46" rx="1.8" ry="7" fill="${c}"/><g stroke="${P.light}" stroke-width="1" opacity=".35"><line x1="-12" y1="-28" x2="-50" y2="-34"/><line x1="-12" y1="-24" x2="-50" y2="-22"/><line x1="12" y1="-28" x2="50" y2="-34"/><line x1="12" y1="-24" x2="50" y2="-22"/></g>`;
      if (kind === 'owl') head = `<g fill="${c}"><ellipse cx="0" cy="-36" rx="44" ry="40"/><polygon points="-36,-60 -32,-96 -14,-72"/><polygon points="36,-60 32,-96 14,-72"/></g><circle cx="-17" cy="-44" r="14" fill="${P.light}"/><circle cx="17" cy="-44" r="14" fill="${P.light}"/><circle cx="-17" cy="-44" r="7" fill="${P.accent}"/><circle cx="17" cy="-44" r="7" fill="${P.accent}"/><polygon points="-4,-32 4,-32 0,-22" fill="${P.accent}"/>`;
      if (kind === 'bear') head = `<g fill="${c}"><circle cx="0" cy="-40" r="42"/><circle cx="-32" cy="-74" r="13"/><circle cx="32" cy="-74" r="13"/></g><ellipse cx="0" cy="-28" rx="15" ry="11" fill="${P.mid}"/><circle cx="-15" cy="-50" r="4" fill="${P.accent}"/><circle cx="15" cy="-50" r="4" fill="${P.accent}"/>`;
      if (kind === 'fox') head = `<path d="M-46 -64 L-40 -108 L-14 -80 L14 -80 L40 -108 L46 -64 L0 -6 Z" fill="${P.accent}"/><path d="M-30 -50 L0 -6 L30 -50 Q0 -40 -30 -50 Z" fill="${P.light}"/><ellipse cx="-17" cy="-58" rx="4" ry="5" fill="${c}"/><ellipse cx="17" cy="-58" rx="4" ry="5" fill="${c}"/><circle cx="0" cy="-10" r="5" fill="${c}"/>`;
      mid += T(gx, hz + 24, s, 0, head);
    }
    const px = gx + r(-60, 60);
    at(Math.max(40, Math.min(360, px)), r(0.8, 1), person(randPerson(), pick(['lantern', 'none', 'balloon', 'lantern'])));
    if (chance(0.4)) at(px > gx ? Math.max(40, px - 80) : Math.min(360, px + 80), 0.45, G.house());
  } else if (comp === 'container') {
    const kind = setting === 'underwater' ? pick(['jar', 'bulb']) : pick(['bowl', 'bulb', 'jar', 'cup', 'bulb', 'bowl']);
    const innerKind = pick(['tree', 'house', 'whale', 'moon', 'storm', 'boat', 'fireflies', 'fox', 'fish']);
    const giantMode = chance(0.35);
    at(mainX, giantMode ? r(1.8, 2.2) : r(1.3, 1.6), container(kind, mini(innerKind)));
    if (giantMode || chance(0.5)) addPerson(mainX, undefined, undefined, giantMode ? 0.8 : undefined);
  } else if (comp === 'climb') {
    const lx = sx, base = gy(lx);
    const len = base - (sy + sr * 0.8);
    near += T(lx, base, 1, 0, G.ladder(len, true));
    const py = base - len * r(0.35, 0.7);
    top += T(lx, py, 1.15, 0, person(pick(['plain', 'dress', 'child']), pick(['none', 'lantern'])));
    if (chance(0.5)) addPerson(lx);
  } else if (comp === 'carry') {
    const variant = setting === 'underwater' || isSea ? pick(['turtle', 'whale']) : pick(['turtle', 'snail', 'elephant', 'turtle', 'snail']);
    if (variant === 'whale') {
      top += T(mainX, isSea ? hz + 8 : r(260, 340), r(0.9, 1.15), r(-6, 6), (chance(0.5) ? (b) => flipX(b) : (b) => b)(FLY.whale(true)));
    } else {
      const thing = pick(['house', 'tree', 'lighthouse', 'windmill', 'tent', 'rook', 'house']);
      let body;
      if (variant === 'snail') body = A.snail(dk, thing === 'house' ? `<g transform="translate(0 -12) scale(.65)">${G.house()}</g>` : `<circle cx="0" cy="-40" r="30" fill="${P.accent}"/><g transform="translate(0 -66) scale(.4)">${G[thing]()}</g>`);
      else if (variant === 'turtle') body = A.turtle() + `<g transform="translate(0 -44) scale(.62)">${G[thing]()}</g>`;
      else body = A.elephant() + `<g transform="translate(-2 -78) scale(.55)">${G[thing]()}</g>`;
      at(mainX, r(1.2, 1.5) * (setting === 'underwater' ? 0.9 : 1), chance(0.5) ? flipX(body) : body);
      if (chance(0.5)) addPerson(mainX);
    }
    if (setting === 'underwater' && chance(0.6)) for (let i = ri(3, 7); i > 0; i--) top += T(r(30, 370), r(80, 380), r(0.2, 0.4), r(-15, 15), FLY.fish());
  } else if (comp === 'lift') {
    const what = pick(['house', 'piano', 'chair', 'cat', 'elephant', 'bear', 'house', 'tree', 'lighthouse']);
    const oy = r(280, 360), os = what === 'house' ? r(1.1, 1.4) : (HS[what] || 1.1) * 0.9;
    const objBody = groundBody(what).replace(rock(), '');
    let ball = '';
    const n = ri(7, 13), topY = oy - (what === 'lighthouse' ? 190 : 110) * os;
    for (let i = 0; i < n; i++) {
      const bx = mainX + r(-75, 75), by = topY - r(60, 150), c = pick([P.accent, P.light, P.mid, P.accent]);
      ball += `<path d="M${f(mainX + r(-10, 10))} ${f(topY + 10)} Q${f((mainX + bx) / 2 + r(-10, 10))} ${f((topY + by) / 2)} ${f(bx)} ${f(by + 20)}" stroke="${dk}" fill="none" stroke-width="1.2"/><ellipse cx="${f(bx)}" cy="${f(by)}" rx="16" ry="20" fill="${c}"/><ellipse cx="${f(bx - 5)}" cy="${f(by - 7)}" rx="3.5" ry="5.5" fill="#fff" opacity=".4"/>`;
    }
    top += ball + T(mainX, oy, os, r(-6, 6), objBody);
    if (onGround && setting !== 'clouds' && chance(0.7)) addPerson(mainX + r(-30, 30), undefined, 'none', 0.9);
    if (chance(0.4)) top += birds();
  } else if (comp === 'rain') {
    const target = pick(['person', 'tree', 'house', 'cat', 'person', 'rabbit']);
    const s = target === 'person' ? 1.7 : (HS[target] || 1.2);
    at(mainX, s, target === 'person' ? person(randPerson(), pick(['umbrella', 'none', 'umbrella'])) : groundBody(target));
    const cy = gy(mainX) - (target === 'person' ? 130 : 230) * (target === 'house' ? 0.7 : 1);
    const drops = pick(['rain', 'rain', 'stars', 'fish', 'hearts', 'leaves']);
    let d = '';
    for (let i = 0; i < 26; i++) {
      const x = mainX + r(-45, 45), y = cy + r(10, gy(mainX) - cy - 10);
      if (drops === 'rain') d += `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x - 2)}" y2="${f(y + 12)}" stroke="${P.light}" stroke-width="1.6" opacity=".7"/>`;
      else if (drops === 'stars') d += T(x, y, r(0.25, 0.45), r(0, 70), star5(10, P.accent));
      else if (drops === 'fish') { if (i % 3 === 0) d += T(x, y, 0.16, 90 + r(-20, 20), FLY.fish()); }
      else if (drops === 'hearts') { if (i % 2 === 0) d += T(x, y, 0.16, r(-20, 20), FLY.heart()); }
      else d += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="5" ry="2.5" fill="${pick([P.accent, P.mid])}" transform="rotate(${f(r(0, 180))} ${f(x)} ${f(y)})"/>`;
    }
    top += d + T(mainX, cy, 1, 0, cloud(r(42, 55), drops === 'rain' ? P.mid : P.light, 0.95));
  } else if (comp === 'doorSky') {
    const dx = mainX, dy = r(250, 320);
    top += T(dx, dy, r(1.1, 1.4), 0, G.door()) + T(dx, dy + 8, 1, 0, cloud(r(50, 70), P.light, 0.9));
    for (let i = 1; i <= ri(4, 6); i++) top += `<rect x="${f(dx - 14 - i * 26)}" y="${f(dy + i * 26)}" width="34" height="7" rx="2" fill="${P.light}" opacity="${f(0.85 - i * 0.08)}"/>`;
    if (onGround && setting !== 'clouds') addPerson(dx - 160, undefined, 'none');
    else top += T(dx - 50, dy + 26 + 2, 1.1, 0, person(randPerson(), 'none'));
  } else if (comp === 'hand') {
    const holds = pick(['moon', 'bird', 'house', 'lantern', 'star', 'tree', 'heart', 'fish']);
    const hx = mainX, hb = gy(hx) + 10, s = r(1.1, 1.4);
    let h = `<g fill="${P.light}"><path d="M-20 0 L-18 -120 L18 -120 L20 0 Z"/><ellipse cx="0" cy="-128" rx="30" ry="18"/><rect x="-28" y="-170" width="11" height="44" rx="5.5"/><rect x="-14" y="-180" width="11" height="54" rx="5.5"/><rect x="0" y="-178" width="11" height="52" rx="5.5"/><rect x="14" y="-166" width="10" height="42" rx="5"/><rect x="-40" y="-150" width="10" height="34" rx="5" transform="rotate(-35 -35 -133)"/></g><path d="M-18 -120 L-18 -20" stroke="${P.mid}" stroke-width="3" opacity=".3"/>`;
    const oy = -200;
    if (holds === 'moon') h += glowAt(0, oy, 70, 0.7) + `<circle cx="0" cy="${oy}" r="22" fill="${P.light}"/>`;
    if (holds === 'bird') h += T(0, oy + 10, 0.6, 0, FLY.bird());
    if (holds === 'house') h += T(0, oy + 22, 0.45, 0, G.house());
    if (holds === 'lantern') h += glowAt(0, oy, 70, 0.6) + `<polygon points="-12,${oy - 14} 12,${oy - 14} 9,${oy + 14} -9,${oy + 14}" fill="${P.accent}"/>`;
    if (holds === 'star') h += glowAt(0, oy, 70, 0.6) + T(0, oy, 1.6, r(-15, 15), star5(14, P.accent));
    if (holds === 'tree') h += T(0, oy + 22, 0.42, 0, G.tree());
    if (holds === 'heart') h += T(0, oy + 4, 0.6, 0, FLY.heart());
    if (holds === 'fish') h += T(0, oy, 0.7, r(-10, 10), FLY.fish());
    const g = T(hx, hb, s, r(-6, 6), h);
    if (isSea) { near += g; for (let i = 0; i < 4; i++) near += `<ellipse cx="${f(hx)}" cy="${f(hb - 8 + i * 4)}" rx="${f(40 + i * 18)}" ry="${f(5 + i * 2)}" fill="none" stroke="${P.light}" stroke-width="2" opacity="${f(0.4 - i * 0.08)}"/>`; } else front += g;
    if (onGround && chance(0.5)) addPerson(hx, undefined, undefined, 0.8);
  } else if (comp === 'tinyPlanet') {
    const n = ri(2, 4), used = new Set();
    const xs = [r(130, 170), r(220, 270), r(60, 100), r(300, 340)];
    for (let i = 0; i < n; i++) {
      let name = pick(['house', 'tree', 'lighthouse', 'rocket', 'mushroom', 'windmill', 'tent', 'door', 'rook', 'cat', 'fox', 'rabbit']);
      if (used.has(name)) name = 'tree';
      used.add(name);
      at(xs[i], (HS[name] || 1) * r(0.55, 0.8), groundBody(name));
    }
    at(r(170, 230), 1.1, person(pick(['astronaut', 'plain', 'dress', 'child', 'king']), pick(['none', 'flower', 'lantern', 'balloon'])));
    if (chance(0.5)) top += T(r(60, 340), r(80, 200), r(0.5, 0.8), r(-20, 20), FLY[pick(['whale', 'fish', 'hotair', 'balloons', 'paperplane', 'jellyfish'])]());
  } else if (comp === 'kite') {
    const px = mainX < 200 ? r(80, 140) : r(260, 320);
    const kind = pick(['kite', 'fish', 'whale', 'moon', 'bird', 'key', 'heart']);
    const kx = px < 200 ? r(240, 330) : r(70, 160), ky = r(110, 210);
    const ph2 = gy(px) - 30;
    top += `<path d="M${f(px + 8)} ${f(ph2)} Q${f((px + kx) / 2)} ${f((ph2 + ky) / 2 + 60)} ${f(kx)} ${f(ky + 10)}" stroke="${dk}" stroke-width="1.2" fill="none"/>`;
    const kb = kind === 'kite' ? FLY.kite() : kind === 'moon' ? glowAt(0, 0, 60, 0.6) + `<circle r="26" fill="${P.light}"/>` : kind === 'whale' ? T(0, 0, 0.5, -10, FLY.whale(false)) : kind === 'fish' ? T(0, 0, 0.9, -20, FLY.fish()) : kind === 'bird' ? FLY.bird() : kind === 'key' ? T(0, 0, 0.6, -30, FLY.key()) : FLY.heart();
    top += T(kx, ky, kind === 'kite' ? r(0.9, 1.2) : 1, 0, kb);
    at(px, 1.5, person(pick(['child', 'child', 'plain', 'dress']), 'none'));
    if (chance(0.4)) top += birds();
  } else if (comp === 'puzzle') {
    const qx = r(120, 280), qy = r(130, 230), q = r(34, 46);
    const piece = (k) => `M${f(-k)} ${f(-k)} H${f(-k * 0.25)} a${f(k * 0.25)} ${f(k * 0.25)} 0 1 1 ${f(k * 0.5)} 0 H${f(k)} V${f(-k * 0.25)} a${f(k * 0.25)} ${f(k * 0.25)} 0 1 1 0 ${f(k * 0.5)} V${f(k)} H${f(k * 0.25)} a${f(k * 0.25)} ${f(k * 0.25)} 0 1 0 ${f(-k * 0.5)} 0 H${f(-k)} V${f(k * 0.25)} a${f(k * 0.25)} ${f(k * 0.25)} 0 1 0 0 ${f(-k * 0.5)} Z`;
    const c = id('pz'), rot = r(-15, 15);
    defs += `<clipPath id="${c}"><path d="${piece(q)}" transform="translate(${f(qx)} ${f(qy)}) rotate(${f(rot)})"/></clipPath>`;
    let hole = `<rect width="400" height="600" fill="${hue(P.dark, 180)}"/>`;
    for (let i = 0; i < 40; i++) hole += `<circle cx="${f(qx + r(-q * 1.4, q * 1.4))}" cy="${f(qy + r(-q * 1.4, q * 1.4))}" r="${f(r(0.6, 2))}" fill="#fff" opacity="${f(r(0.4, 1))}"/>`;
    hole += `<circle cx="${f(qx + r(-q * 0.4, q * 0.4))}" cy="${f(qy + r(-q * 0.4, q * 0.4))}" r="${f(q * 0.22)}" fill="${hue(P.accent, 180)}"/>`;
    bg += `<g clip-path="url(#${c})">${hole}</g><path d="${piece(q)}" transform="translate(${f(qx)} ${f(qy)}) rotate(${f(rot)})" fill="none" stroke="${P.light}" stroke-width="2" opacity=".6"/>`;
    const px = qx + (qx < 200 ? 90 : -90);
    at(px, 1.6, person(randPerson(), 'none') + `<path d="${piece(9)}" transform="translate(12 -34) rotate(${f(r(-30, 30))})" fill="url(#${SKY})" stroke="${P.light}" stroke-width="1"/>`);
  }

  // ——— атмосфера ———
  if (comp !== 'swing' && comp !== 'lift' && chance(0.3)) top += birds();
  if (setting === 'snow' || (setting === 'mountains' && chance(0.4)) || (setting === 'forest' && chance(0.25))) {
    for (let i = 0; i < ri(40, 80); i++) fx += `<circle cx="${f(r(0, 400))}" cy="${f(r(0, 600))}" r="${f(r(1, 3))}" fill="#fff" opacity="${f(r(0.4, 0.9))}"/>`;
  }
  if (onGround && dark && setting !== 'room' && chance(0.35)) {
    for (let i = 0; i < ri(10, 22); i++) { const x = r(10, 390), y = r(hz - 120, Math.min(590, hz + 80)); fx += `<circle cx="${f(x)}" cy="${f(y)}" r="6" fill="${P.accent}" opacity=".2"/><circle cx="${f(x)}" cy="${f(y)}" r="1.8" fill="${P.accent}"/>`; }
  }
  if (!['room', 'underwater'].includes(setting) && chance(0.12)) {
    for (let i = 0; i < ri(14, 26); i++) { const x = r(0, 400), y = r(0, 560); fx += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="4.5" ry="2.4" fill="${pick([P.accent, P.light])}" opacity=".8" transform="rotate(${f(r(0, 180))} ${f(x)} ${f(y)})"/>`; }
  }
  if (dark && !['room', 'underwater'].includes(setting) && chance(0.2)) {
    const x = r(60, 340), y = r(40, 160), l = r(60, 120);
    bg += `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x - l)}" y2="${f(y + l * 0.4)}" stroke="${P.light}" stroke-width="2" stroke-linecap="round" opacity=".7"/><circle cx="${f(x)}" cy="${f(y)}" r="2.5" fill="#fff"/>`;
  }
  if (cel === 'sun' && !['room', 'underwater', 'space', 'planet'].includes(setting) && chance(0.25)) {
    for (let i = 0; i < 7; i++) { const a = Math.PI / 2 + r(-0.8, 0.8); bg += `<polygon points="${f(sx)},${f(sy)} ${f(sx + Math.cos(a - 0.04) * 700)},${f(sy + Math.sin(a - 0.04) * 700)} ${f(sx + Math.cos(a + 0.04) * 700)},${f(sy + Math.sin(a + 0.04) * 700)}" fill="${P.light}" opacity=".07"/>`; }
  }

  const VIG = id('vig'), NOISE = id('noise');
  defs += `<radialGradient id="${VIG}" cx=".5" cy=".5" r=".75"><stop offset=".62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>`;
  defs += `<filter id="${NOISE}"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .09 0"/></filter>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600" width="400" height="600"><defs>${defs}</defs>${bg}${far}${mid}${near}${front}${top}${fx}<rect width="400" height="600" fill="url(#${VIG})"/><rect width="400" height="600" filter="url(#${NOISE})"/></svg>`;
}

// ——— картины художников для «Вернисажа» ———
const THEMES = [
  { comps: { classic: 6, reflection: 4, hand: 2, carry: 2, moonFisher: 2, container: 2, lift: 1, doorSky: 1 }, settings: { sea: 10, underwater: 5 } },
  { pal: (p) => p.night, comps: { classic: 5, moonFisher: 3, swing: 2, climb: 2, tinyPlanet: 3, puzzle: 1, giant: 1 }, settings: { space: 3, planet: 3, hills: 3, sea: 2, mountains: 2, city: 3, forest: 2, clouds: 1 } },
  { comps: { classic: 6, shadow: 2, giant: 2, kite: 2, container: 1, climb: 1, rain: 1, swing: 1 }, settings: { snow: 8, mountains: 6 } },
  { comps: { classic: 7, giant: 3, carry: 3, shadow: 1 }, settings: { hills: 4, forest: 3, dunes: 2, flat: 1, room: 1 }, ground: true, groundList: 'animals' },
  { comps: { lift: 3, doorSky: 3, kite: 1, swing: 2, classic: 4, rain: 1 }, settings: { clouds: 12, hills: 2, sea: 1 }, fly: true },
  { comps: { classic: 6, container: 3, shadow: 2 }, settings: { room: 10 } },
];
function paintingSvg(theme, seed, frame, label) {
  const inner = cardSvg(seed, THEMES[theme] || THEMES[0]).replace(/^<svg [^>]*>/, '<svg x="24" y="24" width="352" height="528" viewBox="0 0 400 600">');
  const k = 'f' + theme + '_' + seed.toString(36);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 640" width="400" height="640"><defs><linearGradient id="${k}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient></defs>` +
    `<rect width="400" height="640" rx="8" fill="${frame}"/><rect width="400" height="640" rx="8" fill="url(#${k})"/><rect x="14" y="14" width="372" height="548" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="3"/><rect x="20" y="20" width="360" height="536" fill="#000"/>${inner}` +
    `<rect x="70" y="574" width="260" height="50" rx="6" fill="#f3e7c4" stroke="#000" stroke-opacity=".25" stroke-width="2"/><text x="200" y="608" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="26" font-weight="700" fill="#3a2a10">${esc(label)}</text></svg>`;
}

module.exports = { cardSvg, paintingSvg };
