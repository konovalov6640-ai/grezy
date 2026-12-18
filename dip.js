'use strict';
// «Альянсы» — короткая игра в духе «Дипломатии». Экран: /dip/tv   Телефоны: /dip?r=КОД
// Переговоры → тайные одновременные приказы (стоять / идти / поддержать) → бой → крепости.

const crypto = require('crypto');

const rnd = (n) => crypto.randomInt(n);
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MIN_PLAYERS = 3, MAX_PLAYERS = 8, RADIUS = 4;
const COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#b388ff', '#ff924c', '#00b4d8', '#f15bb5'];
const SPEED = {
  fast: { talk: 60, orders: 40, result: 8 },
  normal: { talk: 90, orders: 60, result: 10 },
  slow: { talk: 150, orders: 90, result: 12 },
};
const BOT_NAMES = ['Бот Барбаросса', 'Бот Чингисхан', 'Бот Цезарь', 'Бот Наполеон', 'Бот Клеопатра', 'Бот Александр', 'Бот Ришелье'];
const NAMES = [
  'Ясень', 'Камыши', 'Вереск', 'Брод', 'Дубрава', 'Овраг', 'Мельница', 'Пристань', 'Курган', 'Ольха', 'Сосны', 'Ручей',
  'Холмы', 'Перевал', 'Топи', 'Луга', 'Заречье', 'Каменка', 'Рябина', 'Росток', 'Липки', 'Омут', 'Гарь', 'Пасека',
  'Утёс', 'Ключи', 'Бор', 'Поляна', 'Кедры', 'Тополя', 'Межа', 'Ветряк', 'Лисий Лог', 'Медвежий Угол', 'Тихий Плёс', 'Старый Мост',
  'Красный Яр', 'Белый Ключ', 'Ковыль', 'Черёмуха', 'Песчанка', 'Гнездо', 'Пруд', 'Мох', 'Осока', 'Шиповник', 'Жёлудь', 'Лощина',
  'Выселки', 'Сокол', 'Орешник', 'Клевер', 'Ракита', 'Плотина', 'Сторожка', 'Сенокос', 'Глина', 'Подкова', 'Вышка', 'Кузня',
  'Мята', 'Тын', 'Лучина', 'Затон',
];

let H = null;
let otherTaken = () => false;
const rooms = new Map();
let nextId = 1, unitId = 1, offerId = 1;

