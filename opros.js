'use strict';
// «Опрос показал» (по мотивам «Ста к одному»). Экран: /opros/tv   Телефоны: /opros?r=КОД
// Две команды угадывают самые популярные ответы. В режиме «Наш опрос» отвечает сама компания.
// Раунды: простая, двойная, тройная, игра наоборот, затем Большая игра.

const crypto = require('crypto');
const D = require('./opros-data');

const rnd = (n) => crypto.randomInt(n);
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MIN_PLAYERS = 4, MAX_PLAYERS = 16;
const T = { survey: 150, merge: 90, intro: 6, face: 20, answer: 25, steal: 30, reveal: 9, bigIntro: 10, big1: 40, big2: 45, bigStep: 2.2 };
const TEAMS = [{ name: 'Красные', emoji: '🔴', color: '#ff5c5c' }, { name: 'Синие', emoji: '🔵', color: '#4f8cff' }];
const ROUNDS = [{ name: 'Простая игра', mult: 1 }, { name: 'Двойная игра', mult: 2 }, { name: 'Тройная игра', mult: 3 }, { name: 'Игра наоборот', mult: 1, reverse: true }];
const BIG_TARGET = 200;
const COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#b388ff', '#ff924c', '#00b4d8', '#f15bb5', '#a7c957', '#ffd6a5', '#9bf6ff', '#e0aaff', '#c77dff', '#90be6d', '#f9844a', '#43aa8b'];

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
  const R = { code, tv: new Set(), lastActive: Date.now(), phase: 'lobby', players: [], timer: null, hostId: 0, used: new Set(), settings: { source: 'our', slots: 2, big: true } };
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
const players = (R) => active(R).filter((p) => p.id !== R.hostId && (R.phase === 'lobby' || p.inGame));
const teamOf = (R, t) => players(R).filter((p) => p.team === t);
const host = (R) => (R.hostId ? byId(R, R.hostId) : null);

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

// ——— сравнение ответов ———
const STOP = new Set(['в', 'на', 'с', 'со', 'и', 'у', 'к', 'по', 'за', 'из', 'от', 'до', 'о', 'об', 'а', 'не', 'же', 'ну']);
const words = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w));
const stem = (w) => (w.length <= 4 ? w : w.slice(0, Math.max(4, w.length - 2)));
const wmatch = (a, b) => { const x = stem(a), y = stem(b); return x === y || (x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x))); };
function keyMatch(key, text) {
  const kw = words(key), tw = words(text);
  if (!kw.length || !tw.length) return false;
  return kw.every((k) => tw.some((t) => wmatch(k, t))) || tw.every((t) => kw.some((k) => wmatch(k, t)));
}
function matchRow(rows, text) {
  if (!words(text).length) return -1;
  let best = -1, bestLen = 0;
  rows.forEach((r, i) => { for (const k of r.keys) if (keyMatch(k, text) && k.length > bestLen) { best = i; bestLen = k.length; } });
  return best;
}
const plural = (n, a, b, c) => { const m = Math.abs(n) % 100, k = m % 10; return `${n} ${m > 10 && m < 20 ? c : k === 1 ? a : k >= 2 && k <= 4 ? b : c}`; };
const clusterKey = (t) => words(t).map(stem).join(' ');

