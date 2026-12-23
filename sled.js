'use strict';
// «Следствие» — кооперативный детектив. Экран: /sled/tv   Телефоны: /sled?r=КОД
// Игра генерирует дело (у каждого подозреваемого своё место, предмет и время прихода),
// проверяет, что ответ вычисляется однозначно, и раздаёт улики по телефонам.
// Режим «предатель»: один игрок — подкупленный свидетель, знает ответ, часть его улик ложная.

const crypto = require('crypto');
const D = require('./sled-data');

const rnd = (n) => crypto.randomInt(n);
const rf = () => crypto.randomInt(1e9) / 1e9;
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');
const range = (n) => Array.from({ length: n }, (_, i) => i);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MIN_PLAYERS = 3, MIN_TRAITOR = 4, MAX_PLAYERS = 10;
const T = { intro: 20, vote: 30, final: 60, reveal: 18, traitorVote: 45 };
const DIFF = { easy: { n: 4, t: false, name: 'Лёгкое' }, normal: { n: 4, t: true, name: 'Обычное' }, hard: { n: 5, t: true, name: 'Сложное' } };
const COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#b388ff', '#ff924c', '#00b4d8', '#f15bb5', '#a7c957', '#ffd6a5'];

let H = null;
let otherTaken = () => false;
const rooms = new Map();
let nextId = 1;

function init(helpers) { H = helpers; otherTaken = helpers.codeTaken || otherTaken; }
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
function hasRoom(c) { return rooms.has(normCode(c)); }
function makeCode() { for (;;) { let c = ''; for (let i = 0; i < 4; i++) c += ABC[rnd(ABC.length)]; if (!rooms.has(c) && !otherTaken(c)) return c; } }
function createRoom(code) {
  code = normCode(code);
  if (code.length !== 4 || rooms.has(code) || otherTaken(code)) code = makeCode();
  const R = { code, tv: new Set(), lastActive: Date.now(), phase: 'lobby', players: [], timer: null, caseNo: 0, settings: { diff: 'normal', time: 1200, traitor: false, theme: 'any' } };
  rooms.set(code, R);
  return R;
}
function getRoom(code) { const R = rooms.get(normCode(code)); if (R) R.lastActive = Date.now(); return R || null; }
setInterval(() => {
  const now = Date.now();
  for (const [code, R] of rooms) {
    const online = R.tv.size + R.players.reduce((n, p) => n + p.streams.size, 0);
    if (!online && now - R.lastActive > 3 * 3600e3) { clearTimeout(R.timer); rooms.delete(code); }
  }
}, 10 * 60e3);
const byId = (R, id) => R.players.find((p) => p.id === Number(id));
const active = (R) => R.players.filter((p) => !p.gone);
const inGame = (R) => R.players.filter((p) => p.inGame && !p.gone);

function sendTo(res, obj) { try { res.write('data: ' + JSON.stringify(obj) + '\n\n'); } catch { /* */ } }
function broadcast(R) {
  if (R.tv.size) { const t = tvState(R); for (const r of R.tv) sendTo(r, t); }
  for (const p of R.players) if (p.streams.size) { const s = phoneState(R, p); for (const r of p.streams) sendTo(r, s); }
}
setInterval(() => {
  for (const R of rooms.values()) {
    for (const r of R.tv) r.write(': ping\n\n');
    for (const p of R.players) for (const r of p.streams) r.write(': ping\n\n');
  }
}, 15000);
function phase(R, name, secs, onEnd) { clearTimeout(R.timer); R.phase = name; R.phaseLen = secs; R.endsAt = Date.now() + secs * 1000; R.onEnd = onEnd; arm(R); }
function arm(R) {
  clearTimeout(R.timer);
  if (R.paused) { R.paused.left = Math.max(0, R.endsAt - Date.now()); return; }
  const fn = R.onEnd, ph = R.phase, at = R.endsAt;
  R.timer = setTimeout(() => { if (R.phase !== ph || R.onEnd !== fn || R.endsAt !== at) return; try { fn(); } catch (e) { console.error(e); } broadcast(R); }, Math.max(0, R.endsAt - Date.now()));
}
function endPhase(R) { const fn = R.onEnd; if (fn) { R.onEnd = null; clearTimeout(R.timer); fn(); } }

