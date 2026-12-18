'use strict';
// «Испорченный телефон» с рисунками. Экран: /draw/tv   Телефоны: /draw?r=КОД

const crypto = require('crypto');

const rnd = (n) => crypto.randomInt(n);
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_PLAYERS = 16;
const MIN_PLAYERS = 3;
const COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#b388ff', '#ff924c', '#00b4d8', '#f15bb5', '#4cc9f0', '#c5ca30', '#9d8189', '#ff8fab', '#52b788', '#e9c46a', '#6d6875', '#e76f51'];
const SPEED = { fast: { write: 30, draw: 60, guess: 30 }, normal: { write: 45, draw: 90, guess: 40 }, slow: { write: 60, draw: 150, guess: 60 } };
const GRACE = 2500;          // после конца шага ждём автоотправку с телефонов
const MAX_IMG = 450 * 1024;
const REACTIONS = ['😂', '🤣', '😱', '🤯', '👏', '🔥', '🤔', '💩'];

const PROMPTS = [
  'Кот-космонавт ест борщ', 'Бабушка катается на сноуборде', 'Пингвин в отпуске на Бали', 'Робот влюбился в тостер', 'Динозавр учится играть на скрипке',
  'Жираф застрял в лифте', 'Улитка обгоняет гепарда', 'Медведь продаёт мёд в интернете', 'Привидение боится темноты', 'Корова на самокате',
  'Слон на диете', 'Пират потерял карту в метро', 'Таракан-супергерой', 'Морж загорает на пляже', 'Бабушка-ниндзя',
  'Тролль на собеседовании', 'Летающий холодильник', 'Утка в смокинге', 'Дракон чистит зубы', 'Капитан подлодки ловит рыбу удочкой',
  'Шпион прячется в кастрюле', 'Енот ворует пиццу', 'Человек-пельмень', 'Кактус хочет обниматься', 'Сова на ночной смене',
  'Хомяк качается в спортзале', 'Лось на коньках', 'Кенгуру ходит по магазинам', 'Инопланетянин впервые видит снег', 'Свинья-копилка разбогатела',
  'Рыцарь боится мышей', 'Повар жонглирует блинами', 'Тигр на массаже', 'Собака ведёт машину', 'Огурец на дискотеке',
  'Мумия на пляже', 'Вампир у стоматолога', 'Козёл играет в футбол', 'Носорог в балетной пачке', 'Картошка смотрит сериал',
  'Пчела на больничном', 'Снеговик в сауне', 'Белка копит на квартиру', 'Краб танцует сальсу', 'Будильник убегает от хозяина',
  'Черепаха-курьер', 'Лягушка едет в маршрутке', 'Ворона на совещании', 'Бегемот на батуте', 'Попугай-переводчик',
  'Кит принимает ванну', 'Гном-байкер', 'Ведьма летит на пылесосе', 'Мышь пугает слона', 'Арбуз на велосипеде',
  'Тостер работает диджеем', 'Осьминог моет посуду', 'Сосиска занимается йогой', 'Акула боится воды', 'Бутерброд падает маслом вверх',
];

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
    settings: { speed: 'normal', length: 0 }, // length 0 = весь круг
    order: [], chains: [], step: 0, steps: 0, endsAt: 0, subs: {}, images: new Map(), timer: null,
    reveal: { chain: 0, item: 0 }, likes: {}, results: null,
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

const byId = (R, id) => R.players.find((p) => p.id === Number(id));
const kindOf = (s) => (s === 0 ? 'write' : s % 2 ? 'draw' : 'guess');
const N = (R) => R.order.length;
const chainFor = (R, pid, s) => { const i = R.order.indexOf(pid); return i < 0 ? -1 : ((i - s) % N(R) + N(R)) % N(R); };
const workerFor = (R, c, s) => R.order[(c + s) % N(R)];
const active = (R, pid) => !!byId(R, pid);
const imgUrl = (R, id) => `/draw/img/${R.code}/${id}`;
const itemView = (R, it) => (it ? { kind: it.kind, by: it.by, byName: it.byName, text: it.text, img: it.img ? imgUrl(R, it.img) : null, skip: !!it.skip, key: it.key } : null);

