'use strict';
// «Знаток» — викторина с табло тем и стоимостей. Экран: /quiz/tv   Телефоны: /quiz?r=КОД

const crypto = require('crypto');
const DATA = require('./quiz-data');

const rnd = (n) => crypto.randomInt(n);
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_PLAYERS = 16;
const COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#b388ff', '#ff924c', '#00f5d4', '#f15bb5', '#4cc9f0', '#c5ca30', '#e0e0e0', '#ff8fab', '#52b788', '#fee440', '#9d8189', '#ffd6a5'];
const THEMES_PER_ROUND = 6;
const BUZZ_TIME = 7000;      // окно для нажатия после открытия кнопок
const REBUZZ_TIME = 5000;    // повторное открытие после неверного ответа
const ANSWER_TIME_HOST = 12000;
const ANSWER_TIME_AUTO = 10000;
const REVEAL_TIME = 4000;
const FALSE_START_LOCK = 1000;
const BUZZ_WINDOW = 250;     // собираем нажатия, затем выбираем самую быструю реакцию
const AUCTION_TIME = 15000;
const CAT_TIME = 15000;
const FINAL_REMOVE_TIME = 20000;
const FINAL_BET_TIME = 30000;
const FINAL_ANSWER_TIME = 45000;
const ROUND_SPLASH = 5000;

let H = null;
let otherTaken = () => false;
const rooms = new Map();
let nextId = 1;