// ——— генератор дел ———
const PERMS = {};
function perms(n) {
  if (PERMS[n]) return PERMS[n];
  const out = [];
  const rec = (arr, rest) => { if (!rest.length) return out.push(arr); rest.forEach((x, i) => rec(arr.concat(x), rest.slice(0, i).concat(rest.slice(i + 1)))); };
  rec([], range(n));
  return (PERMS[n] = out);
}
// a = { p: [место каждого подозреваемого], i: [предмет], t: [время] }
const who = (arr, x) => arr.indexOf(x);
function buildClues(C) {
  const { n, useT } = C;
  const S = (s) => C.suspects[s].name, F = (s) => C.suspects[s].f;
  const v = (s, m, f) => (F(s) ? f : m);
  const L = (x) => C.places[x].loc, A = (y) => C.items[y].acc, TT = (z) => C.times[z];
  const out = [];
  const add = (kind, cats, w, fn, text) => out.push({ id: out.length + 1, kind, cats, w, fn, text });
  for (let s = 0; s < n; s++) {
    for (let x = 0; x < n; x++) {
      add('sp+', { p: 1 }, 0.25, (a) => a.p[s] === x, `${cap(S(s))} ${v(s, 'был', 'была')} ${L(x)}.`);
      add('sp-', { p: 1 }, 1, (a) => a.p[s] !== x, `${cap(S(s))} не ${v(s, 'был', 'была')} ${L(x)}.`);
      add('si+', { i: 1 }, 0.25, (a) => a.i[s] === x, `${cap(S(s))} ${v(s, 'принёс', 'принесла')} с собой ${A(x)}.`);
      add('si-', { i: 1 }, 1, (a) => a.i[s] !== x, `${cap(S(s))} не ${v(s, 'приносил', 'приносила')} ${A(x)}.`);
      if (useT) {
        add('st+', { t: 1 }, 0.25, (a) => a.t[s] === x, `${cap(S(s))} ${v(s, 'пришёл', 'пришла')} в ${TT(x)}.`);
        add('st-', { t: 1 }, 1, (a) => a.t[s] !== x, `${cap(S(s))} ${v(s, 'пришёл', 'пришла')} не в ${TT(x)}.`);
      }
    }
  }
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
    add('pi+', { p: 1, i: 1 }, 0.6, (a) => a.i[who(a.p, x)] === y, `Тот, кто был ${L(x)}, принёс с собой ${A(y)}.`);
    add('pi-', { p: 1, i: 1 }, 1, (a) => a.i[who(a.p, x)] !== y, `Тот, кто был ${L(x)}, не приносил ${A(y)}.`);
    if (useT) {
      add('pt+', { p: 1, t: 1 }, 0.6, (a) => a.t[who(a.p, x)] === y, `Тот, кто был ${L(x)}, пришёл в ${TT(y)}.`);
      add('pt-', { p: 1, t: 1 }, 1, (a) => a.t[who(a.p, x)] !== y, `Тот, кто был ${L(x)}, пришёл не в ${TT(y)}.`);
      add('it+', { i: 1, t: 1 }, 0.6, (a) => a.t[who(a.i, x)] === y, `Тот, кто принёс ${A(x)}, пришёл в ${TT(y)}.`);
      add('it-', { i: 1, t: 1 }, 1, (a) => a.t[who(a.i, x)] !== y, `Тот, кто принёс ${A(x)}, пришёл не в ${TT(y)}.`);
    }
  }
  for (let s1 = 0; s1 < n; s1++) for (let s2 = s1 + 1; s2 < n; s2++) {
    for (let x = 0; x < n; x++) {
      add('eitherP', { p: 1 }, 1.2, (a) => a.p[s1] === x || a.p[s2] === x, `${cap(L(x))} был кто-то из двоих: ${S(s1)} или ${S(s2)}.`);
      add('eitherI', { i: 1 }, 1.2, (a) => a.i[s1] === x || a.i[s2] === x, `${cap(A(x))} принёс кто-то из двоих: ${S(s1)} или ${S(s2)}.`);
    }
  }
  if (useT) {
    for (let s1 = 0; s1 < n; s1++) for (let s2 = 0; s2 < n; s2++) if (s1 !== s2) add('ord', { t: 1 }, 1, (a) => a.t[s1] < a.t[s2], `${cap(S(s1))} ${v(s1, 'пришёл', 'пришла')} раньше, чем ${S(s2)}.`);
    for (let x = 0; x < n; x++) for (let s = 0; s < n; s++) add('ordP', { p: 1, t: 1 }, 1, (a) => { const w = who(a.p, x); return w !== s && a.t[w] > a.t[s]; }, `Тот, кто был ${L(x)}, пришёл позже, чем ${S(s)}.`);
  }
  return out;
}
function answerKey(C, a) { const k = who(a.p, C.crime); return k + '|' + a.i[k] + (C.useT ? '|' + a.t[k] : ''); }
function solve(C, clues, limit = 2) {
  const P = perms(C.n), L1 = [], L2 = [], L3 = [];
  for (const c of clues) (c.cats.t ? L3 : c.cats.i ? L2 : L1).push(c);
  const answers = new Set(), a = { p: null, i: null, t: null };
  for (const p of P) {
    a.p = p; if (!L1.every((c) => c.fn(a))) continue;
    for (const i of P) {
      a.i = i; if (!L2.every((c) => c.fn(a))) continue;
      if (!C.useT) { answers.add(answerKey(C, a)); if (answers.size >= limit) return answers; continue; }
      for (const t of P) {
        a.t = t; if (!L3.every((c) => c.fn(a))) continue;
        answers.add(answerKey(C, a)); if (answers.size >= limit) return answers;
      }
    }
  }
  return answers;
}
function genCase(settings, nInv) {
  const cfg = DIFF[settings.diff] || DIFF.normal;
  for (let attempt = 0; attempt < 20; attempt++) {
    const theme = settings.theme !== 'any' ? D.THEMES.find((t) => t.id === settings.theme) || pick(D.THEMES) : pick(D.THEMES);
    const n = cfg.n;
    const C = {
      n, useT: cfg.t, theme,
      suspects: shuffle(theme.suspects.slice()).slice(0, n), places: shuffle(theme.places.slice()).slice(0, n), items: shuffle(theme.items.slice()).slice(0, n), times: D.TIMES.slice(0, n),
      crime: rnd(n),
    };
    C.sol = { p: shuffle(range(n)), i: shuffle(range(n)), t: shuffle(range(n)) };
    const all = buildClues(C);
    const truths = all.filter((c) => c.fn(C.sol)), falses = all.filter((c) => !c.fn(C.sol));
    // жадно набираем улики, пока ответ не станет единственным
    const order = truths.map((c) => ({ c, k: rf() / c.w })).sort((x, y) => x.k - y.k).map((x) => x.c);
    const sel = [];
    let ok = false;
    for (const c of order) { sel.push(c); if (solve(C, sel).size === 1) { ok = true; break; } }
    if (!ok) continue;
    // убираем лишние
    for (const c of shuffle(sel.slice())) { const rest = sel.filter((x) => x !== c); if (solve(C, rest).size === 1) sel.splice(sel.indexOf(c), 1); }
    const used = new Set(sel.map((c) => c.id));
    const extra = shuffle(truths.filter((c) => !used.has(c.id) && (!c.kind.endsWith('+') || /^(pi|pt|it)/.test(c.kind))));
    const target = Math.max(sel.length, Math.min(2 * nInv, sel.length + 6));
    const dealt = sel.slice();
    for (const c of extra) { if (dealt.length >= target) break; if (!dealt.includes(c)) dealt.push(c); }
    const left = truths.filter((c) => !dealt.includes(c));
    const lab = shuffle(left.filter((c) => c.kind.endsWith('+'))).concat(shuffle(left.filter((c) => !c.kind.endsWith('+'))));
    const k = who(C.sol.p, C.crime);
    C.answer = { killer: k, item: C.sol.i[k], time: C.useT ? C.sol.t[k] : null };
    C.dealt = dealt; C.lab = lab; C.falses = shuffle(falses.filter((c) => !c.kind.endsWith('+') || rf() < 0.5)); C.minimal = sel.length;
    return C;
  }
  throw new Error('Не удалось придумать дело — попробуйте ещё раз');
}

