'use strict';
// «Брехня» — игра на блеф. Экран: /brehnya/tv   Телефоны: /brehnya?r=КОД
// На экране — удивительный факт с пропуском. Каждый тайно пишет правдоподобную выдумку,
// потом все ищут правду среди выдумок. Очки за найденную правду и за каждого, кто поверил вашей брехне.

const crypto = require('crypto');
const D = require('./brehnya-data');

const rnd = (n) => crypto.randomInt(n);
const rf = () => crypto.randomInt(1e9) / 1e9;
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MIN_PLAYERS = 3, MAX_PLAYERS = 12;
const PTS_TRUTH = 1000, PTS_FOOL = 500;
const T = { choose: 30, scores: 9, step: 4.5, truth: 6 };
const COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#b388ff', '#ff924c', '#00b4d8', '#f15bb5', '#a7c957', '#ffd6a5', '#9bf6ff', '#e0aaff'];
const BOT_NAMES = ['Бот Мюнхгаузен', 'Бот Хлестаков', 'Бот Пиноккио', 'Бот Фантазёр', 'Бот Сказочник', 'Бот Враль'];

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
  const R = { code, tv: new Set(), lastActive: Date.now(), phase: 'lobby', players: [], settings: { questions: 7, write: 60 }, timer: null, used: new Set() };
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

// ——— рассылка ———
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
  const fn = R.onEnd, ph = R.phase;
  R.timer = setTimeout(() => { if (R.phase !== ph || R.onEnd !== fn) return; try { fn(); } catch (e) { console.error(e); } broadcast(R); }, Math.max(0, R.endsAt - Date.now()));
}
function endPhase(R) { const fn = R.onEnd; if (fn) { R.onEnd = null; clearTimeout(R.timer); fn(); } }
// отложенное действие бота, которое переживёт паузу и не сработает в чужой фазе
function later(R, ms, fn) {
  const ph = R.phase, qi = R.qi;
  setTimeout(function run() {
    if (R.phase !== ph || R.qi !== qi) return;
    if (R.paused) return setTimeout(run, 1000);
    try { fn(); broadcast(R); } catch (e) { console.error(e); }
  }, ms);
}