function init(helpers) { H = helpers; otherTaken = helpers.codeTaken || otherTaken; }
const norm = (c) => String(c || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
function hasRoom(c) { return rooms.has(norm(c)); }
function makeCode() { for (;;) { let c = ''; for (let i = 0; i < 4; i++) c += ABC[rnd(ABC.length)]; if (!rooms.has(c) && !otherTaken(c)) return c; } }
function createRoom(code) {
  code = norm(code);
  if (code.length !== 4 || rooms.has(code) || otherTaken(code)) code = makeCode();
  const R = {
    code, tv: new Set(), lastActive: Date.now(), phase: 'lobby', players: [],
    settings: { mode: 'party', judge: 'host', rounds: 2, final: true, voice: true, builtin: true, hostId: null, trio: [] },
    custom: { themes: [], finals: [] },
    board: null, round: 0, chooserId: null, cur: null, final: null, usedThemes: new Set(), usedFinals: new Set(), played: new Set(),
    endsAt: 0, timer: null, log: [], winners: [],
    paused: null, history: [],
  };
  rooms.set(code, R);
  return R;
}
function getRoom(code) { const R = rooms.get(norm(code)); if (R) R.lastActive = Date.now(); return R || null; }
setInterval(() => {
  const now = Date.now();
  for (const [code, R] of rooms) {
    const online = R.tv.size + R.players.reduce((n, p) => n + p.streams.size, 0);
    if (!online && now - R.lastActive > 3 * 3600e3) { clearTimeout(R.timer); rooms.delete(code); }
  }
}, 10 * 60e3);

// ——— роли ———
const contestants = (R) => R.players.filter((p) => p.role === 'player');
const byId = (R, id) => R.players.find((p) => p.id === Number(id));

function applyRoles(R) {
  const s = R.settings;
  for (const p of R.players) {
    if (s.judge === 'host' && p.id === s.hostId) p.role = 'host';
    else if (s.mode === 'classic') p.role = s.trio.includes(p.id) ? 'player' : 'spectator';
    else p.role = 'player';
  }
}

// ——— табло ———
function themePool(R) {
  const auto = R.settings.judge === 'auto';
  const fix = (t) => ({ name: t.name, custom: !!t.custom, qs: t.qs.filter((q) => !auto || (q.w && q.w.length)) });
  const custom = R.custom.themes.map((t) => fix({ ...t, custom: true })).filter((t) => t.qs.length);
  const builtin = R.settings.builtin ? DATA.THEMES.map((t) => fix({ name: t.name, qs: t.qs.map(([q, a, w], i) => ({ q, a, w, p: i + 1 })) })) : [];
  return { custom, builtin };
}
function buildBoard(R, round) {
  const { custom, builtin } = themePool(R);
  // сначала темы, которых ещё не было ни в этой, ни в прошлых играх
  const fresh = (arr) => arr.filter((t) => !R.usedThemes.has(t.name) && !R.played.has(t.name));
  let chosen = shuffle(fresh(custom)).slice(0, THEMES_PER_ROUND);
  if (chosen.length < THEMES_PER_ROUND) chosen = chosen.concat(shuffle(fresh(builtin)).slice(0, THEMES_PER_ROUND - chosen.length));
  if (chosen.length < THEMES_PER_ROUND) { // новые закончились — начинаем круг заново, кроме тем этой игры
    R.played = new Set(R.usedThemes);
    log(R, 'Все темы уже были сыграны — начинаем новый круг');
    const rest = shuffle(custom.concat(builtin).filter((t) => !R.usedThemes.has(t.name) && !chosen.includes(t)));
    chosen = chosen.concat(rest.slice(0, THEMES_PER_ROUND - chosen.length));
  }
  if (!chosen.length) { R.usedThemes.clear(); chosen = shuffle(custom.concat(builtin)).slice(0, THEMES_PER_ROUND); }
  chosen.forEach((t) => { R.usedThemes.add(t.name); R.played.add(t.name); });
  const themes = chosen.map((t) => {
    const qs = t.qs.slice().sort((a, b) => (a.p || 0) - (b.p || 0)).slice(0, 5);
    return { name: t.name, cells: qs.map((q, i) => ({ price: (i + 1) * 100 * round, q: q.q, a: q.a, w: q.w || [], used: false, special: null })) };
  });
  // кот в мешке и аукцион — по одному на раунд, если игроков хватает
  const cells = [];
  themes.forEach((t, ti) => t.cells.forEach((c, ci) => { if (ci >= 1) cells.push([ti, ci]); }));
  shuffle(cells);
  if (contestants(R).length >= 2 && cells.length >= 2) {
    themes[cells[0][0]].cells[cells[0][1]].special = 'cat';
    themes[cells[1][0]].cells[cells[1][1]].special = 'auction';
  }
  return { round, themes };
}
const cellsLeft = (R) => R.board.themes.reduce((n, t) => n + t.cells.filter((c) => !c.used).length, 0);

// ——— состояние для клиентов ———
function curView(R, full) {
  const c = R.cur;
  if (!c) return null;
  const showAnswer = full || R.phase === 'reveal';
  return {
    theme: c.theme, price: c.price, q: R.phase === 'cat' || R.phase === 'auction' ? null : c.q, special: c.special,
    answer: showAnswer ? c.a : undefined, result: c.result || null,
    buzzer: c.buzzer, tried: [...c.tried], solo: c.solo, openAt: c.openAt, bids: R.phase === 'auction' ? Object.keys(c.bids).map(Number) : undefined,
    bidResult: c.bidResult || null, lastWrong: c.lastWrong || null,
  };
}
function finalView(R, p, full) {
  const f = R.final;
  if (!f) return null;
  const v = {
    themes: f.themes.map((t) => ({ name: t.name, removed: t.removed })), participants: f.participants, turn: f.order[f.turn % f.order.length] || null,
    theme: f.chosen ? f.chosen.name : null, q: ['final_answer', 'final_reveal', 'end'].includes(R.phase) && f.chosen ? f.chosen.q : null,
    betsIn: Object.keys(f.bets).map(Number), answersIn: Object.keys(f.answers).map(Number),
    revealIdx: f.revealIdx, revealed: f.revealed,
  };
  if (full || R.phase === 'final_reveal' || R.phase === 'end') v.answer = f.chosen ? f.chosen.a : null;
  if (R.phase === 'final_reveal' || R.phase === 'end') v.results = f.results;
  if (p) { v.myBet = f.bets[p.id] ?? null; v.myAnswer = f.answers[p.id] ?? null; }
  return v;
}
function baseState(R) {
  return {
    game: 'quiz', room: R.code, phase: R.phase, now: Date.now(), endsAt: R.endsAt, settings: R.settings, round: R.round,
    players: R.players.map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, role: p.role, online: p.streams.size > 0 })),
    board: R.board ? { round: R.board.round, themes: R.board.themes.map((t) => ({ name: t.name, cells: t.cells.map((c) => ({ price: c.price, used: c.used })) })) } : null,
    chooserId: R.chooserId, cur: curView(R, false), customCount: { themes: R.custom.themes.length, finals: R.custom.finals.length },
    builtinCount: DATA.THEMES.length, winners: R.winners, log: R.log.slice(-6),
    paused: R.paused ? { left: R.paused.left } : null,
    stock: (() => { const { custom, builtin } = themePool(R); const all = custom.concat(builtin); return { total: all.length, fresh: all.filter((t) => !R.played.has(t.name)).length, finals: DATA.FINALS.length + R.custom.finals.length, freshFinals: DATA.FINALS.filter((f) => !R.usedFinals.has(f.name)).length + R.custom.finals.filter((f) => !R.usedFinals.has(f.name)).length }; })(),
    undo: R.history.length ? R.history[R.history.length - 1].label : null,
  };
}
function tvState(R) { const s = baseState(R); s.final = finalView(R, null, false); s.info = H.netInfo(); s.played = { themes: [...R.played], finals: [...R.usedFinals] }; return s; }
function phoneState(R, p) {
  const s = baseState(R);
  const isHost = p.role === 'host';
  if (isHost) s.cur = curView(R, true);
  s.final = finalView(R, p, isHost);
  s.me = { id: p.id, name: p.name, color: p.color, score: p.score, role: p.role, isAdmin: R.players[0] === p, lockUntil: p.lockUntil || 0 };
  // варианты ответа — только тому, кто сейчас отвечает (или всем участникам финала)
  const c = R.cur;
  if (c && R.settings.judge === 'auto' && R.phase === 'answer' && c.buzzer === p.id) s.options = c.opts;
  if (R.final && R.settings.judge === 'auto' && R.phase === 'final_answer' && R.final.participants.includes(p.id)) s.options = R.final.opts;
  if (R.phase === 'auction' && c) s.auction = { min: c.price, max: Math.max(c.price, p.score), myBid: c.bids[p.id] ?? null };
  return s;
}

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
const log = (R, text) => { R.log.push({ t: Date.now(), text }); if (R.log.length > 100) R.log.shift(); };

