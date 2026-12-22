'use strict';
// «Кто из нас?» Экран: /whois/tv   Телефоны: /whois?r=КОД
// На экране — «Кто из нас скорее всего…». Каждый тайно голосует за кого-то из компании
// и угадывает, кто наберёт больше всех голосов. Очки — за угаданное большинство.

const crypto = require('crypto');
const D = require('./whois-data');

const rnd = (n) => crypto.randomInt(n);
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MIN_PLAYERS = 3, MAX_PLAYERS = 12;
const T = { reveal: 12 };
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
  const R = { code, tv: new Set(), lastActive: Date.now(), phase: 'lobby', players: [], settings: { rounds: 10, time: 30, open: false }, timer: null, used: new Set() };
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

function startGame(R) {
  const ps = R.players.filter((p) => !p.gone);
  if (ps.length < MIN_PLAYERS) throw new Error(`Нужно минимум ${MIN_PLAYERS} игрока`);
  let pool = D.QUESTIONS.filter((q) => !R.used.has(q.id));
  if (pool.length < R.settings.rounds) { R.used.clear(); pool = D.QUESTIONS.slice(); }
  R.qList = shuffle(pool).slice(0, R.settings.rounds);
  for (const q of R.qList) R.used.add(q.id);
  for (const p of R.players) { p.inGame = ps.includes(p); p.score = 0; p.got = 0; p.wins = []; }
  R.qi = -1; R.winner = null;
  nextQ(R);
}
function nextQ(R) {
  R.qi++;
  if (R.qi >= R.qList.length) return finish(R);
  R.q = R.qList[R.qi];
  R.votes = {}; R.preds = {}; R.res = null;
  phase(R, 'vote', R.settings.time, () => reveal(R));
}
function vote(R, p, kind, id) {
  if (R.phase !== 'vote') throw new Error('Сейчас нельзя голосовать');
  if (!p.inGame) throw new Error('Вы не участвуете');
  const t = byId(R, id);
  if (!t || !t.inGame) throw new Error('Нет такого игрока');
  if (kind === 'pred') R.preds[p.id] = t.id; else R.votes[p.id] = t.id;
  if (inGame(R).every((x) => R.votes[x.id] && R.preds[x.id])) endPhase(R);
}
function reveal(R) {
  const cnt = {};
  for (const p of inGame(R)) cnt[p.id] = 0;
  for (const t of Object.values(R.votes)) cnt[t] = (cnt[t] || 0) + 1;
  const max = Math.max(0, ...Object.values(cnt));
  const tops = max ? Object.keys(cnt).filter((k) => cnt[k] === max).map(Number) : [];
  const gain = {};
  for (const p of inGame(R)) {
    gain[p.id] = tops.includes(R.preds[p.id]) ? 1 : 0;
    p.score += gain[p.id];
    p.got += cnt[p.id] || 0;
  }
  for (const id of tops) { const p = byId(R, id); if (p) p.wins.push(R.q.short); }
  const voters = {};
  for (const [v, t] of Object.entries(R.votes)) (voters[t] = voters[t] || []).push(Number(v));
  R.res = { cnt, max, tops, gain, voters: R.settings.open ? voters : null, nobody: !max };
  phase(R, 'reveal', T.reveal, () => nextQ(R));
}
function finish(R) {
  clearTimeout(R.timer); R.onEnd = null;
  const ps = R.players.filter((p) => p.inGame);
  const ranking = ps.map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, got: p.got, wins: p.wins })).sort((a, b) => b.score - a.score);
  const pop = ps.slice().sort((a, b) => b.got - a.got)[0];
  R.winner = { ranking, winners: ranking.filter((x) => x.score === ranking[0].score).map((x) => x.id), popular: pop && pop.got ? { id: pop.id, got: pop.got } : null };
  R.phase = 'end'; R.endsAt = 0;
}

