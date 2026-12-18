'use strict';
// «Вернисаж» — аукцион картин. Экран: /art/tv   Телефоны: /art?r=КОД
// Игроки — владельцы галерей: выставляют картины, торгуются, а в конце раунда
// картины трёх самых продаваемых художников приносят деньги. Побеждает самый богатый.

const crypto = require('crypto');
const { paintingSvg } = require('./cardart');

const rnd = (n) => crypto.randomInt(n);
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_PLAYERS = 12;
const COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#b388ff', '#ff924c', '#00b4d8', '#f15bb5', '#c5ca30', '#ff8fab', '#52b788', '#e9c46a'];
const ARTISTS = [
  { name: 'Лев Волнин', about: 'море и волны', color: '#1e6fff' },
  { name: 'Нина Звёздная', about: 'ночь, луна и космос', color: '#7b2cbf' },
  { name: 'Олаф Снегов', about: 'снег и горы', color: '#b8c4d2' },
  { name: 'Ада Сказкина', about: 'звери', color: '#f77f00' },
  { name: 'Марк Облаков', about: 'облака и небо', color: '#ff5d8f' },
  { name: 'Ида Уютова', about: 'комнаты и уют', color: '#2a9d8f' },
];
const COUNTS = [12, 13, 14, 15, 16, 17]; // у первых художников картин меньше — при равенстве они и выигрывают
const TYPES = ['open', 'round', 'sealed', 'fixed', 'double'];
const DEAL = { 3: [10, 6, 6, 0], 4: [9, 4, 4, 0], 5: [8, 3, 3, 0], 6: [7, 3, 3, 0], 7: [6, 3, 2, 0] };
const VALUES = [30, 20, 10];
const ROUND_END = 5;          // раунд кончается, когда выложена 5-я картина одного художника
const START_MONEY = 100;
const SPEED = {
  fast: { open: 6, turn: 10, sealed: 18, choose: 30 },
  normal: { open: 8, turn: 15, sealed: 25, choose: 45 },
  slow: { open: 11, turn: 22, sealed: 35, choose: 70 },
};
let SOLD_PAUSE = 4500;
const BOT_DELAY = 1200;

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
    settings: { rounds: 4, teams: 'auto', speed: 'normal' },
    gals: [], nArt: 5, round: 0, values: [], played: [], deck: [], seat: 0, lot: null, timer: null,
    roundRes: null, final: null, log: [], lastSeller: 0,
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
const G = (R) => R.gals.length;
const sp = (R) => SPEED[R.settings.speed] || SPEED.normal;
const artistOf = (cardId) => Number(String(cardId).split('-')[0]);
const cardUrl = (id) => `/art/card/${id}`;
const isBot = (gal) => gal.members.length === 0 && !gal.ai;
const isAI = (gal) => !!gal.ai;
const BOT_NAMES = ['Бот Рембрандт', 'Бот Моне', 'Бот Шишкин', 'Бот Фрида', 'Бот Дали', 'Бот Малевич', 'Бот Айвазовский'];
const think = () => 1400 + rnd(2600);
function log(R, text) { R.log.push({ t: Date.now(), text }); if (R.log.length > 30) R.log.shift(); }
const galName = (R, gi) => (R.gals[gi] ? R.gals[gi].name : '—');

// режим галерей: по одному или парами
function galleryPlan(R) {
  const h = R.players.filter((p) => !p.bot).length, b = R.players.filter((p) => p.bot).length;
  let mode = R.settings.teams;
  if (mode === 'auto') mode = h >= 8 ? 'pairs' : 'solo';
  const g = (mode === 'pairs' ? Math.ceil(h / 2) : h) + b;
  return { mode, g, bots: b };
}
function planError(R) {
  const n = R.players.length, h = R.players.filter((p) => !p.bot).length;
  const { mode, g } = galleryPlan(R);
  if (!h) return 'Нужен хотя бы один живой игрок';
  if (g < 3) return n < 3 ? 'Нужно минимум 3 игрока — можно добавить ботов' : 'Галерей должно быть минимум 3 — добавьте бота или играйте каждый сам';
  if (mode === 'solo' && h > 7) return 'По одному можно играть максимум всемером — включите «парами»';
  if (g > 7) return 'Слишком много галерей (максимум 7) — уберите бота';
  return '';
}

// ——— провизорный рейтинг художников раунда ———
function ranking(R) {
  const idx = Array.from({ length: R.nArt }, (_, i) => i);
  idx.sort((a, b) => R.played[b] - R.played[a] || a - b);
  const rank = new Array(R.nArt).fill(-1);
  idx.forEach((a, k) => { if (k < 3 && R.played[a] > 0) rank[a] = k; });
  return rank;
}
const sum = (arr) => arr.reduce((n, x) => n + x, 0);