// ——— сравнение ответов ———
// ——— числа словами → цифрами: «сорок две минуты» → «42 минуты» ———
const NUMW = {};
const addN = (v, ...forms) => { for (const f of forms) NUMW[f] = v; };
addN(0, 'ноль', 'нуль', 'ноля', 'нуля');
addN(1, 'один'); // «одна», «одного» не трогаем: «ни одного», «одна из»
addN(2, 'два', 'две', 'двух', 'двум', 'двумя');
addN(3, 'три', 'трех', 'трем', 'тремя');
addN(4, 'четыре', 'четырех', 'четырем', 'четырьмя');
addN(5, 'пять', 'пяти', 'пятью'); addN(6, 'шесть', 'шести', 'шестью'); addN(7, 'семь', 'семи', 'семью');
addN(8, 'восемь', 'восьми', 'восемью'); addN(9, 'девять', 'девяти', 'девятью'); addN(10, 'десять', 'десяти', 'десятью');
['одиннадцат', 'двенадцат', 'тринадцат', 'четырнадцат', 'пятнадцат', 'шестнадцат', 'семнадцат', 'восемнадцат', 'девятнадцат'].forEach((b, i) => addN(11 + i, b + 'ь', b + 'и', b + 'ью'));
addN(20, 'двадцать', 'двадцати', 'двадцатью'); addN(30, 'тридцать', 'тридцати', 'тридцатью'); addN(40, 'сорок', 'сорока');
addN(50, 'пятьдесят', 'пятидесяти'); addN(60, 'шестьдесят', 'шестидесяти'); addN(70, 'семьдесят', 'семидесяти');
addN(80, 'восемьдесят', 'восьмидесяти'); addN(90, 'девяносто', 'девяноста');
addN(100, 'сто', 'ста'); addN(200, 'двести', 'двухсот', 'двумстам'); addN(300, 'триста', 'трехсот', 'тремстам'); addN(400, 'четыреста', 'четырехсот');
addN(500, 'пятьсот', 'пятисот'); addN(600, 'шестьсот', 'шестисот'); addN(700, 'семьсот', 'семисот'); addN(800, 'восемьсот', 'восьмисот'); addN(900, 'девятьсот', 'девятисот');
const MULT = { тысяча: 1e3, тысячи: 1e3, тысяч: 1e3, тысячу: 1e3, тысячей: 1e3, миллион: 1e6, миллиона: 1e6, миллионов: 1e6 };
function toDigits(s) {
  const parts = String(s).split(/(\s+)/);
  const out = [];
  let run = null; // { total, cur, ws }
  const flush = () => { if (run) { out.push(String(run.total + run.cur)); if (run.ws) out.push(run.ws); run = null; } };
  for (const w of parts) {
    if (/^\s+$/.test(w)) { if (run) run.ws = w; else out.push(w); continue; }
    const k = w.replace(/ё/g, 'е');
    if (k in NUMW) {
      if (run && run.ws === undefined) { flush(); }
      if (run) { run.ws = undefined; } else run = { total: 0, cur: 0 };
      run.cur += NUMW[k];
    } else if (k in MULT && run) {
      run.ws = undefined; run.total += (run.cur || 1) * MULT[k]; run.cur = 0;
    } else { flush(); out.push(w); }
  }
  flush();
  return out.join('');
}
// как вариант показывается всем: строчными буквами, числа — цифрами
const display = (s) => toDigits(String(s || '').toLowerCase().replace(/\s+/g, ' ').trim());
const norm = (s) => display(s).replace(/ё/g, 'е').replace(/[«»"'`.,!?;:()\-–—]/g, ' ').replace(/\s+/g, ' ').trim();
function isTruth(q, text) {
  const n = norm(text);
  if (!n) return false;
  const truths = [q.a, ...q.alts].map(norm);
  return truths.some((t) => t === n || (t.length >= 4 && n.includes(t)) || (n.length >= 5 && t.includes(n) && n.length >= t.length * 0.75));
}

// ——— партия ———
function startGame(R) {
  const ps = R.players.filter((p) => !p.gone);
  if (ps.length < MIN_PLAYERS) throw new Error(`Нужно минимум ${MIN_PLAYERS} участника — можно добавить ботов`);
  if (!ps.some((p) => !p.bot)) throw new Error('Нужен хотя бы один живой игрок');
  let pool = D.QUESTIONS.filter((q) => !R.used.has(q.id));
  if (pool.length < R.settings.questions) { R.used.clear(); pool = D.QUESTIONS.slice(); }
  R.qList = shuffle(pool).slice(0, R.settings.questions);
  for (const q of R.qList) R.used.add(q.id);
  for (const p of R.players) {
    p.inGame = ps.includes(p);
    p.score = 0;
    p.stats = { fooled: 0, truths: 0, fooledTimes: 0, likes: 0, oops: 0 };
  }
  R.qi = -1; R.winner = null; R.allLies = [];
  nextQuestion(R);
}
function nextQuestion(R) {
  R.qi++;
  if (R.qi >= R.qList.length) return finish(R);
  R.q = R.qList[R.qi];
  R.subs = {}; R.options = []; R.picks = {}; R.likes = {}; R.reveal = null; R.delta = {};
  phase(R, 'write', R.settings.write, () => startChoose(R));
  // боты пишут свою брехню с задержкой
  for (const b of inGame(R).filter((x) => x.bot)) later(R, 4000 + rnd(Math.max(1000, R.settings.write * 1000 * 0.4)), () => botWrite(R, b));
}
const mult = (R) => (R.qi === R.qList.length - 1 ? 2 : 1);

function submit(R, p, text) {
  if (R.phase !== 'write') throw new Error('Сейчас нельзя писать');
  if (!p.inGame) throw new Error('Вы не участвуете в этой партии');
  text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!norm(text)) throw new Error('Напишите ответ');
  if (isTruth(R.q, text)) { p.stats.oops++; throw new Error('Ой, это правда! 🤭 Придумайте брехню'); }
  R.subs[p.id] = display(text);
  checkWrite(R);
}
function checkWrite(R) {
  if (R.phase === 'write' && inGame(R).every((p) => R.subs[p.id])) endPhase(R);
}

function startChoose(R) {
  const groups = new Map();
  for (const [pid, text] of Object.entries(R.subs)) {
    const k = norm(text);
    if (!groups.has(k)) groups.set(k, { text, authors: [] });
    groups.get(k).authors.push(Number(pid));
  }
  const opts = [...groups.values()].map((g) => ({ text: g.text, authors: g.authors, truth: false, house: false }));
  opts.push({ text: display(R.q.a), authors: [], truth: true, house: false });
  // брехня ведущего: за тех, кто не написал, и чтобы вариантов было не меньше 4
  const target = Math.max(4, inGame(R).length + 1);
  for (const l of shuffle(R.q.lies.slice())) {
    if (opts.length >= target) break;
    if (opts.some((o) => norm(o.text) === norm(l))) continue;
    opts.push({ text: display(l), authors: [], truth: false, house: true });
  }
  R.options = shuffle(opts).map((o, i) => ({ ...o, id: i + 1 }));
  phase(R, 'choose', T.choose + (R.options.length > 7 ? 10 : 0), () => startReveal(R));
  for (const b of inGame(R).filter((x) => x.bot)) later(R, 3000 + rnd(15000), () => botChoose(R, b));
}
function choose(R, p, id) {
  if (R.phase !== 'choose') throw new Error('Сейчас нельзя выбирать');
  if (!p.inGame) throw new Error('Вы не участвуете в этой партии');
  const o = R.options.find((x) => x.id === Number(id));
  if (!o) throw new Error('Нет такого варианта');
  if (o.authors.includes(p.id)) throw new Error('Это ваша брехня 😉 Ищите правду!');
  R.picks[p.id] = o.id;
  checkChoose(R);
}
function checkChoose(R) {
  if (R.phase === 'choose' && inGame(R).every((p) => R.picks[p.id])) endPhase(R);
}
function like(R, p, id) {
  if (!['choose', 'reveal'].includes(R.phase)) throw new Error('Сейчас нельзя');
  const o = R.options.find((x) => x.id === Number(id));
  if (!o) throw new Error('Нет такого варианта'); // лайк на правде не считается, но и не выдаёт её
  if (o.authors.includes(p.id)) throw new Error('Свою брехню лайкать нельзя 😄');
  if (R.likes[p.id] === o.id) delete R.likes[p.id]; else R.likes[p.id] = o.id;
}

function startReveal(R) {
  const m = mult(R), delta = {};
  for (const p of inGame(R)) delta[p.id] = 0;
  for (const [pid, oid] of Object.entries(R.picks)) {
    const p = byId(R, pid), o = R.options.find((x) => x.id === oid);
    if (!p || !o) continue;
    if (o.truth) { delta[p.id] = (delta[p.id] || 0) + PTS_TRUTH * m; p.stats.truths++; continue; }
    p.stats.fooledTimes++;
    for (const a of o.authors) { const A = byId(R, a); if (!A) continue; delta[a] = (delta[a] || 0) + PTS_FOOL * m; A.stats.fooled++; }
  }
  const likesBy = {};
  for (const oid of Object.values(R.likes)) likesBy[oid] = (likesBy[oid] || 0) + 1;
  for (const o of R.options) {
    o.likes = o.truth ? 0 : likesBy[o.id] || 0;
    for (const a of o.authors) { const A = byId(R, a); if (A) A.stats.likes += o.likes; }
    if (!o.truth && !o.house && o.authors.length) R.allLies.push({ text: o.text, authors: o.authors, likes: o.likes, q: R.q.q });
  }
  for (const [pid, d] of Object.entries(delta)) { const p = byId(R, pid); if (p) p.score += d; }
  R.delta = delta;
  const pickers = (o) => Object.entries(R.picks).filter(([, oid]) => oid === o.id).map(([pid]) => Number(pid));
  const lies = R.options.filter((o) => !o.truth && pickers(o).length).sort((a, b) => pickers(a).length - pickers(b).length);
  const truth = R.options.find((o) => o.truth);
  R.reveal = [...lies, truth].map((o) => ({ id: o.id, text: o.text, truth: o.truth, house: o.house, authors: o.authors, pickers: pickers(o), likes: o.likes }));
  R.unpicked = R.options.filter((o) => !o.truth && !pickers(o).length && !o.house).map((o) => ({ text: o.text, authors: o.authors, likes: o.likes }));
  phase(R, 'reveal', lies.length * T.step + T.truth, () => phase(R, 'scores', T.scores, () => nextQuestion(R)));
}

function finish(R) {
  clearTimeout(R.timer); R.onEnd = null;
  const ps = inGame(R).concat(R.players.filter((p) => p.inGame && p.gone));
  const ranking = ps.map((p) => ({ id: p.id, name: p.name, color: p.color, bot: !!p.bot, score: p.score })).sort((a, b) => b.score - a.score);
  const titles = [];
  const top = (f) => ps.slice().sort((a, b) => f(b) - f(a))[0];
  const add = (icon, title, p, why) => { if (p) titles.push({ icon, title, id: p.id, name: p.name, color: p.color, why }); };
  const fo = top((p) => p.stats.fooled); if (fo && fo.stats.fooled) add('🤥', 'Главный брехун', fo, `обманул(а) ${fo.stats.fooled} раз`);
  const tr = top((p) => p.stats.truths); if (tr && tr.stats.truths) add('🔍', 'Детектор лжи', tr, `нашёл(ла) правду ${tr.stats.truths} раз`);
  const lk = top((p) => p.stats.likes); if (lk && lk.stats.likes) add('😂', 'Народный любимец', lk, `${lk.stats.likes} 😂 за брехню`);
  const gu = top((p) => p.stats.fooledTimes); if (gu && gu.stats.fooledTimes) add('🙈', 'Самый доверчивый', gu, `поверил(а) брехне ${gu.stats.fooledTimes} раз`);
  const op = top((p) => p.stats.oops); if (op && op.stats.oops) add('🤦', 'Честный по ошибке', op, `случайно написал(а) правду ${op.stats.oops} раз`);
  const best = R.allLies.slice().sort((a, b) => b.likes - a.likes)[0];
  R.winner = { ranking, titles, winners: ranking.filter((x) => x.score === ranking[0].score).map((x) => x.id), best: best && best.likes ? best : null };
  R.phase = 'end'; R.endsAt = 0;
}

// ——— боты ———
function botWrite(R, b) {
  if (R.phase !== 'write' || R.subs[b.id]) return;
  const taken = new Set(Object.values(R.subs).map(norm));
  const free = R.q.lies.filter((l) => !taken.has(norm(l)));
  R.subs[b.id] = display(free.length ? pick(free) : pick(R.q.lies) + '?');
  checkWrite(R);
}
function botChoose(R, b) {
  if (R.phase !== 'choose' || R.picks[b.id]) return;
  const ok = R.options.filter((o) => !o.authors.includes(b.id));
  const truth = ok.find((o) => o.truth);
  R.picks[b.id] = (truth && rf() < 0.4 ? truth : pick(ok)).id;
  if (ok.length && rf() < 0.35) R.likes[b.id] = pick(ok).id;
  checkChoose(R);
}

// ——— состояние ———
function baseState(R) {
  const s = {
    game: 'brehnya', room: R.code, phase: R.phase, now: Date.now(), endsAt: R.paused ? Date.now() + R.paused.left : R.endsAt || 0, phaseLen: R.phaseLen || 0, paused: !!R.paused,
    settings: R.settings, qi: R.qi ?? -1, total: R.qList ? R.qList.length : R.settings.questions, double: R.qList ? mult(R) === 2 : false,
    players: R.players.filter((p) => !p.gone).map((p) => ({ id: p.id, name: p.name, color: p.color, online: p.bot || p.streams.size > 0, bot: !!p.bot, inGame: !!p.inGame, score: p.score || 0,
      done: R.phase === 'write' ? !!(R.subs && R.subs[p.id]) : R.phase === 'choose' ? !!(R.picks && R.picks[p.id]) : false })),
    q: R.q && R.phase !== 'lobby' && R.phase !== 'end' ? { q: R.q.q } : null,
    options: R.phase === 'choose' ? R.options.map((o) => ({ id: o.id, text: o.text })) : [],
    winner: R.winner || null, step: T.step, truthStep: T.truth,
  };
  if (R.phase === 'reveal' || R.phase === 'scores') { s.reveal = R.reveal; s.delta = R.delta; s.answer = display(R.q.a); s.unpicked = R.unpicked; }
  return s;
}
function tvState(R) { const s = baseState(R); s.info = H.netInfo(); s.qCount = D.QUESTIONS.length; return s; }
function phoneState(R, p) {
  const s = baseState(R);
  s.me = {
    id: p.id, name: p.name, color: p.color, isAdmin: R.players.filter((x) => !x.bot && !x.gone)[0] === p, inGame: !!p.inGame, score: p.score || 0,
    sub: R.subs ? R.subs[p.id] || '' : '', pick: R.picks ? R.picks[p.id] || 0 : 0, like: R.likes ? R.likes[p.id] || 0 : 0,
    own: R.phase === 'choose' ? R.options.filter((o) => o.authors.includes(p.id)).map((o) => o.id) : [],
  };
  return s;
}

// ——— игроки ———
function join(R, name) {
  name = String(name || '').trim().slice(0, 14);
  if (!name) throw new Error('Введите имя');
  const same = R.players.find((p) => !p.gone && p.name.toLowerCase() === name.toLowerCase());
  if (same) { if (same.bot) throw new Error('Это имя занято ботом'); if (same.streams.size > 0) throw new Error('Это имя уже занято'); return same; }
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
  checkWrite(R); checkChoose(R);
}
function togglePause(R) {
  if (R.paused) { const left = Math.max(R.phase === 'reveal' ? 0 : 3000, R.paused.left); R.paused = null; R.endsAt = Date.now() + left; arm(R); return; }
  if (['lobby', 'end'].includes(R.phase)) throw new Error('Сейчас нечего ставить на паузу');
  R.paused = { left: Math.max(0, (R.endsAt || 0) - Date.now()) };
  clearTimeout(R.timer);
}

function act(R, body) {
  const isTv = body.tv === true;
  const p = body.token ? R.players.find((x) => x.token === body.token && !x.gone) : null;
  if (!isTv && !p) throw new Error('Вы не в игре — переподключитесь');
  const admin = isTv || (p && R.players.filter((x) => !x.bot && !x.gone)[0] === p);
  if (body.type === 'pause') { if (!isTv) throw new Error('Пауза — с главного экрана'); togglePause(R); broadcast(R); return; }
  if (R.paused && !['kick', 'lobby', 'leave'].includes(body.type)) throw new Error('Игра на паузе — подождите');
  switch (body.type) {
    case 'settings': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Нельзя');
      const v = body.value || {};
      if ([5, 7, 10].includes(Number(v.questions))) R.settings.questions = Number(v.questions);
      if ([45, 60, 90].includes(Number(v.write))) R.settings.write = Number(v.write);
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
    case 'more': if (!isTv || !['write', 'choose'].includes(R.phase)) throw new Error('Нельзя'); R.endsAt += 30000; R.phaseLen += 30; arm(R); break;
    case 'submit': submit(R, p, body.text); break;
    case 'choose': choose(R, p, body.id); break;
    case 'like': like(R, p, body.id); break;
    case 'addBot': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Ботов добавляют в лобби');
      if (R.players.filter((x) => !x.gone).length >= MAX_PLAYERS) throw new Error('Мест нет');
      const used = new Set(R.players.map((x) => x.name)), usedC = new Set(R.players.filter((x) => !x.gone).map((x) => x.color));
      const name = BOT_NAMES.find((n) => !used.has(n));
      if (!name) throw new Error('Все боты уже за столом');
      R.players.push({ id: nextId++, token: null, name, color: COLORS.find((c) => !usedC.has(c)) || pick(COLORS), streams: new Set(), bot: true, score: 0 });
      break;
    }
    case 'kick': { if (!isTv) throw new Error('Нет прав'); const k = byId(R, body.id); if (k) removePlayer(R, k); break; }
    case 'leave':
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Выйти можно только до начала');
      removePlayer(R, p); break;
    case 'debug':
      if (process.env.SUB_DEBUG !== '1') throw new Error('Нельзя');
      if (body.what === 'fast') { T.choose = Number(body.choose) || 5; T.scores = Number(body.scores) || 2; T.step = Number(body.step) || 1; T.truth = Number(body.truth) || 2; if (body.write) R.settings.write = Number(body.write); }
      break;
    default: throw new Error('Неизвестное действие');
  }
  broadcast(R);
}

