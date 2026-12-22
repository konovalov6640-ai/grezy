'use strict';
// «Крокодил» со «Шляпой». Экран: /croc/tv   Телефоны: /croc?r=КОД
// Команды по очереди объясняют слова. Слова игроков + готовая колода проходят несколько раундов
// подряд в разных режимах: словами → жестами → одним словом (по желанию — рисунок и звуки).

const crypto = require('crypto');
const D = require('./croc-data');

const rnd = (n) => crypto.randomInt(n);
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');
const plural = (n, a, b, c) => { const m = Math.abs(n) % 100, k = m % 10; return `${n} ${m > 10 && m < 20 ? c : k === 1 ? a : k >= 2 && k <= 4 ? b : c}`; };
const words = (n) => plural(n, 'слово', 'слова', 'слов');
const normW = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]/g, '');

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MIN_PLAYERS = 4, MAX_PLAYERS = 16;
const T = { words: 90, ready: 25, last: 10, review: 12, roundEnd: 9 };
const PLAYER_COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#b388ff', '#ff924c', '#00b4d8', '#f15bb5', '#a7c957', '#ffd6a5', '#9bf6ff', '#e0aaff', '#c77dff', '#90be6d', '#f9844a', '#43aa8b'];
const MODE_ORDER = ['words', 'gestures', 'one', 'draw', 'sounds'];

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
  const R = {
    code, tv: new Set(), lastActive: Date.now(), phase: 'lobby', players: [], timer: null,
    settings: { teams: 2, each: 3, deck: 'mid', turn: 60, modes: ['words', 'gestures', 'one'], surprises: true, gold: true, skipCost: false },
  };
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
const teamOf = (R, t) => R.players.filter((p) => !p.gone && p.team === t && (R.phase === 'lobby' || p.inGame));

function sendTo(res, obj) { try { res.write('data: ' + JSON.stringify(obj) + '\n\n'); } catch { /* */ } }
function broadcast(R) {
  R.lastSend = Date.now(); R.pendingSend = false;
  if (R.tv.size) { const t = tvState(R); for (const r of R.tv) sendTo(r, t); }
  for (const p of R.players) if (p.streams.size) { const s = phoneState(R, p); for (const r of p.streams) sendTo(r, s); }
}
// для рисунка: не чаще раза в 150 мс
function broadcastSoon(R) {
  if (R.pendingSend) return;
  const wait = Math.max(0, 150 - (Date.now() - (R.lastSend || 0)));
  R.pendingSend = true;
  setTimeout(() => { if (R.pendingSend) broadcast(R); }, wait);
}
setInterval(() => {
  for (const R of rooms.values()) {
    for (const r of R.tv) r.write(': ping\n\n');
    for (const p of R.players) for (const r of p.streams) r.write(': ping\n\n');
  }
}, 15000);
function phase(R, name, secs, onEnd) { clearTimeout(R.timer); R.phase = name; R.endsAt = Date.now() + secs * 1000; R.onEnd = onEnd; arm(R); }
function arm(R) {
  clearTimeout(R.timer);
  if (R.paused) { R.paused.left = Math.max(0, R.endsAt - Date.now()); return; }
  const fn = R.onEnd, ph = R.phase;
  R.timer = setTimeout(() => { if (R.phase !== ph || R.onEnd !== fn) return; try { fn(); } catch (e) { console.error(e); } broadcast(R); }, Math.max(0, R.endsAt - Date.now()));
}
function endPhase(R) { const fn = R.onEnd; if (fn) { R.onEnd = null; clearTimeout(R.timer); fn(); } }

// ——— команды ———
function balance(R) {
  const n = R.settings.teams;
  for (const p of active(R)) if (p.team === undefined || p.team >= n) p.team = undefined;
  for (const p of active(R)) if (p.team === undefined) p.team = smallestTeam(R);
}
function smallestTeam(R) {
  const n = R.settings.teams, cnt = Array(n).fill(0);
  for (const p of active(R)) if (p.team !== undefined && p.team < n) cnt[p.team]++;
  return cnt.indexOf(Math.min(...cnt));
}
function reshuffle(R) {
  const ps = shuffle(active(R));
  ps.forEach((p, i) => { p.team = i % R.settings.teams; });
}