// ——— состояние ———
function lotView(R) {
  const L = R.lot;
  if (!L) return null;
  return {
    stage: L.stage, seller: L.seller, type: L.type, cards: L.cards.map((id) => ({ id, a: artistOf(id), t: L.types[id], url: cardUrl(id) })),
    best: L.best, order: L.order || null, idx: L.idx ?? null, price: L.price ?? null, endsAt: L.endsAt || 0,
    sealedDone: L.stage === 'sealed' ? Object.keys(L.sealed || {}).map(Number) : undefined,
    sealedAll: L.stage === 'sold' && L.sealedShow ? L.sealedShow : undefined,
    winner: L.winner ?? null, free: !!L.free, offeree: L.offeree ?? null, doubleFrom: L.doubleFrom ?? null, ended: !!L.ended,
    passed: L.passed ? [...L.passed] : [],
  };
}
function baseState(R) {
  const rank = R.phase === 'play' || R.phase === 'roundEnd' ? ranking(R) : [];
  const s = {
    game: 'art', room: R.code, phase: R.phase, now: Date.now(), paused: !!R.paused, settings: R.settings, round: R.round, rounds: R.settings.rounds,
    plan: galleryPlan(R), planError: R.phase === 'lobby' ? planError(R) : '',
    players: R.players.map((p) => ({ id: p.id, name: p.name, color: p.color, online: p.bot || p.streams.size > 0, gi: p.gi ?? null, bot: !!p.bot })),
    artists: ARTISTS.slice(0, R.phase === 'lobby' ? 6 : R.nArt).map((a, i) => ({
      i, name: a.name, about: a.about, color: a.color, count: R.played[i] || 0, values: R.values[i] || [], total: sum(R.values[i] || []),
      rank: rank[i] ?? -1, potential: rank[i] >= 0 ? sum(R.values[i] || []) + VALUES[rank[i]] : 0, sample: cardUrl(`${i}-${7000 + i * 13}`),
    })),
    gals: R.gals.map((g, i) => ({ i, name: g.name, color: g.color, members: g.members.map((id) => { const p = byId(R, id); return p ? { id, name: p.name, color: p.color, online: p.bot || p.streams.size > 0 } : null; }).filter(Boolean), handCount: g.hand.length, bought: g.bought.map((id) => ({ id, a: artistOf(id) })), bot: isBot(g), ai: isAI(g) })),
    lot: lotView(R), roundRes: R.roundRes, final: R.final, log: R.log.slice(-6), roundEnd: ROUND_END, values: VALUES,
  };
  return s;
}
function tvState(R) { const s = baseState(R); s.info = H.netInfo(); return s; }
function phoneState(R, p) {
  const s = baseState(R);
  s.me = { id: p.id, name: p.name, color: p.color, gi: p.gi ?? null, isAdmin: R.players[0] === p };
  const g = p.gi != null ? R.gals[p.gi] : null;
  if (g) {
    s.my = { money: g.money, hand: g.hand.slice().sort((a, b) => artistOf(a) - artistOf(b)).map((id) => ({ id, a: artistOf(id), t: R.types[id], url: cardUrl(id) })), partners: g.members.filter((id) => id !== p.id).map((id) => (byId(R, id) || {}).name).filter(Boolean) };
    const L = R.lot;
    if (L && L.stage === 'sealed' && L.sealed && L.sealed[p.gi] != null) s.my.sealed = L.sealed[p.gi];
    if (L && L.stage === 'double' && L.offeree === p.gi) s.my.doubleOptions = g.hand.filter((id) => artistOf(id) === artistOf(L.cards[0]) && R.types[id] !== 'double');
  }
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
  const err = planError(R);
  if (err) throw new Error(err);
  const { mode, g } = galleryPlan(R);
  const ps = shuffle(R.players.filter((p) => !p.bot)), bots = R.players.filter((p) => p.bot);
  const gals = [];
  const hg = mode === 'pairs' ? Math.ceil(ps.length / 2) : ps.length;
  for (let i = 0; i < hg; i++) {
    const mem = mode === 'pairs' ? ps.slice(i * 2, i * 2 + 2) : [ps[i]];
    gals.push({ members: mem.map((p) => p.id), name: mem.map((p) => p.name).join(' и '), color: mem[0].color, money: START_MONEY, hand: [], bought: [], income: 0 });
  }
  for (const b of bots) gals.push({ members: [b.id], name: b.name, color: b.color, money: START_MONEY, hand: [], bought: [], income: 0, ai: true, style: 0.62 + rnd(30) / 100, thinkAt: 0 });
  R.gals = shuffle(gals);
  R.gals.forEach((gal, i) => gal.members.forEach((id) => { const p = byId(R, id); if (p) p.gi = i; }));
  R.nArt = g >= 6 ? 6 : 5;
  R.deck = []; R.types = {};
  for (let a = 0; a < R.nArt; a++) {
    const types = shuffle(Array.from({ length: COUNTS[a] }, (_, k) => TYPES[k % TYPES.length]));
    for (const t of types) { const id = `${a}-${rnd(1e9)}`; R.types[id] = t; R.deck.push(id); }
  }
  shuffle(R.deck);
  R.values = Array.from({ length: R.nArt }, () => []);
  R.round = 0; R.final = null; R.roundRes = null; R.log = [];
  R.seat = rnd(g);
  log(R, mode === 'pairs' ? 'Игра началась: галереи по двое' : 'Игра началась');
  startRound(R);
}

