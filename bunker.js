'use strict';
// «Последний бункер». Экран: /bunker/tv   Телефоны: /bunker?r=КОД
// Выжившие против тайных заговорщиков. Раунд: досье → кризис → совет → (изгнание в Пустошь).

const crypto = require('crypto');
const D = require('./bunker-data');

const rnd = (n) => crypto.randomInt(n);
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MIN_PLAYERS = 5, MAX_PLAYERS = 12;
const MAX_ROUNDS = 8, GOOD_WIN = 5, BAD_WIN = 6, START_TRACK = 6, MAX_TRACK = 10;
const HAND = 4, WASTE_HAND = 2;
const COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#b388ff', '#ff924c', '#00b4d8', '#f15bb5', '#c5ca30', '#ff8fab', '#52b788', '#e9c46a'];
const SPEED = {
  fast: { roles: 15, talk: 45, crisis: 25, nominate: 25, vote: 20, pres: 20, zav: 20, power: 25, exTalk: 40, exVote: 25, show: 5 },
  normal: { roles: 20, talk: 75, crisis: 40, nominate: 40, vote: 30, pres: 30, zav: 30, power: 40, exTalk: 60, exVote: 35, show: 7 },
  slow: { roles: 30, talk: 110, crisis: 55, nominate: 55, vote: 40, pres: 40, zav: 40, power: 55, exTalk: 90, exVote: 45, show: 8 },
};
const consCount = (n) => (n <= 6 ? 1 : n <= 9 ? 2 : 3);
const TRACK_LABEL = { food: 'Еда', energy: 'Энергия', morale: 'Мораль' };

let H = null;
let otherTaken = () => false;
const rooms = new Map();
let nextId = 1, cardId = 1;