// таймеры: одна «следующая операция» на комнату
function later(R, ms, fn) {
  clearTimeout(R.timer);
  R.endsAt = Date.now() + ms;
  R.timerFn = fn;
  R.timer = setTimeout(() => { R.timer = null; try { fn(); broadcast(R); } catch (e) { console.error(e); } }, ms);
}
function stopTimer(R) { clearTimeout(R.timer); R.timer = null; R.timerFn = null; R.endsAt = 0; }

// ——— пауза ———
function pauseGame(R) {
  if (R.paused) return;
  const left = R.timer ? Math.max(0, R.endsAt - Date.now()) : null;
  R.paused = { left, fn: R.timer ? R.timerFn : null };
  clearTimeout(R.timer); R.timer = null;
  log(R, '⏸ Пауза');
}
function resumeGame(R) {
  const pz = R.paused;
  if (!pz) return;
  R.paused = null;
  if (pz.fn) later(R, Math.max(2000, pz.left), pz.fn);
  else rearm(R);
  log(R, '▶ Игра продолжается');
}
// после отката таймер текущего этапа запускается заново
function rearm(R) {
  const c = R.cur, f = R.final;
  switch (R.phase) {
    case 'round': return later(R, ROUND_SPLASH, () => { R.phase = 'board'; R.endsAt = 0; });
    case 'cat': return later(R, CAT_TIME, () => catGive(R, pick(contestants(R).filter((p) => p.id !== R.chooserId)).id));
    case 'auction': return later(R, AUCTION_TIME, () => finishAuction(R));
    case 'read': return toRead(R);
    case 'buzz': return openBuzz(R, c && c.tried.size ? REBUZZ_TIME : BUZZ_TIME);
    case 'answer': return later(R, R.settings.judge === 'auto' ? ANSWER_TIME_AUTO : ANSWER_TIME_HOST, () => judge(R, false, true));
    case 'reveal': return later(R, REVEAL_TIME, () => afterQuestion(R));
    case 'final_remove': return later(R, FINAL_REMOVE_TIME, () => removeTheme(R, null));
    case 'final_bet': return later(R, FINAL_BET_TIME, () => startFinalQuestion(R));
    case 'final_answer': return later(R, readTime(f.chosen.q) + FINAL_ANSWER_TIME, () => startFinalReveal(R));
    case 'final_reveal': { const e = f.results[f.revealIdx]; if (e && e.ok !== null) later(R, 3500, () => { f.revealIdx++; nextReveal(R); }); else R.endsAt = 0; return; }
    default: R.endsAt = 0;
  }
}

// ——— откат: снимок перед каждым важным шагом ———
function snap(R, label) {
  const c = R.cur;
  R.history.push({ label, data: JSON.stringify({
    phase: R.phase, round: R.round, chooserId: R.chooserId, board: R.board, final: R.final, winners: R.winners,
    cur: c ? { ...c, tried: [...c.tried], window: [] } : null,
    scores: R.players.map((p) => [p.id, p.score]), usedThemes: [...R.usedThemes], usedFinals: [...R.usedFinals],
  }) });
  if (R.history.length > 60) R.history.shift();
}
function undo(R) {
  const h = R.history.pop();
  if (!h) throw new Error('Отменять нечего');
  stopTimer(R);
  const d = JSON.parse(h.data);
  R.phase = d.phase; R.round = d.round; R.chooserId = d.chooserId; R.board = d.board; R.final = d.final; R.winners = d.winners;
  R.cur = d.cur ? { ...d.cur, tried: new Set(d.cur.tried) } : null;
  for (const [id, sc] of d.scores) { const p = byId(R, id); if (p) p.score = sc; }
  R.usedThemes = new Set(d.usedThemes); R.usedFinals = new Set(d.usedFinals);
  R.paused = { left: null, fn: null }; // после отката — пауза, ведущий решает, когда продолжить
  log(R, `↶ Отменено: ${h.label}`);
}

// ——— ход игры ———
function startGame(R) {
  const s = R.settings;
  if (s.judge === 'host' && !byId(R, s.hostId)) throw new Error('Выберите ведущего или включите автоматическую проверку');
  if (s.mode === 'classic') {
    s.trio = s.trio.filter((id) => byId(R, id) && id !== s.hostId);
    if (s.trio.length !== 3) throw new Error('В классике играют трое — выберите тройку игроков');
  }
  applyRoles(R);
  if (contestants(R).length < 1) throw new Error('Нет игроков');
  const { custom, builtin } = themePool(R);
  if (!custom.length && !builtin.length) throw new Error(s.judge === 'auto' ? 'Нет тем с вариантами ответа для автопроверки' : 'Нет тем для игры');
  for (const p of R.players) { p.score = 0; p.lockUntil = 0; }
  R.usedThemes.clear(); R.log = []; R.winners = []; R.final = null; R.history = []; R.paused = null;
  startRound(R, 1);
}