// ——— партия ———
function startGame(R) {
  const ps = players(R);
  if (ps.length < MIN_PLAYERS) throw new Error(`Нужно минимум ${MIN_PLAYERS} игрока (не считая ведущего)`);
  balance(R);
  for (let t = 0; t < 2; t++) if (teamOf(R, t).length < 2) throw new Error(`В команде «${TEAMS[t].name}» меньше двух игроков`);
  for (const p of R.players) { p.inGame = ps.includes(p); p.survey = []; p.stats = { opened: 0, faceWins: 0, predictable: 0, unique: 0, big: 0 }; }
  let pool = D.QUESTIONS.filter((q) => !R.used.has(q.id));
  if (pool.length < 9) { R.used.clear(); pool = D.QUESTIONS.slice(); }
  shuffle(pool);
  R.roundQs = pool.slice(0, 4); R.bigQs = pool.slice(4, 9);
  for (const q of pool.slice(0, 9)) R.used.add(q.id);
  R.scores = [0, 0]; R.faceIdx = [0, 0]; R.ansIdx = [0, 0]; R.ri = -1; R.winner = null; R.big = null; R.boards = null;
  if (R.settings.source === 'our') phase(R, 'survey', T.survey, () => afterSurvey(R));
  else { R.boards = R.roundQs.map((q) => readyBoard(q)); nextRound(R); }
}
function readyBoard(q) { return { q: q.q, rows: q.answers.map((a) => ({ text: a.text, pts: a.pts, keys: [a.text, ...a.syn] })).sort((a, b) => b.pts - a.pts) }; }
function submitSurvey(R, p, ans) {
  if (R.phase !== 'survey') throw new Error('Опрос уже закончился');
  if (!p.inGame) throw new Error('Вы не участвуете');
  const out = R.roundQs.map((_, i) => (Array.isArray(ans && ans[i]) ? ans[i] : []).map((x) => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 30)).filter((x) => words(x).length).slice(0, R.settings.slots));
  if (out.some((a) => !a.length)) throw new Error('Ответьте хотя бы одним словом на каждый вопрос');
  p.survey = out;
  if (players(R).every((x) => x.survey && x.survey.length)) endPhase(R);
}
function afterSurvey(R) {
  R.clusters = R.roundQs.map((q, qi) => {
    const list = [];
    for (const p of players(R)) for (const t of (p.survey[qi] || [])) {
      const k = clusterKey(t);
      let c = list.find((x) => x.key === k) || list.find((x) => x.members.some((m) => keyMatch(m.t, t)));
      if (!c) { c = { id: list.length + 1, key: k, members: [] }; list.push(c); }
      c.members.push({ t: t.toLowerCase(), by: p.id });
    }
    return list;
  });
  if (host(R)) phase(R, 'merge', T.merge, () => buildOurBoards(R));
  else buildOurBoards(R);
}
function merge(R, qi, from, into) {
  if (R.phase !== 'merge') throw new Error('Склейка уже закончилась');
  const list = R.clusters[qi]; if (!list) throw new Error('Нет такого вопроса');
  const a = list.find((c) => c.id === Number(into)), b = list.find((c) => c.id === Number(from));
  if (!a || !b || a === b) throw new Error('Выберите два разных ответа');
  a.members.push(...b.members); list.splice(list.indexOf(b), 1);
}
function unmerge(R, qi, id) {
  if (R.phase !== 'merge') throw new Error('Склейка уже закончилась');
  const list = R.clusters[qi], c = list && list.find((x) => x.id === Number(id));
  if (!c || c.members.length < 2) return;
  const groups = {};
  for (const m of c.members) (groups[clusterKey(m.t)] = groups[clusterKey(m.t)] || []).push(m);
  const ks = Object.keys(groups); if (ks.length < 2) return;
  c.members = groups[ks[0]];
  let nid = Math.max(...list.map((x) => x.id)) + 1;
  for (const k of ks.slice(1)) list.push({ id: nid++, key: k, members: groups[k] });
}
const label = (c) => { const cnt = {}; for (const m of c.members) cnt[m.t] = (cnt[m.t] || 0) + 1; return Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0]; };
function buildOurBoards(R) {
  R.boards = R.roundQs.map((q, qi) => {
    const list = R.clusters[qi].slice().sort((a, b) => b.members.length - a.members.length);
    const total = list.reduce((s, c) => s + c.members.length, 0) || 1;
    for (const c of list) for (const m of c.members) { const p = byId(R, m.by); if (p && c.members.length === 1) p.stats.unique++; }
    const top = list.slice(0, 6);
    top.slice(0, 3).forEach((c) => { for (const m of c.members) { const p = byId(R, m.by); if (p) p.stats.predictable++; } });
    const rows = top.map((c) => ({ text: label(c), pts: Math.max(1, Math.round((100 * c.members.length) / total)), n: c.members.length, keys: [...new Set(c.members.map((m) => m.t))] }));
    // мало разных ответов — добираем из готовых, чтобы на табло было хотя бы 4 строки
    for (const a of q.answers) {
      if (rows.length >= 4) break;
      if (rows.some((r) => r.keys.some((k) => keyMatch(k, a.text)))) continue;
      rows.push({ text: a.text, pts: 1, keys: [a.text, ...a.syn], filler: true });
    }
    rows.sort((a, b) => b.pts - a.pts);
    return { q: q.q, rows };
  });
  nextRound(R);
}