// ——— партия ———
function startGame(R) {
  const ps = active(R);
  if (ps.length < MIN_PLAYERS) throw new Error(`Нужно минимум ${MIN_PLAYERS} игрока`);
  const traitorOn = R.settings.traitor && ps.length >= MIN_TRAITOR;
  if (R.settings.traitor && !traitorOn) throw new Error(`Для режима «предатель» нужно минимум ${MIN_TRAITOR} игрока`);
  for (const p of R.players) { p.inGame = ps.includes(p); p.clues = []; if (p.score === undefined) p.score = 0; }
  R.traitor = traitorOn ? pick(ps).id : 0;
  const inv = shuffle(ps.filter((p) => p.id !== R.traitor));
  const C = genCase(R.settings, inv.length);
  R.case = C; R.caseNo++;
  const deck = shuffle(C.dealt.slice());
  deck.forEach((c, i) => inv[i % inv.length].clues.push({ id: c.id, text: c.text }));
  if (R.traitor) {
    const t = byId(R, R.traitor);
    const per = Math.max(2, Math.round(deck.length / inv.length));
    const fake = C.falses.slice(0, Math.max(1, Math.ceil(per / 2)));
    const truth = C.lab.splice(C.lab.length - Math.max(1, per - fake.length));
    t.clues = shuffle(fake.map((c) => ({ id: c.id, text: c.text, fake: true })).concat(truth.map((c) => ({ id: c.id, text: c.text }))));
  }
  for (const p of inGame(R)) p.clues.sort((a, b) => a.text.localeCompare(b.text, 'ru'));
  R.grid = {}; R.board = []; R.labLeft = 2; R.labUsed = 0; R.proposal = null; R.final = {}; R.result = null; R.tvotes = {}; R.winner = null;
  R.invStart = 0; R.invLeft = R.settings.time * 1000; R.proposals = 0;
  phase(R, 'intro', T.intro, () => startInvestigate(R));
}
function startInvestigate(R) {
  if (!R.invStart) R.invStart = Date.now();
  phase(R, 'investigate', R.invLeft / 1000, () => startFinal(R));
}
function clueText(R, id) { const c = R.case.dealt.concat(R.case.falses, R.case.lab).find((x) => x.id === id); return c ? c.text : ''; }
function pin(R, p, id) {
  if (!['investigate', 'vote'].includes(R.phase)) throw new Error('Сейчас нельзя');
  const c = (p.clues || []).find((x) => x.id === Number(id));
  if (!c) throw new Error('Это не ваша улика');
  if (R.board.some((b) => b.cid === c.id && b.by === p.id)) throw new Error('Эта улика уже на доске');
  R.board.push({ cid: c.id, text: c.text, by: p.id });
}
function lab(R, p) {
  if (R.phase !== 'investigate') throw new Error('Сейчас нельзя');
  if (R.labLeft <= 0) throw new Error('Запросы в лабораторию закончились');
  const c = R.case.lab.shift();
  if (!c) throw new Error('Лаборатории больше нечего сообщить');
  R.labLeft--; R.labUsed++;
  R.board.push({ cid: c.id, text: c.text, by: 0, lab: true, asked: p ? p.id : 0 });
}
function toggle(R, s, cat, v) {
  if (!['investigate', 'vote', 'final'].includes(R.phase)) throw new Error('Сейчас нельзя');
  const C = R.case, n = C.n;
  if (!(s >= 0 && s < n && v >= 0 && v < n && ['p', 'i', 't'].includes(cat)) || (cat === 't' && !C.useT)) throw new Error('Нет такой клетки');
  const k = `${s}:${cat}:${v}`;
  R.grid[k] = ((R.grid[k] || 0) + 1) % 3;
  if (!R.grid[k]) delete R.grid[k];
}
function checkVersion(R, body) {
  const C = R.case, n = C.n;
  const killer = Number(body.killer), item = Number(body.item), time = C.useT ? Number(body.time) : null;
  if (!(killer >= 0 && killer < n) || !(item >= 0 && item < n) || (C.useT && !(time >= 0 && time < n))) throw new Error('Заполните версию полностью');
  return { killer, item, time };
}
function propose(R, p, body) {
  if (R.phase !== 'investigate') throw new Error('Сейчас нельзя');
  const v = checkVersion(R, body);
  R.invLeft = Math.max(10000, R.endsAt - Date.now());
  R.proposal = { by: p.id, ...v, votes: { [p.id]: true } };
  R.proposals++;
  phase(R, 'vote', T.vote, () => resolveVote(R));
  checkVoteDone(R);
}
function vote(R, p, yes) {
  if (R.phase !== 'vote' || !R.proposal) throw new Error('Сейчас нет голосования');
  R.proposal.votes[p.id] = !!yes;
  checkVoteDone(R);
}
function checkVoteDone(R) { if (inGame(R).every((x) => R.proposal.votes[x.id] !== undefined)) endPhase(R); }
function resolveVote(R) {
  const yes = Object.values(R.proposal.votes).filter(Boolean).length;
  if (yes * 2 > inGame(R).length) return reveal(R, R.proposal, 'vote');
  R.lastRejected = { ...R.proposal, yes, total: inGame(R).length };
  R.proposal = null;
  startInvestigate(R);
}
function startFinal(R) { R.final = {}; R.proposal = null; phase(R, 'final', T.final, () => resolveFinal(R)); }
function finalVersion(R, p, body) {
  if (R.phase !== 'final') throw new Error('Сейчас нельзя');
  R.final[p.id] = checkVersion(R, body);
  if (inGame(R).every((x) => R.final[x.id])) endPhase(R);
}
function resolveFinal(R) {
  const vs = Object.values(R.final);
  const top = (f) => { const c = {}; for (const v of vs) c[v[f]] = (c[v[f]] || 0) + 1; const m = Math.max(0, ...Object.values(c)); const ks = Object.keys(c).filter((k) => c[k] === m); return ks.length ? Number(pick(ks)) : -1; };
  reveal(R, { killer: top('killer'), item: top('item'), time: R.case.useT ? top('time') : null }, 'final');
}
function reveal(R, v, how) {
  const A = R.case.answer;
  const ok = { killer: v.killer === A.killer, item: v.item === A.item, time: !R.case.useT || v.time === A.time };
  const solved = ok.killer && ok.item && ok.time;
  const usedSec = Math.round((Date.now() - R.invStart) / 1000);
  let stars = solved ? 3 : 0;
  if (solved && R.labUsed) stars--;
  if (solved && usedSec > R.settings.time * 0.7) stars--;
  stars = Math.max(solved ? 1 : 0, stars);
  R.result = { version: { killer: v.killer, item: v.item, time: v.time }, ok, solved, how, stars, usedSec, labUsed: R.labUsed };
  phase(R, 'reveal', T.reveal, () => (R.traitor ? phase(R, 'traitorVote', T.traitorVote, () => finish(R)) : finish(R)));
}
function tvote(R, p, id) {
  if (R.phase !== 'traitorVote') throw new Error('Сейчас нельзя');
  const t = byId(R, id); if (!t || !t.inGame || t === p) throw new Error('Выберите другого игрока');
  R.tvotes[p.id] = t.id;
  if (inGame(R).every((x) => R.tvotes[x.id])) endPhase(R);
}
function finish(R) {
  clearTimeout(R.timer); R.onEnd = null;
  const res = R.result;
  let caught = null;
  if (R.traitor) {
    const c = {};
    for (const [v, t] of Object.entries(R.tvotes)) if (Number(v) !== R.traitor) c[t] = (c[t] || 0) + 1;
    const m = Math.max(0, ...Object.values(c)), tops = Object.keys(c).filter((k) => c[k] === m).map(Number);
    caught = m > 0 && tops.length === 1 && tops[0] === R.traitor;
    res.tcount = c;
  }
  const gain = {};
  for (const p of inGame(R)) {
    let g = 0;
    if (p.id === R.traitor) g = (res.solved ? 0 : 3) + (caught ? 0 : 1);
    else g = (res.solved ? 2 : 0) + (caught ? 1 : 0);
    gain[p.id] = g; p.score += g;
  }
  res.caught = caught; res.gain = gain; res.traitor = R.traitor;
  R.winner = res;
  R.phase = 'end'; R.endsAt = 0;
}