function startRound(R, n) {
  R.round = n;
  R.board = buildBoard(R, n);
  R.cur = null;
  const cs = contestants(R);
  if (n === 1 || !byId(R, R.chooserId) || byId(R, R.chooserId).role !== 'player') R.chooserId = pick(cs).id;
  else { const minS = Math.min(...cs.map((p) => p.score)); R.chooserId = pick(cs.filter((p) => p.score === minS)).id; }
  R.phase = 'round';
  log(R, `Раунд ${n}`);
  later(R, ROUND_SPLASH, () => { R.phase = 'board'; R.endsAt = 0; });
}

function readTime(q) { return Math.max(3500, Math.min(11000, 1500 + q.length * 65)); }

function pickCell(R, ti, ci) {
  const t = R.board.themes[ti];
  const c = t && t.cells[ci];
  if (!c || c.used) throw new Error('Этот вопрос уже сыгран');
  snap(R, `выбор вопроса «${t.name}, ${c.price}»`);
  c.used = true;
  const opts = c.w.length ? shuffle([c.a, ...c.w.slice(0, 3)]) : [];
  R.cur = { theme: t.name, price: c.price, q: c.q, a: c.a, opts, correctIdx: opts.indexOf(c.a), special: c.special, tried: new Set(), buzzer: null, solo: null, window: [], bids: {}, openAt: 0 };
  if (c.special === 'cat') { R.phase = 'cat'; later(R, CAT_TIME, () => catGive(R, pick(contestants(R).filter((p) => p.id !== R.chooserId)).id)); return; }
  if (c.special === 'auction') { R.phase = 'auction'; later(R, AUCTION_TIME, () => finishAuction(R)); return; }
  toRead(R);
}

function toRead(R) {
  R.phase = 'read';
  later(R, readTime(R.cur.q), () => (R.cur.solo ? toAnswer(R, R.cur.solo) : openBuzz(R, BUZZ_TIME)));
}

function openBuzz(R, ms) {
  const c = R.cur;
  const eligible = contestants(R).filter((p) => !c.tried.has(p.id));
  if (!eligible.length) return toReveal(R, null);
  R.phase = 'buzz';
  c.openAt = Date.now(); c.window = []; c.buzzer = null;
  later(R, ms, () => { snap(R, 'никто не нажал — показ ответа'); toReveal(R, null); });
}

function resolveBuzz(R) {
  const c = R.cur;
  if (R.phase !== 'buzz' || !c.window.length) return;
  c.window.sort((a, b) => a.rt - b.rt || a.at - b.at);
  toAnswer(R, c.window[0].id);
  broadcast(R);
}

function toAnswer(R, id) {
  const c = R.cur;
  const who = byId(R, id);
  if (!c.solo) snap(R, `нажатие кнопки (${who ? who.name : '?'})`);
  c.buzzer = id;
  R.phase = 'answer';
  later(R, R.settings.judge === 'auto' ? ANSWER_TIME_AUTO : ANSWER_TIME_HOST, () => judge(R, false, true));
}

function judge(R, ok, timeout) {
  const c = R.cur;
  if (R.phase !== 'answer' || !c) return;
  const p = byId(R, c.buzzer);
  const stake = c.stake || c.price;
  snap(R, `${p ? p.name : '?'}: ${ok ? 'верно' : timeout ? 'время вышло' : 'неверно'} (${ok ? '+' : '−'}${stake})`);
  if (p) p.score += ok ? stake : -stake;
  if (ok) {
    c.result = { ok: true, id: p ? p.id : null, delta: stake };
    if (p) R.chooserId = p.id;
    log(R, `${p ? p.name : '?'}: верно, +${stake}`);
    return toReveal(R, p ? p.id : null);
  }
  log(R, `${p ? p.name : '?'}: ${timeout ? 'не успел(а)' : 'неверно'}, −${stake}`);
  c.lastWrong = { id: p ? p.id : null, delta: stake, timeout: !!timeout };
  if (p) c.tried.add(p.id);
  if (c.solo) { c.result = { ok: false, id: p ? p.id : null }; return toReveal(R, null); }
  openBuzz(R, REBUZZ_TIME);
}

function toReveal(R, winnerId) {
  const c = R.cur;
  if (!c.result) c.result = { ok: false, id: winnerId };
  R.phase = 'reveal';
  later(R, REVEAL_TIME, () => afterQuestion(R));
}

function afterQuestion(R) {
  R.cur = null;
  if (cellsLeft(R) > 0) { R.phase = 'board'; R.endsAt = 0; return; }
  if (R.round < R.settings.rounds) return startRound(R, R.round + 1);
  if (R.settings.final) return startFinal(R);
  endGame(R);
}

function catGive(R, targetId) {
  const t = byId(R, targetId);
  if (R.phase !== 'cat' || !t || t.role !== 'player' || t.id === R.chooserId) throw new Error('Выберите другого игрока');
  snap(R, `кот в мешке → ${t.name}`);
  R.cur.solo = t.id;
  log(R, `Кот в мешке достаётся ${t.name}`);
  toRead(R);
}