function startRound(R) {
  R.round++;
  R.played = new Array(R.nArt).fill(0);
  R.roundRes = null;
  const deal = (DEAL[G(R)] || DEAL[7])[R.round - 1] || 0;
  for (const g of R.gals) { g.bought = []; g.income = 0; for (let k = 0; k < deal && R.deck.length; k++) g.hand.push(R.deck.pop()); }
  R.phase = 'play';
  log(R, `Раунд ${R.round}`);
  nextTurn(R, R.seat);
}

function nextTurn(R, from) {
  const n = G(R);
  for (let k = 0; k < n; k++) {
    const gi = (from + k) % n;
    if (R.gals[gi].hand.length) {
      R.lot = { stage: 'choose', seller: gi, cards: [], types: {}, endsAt: Date.now() + sp(R).choose * 1000 };
      R.lastSeller = gi;
      if (isBot(R.gals[gi])) return later(R, BOT_DELAY, () => chooseCard(R, gi, pick(R.gals[gi].hand)));
      if (isAI(R.gals[gi])) return later(R, think(), () => chooseCard(R, gi, aiChoose(R, gi)));
      return later(R, sp(R).choose * 1000, () => chooseCard(R, gi, pick(R.gals[gi].hand)));
    }
  }
  endRound(R, R.lastSeller); // ни у кого нет картин
}

function takeFromHand(g, id) { const i = g.hand.indexOf(id); if (i < 0) throw new Error('Этой картины нет у вас на руке'); g.hand.splice(i, 1); }
function lotCard(R, id) { R.lot.cards.push(id); R.lot.types[id] = R.types[id]; }

function chooseCard(R, gi, id) {
  const L = R.lot;
  if (R.phase !== 'play' || !L || L.stage !== 'choose' || L.seller !== gi) throw new Error('Сейчас не ваш ход');
  const g = R.gals[gi];
  takeFromHand(g, id);
  const a = artistOf(id);
  lotCard(R, id);
  R.played[a]++;
  if (R.played[a] >= ROUND_END) return endRoundByCard(R, gi);
  if (R.types[id] === 'double') return offerDouble(R, gi, 0);
  L.type = R.types[id];
  startAuction(R);
}

// двойной аукцион: продавец (или следующие по кругу) может добавить вторую картину того же художника
function offerDouble(R, from, k) {
  const L = R.lot, n = G(R), a = artistOf(L.cards[0]);
  L.stage = 'double'; L.doubleFrom = L.doubleFrom ?? L.seller;
  for (; k < n; k++) {
    const gi = (L.doubleFrom + k) % n;
    const g = R.gals[gi];
    const has = g.hand.some((id) => artistOf(id) === a && R.types[id] !== 'double');
    if (!has) continue;
    L.offeree = gi; L.offerK = k;
    L.endsAt = Date.now() + sp(R).turn * 1000;
    if (isBot(g)) return later(R, BOT_DELAY, () => doubleAnswer(R, gi, null));
    if (isAI(g)) return later(R, think(), () => doubleAnswer(R, gi, aiDouble(R, gi)));
    return later(R, sp(R).turn * 1000, () => doubleAnswer(R, gi, null));
  }
  // никто не добавил — картина достаётся выставившему бесплатно
  L.offeree = null;
  sold(R, L.doubleFrom, 0, true);
}
function doubleAnswer(R, gi, id) {
  const L = R.lot;
  if (!L || L.stage !== 'double' || L.offeree !== gi) throw new Error('Сейчас не ваш выбор');
  if (!id) { log(R, `${galName(R, gi)}: без второй картины`); return offerDouble(R, gi, L.offerK + 1); }
  const g = R.gals[gi];
  if (artistOf(id) !== artistOf(L.cards[0]) || R.types[id] === 'double') throw new Error('Нужна картина того же художника (не «двойная»)');
  takeFromHand(g, id);
  lotCard(R, id);
  const a = artistOf(id);
  R.played[a]++;
  L.seller = gi; // деньги получит тот, кто добавил вторую картину
  L.offeree = null;
  if (R.played[a] >= ROUND_END) return endRoundByCard(R, gi);
  L.type = R.types[id];
  log(R, `${galName(R, gi)} добавляет вторую картину — продаются две сразу`);
  startAuction(R);
}

