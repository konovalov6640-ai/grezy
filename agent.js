'use strict';
// «Тайный агент» (аналог Spyfall). Экран: /agent/tv   Телефоны: /agent?r=КОД
// Все знают место и свою роль, кроме одного — агента. Игроки задают друг другу вопросы:
// агент пытается не выдать себя и угадать место, остальные — вычислить агента.

const crypto = require('crypto');
const D = require('./agent-data');

const rnd = (n) => crypto.randomInt(n);
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MIN_PLAYERS = 3, MAX_PLAYERS = 12;
const T = { deal: 12, vote: 25, final: 45, last: 30, result: 25 };
const COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#b388ff', '#ff924c', '#00b4d8', '#f15bb5', '#a7c957', '#ffd6a5', '#9bf6ff', '#e0aaff'];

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
  const R = { code, tv: new Set(), lastActive: Date.now(), phase: 'lobby', players: [], settings: { rounds: 3, time: 420, places: 24 }, timer: null, usedLoc: new Set() };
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
function phase(R, name, secs, onEnd) { clearTimeout(R.timer); R.phase = name; R.endsAt = Date.now() + secs * 1000; R.onEnd = onEnd; arm(R); }
function arm(R) {
  clearTimeout(R.timer);
  if (R.paused) { R.paused.left = Math.max(0, R.endsAt - Date.now()); return; }
  const fn = R.onEnd, ph = R.phase;
  R.timer = setTimeout(() => { if (R.phase !== ph || R.onEnd !== fn) return; try { fn(); } catch (e) { console.error(e); } broadcast(R); }, Math.max(0, R.endsAt - Date.now()));
}
function endPhase(R) { const fn = R.onEnd; if (fn) { R.onEnd = null; clearTimeout(R.timer); fn(); } }

// ——— партия ———
function startGame(R) {
  const ps = R.players.filter((p) => !p.gone);
  if (ps.length < MIN_PLAYERS) throw new Error(`Нужно минимум ${MIN_PLAYERS} игрока`);
  for (const p of R.players) { p.inGame = ps.includes(p); p.score = 0; p.wasSpy = 0; }
  R.round = 0; R.winner = null; R.spyQueue = [];
  nextRound(R);
}
function nextRound(R) {
  R.round++;
  if (R.round > R.settings.rounds) return finish(R);
  const ps = inGame(R);
  const n = Math.min(R.settings.places, D.LOCATIONS.length);
  let pool = D.LOCATIONS.filter((l) => !R.usedLoc.has(l.name));
  if (!pool.length) { R.usedLoc.clear(); pool = D.LOCATIONS.slice(); }
  const loc = pick(pool);
  R.usedLoc.add(loc.name);
  // список мест на экране: загаданное + случайные другие, по алфавиту
  R.places = shuffle(D.LOCATIONS.filter((l) => l !== loc)).slice(0, n - 1).concat([loc]).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  R.loc = loc;
  // агентом по очереди бывают все: сначала те, кто реже был агентом
  if (!R.spyQueue.length) R.spyQueue = shuffle(ps.map((p) => p.id));
  let spyId = R.spyQueue.shift();
  while (!byId(R, spyId) || !byId(R, spyId).inGame || byId(R, spyId).gone) { if (!R.spyQueue.length) R.spyQueue = shuffle(ps.map((p) => p.id)); spyId = R.spyQueue.shift(); }
  R.spy = spyId;
  const roles = shuffle(loc.roles.slice());
  ps.forEach((p, i) => { p.role = p.id === spyId ? null : roles[i % roles.length]; p.accuseLeft = 1; });
  byId(R, spyId).wasSpy++;
  R.first = pick(ps).id;
  R.vote = null; R.finalVotes = {}; R.result = null; R.caught = null; R.lastVote = null; R.playLeft = R.settings.time * 1000; R.guess = null;
  phase(R, 'deal', T.deal, () => startPlay(R));
}
function startPlay(R) { phase(R, 'play', R.playLeft / 1000, () => startFinal(R)); }