function finishAuction(R) {
  const c = R.cur;
  if (R.phase !== 'auction') return;
  let best = null;
  for (const [id, v] of Object.entries(c.bids)) {
    if (v.amount <= 0) continue;
    if (!best || v.amount > best.amount || (v.amount === best.amount && v.at < best.at)) best = { id: Number(id), amount: v.amount, at: v.at };
  }
  if (!best) best = { id: R.chooserId, amount: c.price };
  snap(R, 'итог аукциона');
  c.solo = best.id; c.stake = best.amount;
  const p = byId(R, best.id);
  c.bidResult = { id: best.id, amount: best.amount };
  log(R, `Аукцион: ${p ? p.name : '?'} играет за ${best.amount}`);
  toRead(R);
}

// ——— финал ———
function startFinal(R) {
  const parts = contestants(R).filter((p) => p.score > 0).sort((a, b) => a.score - b.score);
  if (!parts.length) { log(R, 'В финал никто не вышел'); return endGame(R); }
  const auto = R.settings.judge === 'auto';
  let pool = R.custom.finals.filter((f) => (!auto || (f.w && f.w.length)) && !R.usedFinals.has(f.name));
  if (!pool.length) pool = R.custom.finals.filter((f) => !auto || (f.w && f.w.length));
  let bi = DATA.FINALS.filter((f) => !R.usedFinals.has(f.name));
  if (bi.length < 3) { for (const f of DATA.FINALS) R.usedFinals.delete(f.name); bi = DATA.FINALS.slice(); }
  const builtinFinals = shuffle(bi.length >= 3 ? bi : DATA.FINALS.slice());
  pool = R.settings.builtin || !pool.length ? shuffle(pool).concat(builtinFinals) : shuffle(pool);
  const themes = pool.slice(0, 5).map((f) => ({ ...f, removed: false }));
  R.final = { participants: parts.map((p) => p.id), order: parts.map((p) => p.id), turn: 0, themes, bets: {}, answers: {}, results: [], revealIdx: -1, revealed: [], chosen: null };
  R.cur = null; R.board = null;
  R.phase = themes.length > 1 ? 'final_remove' : 'final_bet';
  if (themes.length <= 1) { R.final.chosen = themes[0]; return startBets(R); }
  log(R, 'Финал!');
  later(R, FINAL_REMOVE_TIME, () => removeTheme(R, null));
}

function removeTheme(R, idx) {
  const f = R.final;
  if (R.phase !== 'final_remove') return;
  const left = f.themes.map((t, i) => (t.removed ? -1 : i)).filter((i) => i >= 0);
  if (idx === null || !left.includes(idx)) idx = pick(left);
  snap(R, `финал: убрана тема «${f.themes[idx].name}»`);
  f.themes[idx].removed = true;
  f.turn++;
  const still = f.themes.filter((t) => !t.removed);
  if (still.length === 1) { f.chosen = still[0]; R.usedFinals.add(f.chosen.name); return startBets(R); }
  later(R, FINAL_REMOVE_TIME, () => removeTheme(R, null));
}

function startBets(R) {
  R.phase = 'final_bet';
  later(R, FINAL_BET_TIME, () => startFinalQuestion(R));
}

function startFinalQuestion(R) {
  const f = R.final;
  snap(R, 'финал: ставки приняты');
  for (const id of f.participants) if (f.bets[id] === undefined) f.bets[id] = 1; // не успел — минимальная ставка
  f.opts = f.chosen.w && f.chosen.w.length ? shuffle([f.chosen.a, ...f.chosen.w.slice(0, 3)]) : [];
  R.phase = 'final_answer';
  later(R, readTime(f.chosen.q) + FINAL_ANSWER_TIME, () => startFinalReveal(R));
}

function startFinalReveal(R) {
  const f = R.final;
  snap(R, 'финал: ответы приняты');
  R.phase = 'final_reveal';
  f.revealIdx = 0;
  f.results = [];
  nextReveal(R);
}

const normAns = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]/g, '');

function nextReveal(R) {
  const f = R.final;
  if (f.revealIdx >= f.participants.length) { stopTimer(R); return endGame(R); }
  const id = f.participants[f.revealIdx];
  const ans = f.answers[id];
  const entry = { id, answer: ans === undefined ? null : ans, bet: f.bets[id], ok: null };
  f.results.push(entry);
  if (R.settings.judge === 'auto') {
    entry.ok = ans !== undefined && normAns(ans) === normAns(f.chosen.a);
    applyFinal(R, entry);
    later(R, 4500, () => { f.revealIdx++; nextReveal(R); });
  } else {
    // авто-подсказка для ведущего: совпадение текста засчитывает сразу
    if (ans !== undefined && normAns(ans) === normAns(f.chosen.a)) { entry.ok = true; applyFinal(R, entry); later(R, 4500, () => { f.revealIdx++; nextReveal(R); }); }
    else if (ans === undefined || ans === null || ans === '') { entry.ok = false; applyFinal(R, entry); later(R, 3500, () => { f.revealIdx++; nextReveal(R); }); }
    else stopTimer(R); // ждём решения ведущего
  }
}