// ——— состояние ———
function baseState(R) {
  const s = {
    game: 'draw', room: R.code, phase: R.phase, now: Date.now(), endsAt: R.endsAt, paused: !!R.paused, settings: R.settings,
    step: R.step, steps: R.steps, kind: R.phase === 'play' ? kindOf(R.step) : null,
    players: R.players.map((p) => ({ id: p.id, name: p.name, color: p.color, online: p.streams.size > 0, done: R.phase === 'play' ? !!R.subs[p.id] || !R.order.includes(p.id) : undefined, inGame: R.order.includes(p.id) })),
    chainsCount: R.chains.length,
  };
  if (R.phase === 'reveal' || R.phase === 'end') {
    const ch = R.chains[R.reveal.chain];
    s.reveal = {
      chain: R.reveal.chain, item: R.reveal.item, total: ch ? ch.items.length : 0,
      owner: ch ? ch.owner : null, ownerName: ch ? ch.ownerName : '',
      items: ch ? ch.items.slice(0, R.reveal.item + 1).map((it) => ({ ...itemView(R, it), likes: (R.likes[it.key] || new Set()).size })) : [],
      last: R.reveal.chain >= R.chains.length - 1 && ch && R.reveal.item >= ch.items.length - 1,
    };
  }
  if (R.phase === 'end') s.results = R.results;
  return s;
}
function tvState(R) { const s = baseState(R); s.info = H.netInfo(); return s; }
function phoneState(R, p) {
  const s = baseState(R);
  s.me = { id: p.id, name: p.name, color: p.color, isAdmin: R.players[0] === p };
  if (R.phase === 'play' && R.order.includes(p.id)) {
    const c = chainFor(R, p.id, R.step);
    const prev = R.step > 0 ? R.chains[c].items[R.step - 1] : null;
    s.task = { kind: kindOf(R.step), done: !!R.subs[p.id], prev: itemView(R, prev), chain: c, suggest: kindOf(R.step) === 'write' ? (p.suggest || []) : undefined };
  }
  if (s.reveal) {
    const cur = s.reveal.items[s.reveal.items.length - 1];
    s.reveal.myLike = cur ? (R.likes[cur.key] || new Set()).has(p.id) : false;
  }
  s.reactions = REACTIONS;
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

function later(R, ms, fn) { clearTimeout(R.timer); ms = Math.max(0, ms); if (R.paused) { R.paused.fn = fn; R.paused.left = ms; return; } R.pend = { fn, due: Date.now() + ms }; R.timer = setTimeout(() => { R.pend = null; try { fn(); broadcast(R); } catch (e) { console.error(e); } }, ms); }

// ——— ход игры ———
function startGame(R) {
  const ps = R.players;
  if (ps.length < MIN_PLAYERS) throw new Error(`Нужно минимум ${MIN_PLAYERS} игрока`);
  R.order = shuffle(ps.map((p) => p.id));
  const n = R.order.length;
  R.steps = R.settings.length ? Math.min(n, R.settings.length) : n;
  R.chains = R.order.map((id) => ({ owner: id, ownerName: byId(R, id).name, items: [] }));
  R.images.clear(); R.likes = {}; R.results = null;
  R.reveal = { chain: 0, item: 0 };
  R.phase = 'play';
  startStep(R, 0);
}

function startStep(R, s) {
  R.step = s; R.subs = {};
  if (kindOf(s) === 'write') { const pool = shuffle(PROMPTS.slice()); R.players.forEach((p, i) => { p.suggest = pool.slice((i * 5) % pool.length, (i * 5) % pool.length + 5); }); }
  const secs = SPEED[R.settings.speed][kindOf(s)];
  R.endsAt = Date.now() + secs * 1000;
  // ушедшие игроки — сразу «пропуск»
  for (const pid of R.order) if (!active(R, pid)) fillSkip(R, pid);
  if (allDone(R)) return nextStep(R);
  later(R, secs * 1000 + GRACE, () => { for (const pid of R.order) if (!R.subs[pid]) fillSkip(R, pid); nextStep(R); });
}

function fillSkip(R, pid) {
  if (R.subs[pid]) return;
  const c = chainFor(R, pid, R.step);
  const p = byId(R, pid);
  const kind = kindOf(R.step);
  const it = { kind: kind === 'draw' ? 'img' : 'text', by: pid, byName: p ? p.name : '…', skip: true, key: `${c}-${R.step}` };
  if (kind === 'write') it.text = pick(PROMPTS); // не успел придумать — фраза от игры
  else if (kind === 'guess') it.text = '🤷 (не успел(а) угадать)';
  R.chains[c].items[R.step] = it;
  R.subs[pid] = true;
}

const allDone = (R) => R.order.every((pid) => R.subs[pid]);

function nextStep(R) {
  clearTimeout(R.timer);
  if (R.step + 1 < R.steps) return startStep(R, R.step + 1);
  R.phase = 'reveal'; R.endsAt = 0;
  R.reveal = { chain: 0, item: 0 };
}

function submit(R, p, body) {
  if (R.phase !== 'play' || !R.order.includes(p.id)) throw new Error('Сейчас нечего сдавать');
  if (R.subs[p.id]) throw new Error('Уже отправлено');
  const c = chainFor(R, p.id, R.step);
  const kind = kindOf(R.step);
  const it = { by: p.id, byName: p.name, key: `${c}-${R.step}` };
  if (kind === 'draw') {
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.img || ''));
    if (!m) throw new Error('Не удалось отправить рисунок');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > MAX_IMG) throw new Error('Рисунок слишком большой');
    const id = crypto.randomBytes(8).toString('hex');
    R.images.set(id, { buf, type: 'image/' + m[1] });
    Object.assign(it, { kind: 'img', img: id, blank: !!body.blank });
  } else {
    let text = String(body.text || '').trim().slice(0, 100);
    if (!text) { if (kind === 'write') text = pick(PROMPTS); else throw new Error('Напишите, что вы видите'); }
    Object.assign(it, { kind: 'text', text });
  }
  R.chains[c].items[R.step] = it;
  R.subs[p.id] = true;
  if (allDone(R)) nextStep(R);
}