// ——— состояние ———
function caseInfo(R) {
  const C = R.case;
  return {
    no: R.caseNo, title: C.theme.title, emoji: C.theme.emoji, intro: C.theme.intro, victim: C.theme.victim, useT: C.useT, n: C.n,
    suspects: C.suspects.map((s) => s.name), places: C.places.map((p) => p.name), items: C.items.map((i) => i.name), times: C.useT ? C.times : [],
    crime: `Преступление произошло ${C.places[C.crime].loc}.`, crimePlace: C.crime, totalClues: C.dealt.length,
  };
}
function baseState(R) {
  const s = {
    game: 'sled', room: R.code, phase: R.phase, now: Date.now(), endsAt: R.paused ? Date.now() + R.paused.left : R.endsAt || 0, paused: !!R.paused,
    settings: R.settings, diffs: Object.fromEntries(Object.entries(DIFF).map(([k, v]) => [k, v.name])), themes: D.THEMES.map((t) => ({ id: t.id, title: t.title, emoji: t.emoji })),
    players: active(R).map((p) => ({ id: p.id, name: p.name, color: p.color, online: p.streams.size > 0, inGame: !!p.inGame, score: p.score || 0, clues: (p.clues || []).length,
      voted: R.phase === 'vote' && R.proposal ? R.proposal.votes[p.id] : undefined, finalDone: R.phase === 'final' ? !!R.final[p.id] : false, tvDone: R.phase === 'traitorVote' ? !!R.tvotes[p.id] : false })),
    traitorMode: !!R.traitor, invLeft: R.phase === 'vote' ? R.invLeft : 0,
    winner: R.winner ? { ...R.winner, answer: R.case.answer, sol: R.case.sol } : null,
  };
  if (R.case && R.phase !== 'lobby') {
    s.case = caseInfo(R); s.grid = R.grid; s.board = R.board; s.labLeft = R.labLeft;
    s.proposal = R.proposal ? { by: R.proposal.by, killer: R.proposal.killer, item: R.proposal.item, time: R.proposal.time, yes: Object.keys(R.proposal.votes).filter((k) => R.proposal.votes[k]).map(Number), no: Object.keys(R.proposal.votes).filter((k) => !R.proposal.votes[k]).map(Number) } : null;
    s.lastRejected = R.phase === 'investigate' && R.lastRejected ? R.lastRejected : null;
    if (['reveal', 'traitorVote', 'end'].includes(R.phase)) { s.result = R.result; s.answer = R.case.answer; s.sol = R.case.sol; }
  }
  return s;
}
function tvState(R) { const s = baseState(R); s.info = H.netInfo(); return s; }
function phoneState(R, p) {
  const s = baseState(R);
  s.me = { id: p.id, name: p.name, color: p.color, isAdmin: active(R)[0] === p, inGame: !!p.inGame, score: p.score || 0 };
  if (p.inGame && R.case && R.phase !== 'lobby') {
    const isT = p.id === R.traitor;
    s.me.clues = (p.clues || []).map((c) => ({ id: c.id, text: c.text, fake: isT ? !!c.fake : undefined, pinned: R.board.some((b) => b.cid === c.id && b.by === p.id) }));
    s.me.traitor = isT;
    if (isT) s.me.secret = R.case.answer;
    s.me.myVote = R.proposal ? R.proposal.votes[p.id] : undefined;
    s.me.myFinal = R.final[p.id] || null;
    s.me.myT = R.tvotes[p.id] || 0;
  }
  return s;
}