function applyFinal(R, entry) {
  const p = byId(R, entry.id);
  if (p) p.score += entry.ok ? entry.bet : -entry.bet;
}

function endGame(R) {
  stopTimer(R);
  R.phase = 'end';
  R.cur = null;
  const cs = contestants(R);
  const max = cs.length ? Math.max(...cs.map((p) => p.score)) : 0;
  R.winners = cs.filter((p) => p.score === max).map((p) => p.id);
}

// ——— свои темы ———
function cleanTopics(body) {
  const clip = (s, n) => String(s || '').trim().slice(0, n);
  const themes = (Array.isArray(body.themes) ? body.themes : []).slice(0, 80).map((t) => ({
    name: clip(t.name, 40) || 'Без названия',
    qs: (Array.isArray(t.qs) ? t.qs : []).slice(0, 10).map((q, i) => ({ q: clip(q.q, 300), a: clip(q.a, 120), w: (Array.isArray(q.w) ? q.w : []).map((x) => clip(x, 120)).filter(Boolean).slice(0, 3), p: Number(q.p) || i + 1 })).filter((q) => q.q && q.a),
  })).filter((t) => t.qs.length);
  const finals = (Array.isArray(body.finals) ? body.finals : []).slice(0, 40).map((f) => ({
    name: clip(f.name, 40) || 'Финал', q: clip(f.q, 300), a: clip(f.a, 120), w: (Array.isArray(f.w) ? f.w : []).map((x) => clip(x, 120)).filter(Boolean).slice(0, 3),
  })).filter((f) => f.q && f.a);
  return { themes, finals };
}

// ——— действия ———
function join(R, name) {
  name = String(name || '').trim().slice(0, 14);
  if (!name) throw new Error('Введите имя');
  const same = R.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (same) { if (same.streams.size > 0) throw new Error('Это имя уже занято'); return same; }
  if (R.players.length >= MAX_PLAYERS) throw new Error('Мест нет');
  const used = new Set(R.players.map((p) => p.color));
  const inGame = R.phase !== 'lobby' && R.phase !== 'end';
  const p = { id: nextId++, token: token(), name, color: COLORS.find((c) => !used.has(c)) || pick(COLORS), score: 0, streams: new Set(), lockUntil: 0, lastReact: 0,
    role: inGame ? (R.settings.mode === 'party' ? 'player' : 'spectator') : 'player' };
  R.players.push(p);
  return p;
}

function removePlayer(R, p) {
  for (const r of p.streams) { sendTo(r, { kicked: true }); try { r.end(); } catch { /* */ } }
  R.players = R.players.filter((x) => x !== p);
  R.settings.trio = R.settings.trio.filter((id) => id !== p.id);
  if (R.settings.hostId === p.id) R.settings.hostId = null;
  if (R.phase === 'lobby' || R.phase === 'end') return;
  const cs = contestants(R);
  if (!cs.length) return endGame(R);
  if (R.chooserId === p.id) R.chooserId = pick(cs).id;
  const c = R.cur;
  if (c) {
    if (c.buzzer === p.id && R.phase === 'answer') { c.tried.add(p.id); c.solo ? toReveal(R, null) : openBuzz(R, REBUZZ_TIME); }
    if (c.solo === p.id && R.phase === 'read') { c.solo = null; }
  }
  if (p.role === 'host' && R.settings.judge === 'host') { R.settings.judge = 'auto'; log(R, 'Ведущий ушёл — ответы проверяются автоматически'); }
  if (R.final) {
    R.final.participants = R.final.participants.filter((id) => id !== p.id);
    R.final.order = R.final.order.filter((id) => id !== p.id);
    if (!R.final.participants.length) endGame(R);
  }
}