// ——— раунды ———
function nextRound(R) {
  R.ri++;
  if (R.ri >= ROUNDS.length) return R.settings.big ? startBig(R) : finish(R);
  const B = R.boards[R.ri];
  R.board = { q: B.q, rows: B.rows.map((r) => ({ ...r, open: false, by: null })) };
  R.bank = 0; R.strikes = 0; R.control = null; R.lastMiss = null; R.roundWin = null;
  const pa = teamOf(R, 0), pb = teamOf(R, 1);
  R.face = { pl: [pa[R.faceIdx[0]++ % pa.length].id, pb[R.faceIdx[1]++ % pb.length].id], first: null, step: 'buzz', res: [-1, -1] };
  phase(R, 'intro', T.intro, () => startFace(R));
}
const rnd0 = (R) => ROUNDS[R.ri];
function val(R, i) { const rd = rnd0(R); return rd.reverse ? (i + 1) * 10 : R.board.rows[i].pts * rd.mult; }
const bestIdx = (R) => (rnd0(R).reverse ? R.board.rows.length - 1 : 0);
function startFace(R) { R.answerer = 0; phase(R, 'face', T.face, () => { if (R.face.step === 'buzz') { buzz(R, byId(R, pick(R.face.pl)), true); broadcast(R); } }); }
function buzz(R, p, auto) {
  if (R.phase !== 'face' || R.face.step !== 'buzz') throw new Error('Поздно — уже нажали');
  if (!p || !R.face.pl.includes(p.id)) throw new Error('Сейчас жмут другие');
  R.face.first = p.id; R.face.step = 'ans1'; R.face.auto = !!auto; R.answerer = p.id;
  phase(R, 'face', T.answer, () => resolve(R, -1, '—'));
}
function openRow(R, i, p) {
  const r = R.board.rows[i]; r.open = true; r.by = p ? p.id : null;
  R.bank += val(R, i);
  if (p) p.stats.opened++;
}
const teamOfId = (R, id) => (byId(R, id) || {}).team;
function resolve(R, row, text) {
  const p = byId(R, R.answerer);
  const rows = R.board.rows;
  const hit = row >= 0 && row < rows.length && !rows[row].open;
  if (R.phase === 'face') {
    const F = R.face;
    if (F.step === 'ans1') {
      F.res[0] = hit ? row : -1;
      if (hit) openRow(R, row, p);
      else R.lastMiss = { text, by: R.answerer };
      if (hit && row === bestIdx(R)) { R.control = teamOfId(R, F.first); if (p) p.stats.faceWins++; return startPlay(R); }
      F.step = 'ans2'; R.answerer = F.pl.find((x) => x !== F.first);
      return phase(R, 'face', T.answer, () => resolve(R, -1, '—'));
    }
    if (F.step === 'ans2') {
      F.res[1] = hit ? row : -1;
      if (hit) openRow(R, row, p); else R.lastMiss = { text, by: R.answerer };
      const v1 = F.res[0] >= 0 ? val(R, F.res[0]) : -1, v2 = F.res[1] >= 0 ? val(R, F.res[1]) : -1;
      const winner = v2 > v1 ? R.answerer : F.first;
      R.control = teamOfId(R, winner);
      const wp = byId(R, winner); if (wp && Math.max(v1, v2) >= 0) wp.stats.faceWins++;
      return startPlay(R);
    }
    return;
  }
  if (R.phase === 'play') {
    if (hit) { openRow(R, row, p); R.lastMiss = null; if (rows.every((r) => r.open)) return finishRound(R, R.control); }
    else { R.strikes++; R.lastMiss = { text, by: R.answerer, dup: row >= 0 }; if (R.strikes >= 3) return startSteal(R); }
    return nextAnswerer(R);
  }
  if (R.phase === 'steal') {
    if (hit) { openRow(R, row, p); return finishRound(R, 1 - R.control, true); }
    R.lastMiss = { text, by: R.answerer };
    return finishRound(R, R.control);
  }
}
function startPlay(R) { if (R.board.rows.every((r) => r.open)) return finishRound(R, R.control); R.strikes = 0; nextAnswerer(R, true); }
function nextAnswerer(R) {
  const tm = teamOf(R, R.control);
  R.answerer = tm[R.ansIdx[R.control]++ % tm.length].id;
  phase(R, 'play', T.answer, () => resolve(R, -1, '—'));
}
function startSteal(R) {
  const t = 1 - R.control, tm = teamOf(R, t);
  R.answerer = tm[R.ansIdx[t]++ % tm.length].id;
  phase(R, 'steal', T.steal, () => resolve(R, -1, '—'));
}
function finishRound(R, team, stolen) {
  R.scores[team] += R.bank;
  R.roundWin = { team, bank: R.bank, stolen: !!stolen };
  R.answerer = 0;
  phase(R, 'reveal', T.reveal, () => nextRound(R));
}

