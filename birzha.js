'use strict';
// «Биржа» — торговля акциями вымышленных компаний. Экран: /birzha/tv   Телефоны: /birzha?r=КОД
// День: утренние новости + тайный инсайд → торги вживую (сделки двигают цену, шорты, срочная новость,
// анонимные слухи) → закрытие (отчёты, скачок цен). Побеждает самый большой капитал после последнего дня.

const crypto = require('crypto');
const D = require('./birzha-data');

const rnd = (n) => crypto.randomInt(n);
const rf = () => crypto.randomInt(1e9) / 1e9;
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');
const gauss = () => { let u = 0, v = 0; while (!u) u = rf(); while (!v) v = rf(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r2 = (x) => Math.round(x * 100) / 100;
const money = (x) => Math.round(x).toLocaleString('ru-RU').replace(/\u00a0/g, ' ') + ' ₽';

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MIN_PLAYERS = 2, MAX_PLAYERS = 12;
const START_CASH = 100000;
const SPREAD = 0.01;      // покупка на 1% дороже цены, продажа на 1% дешевле
const SHORT_FEE = 0.01;   // плата за ночь за открытый шорт, от его стоимости
const LIQ_BASE = 400000;  // чем больше, тем слабее сделки двигают цену
const MARGIN = 0.25;      // если капитал меньше 25% от суммы шортов — брокер закрывает шорты
const TICK = 700;
const T = { news: 15, close: 15 };
const COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#b388ff', '#ff924c', '#00b4d8', '#f15bb5', '#a7c957', '#ffd6a5', '#9bf6ff', '#e0aaff'];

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
  const R = { code, tv: new Set(), lastActive: Date.now(), phase: 'lobby', players: [], settings: { days: 5, trade: 120, stocks: 5, rumors: true }, timer: null, feed: [], stocks: [] };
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
const stockById = (R, sid) => R.stocks.find((s) => s.id === sid);
const inGame = (R) => R.players.filter((p) => p.inGame);
function feed(R, kind, text) { R.feed.push({ t: Date.now(), kind, text }); if (R.feed.length > 30) R.feed.shift(); }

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
function phase(R, name, secs, onEnd) { clearTimeout(R.timer); R.phase = name; R.endsAt = Date.now() + secs * 1000; R.onEnd = onEnd; arm(R); }
function arm(R) {
  clearTimeout(R.timer);
  if (R.paused) { R.paused.left = Math.max(0, R.endsAt - Date.now()); return; }
  const fn = R.onEnd, ph = R.phase;
  R.timer = setTimeout(() => { if (R.phase !== ph || R.onEnd !== fn) return; try { fn(); } catch (e) { console.error(e); } broadcast(R); }, Math.max(0, R.endsAt - Date.now()));
}
function endPhase(R) { const fn = R.onEnd; if (fn) { R.onEnd = null; clearTimeout(R.timer); fn(); } }

// ——— цены ———
const liqOf = (R, s) => LIQ_BASE * s.c.liq * Math.max(4, inGame(R).length);
function reprice(s) { s.price = r2(Math.max(0.5, s.F * Math.exp(s.imp + s.w))); }
function sample(R) { for (const s of R.stocks) s.hist.push(s.price); }
const longVal = (R, p) => R.stocks.reduce((a, s) => a + Math.max(0, p.pos[s.id] || 0) * s.price, 0);
const shortVal = (R, p) => R.stocks.reduce((a, s) => a + Math.max(0, -(p.pos[s.id] || 0)) * s.price, 0);
const equity = (R, p) => p.cash + longVal(R, p) - shortVal(R, p);
const freeMoney = (R, p) => Math.max(0, equity(R, p) - longVal(R, p) - shortVal(R, p));

// ——— партия ———
function startGame(R) {
  const ps = R.players.filter((p) => !p.gone);
  if (ps.length < MIN_PLAYERS) throw new Error(`Нужно минимум ${MIN_PLAYERS} участника — можно добавить ботов`);
  if (!ps.some((p) => !p.bot)) throw new Error('Нужен хотя бы один живой игрок');
  const chosen = shuffle(D.COMPANIES.slice()).slice(0, R.settings.stocks);
  chosen.sort((a, b) => D.COMPANIES.indexOf(a) - D.COMPANIES.indexOf(b));
  R.stocks = chosen.map((c) => { const s = { id: c.id, c, F: c.price * (0.85 + 0.3 * rf()), imp: 0, w: 0, hist: [], open: 0, report: null }; reprice(s); s.open = s.price; return s; });
  R.dayIdx = [];
  for (const p of R.players) {
    p.inGame = ps.includes(p);
    Object.assign(p, { cash: START_CASH, pos: {}, avg: {}, tips: [], rumorsLeft: 2, stats: { trades: 0, shortPnl: 0, best: null, worst: null, margin: 0, fees: 0 }, lastTrade: 0, dayStart: START_CASH });
  }
  R.day = 0; R.feed = []; R.news = []; R.rumors = []; R.tape = []; R.ranks = null; R.prevRanks = null; R.result = null; R.winner = null; R.hype = null;
  feed(R, 'info', 'Биржа открывается!');
  startDay(R);
}

function genDay(R) {
  let ev = pick(D.EVENTS);
  if (R.plan && R.plan.ev === ev) ev = pick(D.EVENTS);
  const truth = !Object.keys(ev.f).length || rf() < 0.75, mag = 0.6 + 0.8 * rf();
  const factors = {};
  if (truth) for (const [k, v] of Object.entries(ev.f)) factors[k] = v * mag;
  const storyIds = shuffle(R.stocks.map((s) => s.id)).slice(0, Math.min(2, R.stocks.length));
  const e = {}, story = {};
  const calc = (s) => {
    const c = s.c;
    let x = c.drift + c.vol * 0.6 * gauss();
    for (const [k, v] of Object.entries(c.exp)) x += v * (factors[k] || 0);
    x += factors.market || 0;
    if (c.special && rf() < c.special.p) {
      x += c.special.min + (c.special.max - c.special.min) * rf();
      story[s.id] = c.special.text;
    } else if (storyIds.includes(s.id)) {
      const sign = rf() < 0.5 ? 1 : -1;
      x += sign * (8 + 12 * rf()) * (c.storyMag || 1) * Math.max(0.55, (c.vol + 3) / 8);
      story[s.id] = true;
    }
    return x;
  };
  for (const s of R.stocks) if (!s.c.beta) e[s.id] = clamp(calc(s), -55, 80);
  const others = Object.values(e);
  const avg = others.length ? others.reduce((a, b) => a + b, 0) / others.length : 0;
  for (const s of R.stocks) if (s.c.beta) e[s.id] = clamp(s.c.beta * avg + calc(s) - s.c.drift, -55, 80);
  // текст сюжета — по итоговому знаку (кроме редких особых событий)
  for (const s of R.stocks) if (story[s.id] === true) story[s.id] = pick(e[s.id] >= 0 ? s.c.up : s.c.down);
  return { ev, truth, factors, e, story, storyIds };
}

function dirOf(x) { return x >= 3 ? 'up' : x <= -3 ? 'down' : 'flat'; }
function giveTips(R) {
  const plan = R.plan;
  const order = [...plan.storyIds, ...shuffle(R.stocks.map((s) => s.id).filter((id) => !plan.storyIds.includes(id)))];
  for (const id of Object.keys(plan.story)) if (!order.includes(id)) order.unshift(id);
  const ps = shuffle(inGame(R));
  ps.forEach((p, i) => {
    const sid = order[i % order.length], s = stockById(R, sid), real = plan.e[sid];
    const src = pick(D.SOURCES);
    const actual = dirOf(real);
    const honest = rf() * 100 < src.acc;
    const said = honest ? actual : actual === 'flat' ? pick(['up', 'down']) : (rf() < 0.6 ? (actual === 'up' ? 'down' : 'up') : 'flat');
    const strong = said !== 'flat' && (honest ? Math.abs(real) >= 12 : rf() < 0.3);
    const what = said === 'up' ? 'будет ХОРОШИМ 📈' : said === 'down' ? 'будет ПЛОХИМ 📉' : 'будет скучным, без сюрпризов 😐';
    p.tips.push({ day: R.day, sid, said, strong, acc: src.acc, src: src.s, text: `${src.s} шепчет: отчёт «${s.c.name}» ${what}${strong ? ' Очень сильно!' : ''}` });
  });
}

function startDay(R) {
  R.day++;
  R.plan = genDay(R);
  R.today = [{ kind: 'morning', text: R.plan.ev.t }];
  R.news.push({ day: R.day, kind: 'morning', text: R.plan.ev.t });
  R.breakDone = false; R.margins = []; R.hype = null; R.tape = []; R.botRumorAt = {};
  R.dayIdx.push(R.stocks.length ? R.stocks[0].hist.length : 0);
  for (const s of R.stocks) { s.open = s.price; s.report = null; }
  for (const p of inGame(R)) { p.dayStart = equity(R, p); p.rumorsLeft = 2; } // 2 слуха на каждый день
  sample(R);
  giveTips(R);
  feed(R, 'news', `День ${R.day}. ${R.plan.ev.t}`);
  phase(R, 'news', T.news, () => startTrade(R));
}
function startTrade(R) {
  R.sampleN = 0;
  phase(R, 'trade', R.settings.trade, () => closeDay(R));
  feed(R, 'info', 'Торги открыты! 🔔');
}

// раз в TICK: «дрожание» цен, срочная новость, боты, проверка шортов
setInterval(() => {
  for (const R of rooms.values()) {
    if (R.phase !== 'trade' || R.paused) continue;
    try {
      for (const s of R.stocks) { s.w = s.w * 0.96 + gauss() * 0.0022 * Math.sqrt(s.c.vol / 4); reprice(s); }
      if (!R.breakDone && R.endsAt - Date.now() <= R.settings.trade * 500) breaking(R);
      for (const b of inGame(R)) if (b.bot && !b.gone) botAct(R, b);
      checkMargins(R);
      if (++R.sampleN % 7 === 0) sample(R);
      broadcast(R);
    } catch (e) { console.error(e); }
  }
}, TICK);

function breaking(R) {
  R.breakDone = true;
  const s = pick(R.stocks);
  const sign = rf() < 0.5 ? 1 : -1;
  const mag = (5 + 7 * rf()) * (s.c.vol >= 10 ? 1.6 : 1);
  s.F *= 1 + sign * mag / 100; reprice(s);
  const text = pick(D.BREAKING[sign > 0 ? 'up' : 'down']).replace('{n}', s.c.name);
  R.today.push({ kind: 'breaking', text, sid: s.id, chg: r2(sign * mag) });
  R.news.push({ day: R.day, kind: 'breaking', text });
  feed(R, 'breaking', '⚡ СРОЧНО: ' + text);
}

function realize(p, s, pnl) {
  const rec = { pnl: Math.round(pnl), sid: s.id, name: s.c.name };
  if (!p.stats.best || rec.pnl > p.stats.best.pnl) p.stats.best = rec;
  if (!p.stats.worst || rec.pnl < p.stats.worst.pnl) p.stats.worst = rec;
}
// side: buy | sell; amount — рубли или 'max'. Возвращает исполненное количество.
function trade(R, p, sid, side, amount, forced) {
  if (!forced) {
    if (R.phase !== 'trade') throw new Error('Сейчас торги закрыты');
    if (!p.inGame) throw new Error('Вы не участвуете в этой партии');
    if (Date.now() - (p.lastTrade || 0) < 150) throw new Error('Не так быстро');
  }
  const s = stockById(R, sid);
  if (!s) throw new Error('Нет такой акции');
  const pos = p.pos[sid] || 0;
  const want = amount === 'max' ? Infinity : Number(amount);
  if (!(want > 0)) throw new Error('Выберите сумму');
  let qty, exec;
  if (side === 'buy') {
    exec = s.price * (1 + SPREAD);
    const max = pos < 0 ? -pos : Math.floor(freeMoney(R, p) / exec);
    qty = Math.min(max, Math.floor(want / exec));
    if (amount === 'max') qty = max;
    if (pos < 0 && qty > p.cash / exec) qty = Math.floor(p.cash / exec);
    if (qty <= 0) throw new Error(pos < 0 ? 'Не хватает денег, чтобы откупить' : 'Не хватает свободных денег');
    p.cash -= qty * exec;
    if (pos < 0) { const pnl = (p.avg[sid] - exec) * qty; p.stats.shortPnl += pnl; realize(p, s, pnl); }
    else p.avg[sid] = ((p.avg[sid] || 0) * pos + exec * qty) / (pos + qty);
    p.pos[sid] = pos + qty;
  } else if (side === 'sell') {
    exec = s.price * (1 - SPREAD);
    const max = pos > 0 ? pos : Math.floor(freeMoney(R, p) / s.price);
    qty = Math.min(max, Math.floor(want / s.price));
    if (amount === 'max') qty = max;
    if (qty <= 0) throw new Error(pos > 0 ? 'Нечего продавать' : 'Лимит шортов исчерпан: ставить на падение можно на сумму не больше свободных денег');
    p.cash += qty * exec;
    if (pos > 0) realize(p, s, (exec - p.avg[sid]) * qty);
    else p.avg[sid] = ((p.avg[sid] || 0) * -pos + exec * qty) / (-pos + qty);
    p.pos[sid] = pos - qty;
  } else throw new Error('Неизвестная сделка');
  if (!p.pos[sid]) { delete p.pos[sid]; delete p.avg[sid]; }
  const value = qty * s.price, sign = side === 'buy' ? 1 : -1;
  s.imp = clamp(s.imp + sign * value / liqOf(R, s), -0.5, 0.5); reprice(s);
  p.lastTrade = Date.now(); p.stats.trades++;
  if (!forced && value >= 10000) {
    const kind = side === 'buy' ? (pos < 0 ? 'cover' : 'buy') : (pos > 0 ? 'sell' : 'short');
    R.tape.push({ t: Date.now(), sid, kind, k: Math.round(value / 1000) });
    if (R.tape.length > 10) R.tape.shift();
  }
  return qty;
}

function checkMargins(R) {
  for (const p of inGame(R)) {
    const sv = shortVal(R, p);
    if (sv <= 0 || equity(R, p) >= MARGIN * sv) continue;
    for (const s of R.stocks) if ((p.pos[s.id] || 0) < 0) {
      const qty = -p.pos[s.id], exec = s.price * (1 + SPREAD);
      p.cash -= qty * exec;
      const pnl = (p.avg[s.id] - exec) * qty; p.stats.shortPnl += pnl; realize(p, s, pnl);
      delete p.pos[s.id]; delete p.avg[s.id];
      s.imp = clamp(s.imp + qty * s.price / liqOf(R, s), -0.5, 0.5); reprice(s);
    }
    p.stats.margin++;
    R.margins.push(p.id);
    feed(R, 'margin', `🎺 Брокер принудительно закрыл шорты: ${p.name}`);
  }
}

function rankList(R) {
  return inGame(R).map((p) => ({ id: p.id, eq: equity(R, p) })).sort((a, b) => b.eq - a.eq).map((x) => x.id);
}

function closeDay(R) {
  const reports = [];
  for (const s of R.stocks) {
    const before = s.price;
    s.imp *= 0.5; s.w = 0;
    s.F *= 1 + R.plan.e[s.id] / 100;
    reprice(s);
    const chg = (s.price / before - 1) * 100;
    const text = R.plan.story[s.id] || (chg >= 4 ? 'Отчёт лучше ожиданий' : chg <= -4 ? 'Отчёт хуже ожиданий' : 'Отчёт без сюрпризов');
    s.report = { chg: r2(chg), text, story: !!R.plan.story[s.id] };
    reports.push({ sid: s.id, chg: r2(chg), dayChg: r2((s.price / s.open - 1) * 100), text });
  }
  let fees = 0;
  for (const p of inGame(R)) {
    const fee = shortVal(R, p) * SHORT_FEE;
    if (fee > 0) { p.cash -= fee; p.stats.fees += fee; fees += fee; }
  }
  checkMargins(R);
  sample(R);
  R.prevRanks = R.ranks; R.ranks = rankList(R);
  const exposed = R.stocks.filter((s) => Object.keys(R.plan.ev.f).some((k) => k === 'market' || s.c.exp[k])).map((s) => s.c.name);
  R.result = {
    day: R.day, reports, morning: R.plan.ev.t, truth: R.plan.truth, exposed, margins: R.margins.slice(), fees: Math.round(fees),
    dayDelta: Object.fromEntries(inGame(R).map((p) => [p.id, Math.round(equity(R, p) - p.dayStart)])),
  };
  const big = reports.slice().sort((a, b) => Math.abs(b.chg) - Math.abs(a.chg))[0];
  feed(R, 'close', `Закрытие дня ${R.day}${big ? `: «${stockById(R, big.sid).c.name}» ${big.chg > 0 ? '+' : ''}${big.chg.toFixed(1)}%` : ''}`);
  phase(R, 'close', T.close, () => (R.day >= R.settings.days ? finish(R) : startDay(R)));
}

function finish(R) {
  clearTimeout(R.timer); R.onEnd = null;
  // в конце все позиции закрываются по последней цене
  for (const p of inGame(R)) for (const s of R.stocks) {
    const q = p.pos[s.id] || 0; if (!q) continue;
    if (q > 0) realize(p, s, (s.price - p.avg[s.id]) * q);
    else { const pnl = (p.avg[s.id] - s.price) * -q; p.stats.shortPnl += pnl; realize(p, s, pnl); }
  }
  const ranking = inGame(R).map((p) => { const eq = Math.round(equity(R, p)); return { id: p.id, name: p.name, color: p.color, bot: !!p.bot, equity: eq, pct: r2((eq / START_CASH - 1) * 100) }; }).sort((a, b) => b.equity - a.equity);
  const ps = inGame(R);
  const titles = [];
  const top = (arr, f) => arr.slice().sort((a, b) => f(b) - f(a))[0];
  if (ranking[0]) titles.push({ icon: '🐺', title: 'Волк с Уолл-стрит', id: ranking[0].id, why: `капитал ${money(ranking[0].equity)}` });
  const sk = top(ps, (p) => p.stats.shortPnl);
  if (sk && sk.stats.shortPnl > 500) titles.push({ icon: '🐻', title: 'Король шортов', id: sk.id, why: `заработал на падении ${money(sk.stats.shortPnl)}` });
  const bd = top(ps.filter((p) => p.stats.best), (p) => p.stats.best.pnl);
  if (bd && bd.stats.best.pnl > 0) titles.push({ icon: '💎', title: 'Сделка игры', id: bd.id, why: `«${bd.stats.best.name}»: +${money(bd.stats.best.pnl)}` });
  const hm = top(ps.filter((p) => p.stats.worst), (p) => -p.stats.worst.pnl);
  if (hm && hm.stats.worst.pnl < 0) titles.push({ icon: '🐹', title: 'Хомяк года', id: hm.id, why: `«${hm.stats.worst.name}»: −${money(-hm.stats.worst.pnl)}` });
  const ac = top(ps, (p) => p.stats.trades);
  if (ac && ac.stats.trades > 0) titles.push({ icon: '⚡', title: 'Самый активный', id: ac.id, why: `${ac.stats.trades} сделок` });
  const mc = top(ps, (p) => p.stats.margin);
  if (mc && mc.stats.margin > 0) titles.push({ icon: '🎺', title: 'Любимчик брокера', id: mc.id, why: `шорты закрыты принудительно: ${mc.stats.margin} раз` });
  for (const t of titles) { const p = byId(R, t.id); t.name = p ? p.name : '—'; t.color = p ? p.color : '#999'; }
  const winners = ranking.filter((x) => x.equity === ranking[0].equity).map((x) => x.id);
  R.winner = { ranking, titles, winners };
  R.phase = 'end'; R.endsAt = 0;
  feed(R, 'info', ranking[0] ? `Победитель: ${ranking[0].name}` : 'Игра окончена');
}

// ——— боты ———
function botTrade(R, b, sid, side, amount) { try { return trade(R, b, sid, side, amount); } catch { return 0; } }
function expFor(R, s) { const f = R.plan.ev.f; let x = f.market || 0; for (const [k, v] of Object.entries(s.c.exp)) x += v * (f[k] || 0); if (s.c.beta) x += (f.market || 0) * 0.5; return x; }
function botRumor(R, b, kind, s) {
  if (!R.settings.rumors || b.rumorsLeft <= 0 || !s) return;
  b.rumorsLeft--;
  addRumor(R, pick(D.BOT_RUMORS[kind]).replace('{n}', s.c.name));
}
function botAct(R, b) {
  const ch = b.char || 'blogger';
  const chance = { insider: 0.07, hamster: 0.1, pensioner: 0.04, bear: 0.07, blogger: 0.08 }[ch];
  if (rf() > chance) return;
  const eq = equity(R, b), tip = b.tips.filter((t) => t.day === R.day).pop();
  const posVal = (s) => (b.pos[s.id] || 0) * s.price;
  const chg = (s) => s.price / s.open - 1;
  const chunk = (k) => Math.max(1000, eq * k * (0.7 + 0.6 * rf()));
  if (ch === 'insider') {
    if (tip && rf() < 0.8) {
      const s = stockById(R, tip.sid), k = tip.strong ? 0.35 : 0.22;
      if (tip.said === 'up' && posVal(s) < eq * k) return botTrade(R, b, s.id, 'buy', chunk(0.1));
      if (tip.said === 'down' && posVal(s) > -eq * k * 0.7) return botTrade(R, b, s.id, 'sell', chunk(0.08));
    }
    const old = R.stocks.find((s) => b.pos[s.id] && (!tip || s.id !== tip.sid));
    if (old) return botTrade(R, b, old.id, b.pos[old.id] > 0 ? 'sell' : 'buy', 'max');
    return;
  }
  if (ch === 'hamster') {
    if (R.hype && R.hype.until > Date.now()) { const s = stockById(R, R.hype.sid); if (s && posVal(s) < eq * 0.4) return botTrade(R, b, s.id, 'buy', chunk(0.12)); }
    for (const s of R.stocks) if ((b.pos[s.id] || 0) > 0 && s.price < b.avg[s.id] * 0.95 && rf() < 0.6) return botTrade(R, b, s.id, 'sell', 'max');
    const best = R.stocks.slice().sort((x, y) => chg(y) - chg(x))[0];
    if (best && chg(best) > 0.01 && posVal(best) < eq * 0.35) return botTrade(R, b, best.id, 'buy', chunk(0.1));
    if (rf() < 0.03) botRumor(R, b, 'pump', pick(R.stocks));
    return;
  }
  if (ch === 'pensioner') {
    for (const s of R.stocks) if ((b.pos[s.id] || 0) > 0 && s.price > b.avg[s.id] * 1.08 && rf() < 0.5) return botTrade(R, b, s.id, 'sell', 'max');
    const good = R.stocks.filter((s) => expFor(R, s) > 3 || s.c.vol <= 3).sort((x, y) => expFor(R, y) - expFor(R, x));
    const s = good[0];
    if (s && posVal(s) < eq * 0.3) return botTrade(R, b, s.id, 'buy', chunk(0.06));
    return;
  }
  if (ch === 'bear') {
    if (tip && tip.said === 'down') { const s = stockById(R, tip.sid); if (posVal(s) > -eq * 0.3) return botTrade(R, b, s.id, 'sell', chunk(0.1)); }
    for (const s of R.stocks) if ((b.pos[s.id] || 0) < 0 && s.price < b.avg[s.id] * 0.95 && rf() < 0.5) return botTrade(R, b, s.id, 'buy', 'max');
    const bad = R.stocks.filter((s) => expFor(R, s) < -3 || chg(s) > 0.04).sort((x, y) => expFor(R, x) - expFor(R, y));
    if (bad[0] && posVal(bad[0]) > -eq * 0.25) return botTrade(R, b, bad[0].id, 'sell', chunk(0.08));
    if (tip && tip.said === 'up') { const s = stockById(R, tip.sid); if (posVal(s) < eq * 0.2) return botTrade(R, b, s.id, 'buy', chunk(0.08)); }
    if (rf() < 0.03) botRumor(R, b, 'doom', pick(R.stocks));
    return;
  }
  // блогерша: наугад + слухи про то, что купила
  const s = pick(R.stocks);
  if (rf() < 0.06) { const held = R.stocks.find((x) => (b.pos[x.id] || 0) > 0); return botRumor(R, b, held ? 'pump' : 'doom', held || s); }
  if ((b.pos[s.id] || 0) > 0 && rf() < 0.4) return botTrade(R, b, s.id, 'sell', 'max');
  if (tip && tip.said === 'up' && rf() < 0.5) return botTrade(R, b, tip.sid, 'buy', chunk(0.1));
  return botTrade(R, b, s.id, rf() < 0.75 ? 'buy' : 'sell', chunk(0.07));
}

// ——— слухи ———
function addRumor(R, text) {
  R.rumors.push({ t: Date.now(), day: R.day, text });
  if (R.rumors.length > 40) R.rumors.shift();
  feed(R, 'rumor', '📢 Слух: ' + text);
  const low = text.toLowerCase();
  const s = R.stocks.find((x) => x.c.keys.some((k) => low.includes(k)) || low.includes(x.c.name.toLowerCase()));
  if (s) R.hype = { sid: s.id, until: Date.now() + 25000 };
}

// ——— состояние ———
function baseState(R) {
  const s = {
    game: 'birzha', room: R.code, phase: R.phase, now: Date.now(), endsAt: R.paused ? Date.now() + R.paused.left : R.endsAt || 0, paused: !!R.paused,
    settings: R.settings, day: R.day || 0, start: START_CASH,
    players: R.players.filter((p) => !p.gone).map((p) => ({ id: p.id, name: p.name, color: p.color, online: p.bot || p.streams.size > 0, bot: !!p.bot, about: p.about || '', inGame: !!p.inGame })),
    stocks: R.stocks.map((x) => ({ id: x.id, name: x.c.name, emoji: x.c.emoji, trait: x.c.trait, price: x.price, open: x.open, chg: r2((x.price / x.open - 1) * 100), report: R.phase === 'close' || R.phase === 'end' ? x.report : null })),
    today: R.today || [], rumors: (R.rumors || []).filter((x) => x.day === R.day).slice(-6).map((x) => ({ t: x.t, text: x.text })),
    tape: R.tape || [], ranks: R.ranks, prevRanks: R.prevRanks, winner: R.winner || null, feed: R.feed.slice(-6),
  };
  if (R.phase === 'close' || R.phase === 'end') s.result = R.result;
  return s;
}
function tvState(R) {
  const s = baseState(R);
  s.info = H.netInfo();
  s.hist = Object.fromEntries(R.stocks.map((x) => [x.id, x.hist.concat([x.price])]));
  s.dayIdx = R.dayIdx || [];
  s.companies = D.COMPANIES.map((c) => ({ name: c.name, emoji: c.emoji }));
  return s;
}
function phoneState(R, p) {
  const s = baseState(R);
  const me = { id: p.id, name: p.name, color: p.color, isAdmin: R.players.filter((x) => !x.bot)[0] === p, inGame: !!p.inGame };
  if (p.inGame && R.stocks.length) {
    Object.assign(me, {
      cash: Math.round(p.cash), pos: p.pos, avg: Object.fromEntries(Object.entries(p.avg).map(([k, v]) => [k, r2(v)])),
      equity: Math.round(equity(R, p)), free: Math.round(freeMoney(R, p)), longVal: Math.round(longVal(R, p)), shortVal: Math.round(shortVal(R, p)),
      tips: p.tips.slice().reverse(), rumorsLeft: p.rumorsLeft, place: R.ranks ? R.ranks.indexOf(p.id) + 1 : 0, of: inGame(R).length,
      dayStart: Math.round(p.dayStart),
    });
  }
  s.me = me;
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
  const p = { id: nextId++, token: token(), name, color: COLORS.find((c) => !used.has(c)) || pick(COLORS), streams: new Set() };
  R.players.push(p);
  return p;
}
function removePlayer(R, p) {
  for (const r of p.streams) { sendTo(r, { kicked: true }); try { r.end(); } catch { /* */ } }
  p.streams.clear();
  if (R.phase === 'lobby' || R.phase === 'end' || !p.inGame) { R.players = R.players.filter((x) => x !== p); return; }
  p.gone = true; // портфель остаётся и участвует в итогах
  feed(R, 'info', `${p.name} покинул(а) биржу — его портфель замер`);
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
  const admin = isTv || (p && R.players.filter((x) => !x.bot && !x.gone)[0] === p);
  if (body.type === 'pause') { if (!isTv) throw new Error('Пауза — с главного экрана'); togglePause(R); broadcast(R); return; }
  if (R.paused && !['kick', 'lobby', 'leave'].includes(body.type)) throw new Error('Игра на паузе — подождите');
  let ret = null;
  switch (body.type) {
    case 'settings': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Нельзя');
      const v = body.value || {};
      if ([3, 5, 7].includes(Number(v.days))) R.settings.days = Number(v.days);
      if ([120, 180, 240].includes(Number(v.trade))) R.settings.trade = Number(v.trade);
      if ([4, 5, 6, 7].includes(Number(v.stocks))) R.settings.stocks = Number(v.stocks);
      if (v.rumors !== undefined) R.settings.rumors = !!v.rumors;
      break;
    }
    case 'start':
      if (!admin && !(p && R.phase === 'lobby')) throw new Error('Нет прав');
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Игра уже идёт');
      R.players = R.players.filter((x) => !x.gone);
      startGame(R); break;
    case 'lobby':
      if (!admin) throw new Error('Нет прав');
      clearTimeout(R.timer); R.onEnd = null; R.paused = null; R.phase = 'lobby'; R.winner = null; R.stocks = []; R.day = 0; R.ranks = null;
      R.players = R.players.filter((x) => !x.gone);
      for (const x of R.players) x.inGame = false;
      break;
    case 'skip': if (!isTv) throw new Error('Нет прав'); if (R.onEnd) endPhase(R); break;
    case 'more': if (!isTv || !['trade', 'news'].includes(R.phase)) throw new Error('Нельзя'); R.endsAt += 30000; arm(R); break;
    case 'trade': ret = { qty: trade(R, p, String(body.stock || ''), body.side, body.amount === 'max' ? 'max' : Number(body.amount)) }; break;
    case 'rumor': {
      if (!p || !p.inGame) throw new Error('Вы не участвуете');
      if (!R.settings.rumors) throw new Error('Слухи выключены');
      if (!['news', 'trade'].includes(R.phase)) throw new Error('Слух можно запустить во время торгов');
      if (p.rumorsLeft <= 0) throw new Error('Слухи на сегодня закончились — завтра будут ещё два');
      const text = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 90);
      if (text.length < 3) throw new Error('Напишите слух');
      p.rumorsLeft--;
      addRumor(R, text);
      break;
    }
    case 'addBot': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Ботов добавляют в лобби');
      if (R.players.filter((x) => !x.gone).length >= MAX_PLAYERS) throw new Error('Мест нет');
      const used = new Set(R.players.map((x) => x.name)), usedC = new Set(R.players.filter((x) => !x.gone).map((x) => x.color));
      const def = D.BOTS.find((b) => !used.has(b.name));
      if (!def) throw new Error('Все боты уже за столом');
      R.players.push({ id: nextId++, token: null, name: def.name, char: def.char, about: def.about, color: COLORS.find((c) => !usedC.has(c)) || pick(COLORS), streams: new Set(), bot: true });
      break;
    }
    case 'kick': { if (!isTv) throw new Error('Нет прав'); const k = byId(R, body.id); if (k) removePlayer(R, k); break; }
    case 'leave':
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Выйти можно только до начала');
      removePlayer(R, p); break;
    case 'debug':
      if (process.env.SUB_DEBUG !== '1') throw new Error('Нельзя');
      if (body.what === 'fast') { T.news = Number(body.news) || 2; T.close = Number(body.close) || 2; if (body.trade) R.settings.trade = Number(body.trade); }
      break;
    default: throw new Error('Неизвестное действие');
  }
  broadcast(R);
  return ret;
}