function act(R, body) {
  const isTv = body.tv === true;
  const p = body.token ? R.players.find((x) => x.token === body.token) : null;
  if (!isTv && !p) throw new Error('Вы не в игре — переподключитесь');
  const isHost = p && p.role === 'host';
  const admin = isTv || isHost || (p && R.players[0] === p);
  const now = Date.now();
  const s = R.settings;

  const GAME_ACTIONS = ['pick', 'buzz', 'answer', 'catGive', 'bid', 'remove', 'bet', 'finalAnswer', 'judge', 'advance'];
  if (R.paused && GAME_ACTIONS.includes(body.type)) {
    if (body.type === 'buzz') return;
    throw new Error('Игра на паузе — сначала нажмите «Продолжить»');
  }
  const canControl = isTv || isHost || (s.judge !== 'host' && p && R.players[0] === p);

  switch (body.type) {
    case 'pause':
      if (!canControl) throw new Error('Пауза — у ведущего');
      if (R.phase === 'lobby' || R.phase === 'end') throw new Error('Сейчас нечего ставить на паузу');
      if (R.paused) resumeGame(R); else pauseGame(R);
      break;
    case 'undo':
      if (!canControl) throw new Error('Отменять может ведущий');
      if (R.phase === 'lobby') throw new Error('Отменять нечего');
      undo(R);
      break;
    case 'react': {
      if (!p || now - (p.lastReact || 0) < 700) return;
      if (!['🤨', '😱', '👏', '😂', '🔥', '🤯', '💩', '❤️'].includes(body.e)) return;
      p.lastReact = now;
      for (const r of R.tv) sendTo(r, { react: { id: p.id, name: p.name, color: p.color, e: body.e } });
      return;
    }
    case 'settings': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Нельзя');
      const v = body.value || {};
      if (v.mode) s.mode = v.mode === 'classic' ? 'classic' : 'party';
      if (v.judge) s.judge = v.judge === 'auto' ? 'auto' : 'host';
      if (v.rounds) s.rounds = Math.max(1, Math.min(3, Number(v.rounds) || 2));
      if (v.final !== undefined) s.final = !!v.final;
      if (v.voice !== undefined) s.voice = !!v.voice;
      if (v.builtin !== undefined) s.builtin = !!v.builtin;
      if (v.hostId !== undefined) { s.hostId = v.hostId ? Number(v.hostId) : null; s.trio = s.trio.filter((id) => id !== s.hostId); }
      if (v.toggleTrio !== undefined) {
        const id = Number(v.toggleTrio);
        if (id === s.hostId) throw new Error('Ведущий не может играть');
        if (s.trio.includes(id)) s.trio = s.trio.filter((x) => x !== id);
        else { if (s.trio.length >= 3) throw new Error('Уже выбраны трое — сначала уберите кого-то'); s.trio.push(id); }
      }
      if (v.randomTrio) s.trio = shuffle(R.players.filter((x) => x.id !== s.hostId)).slice(0, 3).map((x) => x.id);
      applyRoles(R);
      break;
    }
    case 'played': { // история сыгранных тем с ноутбука (переживает перезапуск сервера)
      if (!isTv) throw new Error('Нет прав');
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Только в лобби');
      R.played = new Set((Array.isArray(body.themes) ? body.themes : []).map(String).slice(0, 500));
      R.usedFinals = new Set((Array.isArray(body.finals) ? body.finals : []).map(String).slice(0, 200));
      break;
    }
    case 'topics': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Темы можно менять только в лобби');
      R.custom = cleanTopics(body);
      break;
    }
    case 'start':
      if (!admin) throw new Error('Нет прав');
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Игра уже идёт');
      startGame(R); break;
    case 'lobby':
      if (!admin) throw new Error('Нет прав');
      stopTimer(R); R.phase = 'lobby'; R.board = null; R.cur = null; R.final = null; R.paused = null; R.history = [];
      for (const x of R.players) x.score = 0;
      applyRoles(R);
      break;
    case 'pick': {
      if (R.phase !== 'board') throw new Error('Сейчас нельзя выбирать вопрос');
      if (!(isTv || isHost || (p && p.id === R.chooserId))) throw new Error('Сейчас выбирает другой игрок');
      pickCell(R, Number(body.t), Number(body.c));
      break;
    }
    case 'buzz': {
      if (!p || p.role !== 'player') return;
      const c = R.cur;
      if (!c) return;
      if (R.phase === 'read' && !c.solo) { // фальстарт
        if (now > (p.lockUntil || 0)) p.lockUntil = now + FALSE_START_LOCK;
        break;
      }
      if (R.phase !== 'buzz' || c.tried.has(p.id) || now < (p.lockUntil || 0)) return;
      if (c.window.some((x) => x.id === p.id)) return;
      const rt = Math.max(60, Math.min(Number(body.rt) || 99999, now - c.openAt + 50));
      c.window.push({ id: p.id, rt, at: now });
      if (c.window.length === 1) setTimeout(() => resolveBuzz(R), BUZZ_WINDOW);
      return; // рассылка — после выбора победителя
    }
    case 'judge': {
      if (!(isHost || isTv) || s.judge !== 'host') throw new Error('Нет прав');
      if (R.phase === 'answer') judge(R, !!body.ok, false);
      else if (R.phase === 'final_reveal') {
        const f = R.final; const e = f.results[f.revealIdx];
        if (!e || e.ok !== null) throw new Error('Нечего оценивать');
        snap(R, `финал: ${(byId(R, e.id) || {}).name || '?'} — ${body.ok ? 'засчитано' : 'не засчитано'}`);
        e.ok = !!body.ok; applyFinal(R, e);
        later(R, 3500, () => { f.revealIdx++; nextReveal(R); });
      } else throw new Error('Сейчас нечего оценивать');
      break;
    }
    case 'answer': {
      const c = R.cur;
      if (s.judge !== 'auto' || R.phase !== 'answer' || !c || c.buzzer !== p.id) throw new Error('Сейчас не ваш ответ');
      judge(R, Number(body.i) === c.correctIdx, false);
      break;
    }
    case 'catGive':
      if (!(p && p.id === R.chooserId) && !isHost && !isTv) throw new Error('Кота отдаёт выбравший вопрос');
      catGive(R, body.target); break;
    case 'bid': {
      const c = R.cur;
      if (R.phase !== 'auction' || !p || p.role !== 'player') throw new Error('Сейчас не аукцион');
      const max = Math.max(c.price, p.score);
      let amount = body.pass ? 0 : body.allin ? max : Math.round(Number(body.amount) || 0);
      if (!body.pass && (amount < c.price || amount > max)) throw new Error(`Ставка от ${c.price} до ${max}`);
      c.bids[p.id] = { amount, at: now };
      if (contestants(R).every((x) => c.bids[x.id] !== undefined)) finishAuction(R);
      break;
    }
    case 'remove': {
      const f = R.final;
      if (R.phase !== 'final_remove' || !f) throw new Error('Сейчас нельзя');
      const turnId = f.order[f.turn % f.order.length];
      if (!(isTv || isHost || (p && p.id === turnId))) throw new Error('Сейчас убирает тему другой игрок');
      removeTheme(R, Number(body.i));
      break;
    }
    case 'bet': {
      const f = R.final;
      if (R.phase !== 'final_bet' || !f || !p || !f.participants.includes(p.id)) throw new Error('Сейчас нельзя');
      const amount = Math.round(Number(body.amount) || 0);
      if (amount < 1 || amount > p.score) throw new Error(`Ставка от 1 до ${p.score}`);
      f.bets[p.id] = amount;
      if (f.participants.every((id) => f.bets[id] !== undefined)) startFinalQuestion(R);
      break;
    }
    case 'finalAnswer': {
      const f = R.final;
      if (R.phase !== 'final_answer' || !f || !p || !f.participants.includes(p.id)) throw new Error('Сейчас нельзя');
      if (s.judge === 'auto' && body.i !== undefined) f.answers[p.id] = f.opts[Number(body.i)] ?? '';
      else f.answers[p.id] = String(body.text || '').trim().slice(0, 120);
      if (f.participants.every((id) => f.answers[id] !== undefined)) startFinalReveal(R);
      break;
    }
    case 'advance': { // ускорить / пропустить ожидание
      if (!admin) throw new Error('Нет прав');
      if (R.phase === 'round') { stopTimer(R); R.phase = 'board'; }
      else if (R.phase === 'read') { stopTimer(R); R.cur.solo ? toAnswer(R, R.cur.solo) : openBuzz(R, BUZZ_TIME); }
      else if (R.phase === 'buzz') toReveal(R, null);
      else if (R.phase === 'reveal') afterQuestion(R);
      else if (R.phase === 'final_bet') startFinalQuestion(R);
      else if (R.phase === 'final_answer') startFinalReveal(R);
      else if (R.phase === 'final_reveal' && R.final.results[R.final.revealIdx] && R.final.results[R.final.revealIdx].ok !== null) { R.final.revealIdx++; nextReveal(R); }
      else throw new Error('Нечего пропускать');
      break;
    }
    case 'score': { // ручная поправка счёта (экран или ведущий)
      if (!(isTv || isHost)) throw new Error('Нет прав');
      const t = byId(R, body.id); if (!t) throw new Error('Нет игрока');
      snap(R, `счёт ${t.name} ${Number(body.delta) > 0 ? '+' : ''}${Math.round(Number(body.delta) || 0)}`);
      t.score += Math.round(Number(body.delta) || 0);
      break;
    }
    case 'kick': {
      if (!isTv) throw new Error('Нет прав');
      const k = byId(R, body.id); if (k) removePlayer(R, k); break;
    }
    case 'leave':
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Выйти можно только в лобби');
      removePlayer(R, p); break;
    default: throw new Error('Неизвестное действие');
  }
  broadcast(R);
}