// ——— партия ———
function startGame(R) {
  const ps = active(R);
  if (ps.length < MIN_PLAYERS) throw new Error(`Нужно минимум ${MIN_PLAYERS} игрока — по двое в команде`);
  balance(R);
  for (let t = 0; t < R.settings.teams; t++) if (teamOf(R, t).length < 2) throw new Error(`В команде «${D.TEAMS[t].name}» меньше двух игроков — перемешайте команды или уменьшите их число`);
  if (!R.settings.modes.length) throw new Error('Выберите хотя бы один режим');
  for (const p of R.players) { p.inGame = ps.includes(p); p.myWords = []; p.stats = { explained: 0, skips: 0, byMode: {}, fastest: null }; }
  R.scores = Array(R.settings.teams).fill(0);
  R.teamIdx = Array(R.settings.teams).fill(0);
  R.turnTeam = rnd(R.settings.teams);
  R.roundNo = 0; R.winner = null; R.turnsLog = [];
  if (R.settings.each > 0) phase(R, 'words', T.words, () => buildPool(R));
  else buildPool(R);
}
function submitWords(R, p, words) {
  if (R.phase !== 'words') throw new Error('Сейчас слова не собираем');
  if (!p.inGame) throw new Error('Вы не участвуете');
  const list = (Array.isArray(words) ? words : []).map((w) => String(w || '').replace(/\s+/g, ' ').trim().slice(0, 30)).filter((w) => normW(w).length >= 2);
  const uniq = [];
  for (const w of list) if (!uniq.some((u) => normW(u) === normW(w))) uniq.push(w);
  if (uniq.length < R.settings.each) throw new Error(`Нужно ${R.settings.each} разных слов`);
  p.myWords = uniq.slice(0, R.settings.each);
  if (inGame(R).every((x) => x.myWords.length >= R.settings.each)) endPhase(R);
}
function buildPool(R) {
  const seen = new Set(), pool = [];
  const add = (w, own) => { const k = normW(w); if (!k || seen.has(k)) return; seen.add(k); pool.push({ id: pool.length + 1, w, own }); };
  for (const p of inGame(R)) for (const w of p.myWords || []) add(w, p.id);
  const target = Math.max(pool.length, 6 + 3 * inGame(R).length);
  const deck = shuffle((D.DECKS[R.settings.deck] || D.DECKS.mid).words.slice());
  for (const w of deck) { if (pool.length >= target) break; add(w, 0); }
  R.pool = pool;
  nextRound(R);
}
function nextRound(R) {
  R.roundNo++;
  const modes = MODE_ORDER.filter((m) => R.settings.modes.includes(m));
  if (R.roundNo > modes.length) return finish(R);
  R.mode = modes[R.roundNo - 1];
  R.hat = shuffle(R.pool.map((x) => x.id));
  R.roundStats = { guessed: 0 };
  R.roundIntro = true;
  readyTurn(R);
}
function explainerOf(R, t) {
  const tm = teamOf(R, t);
  if (!tm.length) return null;
  return tm[R.teamIdx[t] % tm.length];
}
function readyTurn(R) {
  // пропускаем команды без игроков
  for (let k = 0; k < R.settings.teams && !explainerOf(R, R.turnTeam); k++) R.turnTeam = (R.turnTeam + 1) % R.settings.teams;
  const ex = explainerOf(R, R.turnTeam);
  if (!ex) return finish(R);
  R.explainer = ex.id;
  const sp = R.settings.surprises && rnd(100) < 40 ? D.SURPRISES.filter((s) => s.m.includes(R.mode)) : [];
  R.surprise = sp.length ? pick(sp).t : null;
  R.turnWords = []; R.cur = null; R.strokes = []; R.skipsTurn = 0; R.disputed = new Set();
  phase(R, 'ready', T.ready, () => startTurn(R));
}
function startTurn(R) {
  R.roundIntro = false;
  phase(R, 'turn', R.settings.turn, () => timeUp(R));
  drawWord(R);
}
function drawWord(R) {
  if (!R.hat.length) { R.cur = null; return endTurn(R); }
  const id = R.hat.pop();
  R.cur = { id, w: R.pool.find((x) => x.id === id).w, gold: R.settings.gold && rnd(100) < 12, shown: Date.now() };
  R.strokes = [];
}
function guessed(R, p) {
  if (R.phase !== 'turn' || p.id !== R.explainer || !R.cur) throw new Error('Сейчас нельзя');
  const c = R.cur, ms = Date.now() - c.shown;
  const pts = c.gold ? 2 : 1;
  R.scores[R.turnTeam] += pts;
  R.turnWords.push({ id: c.id, w: c.w, gold: c.gold, team: R.turnTeam, pts, ms });
  R.roundStats.guessed++;
  p.stats.explained++;
  p.stats.byMode[R.mode] = (p.stats.byMode[R.mode] || 0) + 1;
  if (!p.stats.fastest || ms < p.stats.fastest.ms) p.stats.fastest = { ms, w: c.w };
  drawWord(R);
}
function skip(R, p) {
  if (R.phase !== 'turn' || p.id !== R.explainer || !R.cur) throw new Error('Сейчас нельзя');
  R.hat.splice(rnd(R.hat.length + 1), 0, R.cur.id);
  p.stats.skips++; R.skipsTurn++;
  if (R.settings.skipCost) R.scores[R.turnTeam] -= 1;
  if (R.hat.length === 1 && R.hat[0] === R.cur.id) { R.cur.shown = Date.now(); R.strokes = []; return; } // осталось одно слово
  drawWord(R);
}
function timeUp(R) {
  if (R.cur) return phase(R, 'last', T.last, () => lastWord(R, -1));
  endTurn(R);
}
function lastWord(R, team) {
  const c = R.cur;
  if (c) {
    if (team >= 0 && team < R.settings.teams) {
      const pts = c.gold ? 2 : 1;
      R.scores[team] += pts;
      R.turnWords.push({ id: c.id, w: c.w, gold: c.gold, team, pts, ms: Date.now() - c.shown, last: true });
      if (team === R.turnTeam) { const ex = byId(R, R.explainer); if (ex) { ex.stats.explained++; ex.stats.byMode[R.mode] = (ex.stats.byMode[R.mode] || 0) + 1; } }
    } else R.hat.splice(rnd(R.hat.length + 1), 0, c.id);
  }
  R.cur = null;
  endTurn(R);
}
function endTurn(R) {
  clearTimeout(R.timer); R.onEnd = null;
  R.cur = null;
  if (!R.turnWords.length) return afterReview(R);
  phase(R, 'review', T.review, () => afterReview(R));
}
function dispute(R, p, wordId) {
  if (R.phase !== 'review') throw new Error('Оспорить можно только после хода');
  if (p.team === R.turnTeam) throw new Error('Свои слова оспаривать нельзя');
  const tw = R.turnWords.find((x) => x.id === Number(wordId));
  if (!tw) throw new Error('Нет такого слова');
  if (tw.team === p.team) throw new Error('Это слово заработала ваша команда');
  if (R.disputed.has(tw.id)) R.disputed.delete(tw.id); else R.disputed.add(tw.id);
}
function afterReview(R) {
  for (const id of R.disputed || []) {
    const tw = R.turnWords.find((x) => x.id === id);
    if (!tw) continue;
    R.scores[tw.team] -= tw.pts; tw.struck = true;
    R.hat.splice(rnd(R.hat.length + 1), 0, id);
    const ex = byId(R, R.explainer); if (ex && tw.team === R.turnTeam) ex.stats.explained = Math.max(0, ex.stats.explained - 1);
  }
  R.turnsLog.push({ round: R.roundNo, team: R.turnTeam, explainer: R.explainer, words: R.turnWords.filter((x) => !x.struck).length });
  R.teamIdx[R.turnTeam]++;
  R.turnTeam = (R.turnTeam + 1) % R.settings.teams;
  if (!R.hat.length) { R.lastRound = { mode: R.mode, no: R.roundNo }; return phase(R, 'roundEnd', T.roundEnd, () => nextRound(R)); }
  readyTurn(R);
}
function finish(R) {
  clearTimeout(R.timer); R.onEnd = null;
  const n = R.settings.teams;
  const teams = Array.from({ length: n }, (_, t) => ({ t, ...D.TEAMS[t], score: R.scores[t], players: R.players.filter((p) => p.inGame && p.team === t).map((p) => p.id) })).sort((a, b) => b.score - a.score);
  const ps = R.players.filter((p) => p.inGame);
  const titles = [];
  const top = (f) => ps.slice().sort((a, b) => f(b) - f(a))[0];
  const add = (icon, title, p, why) => { if (p) titles.push({ icon, title, id: p.id, why }); };
  const be = top((p) => p.stats.explained); if (be && be.stats.explained) add('🏆', 'Лучший объясняющий', be, words(be.stats.explained));
  const fast = ps.filter((p) => p.stats.fastest).sort((a, b) => a.stats.fastest.ms - b.stats.fastest.ms)[0];
  if (fast) add('⚡', 'Скорострел', fast, `«${fast.stats.fastest.w}» за ${Math.max(1, Math.round(fast.stats.fastest.ms / 1000))} сек`);
  for (const [m, icon, title] of [['gestures', '🤌', 'Мастер жестов'], ['draw', '🎨', 'Художник'], ['sounds', '🎵', 'Человек-оркестр'], ['one', '☝️', 'Мастер одного слова']]) {
    if (!R.settings.modes.includes(m)) continue;
    const b = top((p) => p.stats.byMode[m] || 0); if (b && b.stats.byMode[m]) add(icon, title, b, words(b.stats.byMode[m]));
  }
  const sk = top((p) => p.stats.skips); if (sk && sk.stats.skips >= 3) add('🙈', 'Король пропусков', sk, plural(sk.stats.skips, 'пропуск', 'пропуска', 'пропусков'));
  R.winner = { teams, titles, winners: teams.filter((x) => x.score === teams[0].score).map((x) => x.t) };
  R.phase = 'end'; R.endsAt = 0;
}