function advanceReveal(R) {
  const ch = R.chains[R.reveal.chain];
  if (!ch) return finish(R);
  if (R.reveal.item < ch.items.length - 1) R.reveal.item++;
  else if (R.reveal.chain < R.chains.length - 1) R.reveal = { chain: R.reveal.chain + 1, item: 0 };
  else finish(R);
}

function finish(R) {
  R.phase = 'end';
  const all = [];
  R.chains.forEach((ch) => ch.items.forEach((it) => all.push({ ...itemView(R, it), likes: (R.likes[it.key] || new Set()).size, owner: ch.ownerName })));
  const pics = all.filter((x) => x.kind === 'img' && !x.skip).sort((a, b) => b.likes - a.likes);
  const byArtist = {};
  for (const x of all) if (x.kind === 'img') byArtist[x.byName] = (byArtist[x.byName] || 0) + x.likes;
  let artist = null;
  for (const [name, n] of Object.entries(byArtist)) if (n > 0 && (!artist || n > artist.likes)) artist = { name, likes: n };
  const texts = all.filter((x) => x.kind === 'text' && !x.skip).sort((a, b) => b.likes - a.likes);
  R.results = { top: pics.slice(0, 3), artist, topText: texts[0] && texts[0].likes ? texts[0] : null, totalLikes: all.reduce((n, x) => n + x.likes, 0) };
  R.reveal = { chain: Math.max(0, R.chains.length - 1), item: Math.max(0, (R.chains[R.chains.length - 1] || { items: [1] }).items.length - 1) };
}

// ——— действия ———
function join(R, name) {
  name = String(name || '').trim().slice(0, 14);
  if (!name) throw new Error('Введите имя');
  const same = R.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (same) { if (same.streams.size > 0) throw new Error('Это имя уже занято'); return same; }
  if (R.players.length >= MAX_PLAYERS) throw new Error('Мест нет');
  const used = new Set(R.players.map((p) => p.color));
  const p = { id: nextId++, token: token(), name, color: COLORS.find((c) => !used.has(c)) || pick(COLORS), streams: new Set(), lastReact: 0 };
  R.players.push(p);
  return p;
}

function removePlayer(R, p) {
  for (const r of p.streams) { sendTo(r, { kicked: true }); try { r.end(); } catch { /* */ } }
  R.players = R.players.filter((x) => x !== p);
  if (R.phase === 'play' && R.order.includes(p.id)) { fillSkip(R, p.id); if (allDone(R)) nextStep(R); }
}