// ——— Большая игра ———
function startBig(R) {
  const team = R.scores[1] > R.scores[0] ? 1 : 0;
  const tm = shuffle(teamOf(R, team).slice());
  R.big = { team, pl: [tm[0].id, tm[1].id], qs: R.bigQs.map((q) => readyBoard(q)), ans: [Array(5).fill(null), Array(5).fill(null)] };
  phase(R, 'bigIntro', T.bigIntro, () => phase(R, 'big1', T.big1, () => phase(R, 'big2', T.big2, () => bigReveal(R))));
}
function bigAnswer(R, p, qi, text) {
  const k = R.phase === 'big1' ? 0 : R.phase === 'big2' ? 1 : -1;
  if (k < 0 || !R.big || R.big.pl[k] !== p.id) throw new Error('Сейчас отвечает другой игрок');
  qi = Number(qi); const B = R.big.qs[qi]; if (!B) throw new Error('Нет такого вопроса');
  text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 30);
  const row = text ? matchRow(B.rows, text) : -1;
  if (k === 1 && text) {
    const a = R.big.ans[0][qi];
    if (a && a.text && ((row >= 0 && a.row === row) || clusterKey(a.text) === clusterKey(text))) throw new Error('Повтор! Этот ответ уже назвали — придумайте другой');
  }
  R.big.ans[k][qi] = { text: text || '—', row, pts: row >= 0 ? B.rows[row].pts : 0 };
  if (R.big.ans[k].every(Boolean)) endPhase(R);
}
function bigReveal(R) {
  for (const k of [0, 1]) for (let i = 0; i < 5; i++) if (!R.big.ans[k][i]) R.big.ans[k][i] = { text: '—', row: -1, pts: 0 };
  R.big.total = R.big.ans.flat().reduce((s, a) => s + a.pts, 0);
  R.big.win = R.big.total >= BIG_TARGET;
  R.big.ans.forEach((arr, k) => { const p = byId(R, R.big.pl[k]); if (p) p.stats.big = arr.reduce((s, a) => s + a.pts, 0); });
  phase(R, 'bigReveal', 10 * T.bigStep + 5, () => finish(R));
}
function finish(R) {
  clearTimeout(R.timer); R.onEnd = null;
  const ps = R.players.filter((p) => p.inGame);
  const titles = [];
  const top = (f) => ps.slice().sort((a, b) => f(b) - f(a))[0];
  const add = (icon, title, p, why) => { if (p) titles.push({ icon, title, id: p.id, why }); };
  const fw = top((p) => p.stats.faceWins); if (fw && fw.stats.faceWins) add('👑', 'Король розыгрыша', fw, `выиграл(а) розыгрыш ${plural(fw.stats.faceWins, 'раз', 'раза', 'раз')}`);
  const op = top((p) => p.stats.opened); if (op && op.stats.opened) add('🎯', 'Глаз-алмаз', op, `открыл(а) ${plural(op.stats.opened, 'ответ', 'ответа', 'ответов')}`);
  if (R.settings.source === 'our') {
    const pr = top((p) => p.stats.predictable); if (pr && pr.stats.predictable) add('🐑', 'Самый предсказуемый', pr, `ответы ${plural(pr.stats.predictable, 'раз', 'раза', 'раз')} попали в тройку лидеров`);
    const un = top((p) => p.stats.unique); if (un && un.stats.unique) add('🦄', 'Белая ворона', un, `${plural(un.stats.unique, 'ответ', 'ответа', 'ответов')}, которых не дал больше никто`);
  }
  if (R.big) { const bp = R.big.pl.map((id) => byId(R, id)).filter(Boolean).sort((a, b) => b.stats.big - a.stats.big)[0]; if (bp && bp.stats.big) add('⚡', 'Звезда Большой игры', bp, plural(bp.stats.big, 'очко', 'очка', 'очков')); }
  const winners = R.scores[0] === R.scores[1] ? [0, 1] : [R.scores[0] > R.scores[1] ? 0 : 1];
  R.winner = { scores: R.scores.slice(), winners, titles, big: R.big ? { team: R.big.team, total: R.big.total, win: R.big.win } : null };
  R.phase = 'end'; R.endsAt = 0;
}