// ——— HTTP ———
const SSE_HEAD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' };
async function handle(req, res, u) {
  const p = u.pathname;
  if (req.method === 'GET' && p === '/brehnya/events') {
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
  if (req.method === 'GET' && p === '/brehnya/api/players') {
    const R = getRoom(u.searchParams.get('room'));
    if (!R) { H.json(res, 404, { error: 'Комната не найдена' }); return true; }
    H.json(res, 200, { phase: R.phase, players: R.players.filter((x) => !x.gone && !x.bot).map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    return true;
  }
  if (req.method === 'POST' && p === '/brehnya/api/rejoin') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    const pl = R.players.find((x) => x.id === Number(body.id) && !x.gone && !x.bot);
    if (!pl) throw new Error('Такого игрока уже нет в игре');
    pl.token = token();
    for (const r of pl.streams) { sendTo(r, { replaced: true }); try { r.end(); } catch { /* */ } }
    pl.streams.clear();
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/brehnya/api/join') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    if (R.phase !== 'lobby' && R.phase !== 'end') { const same = R.players.find((x) => !x.gone && !x.bot && x.name.toLowerCase() === String(body.name || '').trim().toLowerCase()); if (!same) throw new Error('Игра уже идёт — дождитесь следующей партии'); }
    const pl = join(R, body.name);
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/brehnya/api/act') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Игра не найдена — возможно, сервер перезапускался. Обновите страницу.');
    act(R, body);
    H.json(res, 200, { ok: true });
    return true;
  }
  return false;
}

module.exports = { init, handle, hasRoom, _isTruth: isTruth, _display: display };