function auctionOrder(R, includeSeller) { const n = G(R), L = R.lot, o = []; for (let k = 1; k <= n; k++) { const gi = (L.seller + k) % n; if (gi !== L.seller || includeSeller) o.push(gi); } return o; }

function startAuction(R) {
  const L = R.lot, t = sp(R);
  L.best = null; L.passed = new Set();
  if (L.type === 'open') {
    L.stage = 'open'; L.endsAt = Date.now() + (t.open + 6) * 1000;
    return scheduleOpen(R);
  }
  if (L.type === 'round') {
    L.stage = 'round'; L.order = auctionOrder(R, true); L.idx = 0;
    return roundTurn(R);
  }
  if (L.type === 'sealed') {
    L.stage = 'sealed'; L.sealed = {}; L.endsAt = Date.now() + t.sealed * 1000;
    R.gals.forEach((g, gi) => { if (isBot(g)) L.sealed[gi] = 0; if (isAI(g)) L.sealed[gi] = Math.floor(aiMax(R, gi) * (0.72 + rnd(28) / 100)); });
    if (Object.keys(L.sealed).length >= G(R)) return resolveSealed(R);
    return later(R, t.sealed * 1000, () => resolveSealed(R));
  }
  if (L.type === 'fixed') {
    L.stage = 'fixedSet'; L.endsAt = Date.now() + t.turn * 1000 * 1.5;
    const auto = () => setPrice(R, L.seller, Math.min(R.gals[L.seller].money, 10));
    if (isBot(R.gals[L.seller])) return later(R, BOT_DELAY, auto);
    if (isAI(R.gals[L.seller])) return later(R, think(), () => setPrice(R, L.seller, aiPrice(R, L.seller)));
    return later(R, t.turn * 1500, auto);
  }
}

// открытый: ставки в любой момент, после каждой — отсчёт заново
function scheduleOpen(R) {
  const L = R.lot;
  later(R, L.endsAt - Date.now() + 150, () => {
    if (R.lot !== L || L.stage !== 'open') return;
    if (Date.now() < L.endsAt) return scheduleOpen(R);
    if (L.best) sold(R, L.best.gi, L.best.amount); else sold(R, L.seller, 0, true);
  });
}
function roundTurn(R) {
  const L = R.lot;
  if (L.idx >= L.order.length) { if (L.best) return sold(R, L.best.gi, L.best.amount); return sold(R, L.seller, 0, true); }
  const gi = L.order[L.idx];
  const g = R.gals[gi];
  L.endsAt = Date.now() + sp(R).turn * 1000;
  const minBid = (L.best ? L.best.amount : 0) + 1;
  if (isBot(g) || g.money < minBid) return later(R, isBot(g) ? BOT_DELAY : 600, () => roundPass(R, gi));
  if (isAI(g)) return later(R, think(), () => { const mx = aiMax(R, gi); if (minBid <= mx) { L.best = { gi, amount: Math.min(mx, minBid + rnd(3)) }; log(R, `${g.name}: ${L.best.amount}`); L.idx++; roundTurn(R); } else roundPass(R, gi); });
  later(R, sp(R).turn * 1000, () => roundPass(R, gi));
}
function roundPass(R, gi) {
  const L = R.lot;
  if (!L || L.stage !== 'round' || L.order[L.idx] !== gi) return;
  L.passed.add(gi); L.idx++; roundTurn(R);
}
function resolveSealed(R) {
  const L = R.lot;
  if (!L || L.stage !== 'sealed') return;
  const n = G(R);
  let best = null;
  for (let k = 0; k < n; k++) { // продавец первый, дальше по кругу — так решаются ничьи
    const gi = (L.seller + k) % n;
    const v = L.sealed[gi] || 0;
    if (v > 0 && (!best || v > best.amount)) best = { gi, amount: v };
  }
  L.sealedShow = R.gals.map((_, gi) => L.sealed[gi] || 0);
  if (best) sold(R, best.gi, best.amount); else sold(R, L.seller, 0, true);
}
function setPrice(R, gi, amount) {
  const L = R.lot;
  if (!L || L.stage !== 'fixedSet' || L.seller !== gi) throw new Error('Сейчас нельзя');
  amount = Math.floor(Number(amount));
  const g = R.gals[gi];
  if (!(amount >= 1)) throw new Error('Цена — от 1');
  if (amount > g.money) throw new Error('Цена не может быть больше ваших денег: если никто не купит, картину покупаете вы');
  L.price = amount; L.stage = 'fixed'; L.order = auctionOrder(R, false); L.idx = 0;
  log(R, `${galName(R, gi)} назначает цену ${amount}`);
  fixedTurn(R);
}
function fixedTurn(R) {
  const L = R.lot;
  if (L.idx >= L.order.length) return sold(R, L.seller, L.price); // никто не взял — покупает продавец
  const gi = L.order[L.idx], g = R.gals[gi];
  L.endsAt = Date.now() + sp(R).turn * 1000;
  if (isBot(g) || g.money < L.price) return later(R, isBot(g) ? BOT_DELAY : 600, () => fixedAnswer(R, gi, false));
  if (isAI(g)) return later(R, think(), () => fixedAnswer(R, gi, L.price <= aiMax(R, gi)));
  later(R, sp(R).turn * 1000, () => fixedAnswer(R, gi, false));
}
function fixedAnswer(R, gi, yes) {
  const L = R.lot;
  if (!L || L.stage !== 'fixed' || L.order[L.idx] !== gi) throw new Error('Сейчас не ваша очередь');
  if (yes) { if (R.gals[gi].money < L.price) throw new Error('Не хватает денег'); return sold(R, gi, L.price); }
  L.passed.add(gi); L.idx++; fixedTurn(R);
}