// ——— пауза ———
function togglePause(R) {
  if (R.paused) {
    const pz = R.paused, dt = Date.now() - pz.at;
    R.paused = null;
    if (R.endsAt) R.endsAt += dt;
    if (R.lot && R.lot.endsAt) R.lot.endsAt += dt;
    if (pz.fn) later(R, Math.max(2500, pz.left), pz.fn);
    return;
  }
  if (['lobby', 'end'].includes(R.phase)) throw new Error('Сейчас нечего ставить на паузу');
  R.paused = { at: Date.now(), left: R.pend ? Math.max(0, R.pend.due - Date.now()) : 0, fn: R.pend ? R.pend.fn : null };
  clearTimeout(R.timer);
}
function act(R, body) {
  const isTv = body.tv === true;
  const p = body.token ? R.players.find((x) => x.token === body.token) : null;
  if (!isTv && !p) throw new Error('Вы не в игре — переподключитесь');
  const admin = isTv || (p && R.players[0] === p);
  if (body.type === 'pause') { if (!isTv) throw new Error('Пауза — с главного экрана'); togglePause(R); broadcast(R); return; }
  if (R.paused && !['letter', 'kick', 'lobby', 'settings', 'react', 'leave', 'reaction'].includes(body.type)) throw new Error('Игра на паузе — подождите');
  if (body.type === 'lobby' && R.paused) R.paused = null;
  const now = Date.now();
  switch (body.type) {
    case 'react': {
      if (!p || now - (p.lastReact || 0) < 600 || !REACTIONS.includes(body.e)) return;
      p.lastReact = now;
      for (const r of R.tv) sendTo(r, { react: { id: p.id, name: p.name, color: p.color, e: body.e } });
      return;
    }
    case 'settings': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Нельзя');
      const v = body.value || {};
      if (v.speed && SPEED[v.speed]) R.settings.speed = v.speed;
      if (v.length !== undefined) R.settings.length = [0, 4, 6, 8].includes(Number(v.length)) ? Number(v.length) : 0;
      break;
    }
    case 'start':
      if (!admin && !(p && R.phase === 'lobby')) throw new Error('Нет прав');
      if (R.phase === 'play' || R.phase === 'reveal') throw new Error('Игра уже идёт');
      startGame(R); break;
    case 'lobby':
      if (!admin) throw new Error('Нет прав');
      clearTimeout(R.timer); R.phase = 'lobby'; R.endsAt = 0; R.order = []; R.chains = []; R.images.clear();
      break;
    case 'submit': submit(R, p, body); break;
    case 'next': {
      if (R.phase !== 'reveal') throw new Error('Сейчас нельзя');
      const ch = R.chains[R.reveal.chain];
      if (!(admin || (p && ch && ch.owner === p.id))) throw new Error('Листает автор цепочки или главный экран');
      advanceReveal(R); break;
    }
    case 'nextChain': {
      if (R.phase !== 'reveal' || !admin) throw new Error('Нельзя');
      if (R.reveal.chain < R.chains.length - 1) R.reveal = { chain: R.reveal.chain + 1, item: 0 }; else finish(R);
      break;
    }
    case 'like': {
      if (R.phase !== 'reveal' || !p) return;
      const ch = R.chains[R.reveal.chain]; const it = ch && ch.items[R.reveal.item];
      if (!it || it.by === p.id) throw new Error('За свой шаг голосовать нельзя');
      const set = R.likes[it.key] || (R.likes[it.key] = new Set());
      if (set.has(p.id)) set.delete(p.id); else set.add(p.id);
      break;
    }
    case 'skipStep': // главный экран: не ждать
      if (!admin || R.phase !== 'play') throw new Error('Нельзя');
      for (const pid of R.order) if (!R.subs[pid]) fillSkip(R, pid);
      nextStep(R); break;
    case 'kick': {
      if (!isTv) throw new Error('Нет прав');
      const k = byId(R, body.id); if (k) removePlayer(R, k); break;
    }
    case 'leave':
      if (R.phase === 'play' || R.phase === 'reveal') throw new Error('Выйти можно только до начала');
      removePlayer(R, p); break;
    default: throw new Error('Неизвестное действие');
  }
  broadcast(R);
}

// ——— HTTP ———
const SSE_HEAD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' };
async function handle(req, res, u) {
  const p = u.pathname;
  let m;
  if (req.method === 'GET' && (m = /^\/draw\/img\/([A-Z]{4})\/([a-f0-9]{16})$/.exec(p))) {
    const R = rooms.get(m[1]); const img = R && R.images.get(m[2]);
    if (!img) { res.writeHead(404); res.end(); return true; }
    res.writeHead(200, { 'Content-Type': img.type, 'Cache-Control': 'private, max-age=86400' });
    res.end(img.buf);
    return true;
  }
  if (req.method === 'GET' && p === '/draw/events') {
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
  if (req.method === 'GET' && p === '/draw/api/players') { // список для экрана «Вы кто-то из них?»
    const R = getRoom(u.searchParams.get('room'));
    if (!R) { H.json(res, 404, { error: 'Комната не найдена' }); return true; }
    H.json(res, 200, { phase: R.phase, players: R.players.map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    return true;
  }
  if (req.method === 'POST' && p === '/draw/api/rejoin') { // вернуться в игру за выбранного игрока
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
  if (req.method === 'POST' && p === '/draw/api/join') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    if (R.phase === 'play' || R.phase === 'reveal') { const same = R.players.find((x) => x.name.toLowerCase() === String(body.name || '').trim().toLowerCase()); if (!same) throw new Error('Игра уже идёт — дождитесь следующего круга'); }
    const pl = join(R, body.name);
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/draw/api/act') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Игра не найдена — возможно, сервер перезапускался. Обновите страницу.');
    act(R, body);
    H.json(res, 200, { ok: true });
    return true;
  }
  return false;
}

module.exports = { init, handle, hasRoom, PROMPTS };