// ——— рисунок ———
function stroke(R, p, body) {
  if (R.phase !== 'turn' || p.id !== R.explainer || R.mode !== 'draw') return;
  if (body.clear) { R.strokes = []; return broadcastSoon(R); }
  const pts = (Array.isArray(body.pts) ? body.pts : []).slice(0, 200).map((q) => [Math.round(Math.max(0, Math.min(1, +q[0] || 0)) * 1000), Math.round(Math.max(0, Math.min(1, +q[1] || 0)) * 1000)]);
  if (!pts.length) return;
  const total = R.strokes.reduce((a, s) => a + s.length, 0);
  if (total > 6000) return;
  if (body.start || !R.strokes.length) R.strokes.push(pts); else R.strokes[R.strokes.length - 1].push(...pts);
  broadcastSoon(R);
}

// ——— состояние ———
function baseState(R) {
  const s = {
    game: 'croc', room: R.code, phase: R.phase, now: Date.now(), endsAt: R.paused ? Date.now() + R.paused.left : R.endsAt || 0, paused: !!R.paused,
    settings: R.settings, teams: D.TEAMS.slice(0, R.settings.teams), scores: R.scores || [], decks: Object.fromEntries(Object.entries(D.DECKS).map(([k, v]) => [k, v.name])), modesInfo: D.MODES,
    players: active(R).map((p) => ({ id: p.id, name: p.name, color: p.color, online: p.streams.size > 0, team: p.team, inGame: !!p.inGame, wordsDone: R.phase === 'words' ? (p.myWords || []).length >= R.settings.each : false })),
    roundNo: R.roundNo || 0, roundsTotal: MODE_ORDER.filter((m) => R.settings.modes.includes(m)).length, mode: R.mode || null, roundIntro: !!R.roundIntro,
    turnTeam: R.turnTeam ?? 0, explainer: R.explainer || 0, surprise: R.surprise || null,
    hatLeft: R.hat ? R.hat.length + (R.cur ? 1 : 0) : 0, poolSize: R.pool ? R.pool.length : 0,
    turnWords: ['turn', 'last', 'review', 'roundEnd'].includes(R.phase) ? (R.turnWords || []).map((x) => ({ id: x.id, w: x.w, gold: x.gold, team: x.team, last: !!x.last })) : [],
    disputed: R.phase === 'review' ? [...(R.disputed || [])] : [],
    curGold: R.cur ? R.cur.gold : false, skips: R.skipsTurn || 0, lastRound: R.phase === 'roundEnd' ? R.lastRound : null,
    winner: R.winner || null,
  };
  return s;
}
function tvState(R) {
  const s = baseState(R); s.info = H.netInfo();
  if (R.phase === 'turn' && R.mode === 'draw') s.strokes = R.strokes;
  return s;
}
function phoneState(R, p) {
  const s = baseState(R);
  s.me = { id: p.id, name: p.name, color: p.color, team: p.team, isAdmin: active(R)[0] === p, inGame: !!p.inGame, myWords: p.myWords || [] };
  if (p.id === R.explainer && R.cur && ['turn', 'last'].includes(R.phase)) s.me.word = R.cur.w;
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
  const p = { id: nextId++, token: token(), name, color: PLAYER_COLORS.find((c) => !used.has(c)) || pick(PLAYER_COLORS), streams: new Set() };
  R.players.push(p);
  p.team = smallestTeam(R);
  return p;
}
function removePlayer(R, p) {
  for (const r of p.streams) { sendTo(r, { kicked: true }); try { r.end(); } catch { /* */ } }
  p.streams.clear();
  if (R.phase === 'lobby' || R.phase === 'end' || !p.inGame) { R.players = R.players.filter((x) => x !== p); return; }
  p.gone = true;
  if (R.phase === 'words' && inGame(R).every((x) => (x.myWords || []).length >= R.settings.each)) return endPhase(R);
  if (p.id === R.explainer && ['ready', 'turn', 'last'].includes(R.phase)) {
    if (R.cur) R.hat.push(R.cur.id);
    R.cur = null;
    clearTimeout(R.timer); R.onEnd = null;
    R.teamIdx[R.turnTeam]++;
    readyTurn(R);
  }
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
  if (R.paused && !['kick', 'lobby', 'leave', 'stroke'].includes(body.type)) throw new Error('Игра на паузе — подождите');
  switch (body.type) {
    case 'settings': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Нельзя');
      const v = body.value || {}, st = R.settings;
      if ([2, 3, 4].includes(Number(v.teams))) { st.teams = Number(v.teams); balance(R); }
      if ([0, 3, 5].includes(Number(v.each))) st.each = Number(v.each);
      if (v.deck && D.DECKS[v.deck]) st.deck = v.deck;
      if ([45, 60, 90].includes(Number(v.turn))) st.turn = Number(v.turn);
      if (v.mode && MODE_ORDER.includes(v.mode)) { st.modes = st.modes.includes(v.mode) ? st.modes.filter((m) => m !== v.mode) : st.modes.concat(v.mode); if (!st.modes.length) st.modes = ['words']; }
      for (const k of ['surprises', 'gold', 'skipCost']) if (v[k] !== undefined) st[k] = !!v[k];
      break;
    }
    case 'shuffle': if (!isTv || R.phase !== 'lobby') throw new Error('Нельзя'); reshuffle(R); break;
    case 'team': {
      if (R.phase !== 'lobby') throw new Error('Команду меняют в лобби');
      p.team = (p.team + 1) % R.settings.teams; break;
    }
    case 'start':
      if (!admin && !(p && R.phase === 'lobby')) throw new Error('Нет прав');
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Игра уже идёт');
      R.players = R.players.filter((x) => !x.gone);
      startGame(R); break;
    case 'lobby':
      if (!admin) throw new Error('Нет прав');
      clearTimeout(R.timer); R.onEnd = null; R.paused = null; R.phase = 'lobby'; R.winner = null; R.pool = null; R.hat = null; R.cur = null; R.roundNo = 0;
      R.players = R.players.filter((x) => !x.gone);
      for (const x of R.players) x.inGame = false;
      balance(R);
      break;
    case 'skip': if (!isTv) throw new Error('Нет прав'); if (R.onEnd) endPhase(R); break;
    case 'more': if (!isTv || !['words', 'turn', 'ready'].includes(R.phase)) throw new Error('Нельзя'); R.endsAt += 30000; arm(R); break;
    case 'words': submitWords(R, p, body.words); break;
    case 'go': if (R.phase !== 'ready' || (p && p.id !== R.explainer && !isTv)) throw new Error('Начать ход может объясняющий'); endPhase(R); break;
    case 'got': guessed(R, p); break;
    case 'pass': skip(R, p); break;
    case 'last': {
      if (R.phase !== 'last') throw new Error('Сейчас нельзя');
      if (!isTv && p.id !== R.explainer) throw new Error('Отмечает объясняющий');
      const t = Number(body.team);
      clearTimeout(R.timer); R.onEnd = null;
      lastWord(R, Number.isInteger(t) ? t : -1);
      break;
    }
    case 'dispute': dispute(R, p, body.id); break;
    case 'stroke': stroke(R, p, body); return; // рассылка — через broadcastSoon
    case 'kick': { if (!isTv) throw new Error('Нет прав'); const k = byId(R, body.id); if (k) removePlayer(R, k); break; }
    case 'leave':
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Выйти можно только до начала');
      removePlayer(R, p); break;
    case 'debug':
      if (process.env.SUB_DEBUG !== '1') throw new Error('Нельзя');
      if (body.what === 'fast') { Object.assign(T, { words: 20, ready: 3, last: 4, review: 3, roundEnd: 2 }); if (body.turn) R.settings.turn = Number(body.turn); }
      break;
    default: throw new Error('Неизвестное действие');
  }
  broadcast(R);
}

// ——— HTTP ———
const SSE_HEAD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' };
async function handle(req, res, u) {
  const p = u.pathname;
  if (req.method === 'GET' && p === '/croc/events') {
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
  if (req.method === 'GET' && p === '/croc/api/players') {
    const R = getRoom(u.searchParams.get('room'));
    if (!R) { H.json(res, 404, { error: 'Комната не найдена' }); return true; }
    H.json(res, 200, { phase: R.phase, players: active(R).map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    return true;
  }
  if (req.method === 'POST' && p === '/croc/api/rejoin') {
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
  if (req.method === 'POST' && p === '/croc/api/join') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    if (R.phase !== 'lobby' && R.phase !== 'end') { const same = active(R).find((x) => x.name.toLowerCase() === String(body.name || '').trim().toLowerCase()); if (!same) throw new Error('Игра уже идёт — дождитесь следующей партии'); }
    const pl = join(R, body.name);
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/croc/api/act') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Игра не найдена — возможно, сервер перезапускался. Обновите страницу.');
    act(R, body);
    H.json(res, 200, { ok: true });
    return true;
  }
  return false;
}

module.exports = { init, handle, hasRoom };