function baseState(R) {
  return {
    game: 'whois', room: R.code, phase: R.phase, now: Date.now(), endsAt: R.paused ? Date.now() + R.paused.left : R.endsAt || 0, paused: !!R.paused,
    settings: R.settings, qi: R.qi ?? -1, total: R.qList ? R.qList.length : R.settings.rounds, qCount: D.QUESTIONS.length,
    players: R.players.filter((p) => !p.gone).map((p) => ({ id: p.id, name: p.name, color: p.color, online: p.streams.size > 0, inGame: !!p.inGame, score: p.score || 0,
      done: R.phase === 'vote' ? !!(R.votes[p.id] && R.preds[p.id]) : false })),
    q: R.q && !['lobby', 'end'].includes(R.phase) ? R.q.q : null,
    res: R.phase === 'reveal' ? R.res : null, winner: R.winner || null,
  };
}
function tvState(R) { const s = baseState(R); s.info = H.netInfo(); return s; }
function phoneState(R, p) {
  const s = baseState(R);
  s.me = { id: p.id, name: p.name, color: p.color, isAdmin: R.players.filter((x) => !x.gone)[0] === p, inGame: !!p.inGame, score: p.score || 0,
    vote: R.votes ? R.votes[p.id] || 0 : 0, pred: R.preds ? R.preds[p.id] || 0 : 0 };
  return s;
}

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
  if (R.phase === 'vote' && inGame(R).every((x) => R.votes[x.id] && R.preds[x.id])) endPhase(R);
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
      if ([6, 10, 15].includes(Number(v.rounds))) R.settings.rounds = Number(v.rounds);
      if ([20, 30, 45].includes(Number(v.time))) R.settings.time = Number(v.time);
      if (v.open !== undefined) R.settings.open = !!v.open;
      break;
    }
    case 'start':
      if (!admin && !(p && R.phase === 'lobby')) throw new Error('Нет прав');
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Игра уже идёт');
      R.players = R.players.filter((x) => !x.gone);
      startGame(R); break;
    case 'lobby':
      if (!admin) throw new Error('Нет прав');
      clearTimeout(R.timer); R.onEnd = null; R.paused = null; R.phase = 'lobby'; R.winner = null; R.q = null; R.qList = null;
      R.players = R.players.filter((x) => !x.gone);
      for (const x of R.players) { x.inGame = false; x.score = 0; }
      break;
    case 'skip': if (!isTv) throw new Error('Нет прав'); if (R.onEnd) endPhase(R); break;
    case 'more': if (!isTv || R.phase !== 'vote') throw new Error('Нельзя'); R.endsAt += 30000; arm(R); break;
    case 'vote': vote(R, p, body.kind === 'pred' ? 'pred' : 'vote', body.id); break;
    case 'kick': { if (!isTv) throw new Error('Нет прав'); const k = byId(R, body.id); if (k) removePlayer(R, k); break; }
    case 'leave':
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Выйти можно только до начала');
      removePlayer(R, p); break;
    case 'debug':
      if (process.env.SUB_DEBUG !== '1') throw new Error('Нельзя');
      if (body.what === 'fast') { T.reveal = Number(body.reveal) || 3; if (body.time) R.settings.time = Number(body.time); }
      break;
    default: throw new Error('Неизвестное действие');
  }
  broadcast(R);
}

const SSE_HEAD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' };
async function handle(req, res, u) {
  const p = u.pathname;
  if (req.method === 'GET' && p === '/whois/events') {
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
  if (req.method === 'GET' && p === '/whois/api/players') {
    const R = getRoom(u.searchParams.get('room'));
    if (!R) { H.json(res, 404, { error: 'Комната не найдена' }); return true; }
    H.json(res, 200, { phase: R.phase, players: R.players.filter((x) => !x.gone).map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    return true;
  }
  if (req.method === 'POST' && p === '/whois/api/rejoin') {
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
  if (req.method === 'POST' && p === '/whois/api/join') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    if (R.phase !== 'lobby' && R.phase !== 'end') { const same = R.players.find((x) => !x.gone && x.name.toLowerCase() === String(body.name || '').trim().toLowerCase()); if (!same) throw new Error('Игра уже идёт — дождитесь следующей партии'); }
    const pl = join(R, body.name);
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/whois/api/act') {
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