// ——— состояние ———
function publicBoard(R, full) {
  if (!R.board) return null;
  const reveal = R.phase === 'reveal';
  return { q: R.board.q, rows: R.board.rows.map((r, i) => (r.open || reveal || full ? { text: r.text, pts: val(R, i), base: r.pts, open: r.open, by: r.by, n: r.n || 0, filler: !!r.filler } : { open: false })) };
}
function baseState(R) {
  const s = {
    game: 'opros', room: R.code, phase: R.phase, now: Date.now(), endsAt: R.paused ? Date.now() + R.paused.left : R.endsAt || 0, phaseLen: R.phaseLen || 0, paused: !!R.paused,
    settings: R.settings, teams: TEAMS, scores: R.scores || [0, 0], hostId: R.hostId, target: BIG_TARGET,
    players: active(R).map((p) => ({ id: p.id, name: p.name, color: p.color, online: p.streams.size > 0, team: p.team, inGame: !!p.inGame, host: p.id === R.hostId, surveyDone: R.phase === 'survey' ? !!(p.survey && p.survey.length) : false })),
    ri: R.ri ?? -1, round: R.ri >= 0 && R.ri < ROUNDS.length ? ROUNDS[R.ri] : null, roundsTotal: ROUNDS.length,
    board: ['intro', 'face', 'play', 'steal', 'reveal'].includes(R.phase) ? publicBoard(R, false) : null,
    face: R.phase === 'face' ? { pl: R.face.pl, first: R.face.first, step: R.face.step } : null,
    bank: R.bank || 0, strikes: R.strikes || 0, control: R.control ?? null, answerer: R.answerer || 0, lastMiss: R.lastMiss || null, roundWin: R.phase === 'reveal' ? R.roundWin : null,
    big: null, winner: R.winner || null, surveyQs: R.phase === 'survey' ? R.roundQs.map((q) => q.q) : null,
  };
  if (R.big && ['bigIntro', 'big1', 'big2', 'bigReveal'].includes(R.phase)) {
    s.big = { team: R.big.team, pl: R.big.pl, qs: R.big.qs.map((b) => b.q), done: R.big.ans.map((a) => a.filter(Boolean).length) };
    if (R.phase === 'bigReveal') { s.big.ans = R.big.ans; s.big.total = R.big.total; s.big.win = R.big.win; }
  }
  return s;
}
function tvState(R) { const s = baseState(R); s.info = H.netInfo(); s.qCount = D.QUESTIONS.length; return s; }
function phoneState(R, p) {
  const s = baseState(R);
  const isHost = p.id === R.hostId;
  s.me = { id: p.id, name: p.name, color: p.color, team: p.team, isHost, inGame: !!p.inGame || isHost, isAdmin: active(R)[0] === p, survey: p.survey || [] };
  if (isHost) {
    if (R.phase === 'merge') s.clusters = R.clusters.map((list, qi) => ({ q: R.roundQs[qi].q, list: list.map((c) => ({ id: c.id, label: label(c), n: c.members.length, words: [...new Set(c.members.map((m) => m.t))] })).sort((a, b) => b.n - a.n) }));
    if (s.board) s.fullBoard = publicBoard(R, true);
  }
  if (R.big && (R.phase === 'big1' || R.phase === 'big2')) { const k = R.phase === 'big1' ? 0 : 1; if (R.big.pl[k] === p.id) s.me.bigAns = R.big.ans[k]; }
  return s;
}