function init(helpers) { H = helpers; otherTaken = helpers.codeTaken || otherTaken; }
const norm = (c) => String(c || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
function hasRoom(c) { return rooms.has(norm(c)); }
function makeCode() { for (;;) { let c = ''; for (let i = 0; i < 4; i++) c += ABC[rnd(ABC.length)]; if (!rooms.has(c) && !otherTaken(c)) return c; } }
function createRoom(code) {
  code = norm(code);
  if (code.length !== 4 || rooms.has(code) || otherTaken(code)) code = makeCode();
  const R = { code, tv: new Set(), lastActive: Date.now(), phase: 'lobby', players: [], settings: { speed: 'normal', turns: 8, letters: true }, timer: null, feed: [], log: [] };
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
const sp = (R) => SPEED[R.settings.speed] || SPEED.normal;
function log(R, text) { R.log.push({ t: Date.now(), text }); if (R.log.length > 40) R.log.shift(); }

// ——— гекс-карта ———
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const key = (q, r) => `${q},${r}`;
const dist = (a, b) => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
function ring(rad) {
  const out = [];
  let q = DIRS[4][0] * rad, r = DIRS[4][1] * rad;
  for (let d = 0; d < 6; d++) for (let k = 0; k < rad; k++) { out.push({ q, r }); q += DIRS[d][0]; r += DIRS[d][1]; }
  return out;
}
function buildMap(n) {
  const regions = {};
  const names = shuffle(NAMES.slice());
  let ni = 0;
  for (let q = -RADIUS; q <= RADIUS; q++) for (let r = -RADIUS; r <= RADIUS; r++) {
    if (Math.abs(q + r) > RADIUS) continue;
    regions[key(q, r)] = { id: key(q, r), q, r, name: names[ni++ % names.length], castle: false, home: null, owner: null, adj: [] };
  }
  for (const g of Object.values(regions)) g.adj = DIRS.map(([dq, dr]) => key(g.q + dq, g.r + dr)).filter((k) => regions[k]);
  // столицы — равномерно по внешнему кольцу, вторая крепость — шаг к центру
  const outer = ring(RADIUS), off = rnd(outer.length);
  const homes = [];
  for (let i = 0; i < n; i++) {
    const h = outer[(off + Math.round((i * outer.length) / n)) % outer.length];
    const cap = regions[key(h.q, h.r)];
    const inner = cap.adj.map((k) => regions[k]).filter((g) => dist(g, { q: 0, r: 0 }) === RADIUS - 1 && !g.castle);
    const second = inner.length ? pick(inner) : regions[pick(cap.adj)];
    homes.push([cap.id, second.id]);
  }
  // нейтральные крепости: центр + n штук на кольце 2
  const neutral = [key(0, 0)];
  const r2 = ring(2), off2 = rnd(r2.length);
  for (let i = 0; i < n; i++) neutral.push(key(r2[(off2 + Math.round((i * r2.length) / n)) % r2.length].q, r2[(off2 + Math.round((i * r2.length) / n)) % r2.length].r));
  for (const k of neutral) regions[k].castle = true;
  return { regions, homes };
}

// ——— фазы ———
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

const alive = (R) => R.players.filter((p) => p.inGame && !p.out);
const unitsOf = (R, pid) => R.units.filter((u) => u.owner === pid);
const castlesOf = (R, pid) => Object.values(R.map.regions).filter((g) => g.castle && g.owner === pid);
const totalCastles = (R) => Object.values(R.map.regions).filter((g) => g.castle).length;

function startGame(R) {
  const ps = R.players.filter((p) => !p.gone);
  if (ps.length < MIN_PLAYERS) throw new Error(`Нужно минимум ${MIN_PLAYERS} игрока — можно добавить ботов`);
  if (!ps.some((p) => !p.bot)) throw new Error('Нужен хотя бы один живой игрок');
  if (ps.length > MAX_PLAYERS) throw new Error(`Максимум ${MAX_PLAYERS} игроков`);
  const order = shuffle(ps.slice());
  R.map = buildMap(order.length);
  R.units = [];
  order.forEach((p, i) => {
    p.inGame = true; p.out = false; p.inbox = []; p.lastMsg = 0; p.ready = false; p.seat = i;
    for (const k of R.map.homes[i]) { const g = R.map.regions[k]; g.castle = true; g.home = p.id; g.owner = p.id; R.units.push({ id: unitId++, owner: p.id, at: k }); }
  });
  R.players.forEach((p) => { if (!order.includes(p)) p.inGame = false; });
  R.turn = 0; R.orders = {}; R.result = null; R.winner = null; R.mail = []; R.feed = []; R.log = [];
  R.pacts = []; R.deals = []; R.offers = []; offerId = 1;
  for (const p of R.players) if (p.bot) { p.honesty = 0.55 + rnd(45) / 100; p.grudge = new Set(); }
  log(R, 'Королевства готовы к переговорам');
  startTurn(R);
}
function startTurn(R) {
  R.turn++;
  R.orders = {}; R.result = null;
  for (const p of R.players) p.ready = false;
  log(R, `Ход ${R.turn}`);
  phase(R, 'talk', sp(R).talk, () => startOrders(R));
  botsReady(R);
  R.pacts = (R.pacts || []).filter((x) => x.until >= R.turn || (x.broken && x.until >= R.turn - 1));
  R.deals = []; R.offers = [];
  if (R.turn > 1) botOffers(R);
}
function startOrders(R) {
  for (const p of R.players) p.ready = false;
  phase(R, 'orders', sp(R).orders, () => resolveTurn(R));
  for (const p of R.players) if (p.bot && p.inGame && !p.out) aiOrders(R, p);
  botsReady(R);
  checkReady(R);
}

// ——— приказы ———
function validOrder(R, u, o) {
  const g = R.map.regions[u.at];
  if (!o || o.type === 'hold') return { type: 'hold' };
  if (o.type === 'move') { if (g.adj.includes(o.to)) return { type: 'move', to: o.to }; return { type: 'hold' }; }
  if (o.type === 'support') {
    const from = String(o.from || ''), to = String(o.to || '');
    const target = R.units.find((x) => x.at === from);
    if (!target || target.id === u.id || !R.map.regions[to]) return { type: 'hold' };
    if (from === to) { if (g.adj.includes(from)) return { type: 'support', from, to }; return { type: 'hold' }; }
    if (g.adj.includes(to) && R.map.regions[from].adj.includes(to) && to !== u.at) return { type: 'support', from, to };
    return { type: 'hold' };
  }
  return { type: 'hold' };
}
function setOrders(R, p, orders) {
  if (R.phase !== 'orders' && R.phase !== 'talk') throw new Error('Сейчас приказы не принимаются');
  if (!p.inGame || p.out) throw new Error('Вы не участвуете');
  const mine = unitsOf(R, p.id);
  for (const u of mine) {
    const o = orders && orders[u.id];
    R.orders[u.id] = validOrder(R, u, o);
  }
}



// ——— договоры с ботами ———
const castlesN = (R, pid) => castlesOf(R, pid).length;
const pactBetween = (R, a, b) => (R.pacts || []).filter((x) => !x.broken && x.until >= R.turn && ((x.a === a && x.b === b) || (x.a === b && x.b === a)));
const atPeace = (R, a, b) => pactBetween(R, a, b).length > 0;
function feed(R, text) { R.feed.push({ t: Date.now(), kind: 'pact', text }); }
function botSay(R, bot, to, text, offer) {
  const msg = { from: bot.id, fromName: bot.name, text, t: Date.now() };
  if (offer) msg.offer = offer;
  to.inbox.push(msg);
  R.feed.push({ t: Date.now(), from: bot.id, to: to.id });
}
const leader = (R) => alive(R).map((p) => ({ p, c: castlesN(R, p.id) })).sort((a, b) => b.c - a.c)[0];
function addPact(R, a, b, type, target) {
  const until = R.turn + 3;
  R.pacts.push({ a, b, type, target: target || null, until, broken: false, by: null });
  const A = byId(R, a), B = byId(R, b);
  if (type === 'peace') feed(R, `🤝 ${A.name} и ${B.name}: мир до хода ${until}`);
  else feed(R, `⚔️ ${A.name} и ${B.name} — союз против ${byId(R, target).name} до хода ${until}`);
  log(R, type === 'peace' ? `${A.name} и ${B.name} заключили мир` : `${A.name} и ${B.name} объединились против ${byId(R, target).name}`);
}
function decide(R, bot, human, kind, extra) {
  const bc = castlesN(R, bot.id), hc = castlesN(R, human.id), L = leader(R);
  if (bot.grudge.has(human.id)) return [false, 'Ты уже однажды нарушил слово. Больше не верю.'];
  if (kind === 'peace') {
    if (atPeace(R, bot.id, human.id)) return [false, 'Мы и так в мире.'];
    if (hc >= bc + 3 && L && L.p.id === human.id) return [false, 'Ты слишком силён — твой мир мне не нужен.'];
    return rnd(100) < 75 ? [true, `Мир! Мои воины не тронут твои земли до хода ${R.turn + 3}.`] : [false, 'Пожалуй, нет. Мне нужны твои крепости.'];
  }
  if (kind === 'war') {
    const t = byId(R, extra.target);
    if (!t || t.id === bot.id || t.id === human.id || !t.inGame || t.out) return [false, 'Против кого?'];
    if (atPeace(R, bot.id, t.id)) return [false, `С ${t.name} у меня мир.`];
    const tc = castlesN(R, t.id);
    if (tc >= bc || (L && L.p.id === t.id)) return [true, `Вместе против ${t.name}! До хода ${R.turn + 3} я бью его крепости и не трогаю твои.`];
    return rnd(100) < 40 ? [true, `Ладно, ${t.name} мне тоже мешает. До хода ${R.turn + 3}.`] : [false, `${t.name} мне не враг.`];
  }
  if (kind === 'support') {
    const u = R.units.find((x) => x.at === extra.from && x.owner === human.id);
    const reg = R.map.regions;
    if (!u || !reg[extra.to] || !reg[extra.from].adj.includes(extra.to)) return [false, 'Не понял, куда ты бьёшь.'];
    const occ = R.units.find((x) => x.at === extra.to);
    if (occ && occ.owner === bot.id) return [false, 'Бить по моему же отряду? Нет уж.'];
    if (reg[extra.to].castle && reg[extra.to].owner === bot.id) return [false, 'Это моя крепость!'];
    const helper = R.units.find((x) => x.owner === bot.id && x.at !== extra.to && reg[x.at].adj.includes(extra.to));
    if (!helper) return [false, 'Мои отряды туда не дотянутся.'];
    if (hc >= bc + 3) return [false, 'Помогать сильнейшему? Ищи другого.'];
    return rnd(100) < (atPeace(R, bot.id, human.id) ? 90 : 65) ? [true, `Хорошо, поддержу твой удар в «${reg[extra.to].name}».`] : [false, 'Не в этот раз — мои отряды заняты.'];
  }
  return [false, '…'];
}
function propose(R, human, bot, body) {
  if (!['talk', 'orders'].includes(R.phase)) throw new Error('Предлагать можно во время переговоров и приказов');
  if (!bot || !bot.bot || !bot.inGame || bot.out) throw new Error('Выберите бота');
  const kind = body.kind;
  if (!['peace', 'support', 'war'].includes(kind)) throw new Error('Неизвестное предложение');
  if ((human.lastProp || 0) > Date.now() - 2500) throw new Error('Не так часто — бот ещё думает');
  human.lastProp = Date.now();
  const reg = R.map.regions;
  const what = kind === 'peace' ? 'Предлагаю мир на 3 хода' : kind === 'war' ? `Давай вместе против ${(byId(R, body.target) || {}).name || '?'}` : `Поддержи мой удар: «${(reg[body.from] || {}).name}» → «${(reg[body.to] || {}).name}»`;
  human.inbox.push({ to: bot.id, toName: bot.name, text: what, t: Date.now(), mine: true });
  R.feed.push({ t: Date.now(), from: human.id, to: bot.id });
  setTimeout(() => {
    if (!R.map || R.phase === 'end' || R.phase === 'lobby') return;
    const [yes, text] = decide(R, bot, human, kind, body);
    if (yes) {
      if (kind === 'peace') addPact(R, bot.id, human.id, 'peace');
      if (kind === 'war') addPact(R, bot.id, human.id, 'war', Number(body.target));
      if (kind === 'support') R.deals.push({ bot: bot.id, human: human.id, from: body.from, to: body.to, turn: R.turn });
    }
    botSay(R, bot, human, (yes ? '✅ ' : '❌ ') + text);
    if (R.phase === 'orders' && kind === 'support' && yes) aiOrders(R, bot);
    broadcast(R);
  }, 1200 + rnd(1500));
}
// боты сами предлагают: мир слабому соседу или союз против лидера
function botOffers(R) {
  const L = leader(R);
  for (const bot of R.players.filter((p) => p.bot && p.inGame && !p.out)) {
    if (rnd(100) > 30) continue;
    const humans = alive(R).filter((p) => !p.bot && !p.gone && !atPeace(R, bot.id, p.id) && !bot.grudge.has(p.id));
    if (!humans.length) continue;
    const bc = castlesN(R, bot.id);
    let kind = 'peace', target = null, to = null;
    if (L && L.p.id !== bot.id && L.c >= bc + 2) {
      const cand = humans.filter((h) => h.id !== L.p.id);
      if (cand.length) { kind = 'war'; target = L.p.id; to = pick(cand); }
    }
    if (!to) {
      const near = humans.filter((h) => unitsOf(R, h.id).some((u) => unitsOf(R, bot.id).some((b) => dist(R.map.regions[u.at], R.map.regions[b.at]) <= 2)));
      if (!near.length) continue;
      to = pick(near);
    }
    const id = offerId++;
    R.offers.push({ id, bot: bot.id, to: to.id, kind, target, turn: R.turn });
    botSay(R, bot, to, kind === 'peace' ? `Предлагаю мир на 3 хода. Не трогаем друг друга?` : `${byId(R, target).name} слишком силён. Ударим вместе? Союз на 3 хода.`, { id, kind });
  }
}
function answerOffer(R, human, id, yes) {
  const o = (R.offers || []).find((x) => x.id === Number(id) && x.to === human.id);
  if (!o) throw new Error('Предложение уже неактуально');
  R.offers = R.offers.filter((x) => x !== o);
  const bot = byId(R, o.bot);
  human.inbox.push({ to: bot.id, toName: bot.name, text: yes ? 'Согласен!' : 'Нет, спасибо.', t: Date.now(), mine: true });
  if (yes && !atPeace(R, bot.id, human.id)) addPact(R, bot.id, human.id, o.kind, o.target);
}
// после хода: кто нарушил договор
function checkBreaches(R, orders) {
  for (const o of orders) {
    if (o.type !== 'move') continue;
    const reg = R.map.regions[o.to];
    const victims = new Set();
    const occ = orders.find((x) => x.at === o.to && x.owner !== o.owner);
    if (occ) victims.add(occ.owner);
    if (reg.castle && reg.owner && reg.owner !== o.owner) victims.add(reg.owner);
    for (const v of victims) for (const pc of pactBetween(R, o.owner, v)) {
      pc.broken = true; pc.by = o.owner;
      const A = byId(R, o.owner), B = byId(R, v);
      feed(R, `💔 ${A.name} нарушил договор с ${B.name}!`);
      log(R, `${A.name} нарушил договор с ${B.name}`);
      if (B.bot) B.grudge.add(A.id);
    }
  }
}

// ——— боты-«варвары» ———
function aiOrders(R, p) {
  const regs = R.map.regions, my = unitsOf(R, p.id), orders = {}, taken = new Set();
  const uAt = (k) => R.units.find((u) => u.at === k);
  // друзья на этот ход: договоры, которые бот решил соблюдать (честность)
  if (R.keepTurn !== R.turn) { R.keepTurn = R.turn; R.keep = {}; }
  const friends = new Set();
  for (const pc of (R.pacts || []).filter((x) => !x.broken && x.until >= R.turn && (x.a === p.id || x.b === p.id))) {
    const other = pc.a === p.id ? pc.b : pc.a, k = p.id + ':' + other;
    if (R.keep[k] === undefined) R.keep[k] = R.random ? true : rnd(1000) / 1000 < (p.honesty || 0.8);
    if (R.keep[k]) friends.add(other);
  }
  const enemiesFocus = new Set((R.pacts || []).filter((x) => !x.broken && x.until >= R.turn && x.type === 'war' && (x.a === p.id || x.b === p.id)).map((x) => x.target));
  const hostile = (k) => { const g = regs[k], u = uAt(k); if (u && friends.has(u.owner)) return false; if (g.castle && g.owner && friends.has(g.owner) && !(u && u.owner === p.id)) return false; return true; };
  let targets = Object.values(regs).filter((g) => g.castle && g.owner !== p.id && !(g.owner && friends.has(g.owner)));
  const focus = targets.filter((g) => enemiesFocus.has(g.owner));
  if (focus.length) targets = focus;
  const dTo = (g) => (targets.length ? Math.min(...targets.map((t) => dist(g, t))) : 0);
  const threat = (g) => g.adj.some((k) => { const e = uAt(k); return e && e.owner !== p.id && !friends.has(e.owner); });
  // обещанные поддержки
  for (const d of (R.deals || []).filter((x) => x.bot === p.id && x.turn === R.turn)) {
    const h = my.find((u) => !orders[u.id] && u.at !== d.to && regs[u.at].adj.includes(d.to) && !(regs[u.at].castle && regs[u.at].owner === p.id && threat(regs[u.at])));
    if (h) { orders[h.id] = { type: 'support', from: d.from, to: d.to }; taken.add(h.at); }
  }
  for (const u of shuffle(my.slice())) {
    if (orders[u.id]) continue;
    const g = regs[u.at];
    if (g.castle && g.owner === p.id && threat(g) && rnd(100) < 75) { orders[u.id] = { type: 'hold' }; taken.add(u.at); continue; }
    const free = (k) => !taken.has(k) && !(uAt(k) && uAt(k).owner === p.id) && hostile(k);
    let caps = g.adj.filter((k) => regs[k].castle && regs[k].owner !== p.id && free(k));
    const fc = caps.filter((k) => enemiesFocus.has(regs[k].owner)); if (fc.length) caps = fc;
    const empty = caps.filter((k) => !uAt(k));
    let to = null;
    if (empty.length) to = pick(empty);
    else if (caps.length && rnd(100) < 55) to = pick(caps);
    else {
      const opts = g.adj.filter(free).sort((a, b) => dTo(regs[a]) - dTo(regs[b]) || rnd(3) - 1);
      if (opts.length && dTo(regs[opts[0]]) < dTo(g)) to = opts[0];
    }
    if (to) { orders[u.id] = { type: 'move', to }; taken.add(to); } else { orders[u.id] = { type: 'hold' }; taken.add(u.at); }
  }
  // свободные отряды поддерживают удары по занятым клеткам
  for (const u of my) {
    if (!orders[u.id]) orders[u.id] = { type: 'hold' };
    if (orders[u.id].type !== 'hold') continue;
    const g = regs[u.at];
    if (g.castle && g.owner === p.id && threat(g)) continue;
    const m = my.find((v) => v.id !== u.id && orders[v.id].type === 'move' && orders[v.id].to !== u.at && g.adj.includes(orders[v.id].to) && uAt(orders[v.id].to));
    if (m) orders[u.id] = { type: 'support', from: m.at, to: orders[m.id].to };
  }
  for (const u of my) R.orders[u.id] = validOrder(R, u, orders[u.id]);
}
function botsReady(R) { for (const p of R.players) if (p.bot && p.inGame && !p.out) p.ready = true; }

// ——— разрешение хода (упрощённые правила «Дипломатии») ———
function adjudicate(R) {
  const U = R.units.map((u) => ({ ...u, o: R.orders[u.id] || { type: 'hold' } }));
  const at = Object.fromEntries(U.map((u) => [u.at, u]));
  const moves = U.filter((u) => u.o.type === 'move');
  const supports = U.filter((u) => u.o.type === 'support');
  // поддержка срывается, если на поддерживающего нападают чужие (кроме как из клетки, куда направлена поддержка)
  for (const s of supports) {
    s.cut = moves.some((m) => m.o.to === s.at && m.owner !== s.owner && m.at !== s.o.to);
    // поддержка удара по своему же отряду не действует
    const victim = at[s.o.to];
    if (s.o.from !== s.o.to && victim && victim.owner === s.owner && !(victim.o.type === 'move')) s.cut = true;
  }
  const attackStr = (m, vsOwner) => 1 + supports.filter((s) => !s.cut && s.o.from === m.at && s.o.to === m.o.to && s.owner !== vsOwner).length;
  const holdStr = (u) => 1 + supports.filter((s) => !s.cut && s.o.from === u.at && s.o.to === u.at).length;
  const st = {}; // id → 'ok' | 'fail'
  const into = {};
  for (const m of moves) (into[m.o.to] = into[m.o.to] || []).push(m);
  const decide = (assume) => {
    let changed = false;
    for (const [T, list] of Object.entries(into)) {
      const open = list.filter((m) => !st[m.id]);
      if (!open.length) continue;
      const occ = at[T];
      let occStays; // null — уйдёт, unit — останется, undefined — неизвестно
      if (!occ) occStays = null;
      else if (occ.o.type !== 'move') occStays = occ;
      else if (st[occ.id] === 'ok') occStays = null;
      else if (st[occ.id] === 'fail') occStays = occ;
      else occStays = undefined;
      const h2h = occ && occ.o.type === 'move' && list.some((m) => occ.o.to === m.at) ? occ : null;
      const vs = occ ? occ.owner : null;
      const strs = list.map((m) => ({ m, s: attackStr(m, h2h ? null : vs) }));
      const top = Math.max(...strs.map((x) => x.s));
      const best = strs.filter((x) => x.s === top);
      if (best.length > 1) { for (const x of strs) if (!st[x.m.id]) { st[x.m.id] = 'fail'; changed = true; } continue; }
      const win = best[0].m;
      for (const x of strs) if (x.m !== win && !st[x.m.id]) { st[x.m.id] = 'fail'; changed = true; }
      if (st[win.id]) continue;
      if (h2h && h2h.o.to === win.at) {
        const their = attackStr(h2h, win.owner);
        const mine = attackStr(win, h2h.owner);
        if (h2h.owner === win.owner) { st[win.id] = 'fail'; changed = true; continue; }
        if (mine > their) { st[win.id] = 'ok'; changed = true; } else { st[win.id] = 'fail'; changed = true; }
        continue;
      }
      if (occStays === undefined) { if (!assume) continue; occStays = null; }
      if (occStays === null) { st[win.id] = 'ok'; changed = true; continue; }
      if (occStays.owner === win.owner) { st[win.id] = 'fail'; changed = true; continue; }
      const def = occStays.o.type === 'move' ? 1 : holdStr(occStays);
      st[win.id] = attackStr(win, occStays.owner) > def ? 'ok' : 'fail';
      changed = true;
    }
    return changed;
  };
  for (let i = 0; i < 60 && decide(false); i++);
  for (let i = 0; i < 60 && moves.some((m) => !st[m.id]); i++) decide(true); // круговые перемещения
  // выбитые отряды
  const dead = new Set();
  for (const m of moves) if (st[m.id] === 'ok') { const occ = at[m.o.to]; if (occ && occ.id !== m.id && !(occ.o.type === 'move' && st[occ.id] === 'ok')) dead.add(occ.id); }
  return { U, st, dead, supports };
}

function resolveTurn(R) {
  const { U, st, dead, supports } = adjudicate(R);
  checkBreaches(R, U.map((u) => ({ owner: u.owner, at: u.at, ...u.o })));
  const orders = U.map((u) => ({ unit: u.id, owner: u.owner, at: u.at, ...u.o, ok: u.o.type === 'move' ? st[u.id] === 'ok' : undefined, cut: u.o.type === 'support' ? !!(supports.find((s) => s.id === u.id) || {}).cut : undefined, dead: dead.has(u.id) }));
  // применяем
  R.units = R.units.filter((u) => !dead.has(u.id));
  for (const u of R.units) { const o = R.orders[u.id]; if (o && o.type === 'move' && st[u.id] === 'ok') u.at = o.to; }
  // крепости
  const captured = [];
  for (const g of Object.values(R.map.regions)) {
    if (!g.castle) continue;
    const u = R.units.find((x) => x.at === g.id);
    if (u && g.owner !== u.owner) { captured.push({ at: g.id, from: g.owner, to: u.owner }); g.owner = u.owner; }
  }
  // отрядов столько, сколько крепостей
  const builds = [], disbands = [];
  for (const p of R.players.filter((x) => x.inGame && !x.out)) {
    const cs = castlesOf(R, p.id), us = unitsOf(R, p.id);
    if (cs.length > us.length) {
      const free = cs.filter((g) => !R.units.some((u) => u.at === g.id)).sort((a, b) => (b.home === p.id) - (a.home === p.id));
      for (const g of free.slice(0, cs.length - us.length)) { R.units.push({ id: unitId++, owner: p.id, at: g.id }); builds.push({ owner: p.id, at: g.id }); }
    } else if (us.length > cs.length) {
      const score = (u) => (R.map.regions[u.at].castle && R.map.regions[u.at].owner === p.id ? 100 : 0) - Math.min(99, ...cs.map((g) => dist(g, R.map.regions[u.at])));
      const sorted = us.slice().sort((a, b) => score(a) - score(b));
      for (const u of sorted.slice(0, us.length - cs.length)) { R.units = R.units.filter((x) => x !== u); disbands.push({ owner: p.id, at: u.at }); }
    }
    if (!castlesOf(R, p.id).length && !unitsOf(R, p.id).length) { p.out = true; log(R, `Королевство ${p.name} пало`); }
  }
  R.result = { orders, captured, builds, disbands, turn: R.turn };
  const moved = orders.filter((o) => o.ok).length, lost = dead.size;
  log(R, `Ход ${R.turn}: ${moved} перемещений, ${lost} отряд(ов) разбито, ${captured.length} крепост(ей) сменили хозяина`);
  phase(R, 'result', sp(R).result, () => afterTurn(R));
}
function afterTurn(R) {
  const total = totalCastles(R), al = alive(R);
  const leader = al.map((p) => ({ p, c: castlesOf(R, p.id).length })).sort((a, b) => b.c - a.c);
  if (leader[0] && leader[0].c > total / 2) return finish(R, `${leader[0].p.name} держит больше половины крепостей!`);
  if (al.length <= 1) return finish(R, al.length ? `${al[0].name} — последнее королевство` : 'Все пали');
  if (R.turn >= R.settings.turns) return finish(R, 'Последний ход сыгран');
  startTurn(R);
}
function finish(R, reason) {
  clearTimeout(R.timer); R.onEnd = null;
  const ranking = R.players.filter((p) => p.inGame).map((p) => ({ id: p.id, name: p.name, color: p.color, castles: castlesOf(R, p.id).length, units: unitsOf(R, p.id).length })).sort((a, b) => b.castles - a.castles || b.units - a.units);
  const winners = ranking.filter((x) => x.castles === ranking[0].castles && x.units === ranking[0].units).map((x) => x.id);
  R.winner = { reason, ranking, winners };
  R.phase = 'end'; R.endsAt = 0;
  log(R, reason);
}

// ——— состояние ———
function baseState(R) {
  const s = {
    game: 'dip', room: R.code, phase: R.phase, now: Date.now(), endsAt: R.paused ? Date.now() + R.paused.left : R.endsAt || 0, paused: !!R.paused, settings: R.settings, turn: R.turn || 0,
    players: R.players.filter((p) => !p.gone).map((p) => ({ id: p.id, name: p.name, color: p.color, online: p.bot || p.streams.size > 0, bot: !!p.bot, inGame: !!p.inGame, out: !!p.out, ready: !!p.ready,
      castles: R.map && p.inGame ? castlesOf(R, p.id).length : 0, units: R.map && p.inGame ? unitsOf(R, p.id).length : 0 })),
    feed: R.feed.slice(-8), log: R.log.slice(-8), winner: R.winner || null,
    pacts: (R.pacts || []).filter((x) => x.until >= (R.turn || 0)).map((x) => ({ a: x.a, b: x.b, type: x.type, target: x.target, until: x.until, broken: x.broken, by: x.by })),
  };
  if (R.map) {
    s.regions = Object.values(R.map.regions).map((g) => ({ id: g.id, q: g.q, r: g.r, name: g.name, castle: g.castle, home: g.home, owner: g.owner }));
    s.units = R.units;
    s.total = totalCastles(R);
    if (R.phase === 'result' || R.phase === 'end') s.result = R.result;
  }
  return s;
}
function tvState(R) { const s = baseState(R); s.info = H.netInfo(); return s; }
function phoneState(R, p) {
  const s = baseState(R);
  s.me = { id: p.id, name: p.name, color: p.color, isAdmin: R.players[0] === p, inGame: !!p.inGame, out: !!p.out, inbox: (p.inbox || []).slice(-25) };
  if (R.map && p.inGame) s.me.orders = Object.fromEntries(unitsOf(R, p.id).map((u) => [u.id, R.orders[u.id] || null]));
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
  const p = { id: nextId++, token: token(), name, color: COLORS.find((c) => !used.has(c)) || pick(COLORS), streams: new Set(), inbox: [] };
  R.players.push(p);
  return p;
}
function removePlayer(R, p) {
  for (const r of p.streams) { sendTo(r, { kicked: true }); try { r.end(); } catch { /* */ } }
  p.streams.clear();
  if (R.phase === 'lobby' || R.phase === 'end') { R.players = R.players.filter((x) => x !== p); return; }
  p.gone = true; // отряды остаются и просто стоят на месте
  log(R, `${p.name} покинул(а) игру — его отряды будут стоять на месте`);
  if (R.phase === 'orders' && alive(R).filter((x) => !x.gone).every((x) => x.ready)) endPhase(R);
}

// ——— пауза ———
function togglePause(R) {
  if (R.paused) { const left = Math.max(3000, R.paused.left); R.paused = null; R.endsAt = Date.now() + left; arm(R); log(R, '▶ Игра продолжается'); return; }
  if (['lobby', 'end'].includes(R.phase)) throw new Error('Сейчас нечего ставить на паузу');
  R.paused = { left: Math.max(0, (R.endsAt || 0) - Date.now()) };
  clearTimeout(R.timer);
  log(R, '⏸ Пауза');
}
function act(R, body) {
  const isTv = body.tv === true;
  const p = body.token ? R.players.find((x) => x.token === body.token && !x.gone) : null;
  if (!isTv && !p) throw new Error('Вы не в игре — переподключитесь');
  const admin = isTv || (p && R.players[0] === p);
  if (body.type === 'pause') { if (!isTv) throw new Error('Пауза — с главного экрана'); togglePause(R); broadcast(R); return; }
  if (R.paused && !['letter', 'kick', 'lobby', 'settings', 'react', 'leave', 'reaction'].includes(body.type)) throw new Error('Игра на паузе — подождите');
  if (body.type === 'lobby' && R.paused) R.paused = null;
  switch (body.type) {
    case 'settings': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Нельзя');
      const v = body.value || {};
      if (SPEED[v.speed]) R.settings.speed = v.speed;
      if ([6, 8, 10].includes(Number(v.turns))) R.settings.turns = Number(v.turns);
      if (v.letters !== undefined) R.settings.letters = !!v.letters;
      break;
    }
    case 'start':
      if (!admin && !(p && R.phase === 'lobby')) throw new Error('Нет прав');
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Игра уже идёт');
      R.players = R.players.filter((x) => !x.gone);
      startGame(R); break;
    case 'lobby':
      if (!admin) throw new Error('Нет прав');
      clearTimeout(R.timer); R.onEnd = null; R.phase = 'lobby'; R.map = null; R.units = []; R.winner = null;
      R.players = R.players.filter((x) => !x.gone);
      for (const x of R.players) { x.inGame = false; x.out = false; }
      break;
    case 'skip': if (!isTv) throw new Error('Нет прав'); if (R.onEnd) endPhase(R); break;
    case 'more': if (!isTv || R.phase !== 'talk') throw new Error('Нельзя'); R.endsAt += 30000; arm(R); break;
    case 'orders': setOrders(R, p, body.orders); if (body.ready !== undefined) p.ready = !!body.ready; checkReady(R); break;
    case 'ready': {
      if (!p || !p.inGame || p.out) throw new Error('Вы не участвуете');
      p.ready = body.value !== false; checkReady(R); break;
    }
    case 'letter': {
      if (!p || !p.inGame) throw new Error('Вы не участвуете');
      if (!R.settings.letters) throw new Error('Письма выключены');
      const t = byId(R, body.to); if (!t || t === p || t.gone || !t.inGame) throw new Error('Выберите получателя');
      if (t.bot) throw new Error('Ботам пишут готовыми предложениями — кнопки ниже');
      const text = String(body.text || '').trim().slice(0, 200); if (!text) throw new Error('Напишите текст');
      if (Date.now() - (p.lastMsg || 0) < 5000) throw new Error('Не так часто — подождите пару секунд');
      p.lastMsg = Date.now();
      t.inbox.push({ from: p.id, fromName: p.name, text, t: Date.now() });
      p.inbox.push({ to: t.id, toName: t.name, text, t: Date.now(), mine: true });
      R.feed.push({ t: Date.now(), from: p.id, to: t.id });
      break;
    }
    case 'propose': {
      if (!p || !p.inGame || p.out) throw new Error('Вы не участвуете');
      propose(R, p, byId(R, body.to), { kind: body.kind, from: String(body.from || ''), to: String(body.at || ''), target: Number(body.target) || null });
      break;
    }
    case 'answer': {
      if (!p || !p.inGame) throw new Error('Вы не участвуете');
      answerOffer(R, p, body.id, !!body.yes); break;
    }
    case 'addBot': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Ботов добавляют в лобби');
      if (R.players.filter((x) => !x.gone).length >= MAX_PLAYERS) throw new Error('Мест нет');
      const used = new Set(R.players.map((x) => x.name)), usedC = new Set(R.players.filter((x) => !x.gone).map((x) => x.color));
      R.players.push({ id: nextId++, token: null, name: BOT_NAMES.find((n) => !used.has(n)) || 'Бот ' + nextId, color: COLORS.find((c) => !usedC.has(c)) || pick(COLORS), streams: new Set(), inbox: [], bot: true, honesty: 0.8, grudge: new Set() });
      break;
    }
    case 'kick': { if (!isTv) throw new Error('Нет прав'); const k = byId(R, body.id); if (k) removePlayer(R, k); break; }
    case 'leave':
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Выйти можно только до начала');
      removePlayer(R, p); break;
    case 'debug':
      if (process.env.SUB_DEBUG !== '1') throw new Error('Нельзя');
      if (body.what === 'fast') { const s = Number(body.sec) || 3; SPEED.fast.talk = s; SPEED.fast.orders = s; SPEED.fast.result = 1; }
      break;
    default: throw new Error('Неизвестное действие');
  }
  broadcast(R);
}
function checkReady(R) {
  if (R.phase !== 'talk' && R.phase !== 'orders') return;
  const al = alive(R).filter((x) => !x.gone);
  if (al.length && al.every((x) => x.ready)) endPhase(R);
}