function init(helpers) { H = helpers; otherTaken = helpers.codeTaken || otherTaken; }
const norm = (c) => String(c || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
function hasRoom(c) { return rooms.has(norm(c)); }
function makeCode() { for (;;) { let c = ''; for (let i = 0; i < 4; i++) c += ABC[rnd(ABC.length)]; if (!rooms.has(c) && !otherTaken(c)) return c; } }
function createRoom(code) {
  code = norm(code);
  if (code.length !== 4 || rooms.has(code) || otherTaken(code)) code = makeCode();
  const R = { code, tv: new Set(), lastActive: Date.now(), phase: 'lobby', players: [], settings: { speed: 'normal', letters: true }, timer: null, feed: [], log: [] };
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
const bunker = (R) => R.players.filter((p) => p.loc === 'bunker');
const waste = (R) => R.players.filter((p) => p.loc === 'waste');
const nm = (R, id) => (byId(R, id) || { name: '—' }).name;
function log(R, text) { R.log.push({ t: Date.now(), text }); if (R.log.length > 40) R.log.shift(); }

// ——— фазы с таймером ———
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
function phase(R, name, secs, onEnd) {
  clearTimeout(R.timer);
  R.phase = name; R.endsAt = Date.now() + secs * 1000; R.onEnd = onEnd;
  arm(R);
}
function arm(R) {
  clearTimeout(R.timer);
  if (R.paused) { R.paused.left = Math.max(0, R.endsAt - Date.now()); return; }
  const fn = R.onEnd, ph = R.phase;
  R.timer = setTimeout(() => {
    if (R.phase !== ph || R.onEnd !== fn) return;
    try { fn(); } catch (e) { console.error(e); }
    broadcast(R);
  }, Math.max(0, R.endsAt - Date.now()));
}
function endPhase(R) { const fn = R.onEnd; if (fn) { R.onEnd = null; clearTimeout(R.timer); fn(); } }

// ——— старт ———
function newCard(k) {
  const v = k === 'junk' || k === 'rot' ? 0 : rnd(4) === 0 ? 2 : 1;
  return { id: 'c' + (cardId++), k, v, name: pick(D.RES[k].names) };
}
const randRes = () => newCard(pick(['food', 'food', 'food', 'energy', 'energy', 'energy', 'morale', 'morale', 'morale', 'junk']));
function refill(R) {
  for (const p of R.players) {
    if (p.loc === 'bunker') {
      while (p.hand.length < HAND) p.hand.push(randRes());
      if (p.side === 'cons' && !p.hand.some((c) => c.k === 'rot') && rnd(10) < 4) p.hand.push(newCard('rot'));
    } else if (p.loc === 'waste') {
      while (p.hand.length < WASTE_HAND) p.hand.push(randRes());
      if (p.side === 'cons' && !p.hand.some((c) => c.k === 'rot') && rnd(2) === 0) p.hand.push(newCard('rot'));
    }
  }
}

function startGame(R) {
  const ps = R.players;
  if (ps.length < MIN_PLAYERS) throw new Error(`Нужно минимум ${MIN_PLAYERS} игроков`);
  const order = shuffle(ps.map((p) => p.id));
  const sides = shuffle(ps.map((_, i) => (i < consCount(ps.length) ? 'cons' : 'surv')));
  const profs = shuffle(D.PROFESSIONS.slice());
  const pools = { health: shuffle(D.HEALTH.slice()), bag: shuffle(D.BAGGAGE.slice()), hobby: shuffle(D.HOBBY.slice()), phobia: shuffle(D.PHOBIA.slice()), fact: shuffle(D.FACT.slice()) };
  ps.forEach((p, i) => {
    p.side = sides[i]; p.loc = 'bunker'; p.used = false; p.extra = 0; p.notes = []; p.inbox = []; p.hand = []; p.lastMsg = 0;
    const pr = profs[i % profs.length];
    p.dossier = { prof: pr.name, health: pools.health[i], bag: pools.bag[i], hobby: pools.hobby[i], phobia: pools.phobia[i], fact: pools.fact[i] };
    p.ability = pr;
    if (p.side === 'cons') p.hand.push(newCard('rot'));
  });
  R.order = order; R.presPtr = rnd(order.length); R.nextPres = null; R.lastPres = null; R.lastZav = null;
  R.round = 0; R.tracks = { food: START_TRACK, energy: START_TRACK, morale: START_TRACK }; R.good = 0; R.bad = 0; R.chaos = 0;
  R.deck = shuffle([...D.GOOD.map((c) => ({ ...c, good: true })), ...D.BAD.map((c) => ({ ...c, good: false }))]); R.discard = [];
  R.crisisDeck = shuffle(D.CRISES.slice());
  R.mail = []; R.feed = []; R.log = []; R.winner = null; R.protectedId = null; R.mechanic = false; R.teacherId = null;
  R.crisis = null; R.council = null; R.decree = null; R.ex = null; R.power = null; R.ready = new Set();
  refill(R);
  log(R, 'Двери бункера закрылись');
  phase(R, 'roles', sp(R).roles, () => startRound(R));
}

function win(R, side, reason) {
  clearTimeout(R.timer); R.onEnd = null;
  R.winner = { side, reason };
  R.phase = 'end'; R.endsAt = 0;
  log(R, reason);
  return true;
}
function checkWin(R) {
  if (R.phase === 'end') return true;
  const b = bunker(R), cons = b.filter((p) => p.side === 'cons').length, surv = b.length - cons;
  if (R.good >= GOOD_WIN) return win(R, 'surv', 'Принято 5 хороших решений — бункер наладил жизнь!');
  if (R.bad >= BAD_WIN) return win(R, 'cons', 'Принято 6 вредных решений — бункер развалился.');
  for (const k of Object.keys(R.tracks)) if (R.tracks[k] <= 0) return win(R, 'cons', `${TRACK_LABEL[k]} на нуле — бункер не выжил.`);
  if (cons === 0) return win(R, 'surv', 'Все заговорщики оказались в Пустоши!');
  if (cons >= surv) return win(R, 'cons', 'Заговорщиков в бункере не меньше, чем выживших, — они захватили власть.');
  return false;
}
const addTrack = (R, k, d) => { R.tracks[k] = Math.max(0, Math.min(MAX_TRACK, R.tracks[k] + d)); };

// ——— раунд ———
function startRound(R) {
  if (R.round >= MAX_ROUNDS) { win(R, 'surv', 'Продержались 8 раундов — прибыли спасатели!'); return; }
  R.round++;
  R.ready = new Set(); R.crisis = null; R.council = null; R.decree = null; R.ex = null; R.power = null;
  log(R, `Раунд ${R.round}`);
  if (R.round >= 3) { // бункер понемногу проедает запасы
    const k = pick(['food', 'energy', 'morale']);
    addTrack(R, k, -1); R.upkeep = k;
    log(R, `Расход: ${TRACK_LABEL[k].toLowerCase()} −1`);
    if (checkWin(R)) return;
  } else R.upkeep = null;
  phase(R, 'talk', sp(R).talk, () => startCrisis(R));
}

function startCrisis(R) {
  if (!R.crisisDeck.length) R.crisisDeck = shuffle(D.CRISES.slice());
  const c = R.crisisDeck.pop();
  const n = bunker(R).length;
  const need = Math.max(3, Math.round(n * 0.9)) + (R.round >= 5 ? 1 : 0);
  R.crisis = { ...c, need, subs: {}, result: null };
  phase(R, 'crisis', sp(R).crisis, () => resolveCrisis(R));
}
function crisisDone(R) { return [...bunker(R), ...waste(R)].every((p) => R.crisis.subs[p.id]); }
function submitCrisis(R, p, ids) {
  if (R.phase !== 'crisis') throw new Error('Сейчас нет кризиса');
  if (p.loc !== 'bunker' && p.loc !== 'waste') throw new Error('Вы не участвуете');
  if (R.crisis.subs[p.id]) throw new Error('Вы уже отправили карты');
  ids = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
  const max = p.loc === 'bunker' ? 2 : 1;
  if (ids.length > max) throw new Error(`Можно положить не больше ${max}`);
  const cards = ids.map((id) => p.hand.find((c) => c.id === id));
  if (cards.some((c) => !c)) throw new Error('Этой карты нет у вас на руке');
  p.hand = p.hand.filter((c) => !ids.includes(c.id));
  R.crisis.subs[p.id] = { cards, from: p.loc };
  if (crisisDone(R)) endPhase(R);
}
function resolveCrisis(R) {
  const C = R.crisis;
  const score = (c) => (c.k === C.k ? c.v : c.k === 'rot' ? -2 : -1);
  let cards = [];
  for (const s of Object.values(C.subs)) cards.push(...s.cards);
  let removed = null;
  if (R.mechanic && cards.length) {
    let worst = 0;
    cards.forEach((c, i) => { if (score(c) < score(cards[worst])) worst = i; });
    if (score(cards[worst]) < 0) { removed = cards[worst]; cards.splice(worst, 1); }
    R.mechanic = false;
  }
  const total = cards.reduce((n, c) => n + score(c), 0);
  const outcome = total >= C.need + 3 ? 'great' : total >= C.need ? 'ok' : 'fail';
  if (outcome === 'great') addTrack(R, C.k, 1);
  if (outcome === 'fail') addTrack(R, C.k, -2);
  C.result = { cards: shuffle(cards.map((c) => ({ k: c.k, v: c.v, name: c.name, score: score(c) }))), total, outcome, removed: removed && { k: removed.k, name: removed.name }, fromWaste: Object.values(C.subs).filter((s) => s.from === 'waste' && s.cards.length).length };
  log(R, `Кризис «${C.name}»: ${total} из ${C.need} — ${outcome === 'fail' ? 'провал' : outcome === 'great' ? 'блестяще' : 'справились'}`);
  refill(R);
  phase(R, 'crisisResult', sp(R).show + 2, () => { if (!checkWin(R)) startNominate(R); });
}

// ——— совет ———
function nextPresident(R) {
  if (R.nextPres && byId(R, R.nextPres) && byId(R, R.nextPres).loc === 'bunker') { const id = R.nextPres; R.nextPres = null; return id; }
  R.nextPres = null;
  for (let k = 0; k < R.order.length; k++) {
    R.presPtr = (R.presPtr + 1) % R.order.length;
    const p = byId(R, R.order[R.presPtr]);
    if (p && p.loc === 'bunker') return p.id;
  }
  return null;
}
function eligible(R, presId) {
  const b = bunker(R);
  return b.filter((p) => p.id !== presId && p.id !== R.lastZav && !(b.length > 5 && p.id === R.lastPres)).map((p) => p.id);
}
function startNominate(R) {
  const pres = nextPresident(R);
  const el = pres ? eligible(R, pres) : [];
  if (!pres || !el.length) return afterCouncil(R);
  R.council = { pres, zav: null, votes: {}, pass: null, eligible: el };
  phase(R, 'nominate', sp(R).nominate, () => { const ok = R.council.eligible.filter((id) => (byId(R, id) || {}).loc === 'bunker'); if (!ok.length) return afterCouncil(R); nominate(R, R.council.pres, pick(ok)); });
}
function nominate(R, presId, zavId) {
  const C = R.council;
  if (R.phase !== 'nominate' || C.pres !== presId) throw new Error('Завхоза выбирает председатель');
  if (!C.eligible.includes(Number(zavId))) throw new Error('Этого игрока сейчас нельзя назначить');
  C.zav = Number(zavId);
  phase(R, 'vote', sp(R).vote, () => resolveVote(R));
}
function vote(R, p, yes) {
  if (R.phase !== 'vote') throw new Error('Сейчас не голосуем');
  if (p.loc !== 'bunker') throw new Error('Из Пустоши не голосуют');
  R.council.votes[p.id] = !!yes;
  if (bunker(R).every((x) => R.council.votes[x.id] !== undefined)) endPhase(R);
}
function resolveVote(R) {
  const C = R.council;
  const v = Object.values(C.votes);
  C.yes = v.filter(Boolean).length; C.no = v.length - C.yes;
  C.pass = C.yes > C.no;
  log(R, `Совет: ${nm(R, C.pres)} → ${nm(R, C.zav)}: ${C.pass ? 'одобрено' : 'отклонено'} (${C.yes}:${C.no})`);
  if (!C.pass) R.chaos++;
  phase(R, 'voteResult', sp(R).show, () => {
    if (C.pass) { R.chaos = 0; R.lastPres = C.pres; R.lastZav = C.zav; return startPres(R); }
    if (R.chaos >= 3) { R.chaos = 0; R.lastPres = null; R.lastZav = null; log(R, 'Три срыва совета подряд — в силу вступает верхнее решение колоды'); return enact(R, draw(R, 1)[0], true); }
    afterCouncil(R);
  });
}
function draw(R, n) {
  if (R.deck.length < n) { R.deck = shuffle(R.deck.concat(R.discard)); R.discard = []; }
  return R.deck.splice(0, n);
}
function startPres(R) {
  R.council.cards = draw(R, 3);
  phase(R, 'pres', sp(R).pres, () => presDiscard(R, R.council.pres, rnd(3)));
}
function presDiscard(R, id, idx) {
  const C = R.council;
  if (R.phase !== 'pres' || C.pres !== id) throw new Error('Сейчас решает председатель');
  idx = Number(idx); if (!(idx >= 0 && idx < C.cards.length)) throw new Error('Выберите карту');
  R.discard.push(C.cards.splice(idx, 1)[0]);
  phase(R, 'zav', sp(R).zav, () => zavEnact(R, C.zav, rnd(2)));
}
function zavEnact(R, id, idx) {
  const C = R.council;
  if (R.phase !== 'zav' || C.zav !== id) throw new Error('Сейчас решает завхоз');
  idx = Number(idx); if (!(idx >= 0 && idx < C.cards.length)) throw new Error('Выберите карту');
  const card = C.cards.splice(idx, 1)[0];
  R.discard.push(...C.cards); C.cards = [];
  enact(R, card, false);
}
function enact(R, card, chaos) {
  if (card.good) { R.good++; addTrack(R, card.k, 1); } else { R.bad++; addTrack(R, card.k, -1); }
  R.decree = { ...card, chaos };
  log(R, `Принято: «${card.name}» (${card.good ? 'полезное' : 'вредное'})`);
  phase(R, 'decree', sp(R).show + 3, () => {
    if (checkWin(R)) return;
    const pw = !card.good && !chaos ? D.POWERS[R.bad] : null;
    if (pw && R.council && byId(R, R.council.pres) && byId(R, R.council.pres).loc === 'bunker') return startPower(R, pw);
    afterCouncil(R);
  });
}
function startPower(R, type) {
  const pres = R.council.pres;
  const targets = bunker(R).filter((p) => p.id !== pres).map((p) => p.id);
  R.power = { type, pres, targets, target: null, done: false };
  phase(R, 'power', sp(R).power, () => { const ok = targets.filter((id) => (byId(R, id) || {}).loc === 'bunker'); if (!ok.length) return afterCouncil(R); usePower(R, pres, pick(ok)); });
}
function usePower(R, presId, targetId) {
  const P = R.power;
  if (R.phase !== 'power' || P.pres !== presId) throw new Error('Сейчас решает председатель');
  targetId = Number(targetId);
  if (!P.targets.includes(targetId)) throw new Error('Выберите игрока в бункере');
  const pres = byId(R, presId), t = byId(R, targetId);
  P.target = targetId; P.done = true;
  if (P.type === 'check') { pres.notes.push({ t: Date.now(), text: `🔍 Проверка: ${t.name} — ${t.side === 'cons' ? 'ЗАГОВОРЩИК' : 'выживший'}` }); log(R, `Председатель ${pres.name} проверил игрока ${t.name}`); }
  if (P.type === 'next') { R.nextPres = targetId; log(R, `${pres.name} назначил следующим председателем ${t.name}`); }
  if (P.type === 'jail') { expel(R, t); log(R, `${pres.name} отправил ${t.name} в Пустошь`); }
  phase(R, 'powerResult', sp(R).show, () => { if (!checkWin(R)) afterCouncil(R); });
}
function afterCouncil(R) {
  if (checkWin(R)) return;
  if (R.round % 2 === 0 && bunker(R).length > 2) { R.ready = new Set(); return phase(R, 'exTalk', sp(R).exTalk, () => startExVote(R)); }
  startRound(R);
}

// ——— изгнание ———
function expel(R, p) {
  p.loc = 'waste';
  p.hand = p.hand.slice(0, WASTE_HAND);
}
function startExVote(R) {
  R.ex = { votes: {}, result: null };
  phase(R, 'exVote', sp(R).exVote, () => resolveEx(R));
}
function exVote(R, p, targetId) {
  if (R.phase !== 'exVote') throw new Error('Сейчас не голосуем');
  if (p.loc !== 'bunker') throw new Error('Из Пустоши не голосуют');
  const t = byId(R, targetId);
  if (!t || t.loc !== 'bunker' || t.id === p.id) throw new Error('Выберите другого игрока в бункере');
  R.ex.votes[p.id] = t.id;
  if (bunker(R).every((x) => R.ex.votes[x.id] !== undefined)) endPhase(R);
}
function resolveEx(R) {
  const tally = {};
  for (const [voter, t] of Object.entries(R.ex.votes)) tally[t] = (tally[t] || 0) + (Number(voter) === R.teacherId ? 2 : 1);
  let max = 0; for (const v of Object.values(tally)) max = Math.max(max, v);
  const top = Object.keys(tally).filter((k) => tally[k] === max).map(Number);
  const res = { tally, expelled: null, saved: null, tie: false };
  if (!max) res.tie = true;
  else if (top.length > 1) res.tie = true;
  else if (top[0] === R.protectedId) { res.saved = top[0]; log(R, `Охранник защитил ${nm(R, top[0])} от изгнания!`); }
  else { res.expelled = top[0]; expel(R, byId(R, top[0])); log(R, `${nm(R, top[0])} изгнан(а) в Пустошь`); }
  if (res.tie) log(R, 'Голоса разделились — никого не изгнали');
  R.ex.result = res; R.protectedId = null; R.teacherId = null;
  phase(R, 'exResult', sp(R).show + 3, () => { if (!checkWin(R)) startRound(R); });
}

// ——— способности ———
function useAbility(R, p, targetId) {
  if (!['talk', 'exTalk', 'crisis'].includes(R.phase)) throw new Error('Способность можно применить во время обсуждения или кризиса');
  if (p.loc !== 'bunker') throw new Error('В Пустоши способности не работают');
  if (p.used) throw new Error('Вы уже применили способность');
  const ab = p.ability, t = targetId != null ? byId(R, targetId) : null;
  const need = ab.target;
  if (need) {
    if (!t || t.id === p.id) throw new Error('Выберите игрока');
    if (need === 'bunker' && t.loc !== 'bunker') throw new Error('Нужен игрок в бункере');
    if (need === 'waste' && t.loc !== 'waste') throw new Error('Нужен игрок из Пустоши');
    if (need === 'any' && t.loc === 'gone') throw new Error('Этого игрока нет');
  }
  const note = (text) => p.notes.push({ t: Date.now(), text });
  switch (ab.ability) {
    case 'energy2': addTrack(R, 'energy', 2); log(R, `${ab.name} ${p.name}: +2 энергии`); break;
    case 'food2': addTrack(R, 'food', 2); log(R, `${ab.name} ${p.name}: +2 еды`); break;
    case 'morale2': addTrack(R, 'morale', 2); log(R, `${ab.name} ${p.name}: +2 морали`); break;
    case 'bar': addTrack(R, 'food', 1); addTrack(R, 'morale', 1); log(R, `${ab.name} ${p.name}: +1 еды и +1 морали`); break;
    case 'detect': note(`🕵️ ${t.name} — ${t.side === 'cons' ? 'ЗАГОВОРЩИК' : 'выживший'}`); log(R, `${ab.name} ${p.name} кого-то проверил`); break;
    case 'guard': R.protectedId = t.id; log(R, `${ab.name} ${p.name} кого-то взял под защиту`); break;
    case 'mechanic': R.mechanic = true; log(R, `${ab.name} ${p.name} будет следить за котлом в кризисе`); break;
    case 'radio': {
      const sent = [...new Set(R.mail.filter((m) => m.from === t.id).map((m) => nm(R, m.to)))];
      const got = [...new Set(R.mail.filter((m) => m.to === t.id).map((m) => nm(R, m.from)))];
      note(`📻 ${t.name}: писал(а) — ${sent.join(', ') || 'никому'}; получал(а) от — ${got.join(', ') || 'никого'}`);
      log(R, `${ab.name} ${p.name} кого-то подслушал`); break;
    }
    case 'store': {
      if (R.deck.length < 3) { R.deck = shuffle(R.deck.concat(R.discard)); R.discard = []; }
      note(`📦 Верх колоды совета: ${R.deck.slice(0, 3).map((c) => (c.good ? '✅' : '❌') + ' ' + c.name).join(' · ')}`);
      log(R, `${ab.name} ${p.name} заглянул в колоду совета`); break;
    }
    case 'doctor': t.loc = 'bunker'; while (t.hand.length < HAND) t.hand.push(randRes()); log(R, `${ab.name} ${p.name} вернул ${t.name} из Пустоши!`); break;
    case 'teacher': R.teacherId = p.id; log(R, `${ab.name} ${p.name}: на ближайшем изгнании его голос — за два`); break;
    case 'blogger': t.extra = (t.extra || 0) + 1; { const ln = revealedLines(R, t); const last = ln[ln.length - 1]; log(R, `${ab.name} ${p.name} рассказал о ${t.name}: ${last ? last.label + ' — ' + last.text : '…'}`); } break;
    default: throw new Error('Неизвестная способность');
  }
  p.used = true;
  if (R.phase === 'crisis' && crisisDone(R)) endPhase(R);
  checkWin(R);
}

// ——— досье ———
function revealedCount(R, p) {
  if (R.phase === 'lobby') return 0;
  if (R.phase === 'end' || p.loc !== 'bunker') return 6;
  return Math.min(6, Math.max(0, R.round) + (p.extra || 0));
}
function revealedLines(R, p) { return D.LINES.slice(0, revealedCount(R, p)).map((l) => ({ k: l.k, label: l.label, text: p.dossier[l.k] })); }

// ——— состояние ———
function baseState(R) {
  const s = {
    game: 'bunker', room: R.code, phase: R.phase, now: Date.now(), endsAt: R.paused ? Date.now() + R.paused.left : R.endsAt || 0, paused: !!R.paused, settings: R.settings,
    round: R.round || 0, maxRounds: MAX_ROUNDS, upkeep: R.upkeep || null, tracks: R.tracks, good: R.good || 0, bad: R.bad || 0, chaos: R.chaos || 0, goodWin: GOOD_WIN, badWin: BAD_WIN, powers: D.POWERS,
    consCount: R.phase === 'lobby' ? consCount(Math.max(MIN_PLAYERS, R.players.length)) : R.players.filter((p) => p.side === 'cons').length,
    players: R.players.filter((p) => p.loc !== 'gone').map((p) => ({
      id: p.id, name: p.name, color: p.color, online: p.streams.size > 0, loc: p.loc || 'bunker',
      lines: p.dossier ? revealedLines(R, p) : [], used: !!p.used, ready: R.ready ? R.ready.has(p.id) : false,
      side: R.phase === 'end' ? p.side : undefined,
      crisisDone: R.phase === 'crisis' && R.crisis ? !!R.crisis.subs[p.id] : undefined,
      voted: R.phase === 'vote' && R.council ? R.council.votes[p.id] !== undefined : R.phase === 'exVote' && R.ex ? R.ex.votes[p.id] !== undefined : undefined,
    })),
    feed: R.feed.slice(-8), log: R.log.slice(-8), winner: R.winner || null,
  };
  if (R.crisis) s.crisis = { k: R.crisis.k, name: R.crisis.name, text: R.crisis.text, need: R.crisis.need, result: R.crisis.result };
  if (R.council) {
    const C = R.council;
    s.council = { pres: C.pres, zav: C.zav, eligible: C.eligible, pass: R.phase === 'vote' || R.phase === 'nominate' ? null : C.pass, yes: C.yes, no: C.no, votes: ['voteResult', 'pres', 'zav', 'decree', 'power', 'powerResult'].includes(R.phase) ? C.votes : null };
  }
  if (R.decree && ['decree', 'power', 'powerResult'].includes(R.phase)) s.decree = R.decree;
  if (R.power) s.power = { type: R.power.type, pres: R.power.pres, target: R.power.done && R.power.type !== 'check' ? R.power.target : R.power.done ? R.power.target : null, done: R.power.done };
  if (R.ex) s.ex = { result: R.phase === 'exResult' ? R.ex.result : null };
  if (R.phase === 'exResult' && R.ex && R.ex.result && R.ex.result.expelled) { const p = byId(R, R.ex.result.expelled); s.ex.expelledLines = revealedLines(R, p); }
  return s;
}
function tvState(R) { const s = baseState(R); s.info = H.netInfo(); return s; }
function phoneState(R, p) {
  const s = baseState(R);
  s.me = { id: p.id, name: p.name, color: p.color, isAdmin: R.players[0] === p, loc: p.loc || 'bunker' };
  if (R.phase !== 'lobby' && p.side) {
    s.me.side = p.side;
    if (p.side === 'cons') s.me.mates = R.players.filter((x) => x.side === 'cons' && x !== p && x.loc !== 'gone').map((x) => x.name);
    s.me.dossier = D.LINES.map((l, i) => ({ label: l.label, text: p.dossier[l.k], open: i < revealedCount(R, p) }));
    s.me.ability = { name: p.ability.name, desc: p.ability.desc, target: p.ability.target || null, used: !!p.used };
    s.me.hand = p.hand;
    s.me.inbox = p.inbox.slice(-25);
    s.me.notes = p.notes.slice(-10);
    if (R.phase === 'crisis' && R.crisis) s.me.crisisSent = !!R.crisis.subs[p.id];
    if (R.phase === 'vote' && R.council) s.me.myVote = R.council.votes[p.id];
    if (R.phase === 'exVote' && R.ex) s.me.myEx = R.ex.votes[p.id];
    if (R.phase === 'pres' && R.council && R.council.pres === p.id) s.me.cards = R.council.cards;
    if (R.phase === 'zav' && R.council && R.council.zav === p.id) s.me.cards = R.council.cards;
    if (R.phase === 'power' && R.power && R.power.pres === p.id) s.me.powerTargets = R.power.targets;
  }
  return s;
}

// ——— игроки ———
function join(R, name) {
  name = String(name || '').trim().slice(0, 14);
  if (!name) throw new Error('Введите имя');
  const same = R.players.find((p) => p.name.toLowerCase() === name.toLowerCase() && p.loc !== 'gone');
  if (same) { if (same.streams.size > 0) throw new Error('Это имя уже занято'); return same; }
  if (R.players.filter((p) => p.loc !== 'gone').length >= MAX_PLAYERS) throw new Error(`Мест нет — максимум ${MAX_PLAYERS} игроков`);
  const used = new Set(R.players.map((p) => p.color));
  const p = { id: nextId++, token: token(), name, color: COLORS.find((c) => !used.has(c)) || pick(COLORS), streams: new Set(), hand: [], inbox: [], notes: [] };
  R.players.push(p);
  return p;
}
function removePlayer(R, p) {
  for (const r of p.streams) { sendTo(r, { kicked: true }); try { r.end(); } catch { /* */ } }
  p.streams.clear();
  if (R.phase === 'lobby' || R.phase === 'end') { R.players = R.players.filter((x) => x !== p); return; }
  p.loc = 'gone';
  log(R, `${p.name} покинул(а) игру`);
  if (checkWin(R)) return;
  // не ждать ушедшего
  const C = R.council;
  if (R.phase === 'crisis' && crisisDone(R)) return endPhase(R);
  if (R.phase === 'vote' && bunker(R).every((x) => C.votes[x.id] !== undefined)) return endPhase(R);
  if (R.phase === 'exVote' && bunker(R).every((x) => R.ex.votes[x.id] !== undefined)) return endPhase(R);
  if (['nominate', 'pres', 'zav', 'power'].includes(R.phase) && C && (C.pres === p.id || (R.phase === 'zav' && C.zav === p.id))) return endPhase(R);
  if (R.phase === 'nominate' && C) C.eligible = C.eligible.filter((id) => id !== p.id);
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
  const p = body.token ? R.players.find((x) => x.token === body.token) : null;
  if (!isTv && !p) throw new Error('Вы не в игре — переподключитесь');
  const admin = isTv || (p && R.players[0] === p);
  if (body.type === 'pause') { if (!isTv) throw new Error('Пауза — с главного экрана'); togglePause(R); broadcast(R); return; }
  if (R.paused && !['letter', 'kick', 'lobby', 'settings', 'react', 'leave', 'reaction'].includes(body.type)) throw new Error('Игра на паузе — подождите');
  if (body.type === 'lobby' && R.paused) R.paused = null;
  const inGame = () => { if (!p || !p.side || p.loc === 'gone') throw new Error('Вы не участвуете в этой партии'); };
  switch (body.type) {
    case 'settings': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Нельзя');
      const v = body.value || {};
      if (SPEED[v.speed]) R.settings.speed = v.speed;
      if (v.letters !== undefined) R.settings.letters = !!v.letters;
      break;
    }
    case 'start':
      if (!admin && !(p && R.phase === 'lobby')) throw new Error('Нет прав');
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Игра уже идёт');
      R.players = R.players.filter((x) => x.loc !== 'gone');
      startGame(R); break;
    case 'lobby':
      if (!admin) throw new Error('Нет прав');
      clearTimeout(R.timer); R.onEnd = null; R.phase = 'lobby'; R.winner = null;
      R.players = R.players.filter((x) => x.loc !== 'gone');
      for (const x of R.players) { x.side = null; x.loc = 'bunker'; x.dossier = null; }
      break;
    case 'skip': // главный экран: закончить обсуждение / не ждать
      if (!isTv) throw new Error('Нет прав');
      if (R.onEnd) endPhase(R);
      break;
    case 'more':
      if (!isTv || !['talk', 'exTalk'].includes(R.phase)) throw new Error('Нельзя');
      R.endsAt += 30000; arm(R); break;
    case 'ready': {
      inGame();
      if (!['roles', 'talk', 'exTalk'].includes(R.phase)) return;
      R.ready.add(p.id);
      const need = R.phase === 'roles' ? R.players.filter((x) => x.loc !== 'gone') : bunker(R);
      if (need.every((x) => R.ready.has(x.id))) endPhase(R);
      break;
    }
    case 'crisis': inGame(); submitCrisis(R, p, body.cards); break;
    case 'nominate': inGame(); nominate(R, p.id, body.target); break;
    case 'vote': inGame(); vote(R, p, body.yes); break;
    case 'discard': inGame(); presDiscard(R, p.id, body.idx); break;
    case 'enact': inGame(); zavEnact(R, p.id, body.idx); break;
    case 'power': inGame(); usePower(R, p.id, body.target); break;
    case 'exvote': inGame(); exVote(R, p, body.target); break;
    case 'ability': inGame(); useAbility(R, p, body.target); break;
    case 'letter': {
      inGame();
      if (!R.settings.letters) throw new Error('Письма выключены');
      const t = byId(R, body.to); if (!t || t === p || t.loc === 'gone') throw new Error('Выберите получателя');
      const text = String(body.text || '').trim().slice(0, 160); if (!text) throw new Error('Напишите текст');
      if (Date.now() - (p.lastMsg || 0) < 8000) throw new Error('Не так часто — подождите пару секунд');
      p.lastMsg = Date.now();
      t.inbox.push({ from: p.id, fromName: p.name, text, t: Date.now() });
      p.inbox.push({ to: t.id, toName: t.name, text, t: Date.now(), mine: true });
      R.mail.push({ from: p.id, to: t.id, t: Date.now() });
      R.feed.push({ t: Date.now(), kind: 'letter', from: p.id, to: t.id });
      break;
    }
    case 'gift': {
      inGame();
      const t = byId(R, body.to); if (!t || t === p || t.loc === 'gone') throw new Error('Выберите получателя');
      const c = p.hand.find((x) => x.id === String(body.card)); if (!c) throw new Error('Выберите карту');
      if (R.phase === 'crisis') throw new Error('Во время кризиса передавать карты нельзя');
      p.hand = p.hand.filter((x) => x !== c); t.hand.push(c);
      t.inbox.push({ from: p.id, fromName: p.name, text: `🎁 Передал(а) вам карту: ${D.RES[c.k].icon} ${c.name}`, t: Date.now(), gift: true });
      R.feed.push({ t: Date.now(), kind: 'gift', from: p.id, to: t.id });
      break;
    }
    case 'kick': {
      if (!isTv) throw new Error('Нет прав');
      const k = byId(R, body.id); if (k) removePlayer(R, k); break;
    }
    case 'leave':
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Выйти можно только до начала');
      removePlayer(R, p); break;
    case 'debug':
      if (process.env.SUB_DEBUG !== '1') throw new Error('Нельзя');
      if (body.what === 'fast') { const s = Number(body.sec) || 2; for (const k of Object.keys(SPEED.fast)) SPEED.fast[k] = k === 'show' ? 1 : s; }
      break;
    default: throw new Error('Неизвестное действие');
  }
  broadcast(R);
}

// ——— HTTP ———
const SSE_HEAD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' };
async function handle(req, res, u) {
  const p = u.pathname;
  if (req.method === 'GET' && p === '/bunker/events') {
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
    const pl = R && R.players.find((x) => x.token === u.searchParams.get('token') && x.loc !== 'gone');
    if (!pl) { sendTo(res, { unknown: true, noRoom: !R }); res.end(); return true; }
    pl.streams.add(res);
    req.on('close', () => { pl.streams.delete(res); R.lastActive = Date.now(); broadcast(R); });
    broadcast(R);
    return true;
  }
  if (req.method === 'GET' && p === '/bunker/api/players') {
    const R = getRoom(u.searchParams.get('room'));
    if (!R) { H.json(res, 404, { error: 'Комната не найдена' }); return true; }
    H.json(res, 200, { phase: R.phase, players: R.players.filter((x) => x.loc !== 'gone').map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    return true;
  }
  if (req.method === 'POST' && p === '/bunker/api/rejoin') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    const pl = R.players.find((x) => x.id === Number(body.id) && x.loc !== 'gone');
    if (!pl) throw new Error('Такого игрока уже нет в игре');
    pl.token = token();
    for (const r of pl.streams) { sendTo(r, { replaced: true }); try { r.end(); } catch { /* */ } }
    pl.streams.clear();
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/bunker/api/join') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    if (R.phase !== 'lobby' && R.phase !== 'end') { const same = R.players.find((x) => x.loc !== 'gone' && x.name.toLowerCase() === String(body.name || '').trim().toLowerCase()); if (!same) throw new Error('Игра уже идёт — дождитесь следующей партии'); }
    const pl = join(R, body.name);
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/bunker/api/act') {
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