function accuse(R, p, targetId) {
  if (R.phase !== 'play') throw new Error('Обвинять можно только во время расспросов');
  if (!p.inGame) throw new Error('Вы не участвуете');
  if (p.accuseLeft <= 0) throw new Error('Вы уже обвиняли в этом раунде');
  const t = byId(R, targetId);
  if (!t || !t.inGame || t.gone || t === p) throw new Error('Выберите другого игрока');
  p.accuseLeft--;
  R.playLeft = Math.max(5000, R.endsAt - Date.now()); // основной таймер стоит, пока голосуем
  R.vote = { by: p.id, target: t.id, votes: { [p.id]: true } };
  phase(R, 'vote', T.vote, () => resolveVote(R));
  checkVote(R);
}
function voteYesNo(R, p, yes) {
  if (R.phase !== 'vote' || !R.vote) throw new Error('Сейчас нет голосования');
  if (p.id === R.vote.target) throw new Error('Обвиняемый не голосует');
  R.vote.votes[p.id] = !!yes;
  if (!yes) return endPhase(R); // хватит одного «нет»
  checkVote(R);
}
function checkVote(R) {
  const voters = inGame(R).filter((x) => x.id !== R.vote.target);
  if (voters.every((x) => R.vote.votes[x.id] === true)) endPhase(R);
}
function resolveVote(R) {
  const voters = inGame(R).filter((x) => x.id !== R.vote.target);
  const all = voters.every((x) => R.vote.votes[x.id] === true);
  if (!all) { R.lastVote = { target: R.vote.target, by: R.vote.by, ok: false, no: voters.filter((x) => R.vote.votes[x.id] === false).map((x) => x.id) }; R.vote = null; return startPlay(R); }
  R.lastVote = null;
  if (R.vote.target === R.spy) return startLast(R, 'accused', R.vote.by);
  endRound(R, 'spy', 'innocent', { accused: R.vote.target, by: R.vote.by });
}
function startFinal(R) { R.vote = null; R.finalVotes = {}; phase(R, 'final', T.final, () => resolveFinal(R)); }
function finalVote(R, p, targetId) {
  if (R.phase !== 'final') throw new Error('Сейчас нет общего голосования');
  const t = byId(R, targetId);
  if (!t || !t.inGame || t === p) throw new Error('Выберите другого игрока');
  R.finalVotes[p.id] = t.id;
  if (inGame(R).every((x) => R.finalVotes[x.id])) endPhase(R);
}
function resolveFinal(R) {
  const cnt = {};
  for (const t of Object.values(R.finalVotes)) cnt[t] = (cnt[t] || 0) + 1;
  const max = Math.max(0, ...Object.values(cnt));
  const tops = Object.keys(cnt).filter((k) => cnt[k] === max).map(Number);
  R.finalCount = cnt;
  if (!max || tops.length > 1) return endRound(R, 'spy', 'tie', {});
  if (tops[0] === R.spy) return startLast(R, 'final', null);
  endRound(R, 'spy', 'innocent', { accused: tops[0] });
}
function startLast(R, how, by) { R.caught = { how, by }; phase(R, 'last', T.last, () => endRound(R, 'players', 'caught', { by })); }
function spyGuess(R, p, name) {
  if (p.id !== R.spy) throw new Error('Угадывать место может только агент');
  if (!['play', 'last', 'vote'].includes(R.phase)) throw new Error('Сейчас угадывать нельзя');
  const l = R.places.find((x) => x.name === name);
  if (!l) throw new Error('Нет такого места');
  R.guess = l.name;
  const ok = l === R.loc;
  if (R.phase === 'last') return endRound(R, ok ? 'spy' : 'players', ok ? 'lastok' : 'lastbad', { by: R.caught && R.caught.by });
  endRound(R, ok ? 'spy' : 'players', ok ? 'guessok' : 'guessbad', {});
}