// ——— игроки ———
function join(R, name) {
  name = String(name || '').trim().slice(0, 14);
  if (!name) throw new Error('Введите имя');
  const same = R.players.find((p) => !p.gone && p.name.toLowerCase() === name.toLowerCase());
  if (same) { if (same.streams.size > 0) throw new Error('Это имя уже занято'); return same; }
  if (active(R).length >= MAX_PLAYERS) throw new Error(`Мест нет — максимум ${MAX_PLAYERS} игроков`);
  const used = new Set(active(R).map((p) => p.color));
  const p = { id: nextId++, token: token(), name, color: COLORS.find((c) => !used.has(c)) || pick(COLORS), streams: new Set(), score: 0 };
  R.players.push(p);
  return p;
}
function removePlayer(R, p) {
  for (const r of p.streams) { sendTo(r, { kicked: true }); try { r.end(); } catch { /* */ } }
  p.streams.clear();
  if (R.phase === 'lobby' || R.phase === 'end' || !p.inGame) { R.players = R.players.filter((x) => x !== p); return; }
  // улики ушедшего — на доску, чтобы дело осталось решаемым
  for (const c of p.clues || []) if (!c.fake && !R.board.some((b) => b.cid === c.id)) R.board.push({ cid: c.id, text: c.text, by: p.id, left: true });
  p.gone = true;
  if (R.phase === 'vote' && R.proposal) checkVoteDone(R);
  if (R.phase === 'final' && inGame(R).every((x) => R.final[x.id])) endPhase(R);
  if (R.phase === 'traitorVote' && inGame(R).every((x) => R.tvotes[x.id])) endPhase(R);
}
function togglePause(R) {
  if (R.paused) { const left = Math.max(3000, R.paused.left); R.paused = null; R.endsAt = Date.now() + left; arm(R); return; }
  if (['lobby', 'end'].includes(R.phase)) throw new Error('Сейчас нечего ставить на паузу');
  R.paused = { left: Math.max(0, (R.endsAt || 0) - Date.now()) };
  clearTimeout(R.timer);
}