function sold(R, gi, price, free) {
  const L = R.lot;
  const buyer = R.gals[gi], seller = R.gals[L.seller];
  price = Math.max(0, price | 0);
  buyer.money -= price;
  if (gi !== L.seller) seller.money += price;
  buyer.bought.push(...L.cards);
  L.stage = 'sold'; L.winner = gi; L.price = price; L.free = !!free; L.endsAt = Date.now() + SOLD_PAUSE;
  const what = L.cards.length > 1 ? 'Две картины' : 'Картина';
  if (free && price === 0) log(R, `${what} достаётся ${galName(R, gi)} бесплатно`);
  else if (gi === L.seller) log(R, `${galName(R, gi)} покупает свою картину за ${price} (деньги — в банк)`);
  else log(R, `Продано! ${galName(R, gi)} за ${price} → деньги получает ${galName(R, L.seller)}`);
  const next = (L.seller + 1) % G(R);
  later(R, SOLD_PAUSE, () => nextTurn(R, next));
}


// ——— боты ———
function aiValue(R, gi, a, n) {
  const rank = ranking(R), base = sum(R.values[a] || []);
  let ev;
  if (rank[a] >= 0) ev = base + VALUES[rank[a]];
  else {
    const counts = R.played.slice().sort((x, y) => y - x), third = counts[2] || 0;
    ev = (base + 10) * (third - R.played[a] <= 1 ? 0.5 : 0.22);
  }
  const maxPlayed = Math.max(...R.played);
  if (maxPlayed <= 2 && rank[a] >= 0) ev *= 0.85; // начало раунда — всё ещё может поменяться
  const own = R.gals[gi].hand.filter((id) => artistOf(id) === a).length;
  return Math.max(0, ev + own * 3) * n;
}
function aiMax(R, gi) {
  const L = R.lot, g = R.gals[gi];
  if (!L || !L.cards.length) return 0;
  let v = aiValue(R, gi, artistOf(L.cards[0]), L.cards.length) * g.style;
  if (L.seller === gi) v *= 0.55; // покупать своё — платить банку
  return Math.max(0, Math.min(g.money, Math.floor(v)));
}
function aiChoose(R, gi) {
  const g = R.gals[gi], rank = ranking(R);
  let best = null, bs = -1e9;
  for (const id of g.hand) {
    const a = artistOf(id), own = g.hand.filter((x) => artistOf(x) === a).length;
    let sc = own * 2 + (rank[a] >= 0 ? 4 - rank[a] : 0) + sum(R.values[a] || []) / 15 + rnd(20) / 10;
    if (R.types[id] === 'double' && own >= 2) sc += 2;
    if (R.played[a] + 1 >= ROUND_END) { // выставить 5-ю — закончить раунд: только если нам выгодно
      const mine = g.bought.filter((x) => rank[artistOf(x)] >= 0).length;
      const others = R.gals.filter((x, i) => i !== gi).map((x) => x.bought.filter((y) => rank[artistOf(y)] >= 0).length);
      const avg = others.reduce((n, x) => n + x, 0) / Math.max(1, others.length);
      sc += mine > avg ? 6 : -12;
    }
    if (sc > bs) { bs = sc; best = id; }
  }
  return best || pick(g.hand);
}
function aiDouble(R, gi) {
  const L = R.lot, g = R.gals[gi], a = artistOf(L.cards[0]);
  const opts = g.hand.filter((id) => artistOf(id) === a && R.types[id] !== 'double');
  return opts.length && rnd(100) < 75 ? opts[0] : null;
}
function aiPrice(R, gi) {
  const L = R.lot, g = R.gals[gi], a = artistOf(L.cards[0]);
  const own = g.hand.filter((id) => artistOf(id) === a).length;
  const v = aiValue(R, gi, a, L.cards.length) - own * 3 * L.cards.length;
  return Math.max(1, Math.min(g.money, Math.floor(v * 0.75)));
}
// открытый аукцион: боты перебивают ставки с «человеческими» паузами
setInterval(() => {
  const now = Date.now();
  for (const R of rooms.values()) {
    const L = R.lot;
    if (R.phase !== 'play' || R.paused || !L || L.stage !== 'open') continue;
    for (let gi = 0; gi < R.gals.length; gi++) {
      const g = R.gals[gi];
      if (!isAI(g) || (L.best && L.best.gi === gi) || now < (g.thinkAt || 0)) continue;
      g.thinkAt = now + 1200 + rnd(2600);
      const min = (L.best ? L.best.amount : 0) + 1, mx = aiMax(R, gi);
      if (min > mx || rnd(100) > 65) continue;
      L.best = { gi, amount: Math.min(mx, min + rnd(4)) };
      L.endsAt = Math.max(L.endsAt, now + sp(R).open * 1000);
      scheduleOpen(R);
      broadcast(R);
      break;
    }
  }
}, 500);

