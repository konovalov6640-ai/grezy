'use strict';
// Генератор сюрреалистичных иллюстраций для карт. Каждое число-зерно даёт свою картинку.

function rng(seed) {
  let a = (Math.imul(seed >>> 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PAL = [
  { sky: ['#2b1d4e', '#e07a5f'], dark: '#1a1330', mid: '#5b3f7a', light: '#f6d6a8', accent: '#f2a65a', stars: true },
  { sky: ['#0b1d3a', '#3a5a8c'], dark: '#06101f', mid: '#1f3a5f', light: '#f3f0d7', accent: '#ffd166', stars: true },
  { sky: ['#a8e6cf', '#ffd3b6'], dark: '#2d4a53', mid: '#69a297', light: '#fffaf0', accent: '#ff8b94' },
  { sky: ['#f4a261', '#e9c46a'], dark: '#3d2c29', mid: '#b5654a', light: '#fff3d6', accent: '#e76f51' },
  { sky: ['#023e8a', '#48cae4'], dark: '#03045e', mid: '#0077b6', light: '#caf0f8', accent: '#ffb703' },
  { sky: ['#ffafcc', '#cdb4db'], dark: '#4a2c4f', mid: '#a2779e', light: '#fff0f6', accent: '#ff6f91' },
  { sky: ['#cad2c5', '#84a98c'], dark: '#2f3e46', mid: '#52796f', light: '#f1f5ee', accent: '#e9c46a' },
  { sky: ['#3d405b', '#81b29a'], dark: '#1d1e2c', mid: '#4f5d75', light: '#f4f1de', accent: '#e07a5f' },
  { sky: ['#370617', '#dc2f02'], dark: '#1a0309', mid: '#6a040f', light: '#ffba08', accent: '#faa307', stars: true },
  { sky: ['#240046', '#9d4edd'], dark: '#10002b', mid: '#5a189a', light: '#e0aaff', accent: '#ffd60a', stars: true },
  { sky: ['#fefae0', '#dda15e'], dark: '#283618', mid: '#606c38', light: '#fffdf5', accent: '#bc6c25' },
  { sky: ['#004e64', '#25a18e'], dark: '#00222d', mid: '#00a5cf', light: '#e9fff9', accent: '#ffd166', stars: true },
  { sky: ['#ffcdb2', '#e5989b'], dark: '#3e2a35', mid: '#b5838d', light: '#fff4ec', accent: '#6d6875' },
  { sky: ['#e0fbfc', '#98c1d9'], dark: '#293241', mid: '#3d5a80', light: '#ffffff', accent: '#ee6c4d' },
  { sky: ['#14213d', '#fca311'], dark: '#000814', mid: '#3c3c58', light: '#fff1d0', accent: '#e5e5e5', stars: true },
  { sky: ['#b8f2e6', '#5e6472'], dark: '#22223b', mid: '#4a4e69', light: '#faf3dd', accent: '#ffa69e' },
];

function cardSvg(seed) {
  const R = rng(seed);
  const r = (a, b) => a + R() * (b - a);
  const ri = (a, b) => Math.floor(r(a, b + 1));
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const chance = (p) => R() < p;
  const f = (n) => (Math.round(n * 10) / 10).toString();
  const P = PAL[(seed * 7 + ri(0, 3)) % PAL.length];

  let defs = '';
  let bg = '', back = '', front = '', top = '';
  let uid = 0;
  const id = (p) => p + (uid++);

  defs += `<linearGradient id="sky" x1="0" y1="0" x2="${f(r(-0.3, 0.3))}" y2="1"><stop offset="0" stop-color="${P.sky[0]}"/><stop offset="1" stop-color="${P.sky[1]}"/></linearGradient>`;
  defs += `<radialGradient id="glow"><stop offset="0" stop-color="${P.light}" stop-opacity=".9"/><stop offset="1" stop-color="${P.light}" stop-opacity="0"/></radialGradient>`;
  defs += `<radialGradient id="vig" cx=".5" cy=".5" r=".75"><stop offset=".62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>`;
  defs += `<filter id="noise"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .09 0"/></filter>`;
  bg += `<rect width="400" height="600" fill="url(#sky)"/>`;

  // звёзды
  if (P.stars || chance(0.2)) {
    const n = ri(25, 80);
    for (let i = 0; i < n; i++) bg += `<circle cx="${f(r(0, 400))}" cy="${f(r(0, 420))}" r="${f(r(0.5, 2))}" fill="${P.light}" opacity="${f(r(0.3, 0.9))}"/>`;
  }
  // огромная спираль / концентрические круги в небе
  if (chance(0.18)) {
    const cx = r(80, 320), cy = r(120, 300);
    let d = `M${f(cx)} ${f(cy)}`;
    for (let t = 0; t < 26; t += 0.15) d += ` L${f(cx + Math.cos(t) * t * 7)} ${f(cy + Math.sin(t) * t * 7)}`;
    bg += `<path d="${d}" fill="none" stroke="${P.light}" stroke-width="2.5" opacity=".35"/>`;
  }
  // светило
  const cel = pick(['sun', 'moon', 'crescent', 'planet', 'none', 'crescent', 'sun', 'eclipse']);
  const sx = r(70, 330), sy = r(70, 220), sr = r(24, 60);
  if (cel !== 'none') bg += `<circle cx="${f(sx)}" cy="${f(sy)}" r="${f(sr * 3)}" fill="url(#glow)" opacity=".55"/>`;
  if (cel === 'sun' || cel === 'moon') bg += `<circle cx="${f(sx)}" cy="${f(sy)}" r="${f(sr)}" fill="${cel === 'sun' ? P.accent : P.light}"/>`;
  if (cel === 'crescent') {
    const m = id('m');
    defs += `<mask id="${m}"><rect width="400" height="600" fill="#fff"/><circle cx="${f(sx + sr * 0.45)}" cy="${f(sy - sr * 0.2)}" r="${f(sr * 0.9)}" fill="#000"/></mask>`;
    bg += `<circle cx="${f(sx)}" cy="${f(sy)}" r="${f(sr)}" fill="${P.light}" mask="url(#${m})"/>`;
  }
  if (cel === 'eclipse') {
    bg += `<circle cx="${f(sx)}" cy="${f(sy)}" r="${f(sr * 1.08)}" fill="${P.light}"/><circle cx="${f(sx)}" cy="${f(sy)}" r="${f(sr)}" fill="${P.dark}"/>`;
  }
  if (cel === 'planet') {
    const rot = r(-35, 35);
    bg += `<g transform="translate(${f(sx)} ${f(sy)}) rotate(${f(rot)})"><ellipse rx="${f(sr * 1.9)}" ry="${f(sr * 0.45)}" fill="none" stroke="${P.light}" stroke-width="4" opacity=".8"/><circle r="${f(sr)}" fill="${P.accent}"/><path d="M${f(-sr * 1.9)} 0 A${f(sr * 1.9)} ${f(sr * 0.45)} 0 0 0 ${f(sr * 1.9)} 0" fill="none" stroke="${P.light}" stroke-width="4"/></g>`;
  }
  // облака
  for (let i = ri(0, 3); i > 0; i--) {
    const cx = r(0, 400), cy = r(150, 380), w = r(40, 90);
    let c = '';
    for (let k = 0; k < 5; k++) c += `<ellipse cx="${f(cx + r(-w, w))}" cy="${f(cy + r(-10, 10))}" rx="${f(w * r(0.5, 0.9))}" ry="${f(w * r(0.22, 0.35))}"/>`;
    bg += `<g fill="${P.light}" opacity="${f(r(0.15, 0.35))}">${c}</g>`;
  }

  // земля
  const ground = pick(['hills', 'sea', 'dunes', 'flat', 'none', 'hills', 'sea', 'hills']);
  const hz = r(410, 470);
  let amp = 0, freq = 1, ph = r(0, 6);
  const wave = (y, a, n, p) => {
    let d = `M0 600 L0 ${f(y + Math.sin(p) * a)}`;
    for (let i = 1; i <= 40; i++) d += ` L${i * 10} ${f(y + Math.sin((i / 40) * Math.PI * n + p) * a)}`;
    return d + ' L400 600 Z';
  };
  if (ground === 'hills') {
    back += `<path d="${wave(hz - 30, r(15, 30), r(1.5, 3), r(0, 6))}" fill="${P.mid}" opacity=".85"/>`;
    amp = r(8, 22); freq = r(1, 2.2);
    back += `<path d="${wave(hz, amp, freq, ph)}" fill="${P.dark}"/>`;
  } else if (ground === 'dunes') {
    back += `<path d="${wave(hz - 20, r(20, 35), r(0.8, 1.6), r(0, 6))}" fill="${P.accent}" opacity=".6"/>`;
    amp = r(10, 25); freq = r(0.6, 1.4);
    back += `<path d="${wave(hz, amp, freq, ph)}" fill="${P.mid}"/>`;
  } else if (ground === 'flat') {
    back += `<rect y="${f(hz)}" width="400" height="${f(600 - hz)}" fill="${P.dark}"/><line x1="0" x2="400" y1="${f(hz)}" y2="${f(hz)}" stroke="${P.light}" stroke-width="1.5" opacity=".5"/>`;
    for (let i = 1; i < 6; i++) { const yy = hz + Math.pow(i / 6, 2) * (600 - hz); back += `<line x1="0" x2="400" y1="${f(yy)}" y2="${f(yy)}" stroke="${P.light}" opacity=".12"/>`; }
    for (let i = -6; i <= 6; i++) back += `<line x1="${200 + i * 12}" y1="${f(hz)}" x2="${200 + i * 110}" y2="600" stroke="${P.light}" opacity=".12"/>`;
  } else if (ground === 'sea') {
    const g = id('sea');
    defs += `<linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.mid}"/><stop offset="1" stop-color="${P.dark}"/></linearGradient>`;
    back += `<rect y="${f(hz)}" width="400" height="${f(600 - hz)}" fill="url(#${g})"/>`;
    for (let i = 0; i < 14; i++) { const yy = hz + 6 + Math.pow(R(), 1.5) * (590 - hz); const w = r(20, 70); const x = r(-20, 400); back += `<line x1="${f(x)}" x2="${f(x + w)}" y1="${f(yy)}" y2="${f(yy)}" stroke="${P.light}" stroke-width="2" stroke-linecap="round" opacity=".25"/>`; }
    if (cel !== 'none') for (let i = 0; i < 8; i++) { const yy = hz + 8 + i * 14; const w = r(15, 45) * (1 - i / 12); back += `<line x1="${f(sx - w)}" x2="${f(sx + w)}" y1="${f(yy)}" y2="${f(yy)}" stroke="${P.light}" stroke-width="3" stroke-linecap="round" opacity="${f(0.5 - i * 0.05)}"/>`; }
  }
  const gy = (x) => {
    if (ground === 'hills' || ground === 'dunes') return hz + Math.sin((x / 400) * Math.PI * freq + ph) * amp + 3;
    return hz + 2;
  };
  const onGround = ground !== 'none';
  const objFill = ground === 'dunes' ? P.dark : P.dark;

  // ——— объекты ———
  const T = (x, y, s, rot, body) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot || 0)}) scale(${f(s)})">${body}</g>`;

  const rock = () => ground === 'sea' ? `<ellipse cx="0" cy="4" rx="48" ry="12" fill="${P.dark}"/>` : '';

  const G = {
    door() {
      return rock() + `<polygon points="-26,0 26,0 80,45 -10,45" fill="${P.light}" opacity=".3"/>` +
        `<path d="M-34 0 V-110 A34 34 0 0 1 34 -110 V0 Z" fill="${objFill}"/>` +
        `<path d="M-26 0 V-108 A26 26 0 0 1 26 -108 V0 Z" fill="${P.light}"/>` +
        `<polygon points="-26,0 -26,-130 -2,-120 -2,8" fill="${P.mid}"/><circle cx="-7" cy="-56" r="2.5" fill="${P.accent}"/>`;
    },
    stairs() {
      const n = ri(8, 14), w = 16, h = 18;
      let d = 'M0 0';
      for (let i = 0; i < n; i++) d += ` v${-h} h${w}`;
      d += ` v16 L16 18 L0 18 Z`;
      const topper = chance(0.5) ? `<g transform="translate(${n * w - 8} ${-n * h})">` + `<path d="M-14 0 V-40 A14 14 0 0 1 14 -40 V0 Z" fill="${P.light}"/></g>` : '';
      return `<g transform="scale(${chance(0.5) ? 1 : -1} 1)"><path d="${d}" fill="${objFill}"/>${topper}</g>`;
    },
    tree() {
      let out = '';
      const fruit = pick(['none', 'lantern', 'leaf', 'leaf', 'moon']);
      const br = (x1, y1, len, ang, depth, w) => {
        const x2 = x1 + Math.cos(ang) * len, y2 = y1 + Math.sin(ang) * len;
        out += `<path d="M${f(x1)} ${f(y1)} L${f(x2)} ${f(y2)}" stroke="${objFill}" stroke-width="${f(w)}" stroke-linecap="round"/>`;
        if (depth > 0) {
          br(x2, y2, len * r(0.66, 0.8), ang - r(0.25, 0.6), depth - 1, w * 0.68);
          br(x2, y2, len * r(0.66, 0.8), ang + r(0.25, 0.6), depth - 1, w * 0.68);
        } else if (fruit === 'leaf') out += `<circle cx="${f(x2)}" cy="${f(y2)}" r="${f(r(6, 12))}" fill="${P.mid}" opacity=".85"/>`;
        else if (fruit === 'lantern' && chance(0.35)) out += `<line x1="${f(x2)}" y1="${f(y2)}" x2="${f(x2)}" y2="${f(y2 + 10)}" stroke="${objFill}"/><circle cx="${f(x2)}" cy="${f(y2 + 14)}" r="5" fill="${P.accent}"/>`;
        else if (fruit === 'moon' && chance(0.2)) out += `<circle cx="${f(x2)}" cy="${f(y2)}" r="7" fill="${P.light}"/>`;
      };
      br(0, 0, r(55, 75), -Math.PI / 2 + r(-0.15, 0.15), ri(5, 6), 12);
      return rock() + out;
    },
    house() {
      const lit = P.accent;
      let s = rock() + `<rect x="-30" y="-52" width="60" height="52" fill="${objFill}"/><polygon points="-40,-50 0,-88 40,-50" fill="${objFill}"/>` +
        `<rect x="14" y="-84" width="10" height="22" fill="${objFill}"/>` +
        `<rect x="-20" y="-40" width="14" height="14" fill="${lit}"/><rect x="6" y="-40" width="14" height="14" fill="${chance(0.5) ? lit : P.mid}"/>` +
        `<rect x="-6" y="-20" width="12" height="20" fill="${P.mid}"/>`;
      for (let i = 0; i < 4; i++) s += `<circle cx="${f(19 + i * 6 + r(-2, 2))}" cy="${f(-92 - i * 12)}" r="${f(4 + i * 2)}" fill="${P.light}" opacity="${f(0.5 - i * 0.1)}"/>`;
      if (chance(0.35)) s = `<g transform="translate(0 -40)">${s}</g><path d="M-20 -40 L-24 0 M20 -40 L24 0 M0 -40 L0 0" stroke="${objFill}" stroke-width="4"/>`;
      return s;
    },
    lighthouse() {
      let s = rock() + `<polygon points="-4,-160 -300,${f(r(-260, -140))} -300,${f(r(-110, -60))}" fill="${P.light}" opacity=".22"/>` +
        `<polygon points="-20,0 20,0 11,-150 -11,-150" fill="${P.light}"/>`;
      for (let i = 0; i < 3; i++) { const y1 = -20 - i * 45, y2 = y1 - 20; const w1 = 20 - (-y1 / 150) * 9, w2 = 20 - (-y2 / 150) * 9; s += `<polygon points="${f(-w1)},${y1} ${f(w1)},${y1} ${f(w2)},${y2} ${f(-w2)},${y2}" fill="${P.accent}"/>`; }
      s += `<rect x="-15" y="-156" width="30" height="6" fill="${objFill}"/><rect x="-10" y="-174" width="20" height="18" fill="${P.accent}" opacity=".9"/><circle cx="0" cy="-165" r="6" fill="${P.light}"/><polygon points="-13,-174 13,-174 0,-190" fill="${objFill}"/>`;
      return s;
    },
    mushroom() {
      let s = rock() + `<path d="M-12 0 Q-16 -40 -8 -70 L8 -70 Q16 -40 12 0 Z" fill="${P.light}"/>` +
        `<path d="M-60 -64 Q-50 -120 0 -124 Q50 -120 60 -64 Q0 -76 -60 -64 Z" fill="${P.accent}"/>`;
      for (let i = 0; i < 5; i++) s += `<circle cx="${f(r(-40, 40))}" cy="${f(r(-112, -82))}" r="${f(r(3, 7))}" fill="${P.light}" opacity=".9"/>`;
      if (chance(0.5)) s += `<path d="M-4 0 V-16 A4 4 0 0 1 4 -16 V0 Z" fill="${objFill}"/><circle cx="0" cy="-40" r="3.5" fill="${P.accent}"/>`;
      return s;
    },
    ladder() {
      const h = r(260, 420);
      let s = `<line x1="-14" y1="0" x2="-10" y2="${f(-h)}" stroke="${objFill}" stroke-width="5"/><line x1="14" y1="0" x2="10" y2="${f(-h)}" stroke="${objFill}" stroke-width="5"/>`;
      for (let y = -18; y > -h; y -= 22) s += `<line x1="-13" x2="13" y1="${y}" y2="${y}" stroke="${objFill}" stroke-width="4"/>`;
      s += `<ellipse cx="0" cy="${f(-h)}" rx="60" ry="18" fill="${P.light}" opacity=".7"/>`;
      return s;
    },
    chair() {
      return rock() + `<g fill="none" stroke="${objFill}" stroke-width="5" stroke-linecap="round"><path d="M-20 0 V-40 H20 V0 M20 -40 V-95 M-20 -40 V-95 M-20 -95 H20 M-20 -70 H20"/></g>`;
    },
  };

  const FLY = {
    eye() {
      let s = `<path d="M-62 0 Q0 -48 62 0 Q0 48 -62 0 Z" fill="${P.light}"/><circle r="24" fill="${P.accent}"/><circle r="11" fill="${P.dark}"/><circle cx="6" cy="-7" r="4" fill="#fff"/>`;
      for (let i = -3; i <= 3; i++) { const a = -Math.PI / 2 + i * 0.28; s += `<line x1="${f(Math.cos(a) * 38)}" y1="${f(Math.sin(a) * 30 - 2)}" x2="${f(Math.cos(a) * 52)}" y2="${f(Math.sin(a) * 46 - 4)}" stroke="${P.dark}" stroke-width="3" stroke-linecap="round"/>`; }
      return s;
    },
    key() {
      return `<g fill="none" stroke="${P.accent}" stroke-width="9" stroke-linecap="round"><circle r="24"/><line x1="24" y1="0" x2="120" y2="0"/><line x1="100" y1="0" x2="100" y2="20"/><line x1="116" y1="0" x2="116" y2="16"/></g><circle r="8" fill="${P.light}" opacity=".6"/>`;
    },
    fish() {
      const c = pick([P.accent, P.light]);
      return `<ellipse rx="34" ry="15" fill="${c}"/><polygon points="28,0 56,-18 50,0 56,18" fill="${c}"/><circle cx="-18" cy="-3" r="3" fill="${P.dark}"/><path d="M-6 -12 Q0 0 -6 12" stroke="${P.dark}" stroke-width="2" fill="none" opacity=".5"/>`;
    },
    whale() {
      let s = `<path d="M-120 0 C-120 -50 -40 -70 40 -50 C80 -40 110 -20 128 -38 L150 -70 L146 -32 L172 -22 L134 -14 C110 10 60 30 0 30 C-60 30 -120 25 -120 0 Z" fill="${P.dark}"/>` +
        `<path d="M-115 10 C-80 26 -20 30 40 22" stroke="${P.light}" stroke-width="3" fill="none" opacity=".35"/><circle cx="-88" cy="-6" r="3.5" fill="${P.light}"/>`;
      if (chance(0.4)) s += `<g transform="translate(-10 -58) scale(.45)"><rect x="-30" y="-52" width="60" height="52" fill="${P.mid}"/><polygon points="-40,-50 0,-88 40,-50" fill="${P.mid}"/><rect x="-10" y="-38" width="20" height="16" fill="${P.accent}"/></g>`;
      else for (let i = 0; i < 4; i++) s += `<circle cx="${f(-70 + r(-8, 8))}" cy="${f(-56 - i * 12)}" r="${f(3 + i)}" fill="${P.light}" opacity=".6"/>`;
      return s;
    },
    balloons() {
      let s = '';
      const n = ri(3, 7);
      for (let i = 0; i < n; i++) {
        const bx = r(-50, 50), by = r(-150, -80), c = pick([P.accent, P.light, P.mid]);
        s += `<path d="M0 0 Q${f(bx * 0.4)} ${f(by * 0.5)} ${f(bx)} ${f(by + 22)}" stroke="${P.dark}" fill="none" stroke-width="1.5"/><ellipse cx="${f(bx)}" cy="${f(by)}" rx="17" ry="21" fill="${c}"/><ellipse cx="${f(bx - 6)}" cy="${f(by - 8)}" rx="4" ry="6" fill="#fff" opacity=".4"/>`;
      }
      const tied = pick(['fish', 'chair', 'none', 'key']);
      if (tied === 'fish') s += `<g transform="scale(.6)">${FLY.fish()}</g>`;
      if (tied === 'chair') s += `<g transform="translate(0 40) scale(.5)">${G.chair()}</g>`;
      if (tied === 'key') s += `<g transform="rotate(90) scale(.45)">${FLY.key()}</g>`;
      return s;
    },
    hotair() {
      return `<path d="M-50 -60 C-50 -130 50 -130 50 -60 C50 -30 20 -10 14 10 L-14 10 C-20 -10 -50 -30 -50 -60 Z" fill="${P.accent}"/>` +
        `<path d="M-16 -118 C-30 -80 -20 -30 -8 10 M16 -118 C30 -80 20 -30 8 10" stroke="${P.light}" stroke-width="5" fill="none" opacity=".7"/>` +
        `<line x1="-12" y1="10" x2="-10" y2="28" stroke="${P.dark}" stroke-width="2"/><line x1="12" y1="10" x2="10" y2="28" stroke="${P.dark}" stroke-width="2"/><rect x="-13" y="28" width="26" height="18" fill="${P.dark}"/>`;
    },
    island() {
      let s = `<rect x="38" y="4" width="10" height="${f(r(120, 260))}" fill="${P.light}" opacity=".45"/>` +
        `<path d="M-75 0 Q0 16 75 0 L36 48 L6 120 L-22 60 Z" fill="${P.dark}"/><path d="M-78 0 Q0 -12 78 0 Q0 14 -78 0 Z" fill="${P.mid}"/>`;
      const what = pick(['tree', 'house', 'door', 'lighthouse']);
      s += `<g transform="translate(${f(r(-25, 15))} 2) scale(.55)">${G[what]()}</g>`;
      return s;
    },
    clock() {
      let s = `<circle r="46" fill="${P.light}" stroke="${P.dark}" stroke-width="6"/>`;
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; s += `<line x1="${f(Math.cos(a) * 36)}" y1="${f(Math.sin(a) * 36)}" x2="${f(Math.cos(a) * 41)}" y2="${f(Math.sin(a) * 41)}" stroke="${P.dark}" stroke-width="3"/>`; }
      const a1 = r(0, 6.28), a2 = r(0, 6.28);
      s += `<line x2="${f(Math.cos(a1) * 24)}" y2="${f(Math.sin(a1) * 24)}" stroke="${P.dark}" stroke-width="5" stroke-linecap="round"/><line x2="${f(Math.cos(a2) * 34)}" y2="${f(Math.sin(a2) * 34)}" stroke="${P.accent}" stroke-width="3" stroke-linecap="round"/><circle r="4" fill="${P.dark}"/>`;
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
      const bird = `<path d="M-10 0 Q0 -14 12 -4 L20 -6 L13 1 Q4 10 -10 0 Z" fill="${P.accent}"/>`;
      s += chance(0.5) ? `<g transform="translate(0 -30)">${bird}</g>` : `<g transform="translate(70 -90) scale(1.2)">${bird}</g>`;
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
      for (let i = 0; i < ri(6, 14); i++) { const x = r(-120, 120), y = r(-180, 60), k = r(0.5, 1.2); s += `<g transform="translate(${f(x)} ${f(y)}) scale(${f(k)})"><circle r="16" fill="${P.accent}" opacity=".25"/><polygon points="-7,-9 7,-9 5,9 -5,9" fill="${P.accent}"/></g>`; }
      return s;
    },
    book() {
      let s = `<path d="M0 0 Q-30 -14 -70 -6 V30 Q-30 22 0 36 Z" fill="${P.light}"/><path d="M0 0 Q30 -14 70 -6 V30 Q30 22 0 36 Z" fill="${P.light}" opacity=".85"/><line x1="0" y1="0" x2="0" y2="36" stroke="${P.dark}" stroke-width="2"/>`;
      for (let i = 0; i < ri(3, 7); i++) s += `<g transform="translate(${f(r(-60, 80))} ${f(r(-160, -30))}) rotate(${f(r(-40, 40))})"><path d="M-10 0 Q0 -6 10 0 L10 16 Q0 10 -10 16 Z" fill="${P.light}" opacity=".9"/></g>`;
      return s;
    },
  };

  const figure = (hold) => {
    let s = `<circle cx="0" cy="-40" r="5.5" fill="${objFill}"/><path d="M-6 -33 Q0 -35 6 -33 L8 -13 L3.5 -13 L3 0 L-3 0 L-3.5 -13 L-8 -13 Z" fill="${objFill}"/>`;
    if (hold === 'balloon') s += `<path d="M6 -24 Q14 -60 10 -86" stroke="${objFill}" fill="none"/><ellipse cx="10" cy="-98" rx="9" ry="11" fill="${P.accent}"/>`;
    if (hold === 'lantern') s += `<line x1="7" y1="-22" x2="12" y2="-14" stroke="${objFill}"/><circle cx="12" cy="-10" r="4" fill="${P.accent}"/><circle cx="12" cy="-10" r="10" fill="${P.accent}" opacity=".25"/>`;
    if (hold === 'umbrella') s += `<path d="M-18 -50 Q0 -70 18 -50 Z" fill="${P.accent}"/><line x1="0" y1="-60" x2="4" y2="-28" stroke="${objFill}" stroke-width="1.5"/>`;
    return s;
  };

  const birds = () => {
    let s = '';
    const bx = r(40, 360), by = r(60, 300);
    for (let i = 0; i < ri(3, 9); i++) { const x = bx + r(-60, 60), y = by + r(-40, 40), k = r(0.6, 1.3); s += `<path d="M${f(x - 8 * k)} ${f(y - 3 * k)} Q${f(x - 3 * k)} ${f(y - 6 * k)} ${f(x)} ${f(y)} Q${f(x + 3 * k)} ${f(y - 6 * k)} ${f(x + 8 * k)} ${f(y - 3 * k)}" stroke="${P.dark}" stroke-width="1.8" fill="none"/>`; }
    return s;
  };

  // композиция
  const flyNames = Object.keys(FLY);
  const groundNames = ['door', 'stairs', 'tree', 'house', 'lighthouse', 'mushroom', 'ladder', 'tree', 'door', 'chair'];
  const mainX = r(110, 290);
  let usedFly = null;
  if (onGround && chance(0.62)) {
    let gname = pick(groundNames);
    if (ground === 'sea' && gname === 'ladder') gname = pick(['door', 'tree', 'house']);
    const s = gname === 'ladder' ? 1 : r(0.95, 1.6);
    front += T(mainX, gy(mainX), s, 0, G[gname]());
    if (chance(0.55)) {
      usedFly = pick(flyNames.filter((n) => n !== 'island'));
      const fx = mainX < 200 ? r(240, 330) : r(70, 160);
      back = back.replace(/^/, '') ;
      top += T(fx, r(140, 300), r(0.5, 0.85), r(-25, 25), FLY[usedFly]());
    }
  } else {
    usedFly = pick(flyNames);
    const rot = usedFly === 'key' ? r(-60, 60) : usedFly === 'fish' || usedFly === 'whale' ? r(-15, 15) : r(-10, 10);
    const s = usedFly === 'whale' ? r(0.8, 1.1) : r(0.9, 1.5);
    top += T(mainX, r(220, 340), s * (chance(0.5) ? 1 : 1), rot, (usedFly === 'fish' || usedFly === 'whale') && chance(0.5) ? `<g transform="scale(-1 1)">${FLY[usedFly]()}</g>` : FLY[usedFly]());
    if (usedFly === 'fish' && chance(0.6)) for (let i = 0; i < ri(4, 9); i++) top += T(r(30, 370), r(80, 420), r(0.2, 0.4), r(-15, 15), FLY.fish());
  }
  if (onGround && chance(0.5)) {
    let fx = r(40, 360);
    if (Math.abs(fx - mainX) < 60) fx = fx < 200 ? fx + 120 : fx - 120;
    const hold = pick(['none', 'balloon', 'lantern', 'umbrella', 'none']);
    front += T(fx, gy(fx), r(0.7, 1.1), 0, (ground === 'sea' ? `<ellipse cx="0" cy="3" rx="16" ry="5" fill="${P.dark}"/>` : '') + figure(hold));
  }
  if (chance(0.4)) top += birds();
  if (!usedFly && chance(0.15)) top += T(200, 300, 1, 0, FLY.lanterns());
  if (!onGround && chance(0.6)) {
    // нижний туман из облаков
    let c = '';
    for (let i = 0; i < 9; i++) c += `<ellipse cx="${f(i * 50 + r(-20, 20))}" cy="${f(r(540, 590))}" rx="${f(r(50, 80))}" ry="${f(r(25, 40))}"/>`;
    front += `<g fill="${P.light}" opacity=".5">${c}</g>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600" width="400" height="600"><defs>${defs}</defs>${bg}${back}${front}${top}<rect width="400" height="600" fill="url(#vig)"/><rect width="400" height="600" filter="url(#noise)"/></svg>`;
}

module.exports = { cardSvg };