function act(R, body) {
  const isTv = body.tv === true;
  const p = body.token ? R.players.find((x) => x.token === body.token && !x.gone) : null;
  if (!isTv && !p) throw new Error('Вы не в игре — переподключитесь');
  const admin = isTv || (p && active(R)[0] === p);
  if (body.type === 'pause') { if (!isTv) throw new Error('Пауза — с главного экрана'); togglePause(R); broadcast(R); return; }
  if (R.paused && !['kick', 'lobby', 'leave', 'cell'].includes(body.type)) throw new Error('Игра на паузе — подождите');
  switch (body.type) {
    case 'settings': {
      if (!isTv || !['lobby', 'end'].includes(R.phase)) throw new Error('Нельзя');
      const v = body.value || {};
      if (DIFF[v.diff]) R.settings.diff = v.diff;
      if ([900, 1200, 1800].includes(Number(v.time))) R.settings.time = Number(v.time);
      if (v.traitor !== undefined) R.settings.traitor = !!v.traitor;
      if (v.theme && (v.theme === 'any' || D.THEMES.some((t) => t.id === v.theme))) R.settings.theme = v.theme;
      break;
    }
    case 'start':
      if (!admin && !(p && R.phase === 'lobby')) throw new Error('Нет прав');
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Игра уже идёт');
      R.players = R.players.filter((x) => !x.gone);
      startGame(R); break;
    case 'lobby':
      if (!admin) throw new Error('Нет прав');
      clearTimeout(R.timer); R.onEnd = null; R.paused = null; R.phase = 'lobby'; R.winner = null; R.case = null;
      R.players = R.players.filter((x) => !x.gone);
      for (const x of R.players) { x.inGame = false; x.clues = []; }
      break;
    case 'skip': if (!isTv) throw new Error('Нет прав'); if (R.onEnd) endPhase(R); break;
    case 'more': if (!isTv || R.phase !== 'investigate') throw new Error('Нельзя'); R.endsAt += 120000; arm(R); break;
    case 'pin': pin(R, p, body.id); break;
    case 'lab': lab(R, p); break;
    case 'cell': toggle(R, Number(body.s), String(body.cat), Number(body.v)); break;
    case 'clearGrid': if (!['investigate', 'vote', 'final'].includes(R.phase)) throw new Error('Нельзя'); R.grid = {}; break;
    case 'propose': propose(R, p, body); break;
    case 'vote': vote(R, p, body.yes); break;
    case 'final': finalVersion(R, p, body); break;
    case 'tvote': tvote(R, p, body.id); break;
    case 'kick': { if (!isTv) throw new Error('Нет прав'); const k = byId(R, body.id); if (k) removePlayer(R, k); break; }
    case 'leave':
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Выйти можно только до начала');
      removePlayer(R, p); break;
    case 'debug':
      if (process.env.SUB_DEBUG !== '1') throw new Error('Нельзя');
      if (body.what === 'fast') { Object.assign(T, { intro: 2, vote: 8, final: 10, reveal: 3, traitorVote: 8 }); if (body.time) R.settings.time = Number(body.time); }
      break;
    default: throw new Error('Неизвестное действие');
  }
  broadcast(R);
}