function endRoundByCard(R, gi) {
  const L = R.lot;
  L.stage = 'sold'; L.ended = true; L.winner = null; L.endsAt = Date.now() + SOLD_PAUSE;
  log(R, `Пятая картина ${ARTISTS[artistOf(L.cards[L.cards.length - 1])].name} — раунд окончен!`);
  later(R, 3000, () => endRound(R, gi));
}

function endRound(R, enderGi) {
  clearTimeout(R.timer);
  const rank = ranking(R);
  const worth = [];
  for (let a = 0; a < R.nArt; a++) {
    R.values[a].push(rank[a] >= 0 ? VALUES[rank[a]] : 0);
    worth[a] = rank[a] >= 0 ? sum(R.values[a]) : 0;
  }
  const incomes = R.gals.map((g, gi) => {
    const income = g.bought.reduce((n, id) => n + worth[artistOf(id)], 0);
    g.money += income; g.income = income;
    return { gi, income, bought: g.bought.map((id) => ({ id, a: artistOf(id), worth: worth[artistOf(id)] })) };
  });
  R.roundRes = {
    round: R.round, last: R.round >= R.settings.rounds,
    ranking: Array.from({ length: R.nArt }, (_, a) => ({ a, count: R.played[a], place: rank[a], award: rank[a] >= 0 ? VALUES[rank[a]] : 0, worth: worth[a] })).sort((x, y) => (x.place < 0 ? 9 : x.place) - (y.place < 0 ? 9 : y.place) || y.count - x.count),
    incomes,
  };
  for (const g of R.gals) g.bought = [];
  R.lot = null;
  R.phase = 'roundEnd';
  R.seat = (enderGi + 1) % G(R);
  log(R, `Итоги раунда ${R.round}`);
  later(R, 90000, () => { if (R.phase === 'roundEnd') { if (R.roundRes.last) finish(R); else startRound(R); } });
}
function finish(R) {
  clearTimeout(R.timer);
  R.phase = 'end'; R.lot = null;
  R.final = R.gals.map((g, gi) => ({ gi, name: g.name, color: g.color, money: g.money })).sort((a, b) => b.money - a.money);
}