// ——— игроки ———
function balance(R) {
  for (const p of active(R)) { if (p.id === R.hostId) continue; if (p.team !== 0 && p.team !== 1) p.team = teamOf(R, 0).length <= teamOf(R, 1).length ? 0 : 1; }
}
function join(R, name) {
  name = String(name || '').trim().slice(0, 14);
  if (!name) throw new Error('Введите имя');
  const same = R.players.find((p) => !p.gone && p.name.toLowerCase() === name.toLowerCase());
  if (same) { if (same.streams.size > 0) throw new Error('Это имя уже занято'); return same; }
  if (active(R).length >= MAX_PLAYERS) throw new Error(`Мест нет — максимум ${MAX_PLAYERS} игроков`);
  const used = new Set(active(R).map((p) => p.color));
  const p = { id: nextId++, token: token(), name, color: COLORS.find((c) => !used.has(c)) || pick(COLORS), streams: new Set() };
  R.players.push(p);
  balance(R);
  return p;
}
function removePlayer(R, p) {
  for (const r of p.streams) { sendTo(r, { kicked: true }); try { r.end(); } catch { /* */ } }
  p.streams.clear();
  if (p.id === R.hostId) R.hostId = 0;
  if (R.phase === 'lobby' || R.phase === 'end' || !p.inGame) { R.players = R.players.filter((x) => x !== p); return; }
  p.gone = true;
  if (R.phase === 'survey' && players(R).every((x) => x.survey && x.survey.length)) return endPhase(R);
  if (R.phase === 'merge' && !R.hostId) return endPhase(R);
  if (R.answerer === p.id && ['face', 'play', 'steal'].includes(R.phase)) resolve(R, -1, '—');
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
  const isHost = p && p.id === R.hostId;
  if (body.type === 'pause') { if (!isTv && !isHost) throw new Error('Пауза — с главного экрана'); togglePause(R); broadcast(R); return; }
  if (R.paused && !['kick', 'lobby', 'leave'].includes(body.type)) throw new Error('Игра на паузе — подождите');
  switch (body.type) {
    case 'settings': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Нельзя');
      const v = body.value || {};
      if (['our', 'ready'].includes(v.source)) R.settings.source = v.source;
      if ([1, 2, 3].includes(Number(v.slots))) R.settings.slots = Number(v.slots);
      if (v.big !== undefined) R.settings.big = !!v.big;
      break;
    }
    case 'host': {
      if (R.phase !== 'lobby') throw new Error('Ведущего выбирают в лобби');
      if (R.hostId === p.id) { R.hostId = 0; p.team = undefined; balance(R); }
      else { if (R.hostId) throw new Error(`Ведущий уже есть: ${byId(R, R.hostId).name}`); R.hostId = p.id; p.team = undefined; }
      break;
    }
    case 'team': if (R.phase !== 'lobby' || isHost) throw new Error('Нельзя'); p.team = 1 - p.team; break;
    case 'shuffle': if (!isTv || R.phase !== 'lobby') throw new Error('Нельзя'); shuffle(players(R)).forEach((x, i) => { x.team = i % 2; }); break;
    case 'start':
      if (!admin && !(p && R.phase === 'lobby')) throw new Error('Нет прав');
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Игра уже идёт');
      R.players = R.players.filter((x) => !x.gone);
      startGame(R); break;
    case 'lobby':
      if (!admin && !isHost) throw new Error('Нет прав');
      clearTimeout(R.timer); R.onEnd = null; R.paused = null; R.phase = 'lobby'; R.winner = null; R.board = null; R.big = null; R.ri = -1;
      R.players = R.players.filter((x) => !x.gone);
      for (const x of R.players) x.inGame = false;
      balance(R);
      break;
    case 'skip': if (!isTv && !isHost) throw new Error('Нет прав'); if (R.onEnd) endPhase(R); break;
    case 'more': if ((!isTv && !isHost) || !['survey', 'merge', 'big1', 'big2'].includes(R.phase)) throw new Error('Нельзя'); R.endsAt += 30000; arm(R); break;
    case 'survey': submitSurvey(R, p, body.answers); break;
    case 'merge': if (!isHost) throw new Error('Склеивает ведущий'); merge(R, Number(body.qi), body.from, body.into); break;
    case 'unmerge': if (!isHost) throw new Error('Склеивает ведущий'); unmerge(R, Number(body.qi), body.id); break;
    case 'mergeDone': if (!isHost || R.phase !== 'merge') throw new Error('Нельзя'); endPhase(R); break;
    case 'buzz': buzz(R, p); break;
    case 'answer': {
      if (!['face', 'play', 'steal'].includes(R.phase) || (R.phase === 'face' && R.face.step === 'buzz')) throw new Error('Сейчас не время отвечать');
      if (R.hostId) throw new Error('Говорите вслух — ведущий отметит');
      if (p.id !== R.answerer) throw new Error('Сейчас отвечает другой игрок');
      const text = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 30);
      if (!words(text).length) throw new Error('Напишите ответ');
      resolve(R, matchRow(R.board.rows, text), text);
      break;
    }
    case 'judge': {
      if (!isHost) throw new Error('Отмечает ведущий');
      if (!['face', 'play', 'steal'].includes(R.phase) || (R.phase === 'face' && R.face.step === 'buzz')) throw new Error('Сейчас никто не отвечает');
      const row = Number(body.row);
      resolve(R, Number.isInteger(row) ? row : -1, body.text ? String(body.text).slice(0, 30) : '');
      break;
    }
    case 'bigAnswer': bigAnswer(R, p, body.qi, body.text); break;
    case 'kick': { if (!isTv) throw new Error('Нет прав'); const k = byId(R, body.id); if (k) removePlayer(R, k); break; }
    case 'leave':
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Выйти можно только до начала');
      removePlayer(R, p); break;
    case 'debug':
      if (process.env.SUB_DEBUG !== '1') throw new Error('Нельзя');
      if (body.what === 'fast') Object.assign(T, { survey: 40, merge: 30, intro: 1, face: 8, answer: 8, steal: 8, reveal: 2, bigIntro: 1, big1: 15, big2: 15, bigStep: 0.3 });
      break;
    default: throw new Error('Неизвестное действие');
  }
  broadcast(R);
}

// ——— HTTP ———
const SSE_HEAD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' };
async function handle(req, res, u) {
  const p = u.pathname;
  if (req.method === 'GET' && p === '/opros/events') {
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
  if (req.method === 'GET' && p === '/opros/api/players') {
    const R = getRoom(u.searchParams.get('room'));
    if (!R) { H.json(res, 404, { error: 'Комната не найдена' }); return true; }
    H.json(res, 200, { phase: R.phase, players: active(R).map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    return true;
  }
  if (req.method === 'POST' && p === '/opros/api/rejoin') {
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
  if (req.method === 'POST' && p === '/opros/api/join') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    if (R.phase !== 'lobby' && R.phase !== 'end') { const same = active(R).find((x) => x.name.toLowerCase() === String(body.name || '').trim().toLowerCase()); if (!same) throw new Error('Игра уже идёт — дождитесь следующей партии'); }
    const pl = join(R, body.name);
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/opros/api/act') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Игра не найдена — возможно, сервер перезапускался. Обновите страницу.');
    act(R, body);
    H.json(res, 200, { ok: true });
    return true;
  }
  return false;
}

module.exports = { init, handle, hasRoom, _match: matchRow, _readyBoard: readyBoard };