// ——— HTTP ———
const SSE_HEAD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' };
async function handle(req, res, u) {
  const p = u.pathname;
  if (req.method === 'GET' && p === '/sled/events') {
    res.writeHead(200, SSE_HEAD);
    res.write('retry: 2000\n\n');
    const code = u.searchParams.get('room');
    if (u.searchParams.get('tv')) {
      const R = getRoom(code) || createRoom(code);
      R.tv.add(res);
      req.on('close', () => { R.tv.delete(res); R.lastActive = Date.now(); });
      sendTo(res, tvState(R));
      return true;
    }
    const R = getRoom(code);
    const pl = R && R.players.find((x) => x.token === u.searchParams.get('token') && !x.gone);
    if (!pl) { sendTo(res, { unknown: true, noRoom: !R }); res.end(); return true; }
    pl.streams.add(res);
    req.on('close', () => { pl.streams.delete(res); R.lastActive = Date.now(); broadcast(R); });
    broadcast(R);
    return true;
  }
  if (req.method === 'GET' && p === '/sled/api/players') {
    const R = getRoom(u.searchParams.get('room'));
    if (!R) { H.json(res, 404, { error: 'Комната не найдена' }); return true; }
    H.json(res, 200, { phase: R.phase, players: active(R).map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    return true;
  }
  if (req.method === 'POST' && p === '/sled/api/rejoin') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    const pl = R.players.find((x) => x.id === Number(body.id) && !x.gone);
    if (!pl) throw new Error('Такого игрока уже нет в игре');
    pl.token = token();
    for (const r of pl.streams) { sendTo(r, { replaced: true }); try { r.end(); } catch { /* */ } }
    pl.streams.clear();
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/sled/api/join') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    if (R.phase !== 'lobby' && R.phase !== 'end') { const same = active(R).find((x) => x.name.toLowerCase() === String(body.name || '').trim().toLowerCase()); if (!same) throw new Error('Дело уже расследуется — дождитесь следующего'); }
    const pl = join(R, body.name);
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/sled/api/act') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Игра не найдена — возможно, сервер перезапускался. Обновите страницу.');
    act(R, body);
    H.json(res, 200, { ok: true });
    return true;
  }
  return false;
}

module.exports = { init, handle, hasRoom, _gen: genCase, _solve: solve };