// ——— HTTP ———
const SSE_HEAD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' };
async function handle(req, res, u) {
  const p = u.pathname;
  if (req.method === 'GET' && p === '/dip/events') {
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
  if (req.method === 'GET' && p === '/dip/api/players') {
    const R = getRoom(u.searchParams.get('room'));
    if (!R) { H.json(res, 404, { error: 'Комната не найдена' }); return true; }
    H.json(res, 200, { phase: R.phase, players: R.players.filter((x) => !x.gone && !x.bot).map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    return true;
  }
  if (req.method === 'POST' && p === '/dip/api/rejoin') {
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
  if (req.method === 'POST' && p === '/dip/api/join') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    if (R.phase !== 'lobby' && R.phase !== 'end') { const same = R.players.find((x) => !x.gone && x.name.toLowerCase() === String(body.name || '').trim().toLowerCase()); if (!same) throw new Error('Игра уже идёт — дождитесь следующей партии'); }
    const pl = join(R, body.name);
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/dip/api/act') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Игра не найдена — возможно, сервер перезапускался. Обновите страницу.');
    act(R, body);
    H.json(res, 200, { ok: true });
    return true;
  }
  return false;
}

module.exports = { init, handle, hasRoom, _adjudicate: adjudicate, _buildMap: buildMap };