function endRound(R, side, why, extra) {
  clearTimeout(R.timer); R.onEnd = null;
  const spy = byId(R, R.spy);
  const gain = {};
  for (const p of inGame(R)) gain[p.id] = 0;
  if (side === 'spy') gain[R.spy] = why === 'guessok' ? 4 : why === 'lastok' ? 3 : 2;
  else {
    for (const p of inGame(R)) if (p.id !== R.spy) gain[p.id] = 1;
    if (extra.by && gain[extra.by] !== undefined) gain[extra.by] += 1;
    if (why === 'caught' || why === 'lastbad') for (const [pid, t] of Object.entries(R.finalVotes || {})) if (t === R.spy && Number(pid) !== R.spy && R.caught && R.caught.how === 'final') gain[pid] = (gain[pid] || 0) + 1;
  }
  for (const [pid, g] of Object.entries(gain)) { const p = byId(R, pid); if (p) p.score += g; }
  R.result = { side, why, spy: R.spy, spyName: spy ? spy.name : '—', loc: R.loc.name, emoji: R.loc.emoji, guess: R.guess, gain, roles: inGame(R).filter((p) => p.id !== R.spy).map((p) => ({ id: p.id, role: p.role })), ...extra, finalCount: R.finalCount || null };
  R.finalCount = null;
  phase(R, 'result', T.result, () => nextRound(R));
}
function finish(R) {
  clearTimeout(R.timer); R.onEnd = null;
  const ranking = R.players.filter((p) => p.inGame).map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score })).sort((a, b) => b.score - a.score);
  R.winner = { ranking, winners: ranking.filter((x) => x.score === ranking[0].score).map((x) => x.id) };
  R.phase = 'end'; R.endsAt = 0;
}

// ——— состояние ———
function baseState(R) {
  const s = {
    game: 'agent', room: R.code, phase: R.phase, now: Date.now(), endsAt: R.paused ? Date.now() + R.paused.left : R.endsAt || 0, paused: !!R.paused,
    settings: R.settings, round: R.round || 0, total: R.settings.rounds, locCount: D.LOCATIONS.length,
    players: R.players.filter((p) => !p.gone).map((p) => ({ id: p.id, name: p.name, color: p.color, online: p.streams.size > 0, inGame: !!p.inGame, score: p.score || 0, accuseLeft: p.accuseLeft || 0 })),
    places: R.places && R.phase !== 'lobby' ? R.places.map((l) => ({ name: l.name, emoji: l.emoji })) : [],
    first: R.first || 0, playLeft: R.phase === 'vote' ? R.playLeft : 0,
    vote: R.vote ? { by: R.vote.by, target: R.vote.target, yes: Object.keys(R.vote.votes).filter((k) => R.vote.votes[k]).map(Number) } : null,
    lastVote: R.phase === 'play' ? R.lastVote || null : null,
    finalDone: R.phase === 'final' ? Object.keys(R.finalVotes).map(Number) : [],
    caught: R.phase === 'last' ? R.caught : null, spyName: R.phase === 'last' ? (byId(R, R.spy) || {}).name : null,
    result: R.phase === 'result' ? R.result : null, winner: R.winner || null,
  };
  return s;
}
function tvState(R) { const s = baseState(R); s.info = H.netInfo(); return s; }
function phoneState(R, p) {
  const s = baseState(R);
  s.me = { id: p.id, name: p.name, color: p.color, isAdmin: R.players.filter((x) => !x.gone)[0] === p, inGame: !!p.inGame, score: p.score || 0, accuseLeft: p.accuseLeft || 0 };
  if (p.inGame && R.loc && !['lobby', 'end'].includes(R.phase)) {
    s.me.spy = p.id === R.spy;
    if (!s.me.spy) { s.me.loc = R.loc.name; s.me.emoji = R.loc.emoji; s.me.role = p.role; }
    s.me.myVote = R.vote ? R.vote.votes[p.id] : undefined;
    s.me.myFinal = R.finalVotes ? R.finalVotes[p.id] || 0 : 0;
  }
  return s;
}