// ——— HTTP ———
const SSE_HEAD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' };
async function handle(req, res, u) {
  const p = u.pathname;
  if (req.method === 'GET' && p === '/birzha/events') {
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
  if (req.method === 'GET' && p === '/birzha/api/players') {
    const R = getRoom(u.searchParams.get('room'));
    if (!R) { H.json(res, 404, { error: 'Комната не найдена' }); return true; }
    H.json(res, 200, { phase: R.phase, players: R.players.filter((x) => !x.gone && !x.bot).map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    return true;
  }
  if (req.method === 'POST' && p === '/birzha/api/rejoin') {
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
  if (req.method === 'POST' && p === '/birzha/api/join') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    if (R.phase !== 'lobby' && R.phase !== 'end') { const same = R.players.find((x) => !x.gone && !x.bot && x.name.toLowerCase() === String(body.name || '').trim().toLowerCase()); if (!same) throw new Error('Игра уже идёт — дождитесь следующей партии'); }
    const pl = join(R, body.name);
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/birzha/api/act') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Игра не найдена — возможно, сервер перезапускался. Обновите страницу.');
    const out = act(R, body);
    H.json(res, 200, { ok: true, ...(out || {}) });
    return true;
  }
  return false;
}

module.exports = { init, handle, hasRoom, _rooms: rooms };