// ——— HTTP ———
const SSE_HEAD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' };
async function handle(req, res, u) {
  const p = u.pathname;
  if (req.method === 'GET' && p === '/quiz/events') {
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
    const pl = R && R.players.find((x) => x.token === u.searchParams.get('token'));
    if (!pl) { sendTo(res, { unknown: true, noRoom: !R }); res.end(); return true; }
    pl.streams.add(res);
    req.on('close', () => { pl.streams.delete(res); R.lastActive = Date.now(); broadcast(R); });
    broadcast(R);
    return true;
  }
  if (req.method === 'GET' && p === '/quiz/api/players') { // список для экрана «Вы кто-то из них?»
    const R = getRoom(u.searchParams.get('room'));
    if (!R) { H.json(res, 404, { error: 'Комната не найдена' }); return true; }
    H.json(res, 200, { phase: R.phase, players: R.players.map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    return true;
  }
  if (req.method === 'POST' && p === '/quiz/api/rejoin') { // вернуться в игру за выбранного игрока
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    const pl = R.players.find((x) => x.id === Number(body.id));
    if (!pl) throw new Error('Такого игрока уже нет в игре');
    pl.token = token(); // старое устройство больше не сможет подключиться
    for (const r of pl.streams) { sendTo(r, { replaced: true }); try { r.end(); } catch { /* */ } }
    pl.streams.clear();
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/quiz/api/join') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    const pl = join(R, body.name);
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/quiz/api/act') {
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