// ——— игроки ———
function join(R, name) {
  name = String(name || '').trim().slice(0, 14);
  if (!name) throw new Error('Введите имя');
  const same = R.players.find((p) => !p.gone && p.name.toLowerCase() === name.toLowerCase());
  if (same) { if (same.streams.size > 0) throw new Error('Это имя уже занято'); return same; }
  if (R.players.filter((p) => !p.gone).length >= MAX_PLAYERS) throw new Error(`Мест нет — максимум ${MAX_PLAYERS} игроков`);
  const used = new Set(R.players.filter((p) => !p.gone).map((p) => p.color));
  const p = { id: nextId++, token: token(), name, color: COLORS.find((c) => !used.has(c)) || pick(COLORS), streams: new Set(), score: 0 };
  R.players.push(p);
  return p;
}
function removePlayer(R, p) {
  for (const r of p.streams) { sendTo(r, { kicked: true }); try { r.end(); } catch { /* */ } }
  p.streams.clear();
  if (R.phase === 'lobby' || R.phase === 'end' || !p.inGame) { R.players = R.players.filter((x) => x !== p); return; }
  p.gone = true;
  if (p.id === R.spy && !['result'].includes(R.phase)) return endRound(R, 'players', 'left', {});
  if (inGame(R).length < MIN_PLAYERS && R.phase !== 'result') return endRound(R, 'players', 'left', {});
  if (R.phase === 'vote' && R.vote) { if (R.vote.target === p.id) { R.vote = null; startPlay(R); } else checkVote(R); }
  if (R.phase === 'final' && inGame(R).every((x) => R.finalVotes[x.id])) endPhase(R);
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
  const admin = isTv || (p && R.players.filter((x) => !x.gone)[0] === p);
  if (body.type === 'pause') { if (!isTv) throw new Error('Пауза — с главного экрана'); togglePause(R); broadcast(R); return; }
  if (R.paused && !['kick', 'lobby', 'leave'].includes(body.type)) throw new Error('Игра на паузе — подождите');
  switch (body.type) {
    case 'settings': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Нельзя');
      const v = body.value || {};
      if ([3, 5, 7].includes(Number(v.rounds))) R.settings.rounds = Number(v.rounds);
      if ([300, 420, 540].includes(Number(v.time))) R.settings.time = Number(v.time);
      if ([16, 24, 99].includes(Number(v.places))) R.settings.places = Number(v.places);
      break;
    }
    case 'start':
      if (!admin && !(p && R.phase === 'lobby')) throw new Error('Нет прав');
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Игра уже идёт');
      R.players = R.players.filter((x) => !x.gone);
      startGame(R); break;
    case 'lobby':
      if (!admin) throw new Error('Нет прав');
      clearTimeout(R.timer); R.onEnd = null; R.paused = null; R.phase = 'lobby'; R.winner = null; R.loc = null; R.places = null;
      R.players = R.players.filter((x) => !x.gone);
      for (const x of R.players) { x.inGame = false; x.score = 0; }
      break;
    case 'skip': if (!isTv) throw new Error('Нет прав'); if (R.onEnd) endPhase(R); break;
    case 'more': if (!isTv || R.phase !== 'play') throw new Error('Нельзя'); R.endsAt += 60000; arm(R); break;
    case 'accuse': accuse(R, p, body.id); break;
    case 'vote': voteYesNo(R, p, body.yes); break;
    case 'final': finalVote(R, p, body.id); break;
    case 'guess': spyGuess(R, p, String(body.name || '')); break;
    case 'kick': { if (!isTv) throw new Error('Нет прав'); const k = byId(R, body.id); if (k) removePlayer(R, k); break; }
    case 'leave':
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Выйти можно только до начала');
      removePlayer(R, p); break;
    case 'debug':
      if (process.env.SUB_DEBUG !== '1') throw new Error('Нельзя');
      if (body.what === 'fast') { Object.assign(T, { deal: 2, vote: 6, final: 8, last: 6, result: 3 }); if (body.time) R.settings.time = Number(body.time); }
      break;
    default: throw new Error('Неизвестное действие');
  }
  broadcast(R);
}

// ——— HTTP ———
const SSE_HEAD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' };
async function handle(req, res, u) {
  const p = u.pathname;
  if (req.method === 'GET' && p === '/agent/events') {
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
  if (req.method === 'GET' && p === '/agent/api/players') {
    const R = getRoom(u.searchParams.get('room'));
    if (!R) { H.json(res, 404, { error: 'Комната не найдена' }); return true; }
    H.json(res, 200, { phase: R.phase, players: R.players.filter((x) => !x.gone).map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    return true;
  }
  if (req.method === 'POST' && p === '/agent/api/rejoin') {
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
  if (req.method === 'POST' && p === '/agent/api/join') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    if (R.phase !== 'lobby' && R.phase !== 'end') { const same = R.players.find((x) => !x.gone && x.name.toLowerCase() === String(body.name || '').trim().toLowerCase()); if (!same) throw new Error('Игра уже идёт — дождитесь следующей партии'); }
    const pl = join(R, body.name);
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/agent/api/act') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Игра не найдена — возможно, сервер перезапускался. Обновите страницу.');
    act(R, body);
    H.json(res, 200, { ok: true });
    return true;
  }
  return false;
}

module.exports = { init, handle, hasRoom, _rooms: rooms };