// ——— игроки ———
function join(R, name) {
  name = String(name || '').trim().slice(0, 14);
  if (!name) throw new Error('Введите имя');
  const same = R.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (same) { if (same.streams.size > 0) throw new Error('Это имя уже занято'); return same; }
  if (R.players.length >= MAX_PLAYERS) throw new Error(`Мест нет — максимум ${MAX_PLAYERS} игроков`);
  const used = new Set(R.players.map((p) => p.color));
  const p = { id: nextId++, token: token(), name, color: COLORS.find((c) => !used.has(c)) || pick(COLORS), streams: new Set(), gi: null };
  R.players.push(p);
  return p;
}
function removePlayer(R, p) {
  for (const r of p.streams) { sendTo(r, { kicked: true }); try { r.end(); } catch { /* */ } }
  R.players = R.players.filter((x) => x !== p);
  if (p.gi != null && R.gals[p.gi]) {
    const g = R.gals[p.gi];
    g.members = g.members.filter((id) => id !== p.id);
    if (!g.members.length) { log(R, `Галерея ${g.name} дальше играет сама (пасует)`); kickBot(R, p.gi); }
  }
}
// если сейчас ход опустевшей галереи — не ждать таймер
function kickBot(R, gi) {
  const L = R.lot;
  if (R.phase !== 'play' || !L) return;
  if (L.stage === 'choose' && L.seller === gi) return later(R, BOT_DELAY, () => chooseCard(R, gi, pick(R.gals[gi].hand)));
  if (L.stage === 'double' && L.offeree === gi) return later(R, BOT_DELAY, () => doubleAnswer(R, gi, null));
  if (L.stage === 'round' && L.order[L.idx] === gi) return later(R, BOT_DELAY, () => roundPass(R, gi));
  if (L.stage === 'fixed' && L.order[L.idx] === gi) return later(R, BOT_DELAY, () => fixedAnswer(R, gi, false));
  if (L.stage === 'fixedSet' && L.seller === gi) return later(R, BOT_DELAY, () => setPrice(R, gi, Math.min(R.gals[gi].money, 10)));
  if (L.stage === 'sealed') { L.sealed[gi] = L.sealed[gi] || 0; if (Object.keys(L.sealed).length >= G(R)) resolveSealed(R); }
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
  const gi = p ? p.gi : null;
  const L = R.lot;
  const needGal = () => { if (gi == null || !R.gals[gi]) throw new Error('Вы не участвуете в этой партии'); return R.gals[gi]; };
  const amt = () => { const v = Math.floor(Number(body.amount)); if (!Number.isFinite(v) || v < 0) throw new Error('Неверная сумма'); return v; };
  switch (body.type) {
    case 'settings': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Нельзя');
      const v = body.value || {};
      if ([3, 4].includes(Number(v.rounds))) R.settings.rounds = Number(v.rounds);
      if (['auto', 'solo', 'pairs'].includes(v.teams)) R.settings.teams = v.teams;
      if (SPEED[v.speed]) R.settings.speed = v.speed;
      break;
    }
    case 'start':
      if (!admin && !(p && R.phase === 'lobby')) throw new Error('Нет прав');
      if (R.phase === 'play' || R.phase === 'roundEnd') throw new Error('Игра уже идёт');
      startGame(R); break;
    case 'lobby':
      if (!admin) throw new Error('Нет прав');
      clearTimeout(R.timer); R.phase = 'lobby'; R.lot = null; R.gals = []; R.roundRes = null; R.final = null;
      for (const x of R.players) x.gi = null;
      break;
    case 'next': // после итогов раунда
      if (R.phase !== 'roundEnd') throw new Error('Сейчас нельзя');
      if (!admin && !(p && p.gi != null)) throw new Error('Нет прав');
      if (R.roundRes && R.roundRes.last) finish(R); else startRound(R);
      break;
    case 'play': { needGal(); chooseCard(R, gi, String(body.card)); break; }
    case 'double': { needGal(); doubleAnswer(R, gi, body.card ? String(body.card) : null); break; }
    case 'price': { needGal(); setPrice(R, gi, amt()); break; }
    case 'bid': {
      const g = needGal(), v = amt();
      if (!L || (L.stage !== 'open' && L.stage !== 'round')) throw new Error('Сейчас торгов нет');
      if (v > g.money) throw new Error(`У вас только ${g.money}`);
      const min = (L.best ? L.best.amount : 0) + 1;
      if (v < min) throw new Error(`Ставка должна быть не меньше ${min}`);
      if (L.stage === 'round') {
        if (L.order[L.idx] !== gi) throw new Error('Сейчас не ваша очередь');
        L.best = { gi, amount: v }; log(R, `${g.name}: ${v}`); L.idx++; roundTurn(R);
      } else {
        L.best = { gi, amount: v };
        L.endsAt = Math.max(L.endsAt, Date.now() + sp(R).open * 1000);
        scheduleOpen(R);
      }
      break;
    }
    case 'pass': {
      needGal();
      if (!L) throw new Error('Сейчас нельзя');
      if (L.stage === 'round') { if (L.order[L.idx] !== gi) throw new Error('Сейчас не ваша очередь'); roundPass(R, gi); }
      else if (L.stage === 'fixed') fixedAnswer(R, gi, false);
      else if (L.stage === 'open') { L.passed.add(gi); }
      else throw new Error('Сейчас нельзя');
      break;
    }
    case 'accept': { needGal(); fixedAnswer(R, gi, true); break; }
    case 'sealed': {
      const g = needGal(), v = amt();
      if (!L || L.stage !== 'sealed') throw new Error('Сейчас нет закрытых торгов');
      if (v > g.money) throw new Error(`У вас только ${g.money}`);
      L.sealed[gi] = v;
      if (Object.keys(L.sealed).length >= G(R)) resolveSealed(R);
      break;
    }
    case 'addBot': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Ботов добавляют в лобби');
      if (R.players.length >= MAX_PLAYERS) throw new Error('Мест нет');
      const used = new Set(R.players.map((x) => x.name));
      const name = BOT_NAMES.find((n) => !used.has(n)) || 'Бот ' + (R.players.length + 1);
      const usedC = new Set(R.players.map((x) => x.color));
      R.players.push({ id: nextId++, token: null, name, color: COLORS.find((c) => !usedC.has(c)) || pick(COLORS), streams: new Set(), gi: null, bot: true });
      break;
    }
    case 'kick': {
      if (!isTv) throw new Error('Нет прав');
      const k = byId(R, body.id); if (k) removePlayer(R, k); break;
    }
    case 'leave':
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Выйти можно только до начала');
      removePlayer(R, p); break;
    case 'debug': { // только для тестов
      if (process.env.SUB_DEBUG !== '1') throw new Error('Нельзя');
      if (body.what === 'endRound' && R.phase === 'play') endRound(R, R.lastSeller);
      if (body.what === 'fast') { for (const k of Object.keys(SPEED.fast)) SPEED.fast[k] = Number(body.sec) || 2; SOLD_PAUSE = 700; }
      break;
    }
    default: throw new Error('Неизвестное действие');
  }
  broadcast(R);
}

// ——— картины ———
const svgCache = new Map();
function serveCard(res, id) {
  const m = /^([0-5])-(\d{1,10})$/.exec(id);
  if (!m) { res.writeHead(404); res.end(); return; }
  let svg = svgCache.get(id);
  if (!svg) {
    const a = Number(m[1]);
    svg = paintingSvg(a, Number(m[2]), ARTISTS[a].color, ARTISTS[a].name);
    svgCache.set(id, svg);
    if (svgCache.size > 600) svgCache.delete(svgCache.keys().next().value);
  }
  res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
  res.end(svg);
}

// ——— HTTP ———
const SSE_HEAD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' };
async function handle(req, res, u) {
  const p = u.pathname;
  if (req.method === 'GET' && p.startsWith('/art/card/')) { serveCard(res, p.slice(10)); return true; }
  if (req.method === 'GET' && p === '/art/events') {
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
  if (req.method === 'GET' && p === '/art/api/players') {
    const R = getRoom(u.searchParams.get('room'));
    if (!R) { H.json(res, 404, { error: 'Комната не найдена' }); return true; }
    H.json(res, 200, { phase: R.phase, players: R.players.filter((x) => !x.bot).map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    return true;
  }
  if (req.method === 'POST' && p === '/art/api/rejoin') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    const pl = R.players.find((x) => x.id === Number(body.id));
    if (!pl) throw new Error('Такого игрока уже нет в игре');
    pl.token = token();
    for (const r of pl.streams) { sendTo(r, { replaced: true }); try { r.end(); } catch { /* */ } }
    pl.streams.clear();
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/art/api/join') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    if (R.phase !== 'lobby' && R.phase !== 'end') { const same = R.players.find((x) => x.name.toLowerCase() === String(body.name || '').trim().toLowerCase()); if (!same) throw new Error('Игра уже идёт — дождитесь следующей партии'); }
    const pl = join(R, body.name);
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/art/api/act') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Игра не найдена — возможно, сервер перезапускался. Обновите страницу.');
    act(R, body);
    H.json(res, 200, { ok: true });
    return true;
  }
  return false;
}

module.exports = { init, handle, hasRoom, ARTISTS };
