'use strict';
// «Глубина» — социальная игра со шпионами на атомной подводной лодке.
// Экран: /sub/tv   Телефоны: /sub?r=КОД

const crypto = require('crypto');

const rnd = (n) => crypto.randomInt(n);
const rint = (a, b) => a + rnd(b - a + 1);
const pick = (a) => a[rnd(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');
const code4 = () => String(rint(0, 9999)).padStart(4, '0');

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_PLAYERS = 15;
const MIN_PLAYERS = 4;
const COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#b388ff', '#ff924c', '#00f5d4', '#f15bb5', '#4cc9f0', '#c5ca30', '#e0e0e0', '#ff8fab', '#52b788', '#fee440', '#9d8189'];
const COMPS = ['Торпедный отсек', 'Центральный пост', 'Гидроакустика', 'Реакторный отсек', 'Турбинный отсек', 'Жилой отсек', 'Камбуз', 'Электроотсек'];
const SOLO_TYPES = ['code', 'course', 'wires', 'pressure', 'sonar', 'sequence', 'switches'];
const TASK_TITLES = {
  code: 'Ввести код шлюза', course: 'Выставить курс', wires: 'Соединить кабели', pressure: 'Стабилизировать давление',
  sonar: 'Отметить цели на сонаре', sequence: 'Повторить сигнал', switches: 'Переключить рубильники', pair: 'Синхронизация систем',
};
const ALARM_TITLES = {
  'Торпедный отсек': 'Пробоина в корпусе', 'Центральный пост': 'Заклинило рули глубины', 'Гидроакустика': 'Отказ гидроакустики',
  'Реакторный отсек': 'Утечка теплоносителя', 'Турбинный отсек': 'Затопление', 'Жилой отсек': 'Отказ системы кислорода',
  'Камбуз': 'Пожар', 'Электроотсек': 'Короткое замыкание',
};
const ORDERS = ['Срочное погружение', 'Манёвр уклонения', 'Зарядить торпедные аппараты', 'Сеанс связи со штабом', 'Продувка балласта', 'Смена курса по приказу штаба'];
const SPECIALS = {
  sonar: { name: 'Акустик', text: 'Один раз за игру можете тайно узнать, шпион ли выбранный игрок.' },
  engineer: { name: 'Инженер', text: 'Видите, чей ремонт или откачка были настоящими, а кто только делал вид.' },
  captain: { name: 'Капитан', text: 'Один раз за игру можете наложить вето на голосование — тогда никого не выбросят.' },
};

const TASKS_PER_WATCH = 4;
const EVENT_TIME = { alarm: 35, order: 35, silence: 20, reactor: 35 };
const REACTOR_HOLD = 5;      // секунд одновременного удержания
const SAB_CD = 40;
const ALARM_DMG = 20;
const REACTOR_DMG = 20;
const SILENCE_DMG = 10;
const SILENCE_BONUS = 4;
const SILENT_DMG = 5;
const ORDER_BONUS = 6;
const FLOOD_DMG = 5;         // урон за каждый затопленный отсек в конце вахты
const PUMP_NEED = 2;
const OBJ_DMG = 15;
const DARK_TIME = 20;
const ROLE_TIME = 15;
const EJECT_TIME = 10;
const CODE_ROTATE = 30;
const ACTIVE_WINDOW = 10000; // «телефон был активен» для датчиков, мс

let H = null;
let otherTaken = () => false;
const rooms = new Map();
let nextId = 1;

function init(helpers) { H = helpers; otherTaken = helpers.codeTaken || otherTaken; }
const norm = (c) => String(c || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
function hasRoom(c) { return rooms.has(norm(c)); }
function makeCode() {
  for (;;) { let c = ''; for (let i = 0; i < 4; i++) c += ABC[rnd(ABC.length)]; if (!rooms.has(c) && !otherTaken(c)) return c; }
}
function createRoom(code) {
  code = norm(code);
  if (code.length !== 4 || rooms.has(code) || otherTaken(code)) code = makeCode();
  const R = {
    code, tv: new Set(), lastActive: Date.now(),
    phase: 'lobby', // lobby | roles | watch | meeting | vote | eject | end
    players: [],
    settings: { spies: 1, watch: 150, talk: 90, vote: 40, reveal: true, specials: true },
    progress: 0, hull: 100, perTask: 3, watchNo: 0, endsAt: 0,
    codes: { lock: '0000', course: 0, until: 0, prevLock: '', prevCourse: -99 },
    event: null, lastEvent: null, nextEventAt: 0,
    flooded: {}, darkUntil: 0, obj: null, veto: false,
    log: [], caller: null, voteResult: null, ejected: null, winner: null, recap: null,
  };
  rooms.set(code, R);
  return R;
}
function getRoom(code) { const R = rooms.get(norm(code)); if (R) R.lastActive = Date.now(); return R || null; }

setInterval(() => {
  const now = Date.now();
  for (const [code, R] of rooms) {
    const online = R.tv.size + R.players.reduce((n, p) => n + p.streams.size, 0);
    if (!online && now - R.lastActive > 3 * 3600e3) rooms.delete(code);
  }
}, 10 * 60e3);

const alive = (R) => R.players.filter((p) => p.alive);
const spiesAlive = (R) => R.players.filter((p) => p.alive && p.role === 'spy').length;
const crewAlive = (R) => R.players.filter((p) => p.alive && p.role === 'crew').length;
const freshStats = () => ({ tasks: 0, fakeTasks: 0, repairs: 0, fakes: 0, sabs: 0, meetings: 0, silenceBreaks: 0, pumps: 0, votesForSpy: 0, votesCast: 0 });

// ——— состояние для клиентов ———
function eventView(ev, withReal) {
  if (!ev) return null;
  const v = {
    id: ev.id, type: ev.type, title: ev.title, comp: ev.comp, need: ev.need, real: ev.real,
    names: ev.parts.map((x) => x.name), endsAt: ev.endsAt,
    holders: ev.type === 'reactor' ? [...ev.holders].map((id) => ev.nameOf[id]).filter(Boolean) : undefined,
    hold: ev.hold, holdNeed: REACTOR_HOLD, violators: ev.violators,
  };
  if (withReal) v.parts = ev.parts;
  return v;
}
function floodView(R, withReal) {
  return Object.entries(R.flooded).map(([comp, f]) => ({ comp, real: f.real, need: PUMP_NEED, names: f.parts.map((x) => x.name), parts: withReal ? f.parts : undefined }));
}
function baseState(R, withReal = false) {
  const ended = R.phase === 'end';
  const le = R.lastEvent ? { ...R.lastEvent } : null;
  if (le && !withReal) delete le.parts;
  return {
    game: 'sub', room: R.code, phase: R.phase, now: Date.now(), endsAt: R.endsAt, watchNo: R.watchNo,
    settings: R.settings, progress: Math.round(R.progress * 10) / 10, hull: R.hull,
    spiesTotal: R.players.filter((p) => p.role === 'spy').length || R.settings.spies,
    spiesLeft: R.settings.reveal || ended ? spiesAlive(R) : null,
    players: R.players.map((p) => ({
      id: p.id, name: p.name, color: p.color, alive: p.alive, online: p.streams.size > 0,
      voted: R.phase === 'vote' && p.alive ? p.vote !== undefined : undefined,
      role: ended || (R.settings.reveal && !p.alive) ? p.role : undefined,
      special: ended ? p.special : undefined,
    })),
    event: eventView(R.event, withReal), flooded: floodView(R, withReal), darkUntil: R.darkUntil,
    lastEvent: le, log: ended ? R.log.slice() : R.log.slice(-7), caller: R.caller, voteResult: R.voteResult,
    ejected: R.ejected, winner: R.winner, recap: ended ? R.recap : null, vetoed: R.veto,
  };
}
function tvState(R) {
  const s = baseState(R);
  s.codes = { lock: R.codes.lock, course: R.codes.course, until: R.codes.until };
  if (R.event && R.event.type === 'order') s.event.code = R.event.code;
  s.info = H.netInfo();
  return s;
}
function phoneState(R, p) {
  const engineer = p.special === 'engineer' && p.alive;
  const s = baseState(R, engineer);
  const started = R.phase !== 'lobby';
  s.me = {
    id: p.id, name: p.name, color: p.color, alive: p.alive, isHost: R.players[0] === p,
    role: started ? p.role : null, special: started ? p.special : null,
    specialInfo: started && p.special ? SPECIALS[p.special] : null,
    tasks: p.tasks, meetings: p.meetings, sabReadyAt: p.sabReadyAt, pairCode: p.pairCode,
    vote: p.vote === undefined ? null : p.vote,
    repaired: R.event ? R.event.parts.some((x) => x.name === p.name) || (R.event.type === 'silence' && R.event.violators.includes(p.name)) : false,
    holding: R.event && R.event.type === 'reactor' ? R.event.holders.has(p.id) : false,
    pumped: Object.entries(R.flooded).filter(([, f]) => f.parts.some((x) => x.name === p.name)).map(([c]) => c),
    scan: p.scan, scanUsed: p.scanUsed, vetoUsed: p.vetoUsed, hintUsed: p.hintUsed,
    stats: p.stats,
  };
  s.mates = started && p.role === 'spy' ? R.players.filter((x) => x.role === 'spy' && x !== p).map((x) => ({ name: x.name, color: x.color, alive: x.alive })) : [];
  s.obj = started && p.role === 'spy' && R.obj ? R.obj : null;
  s.comps = COMPS;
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

function log(R, text, kind = '') { R.log.push({ t: Date.now(), w: R.watchNo, text, kind }); if (R.log.length > 300) R.log.shift(); }
function hurt(R, n) { R.hull = Math.max(0, R.hull - n); }

// ——— тайная цель шпионов ———
function makeObjective() {
  const comp = pick(COMPS);
  return pick([
    { kind: 'alarmComp', comp, need: 2, text: `Устроить 2 аварии в отсеке «${comp}» (выбирайте отсек при диверсии)` },
    { kind: 'flood', need: 2, text: 'Добиться, чтобы одновременно были затоплены 2 отсека' },
    { kind: 'dark', need: 2, text: 'Дважды отключить свет на главном экране' },
    { kind: 'fake', need: 2, text: 'Дважды «сделать вид» при ремонте, приказе или откачке' },
  ]);
}
function objProgress(R, kind, comp, setTo) {
  const o = R.obj;
  if (!o || o.done || o.kind !== kind) return;
  if (o.comp && o.comp !== comp) return;
  o.count = setTo !== undefined ? Math.max(o.count, setTo) : o.count + 1;
  if (o.count >= o.need) {
    o.done = true;
    hurt(R, OBJ_DMG);
    log(R, `🕶 Шпионы выполнили тайную цель («${o.text.replace(/ \(.*\)$/, '')}») — корпус −${OBJ_DMG}%.`, 'bad');
  }
}

// ——— ход игры ———
function rotateCodes(R) {
  R.codes.prevLock = R.codes.lock; R.codes.prevCourse = R.codes.course;
  R.codes.lock = code4();
  R.codes.course = rint(0, 71) * 5;
  R.codes.until = Date.now() + CODE_ROTATE * 1000;
}

function startGame(R) {
  const n = R.players.length;
  const s = R.settings.spies;
  if (n < MIN_PLAYERS) throw new Error(`Нужно минимум ${MIN_PLAYERS} игрока`);
  if (n < s * 2 + 2) throw new Error(`Для ${s} шпион(ов) нужно минимум ${s * 2 + 2} игроков`);
  const order = shuffle(R.players.slice());
  order.forEach((p, i) => { p.role = i < s ? 'spy' : 'crew'; p.special = null; });
  if (R.settings.specials) {
    const crew = shuffle(order.filter((p) => p.role === 'crew'));
    const list = [];
    if (crew.length >= 3) list.push('sonar');
    if (crew.length >= 4) list.push('engineer');
    if (crew.length >= 5) list.push('captain');
    list.forEach((sp, i) => { crew[i].special = sp; });
  }
  for (const p of R.players) {
    Object.assign(p, { alive: true, meetings: 1, sabReadyAt: 0, tasks: [], vote: undefined, scan: null, scanUsed: false, vetoUsed: false, hintUsed: false, pairCode: null, lastTouch: 0, stats: freshStats() });
  }
  R.perTask = 100 / ((n - s) * TASKS_PER_WATCH * 2.5);
  Object.assign(R, { progress: 0, hull: 100, watchNo: 0, log: [], winner: null, event: null, lastEvent: null, voteResult: null, ejected: null, caller: null, flooded: {}, darkUntil: 0, veto: false, recap: null });
  R.obj = { ...makeObjective(), count: 0, done: false };
  R.phase = 'roles'; R.endsAt = Date.now() + ROLE_TIME * 1000;
  log(R, `Лодка вышла в поход. На борту ${n} человек, среди них ${s === 1 ? 'один шпион' : s + ' шпиона'}.`);
}

function startWatch(R) {
  R.watchNo++;
  R.phase = 'watch';
  R.endsAt = Date.now() + R.settings.watch * 1000;
  R.event = null; R.lastEvent = null; R.caller = null; R.voteResult = null; R.ejected = null; R.darkUntil = 0;
  // пары для «Синхронизации» — только живые
  const living = shuffle(alive(R));
  const partner = new Map();
  for (let i = 0; i + 1 < living.length; i += 2) { partner.set(living[i], living[i + 1]); partner.set(living[i + 1], living[i]); }
  for (const p of R.players) {
    p.vote = undefined;
    p.pairCode = code4();
    if (!p.alive && p.role === 'spy') { p.tasks = []; continue; }
    const comps = shuffle(COMPS.slice());
    const mate = partner.get(p);
    const nSolo = mate ? TASKS_PER_WATCH - 1 : TASKS_PER_WATCH;
    const types = shuffle(SOLO_TYPES.slice()).slice(0, nSolo);
    p.tasks = types.map((t, i) => ({ id: `${R.watchNo}-${i}-${rnd(1e6)}`, type: t, title: TASK_TITLES[t], comp: comps[i], done: false }));
    if (mate) p.tasks.splice(rnd(p.tasks.length + 1), 0, { id: `${R.watchNo}-p-${rnd(1e6)}`, type: 'pair', title: TASK_TITLES.pair, comp: comps[nSolo], partner: mate.name, partnerId: mate.id, done: false });
  }
  rotateCodes(R);
  R.nextEventAt = Date.now() + rint(30, 50) * 1000;
  log(R, `Вахта ${R.watchNo} началась.`);
}

function startEvent(R, type, bySpy, comp) {
  const n = alive(R).length;
  const need = Math.max(2, Math.min(4, Math.ceil(n * 0.45)));
  let title;
  if (type === 'alarm') { comp = comp || pick(COMPS); title = ALARM_TITLES[comp]; }
  else if (type === 'order') { comp = 'Центральный пост'; title = pick(ORDERS); }
  else if (type === 'silence') { comp = 'Гидроакустика'; title = 'Режим тишины'; }
  else { comp = 'Реакторный отсек'; title = 'Нестабильный реактор'; }
  const nameOf = {};
  for (const p of R.players) nameOf[p.id] = p.name;
  R.event = {
    id: rnd(1e9), type, title, comp, need, real: 0, parts: [], bySpy, code: code4(),
    endsAt: Date.now() + EVENT_TIME[type] * 1000, holders: new Set(), hold: 0, violators: [], nameOf,
  };
  R.lastEvent = null;
  const txt = {
    alarm: `🚨 ${title}: ${comp}!`, order: `📡 Срочный приказ: ${title}`,
    silence: '🤫 Рядом вражеская субмарина — режим тишины! Не трогайте телефоны.', reactor: '☢ Реактор нестабилен — двое должны одновременно удерживать стержни!',
  }[type];
  log(R, txt, 'alarm');
}

function resolveEvent(R, ok) {
  const ev = R.event;
  if (!ev) return;
  const who = ev.parts.length ? ev.parts.map((x) => x.name).join(', ') : 'никто';
  let text = '';
  if (ev.type === 'alarm') {
    if (ok) text = `✓ Авария «${ev.title}» устранена. Чинили: ${who}.`;
    else {
      hurt(R, ALARM_DMG);
      text = `✗ Авария «${ev.title}» не устранена — корпус −${ALARM_DMG}%. Участвовали: ${who}; засчитано ${ev.real} из ${ev.need}.`;
      if (!R.flooded[ev.comp]) {
        R.flooded[ev.comp] = { parts: [], real: 0 };
        text += ` 🌊 ${ev.comp} затоплен — задания там недоступны, пока ${PUMP_NEED} человека не откачают воду.`;
        objProgress(R, 'flood', null, Object.keys(R.flooded).length);
      }
    }
  } else if (ev.type === 'order') {
    if (ok) { R.progress = Math.min(100, R.progress + ORDER_BONUS); text = `✓ Приказ «${ev.title}» выполнен: +${ORDER_BONUS}% к миссии. Выполняли: ${who}.`; }
    else text = `✗ Приказ «${ev.title}» не выполнен. Участвовали: ${who}; засчитано ${ev.real} из ${ev.need}.`;
  } else if (ev.type === 'silence') {
    ok = ev.violators.length === 0;
    if (ok) { R.progress = Math.min(100, R.progress + SILENCE_BONUS); text = `✓ Тишина соблюдена — враг прошёл мимо. Миссия +${SILENCE_BONUS}%.`; }
    else { hurt(R, SILENCE_DMG); text = `✗ Враг услышал шум — корпус −${SILENCE_DMG}%. Тишину нарушили: ${ev.violators.join(', ')}.`; }
  } else if (ev.type === 'reactor') {
    if (ok) text = `✓ Реактор стабилизирован.`;
    else { hurt(R, REACTOR_DMG); text = `✗ Реактор не стабилизирован — корпус −${REACTOR_DMG}%.`; }
  }
  const suspicious = (ev.type === 'alarm' || ev.type === 'order') && !ok && ev.parts.length >= ev.need;
  if (suspicious) text += ' Кто-то только делал вид!';
  log(R, text, ok ? 'ok' : 'bad');
  R.lastEvent = { type: ev.type, title: ev.title, ok, names: ev.parts.map((x) => x.name), parts: ev.parts, real: ev.real, need: ev.need, violators: ev.violators, suspicious, at: Date.now() };
  R.event = null;
  R.nextEventAt = Date.now() + rint(40, 70) * 1000;
  checkWin(R);
}

function startMeeting(R, caller) {
  const fl = Object.keys(R.flooded);
  if (fl.length) { hurt(R, FLOOD_DMG * fl.length); log(R, `🌊 Затопленные отсеки (${fl.join(', ')}) повредили корпус: −${FLOOD_DMG * fl.length}%.`, 'bad'); }
  if (checkWin(R)) return;
  R.phase = 'meeting';
  R.endsAt = Date.now() + R.settings.talk * 1000;
  R.caller = caller ? caller.name : null;
  R.event = null; R.darkUntil = 0;
  for (const p of R.players) { p.vote = undefined; if (R.event) R.event.holders.clear(); }
  log(R, caller ? `📢 ${caller.name} созвал(а) экстренное собрание.` : `Вахта ${R.watchNo} окончена. Собрание в кают-компании.`);
}

function startVote(R) {
  R.phase = 'vote';
  R.veto = false;
  R.endsAt = Date.now() + R.settings.vote * 1000;
  for (const p of R.players) p.vote = undefined;
}

function tally(R) {
  const voters = alive(R);
  const counts = {};
  const skip = [], none = [];
  for (const v of voters) {
    if (v.vote === undefined) none.push(v.id);
    else if (v.vote === 'skip') skip.push(v.id);
    else {
      (counts[v.vote] = counts[v.vote] || []).push(v.id);
      v.stats.votesCast++;
      const t = R.players.find((x) => x.id === v.vote);
      if (t && t.role === 'spy') v.stats.votesForSpy++;
    }
  }
  let top = null, topN = 0, tie = false;
  for (const [id, arr] of Object.entries(counts)) {
    if (arr.length > topN) { top = Number(id); topN = arr.length; tie = false; }
    else if (arr.length === topN) tie = true;
  }
  const skipN = skip.length + none.length;
  let ej = null;
  if (!R.veto && top !== null && !tie && topN > skipN) ej = R.players.find((p) => p.id === top) || null;
  R.voteResult = { counts, skip, none, tie, veto: R.veto };
  if (ej) {
    ej.alive = false;
    R.ejected = { id: ej.id, name: ej.name, color: ej.color, role: R.settings.reveal ? ej.role : null };
    log(R, `🚀 ${ej.name} выпущен(а) через торпедный аппарат.` + (R.settings.reveal ? (ej.role === 'spy' ? ' Это был шпион!' : ' Он(а) не был(а) шпионом.') : ''), ej.role === 'spy' && R.settings.reveal ? 'ok' : 'bad');
  } else {
    R.ejected = null;
    if (!R.veto) log(R, tie ? 'Голоса разделились — никого не выбросили.' : 'Решили никого не выбрасывать.');
  }
  R.phase = 'eject';
  R.endsAt = Date.now() + EJECT_TIME * 1000;
}

function buildRecap(R) {
  const list = R.players.map((p) => ({ id: p.id, name: p.name, color: p.color, role: p.role, special: p.special ? SPECIALS[p.special].name : null, alive: p.alive, stats: p.stats }));
  const crewScore = (x) => x.stats.tasks + x.stats.repairs * 2 + x.stats.pumps * 2 + x.stats.votesForSpy * 2 - x.stats.silenceBreaks;
  const spyScore = (x) => x.stats.sabs * 2 + x.stats.fakes * 2 + (x.alive ? 3 : 0);
  const crew = list.filter((x) => x.role === 'crew').sort((a, b) => crewScore(b) - crewScore(a));
  const spies = list.filter((x) => x.role === 'spy').sort((a, b) => spyScore(b) - spyScore(a));
  return { players: list, mvp: crew[0] ? crew[0].id : null, bestSpy: spies[0] ? spies[0].id : null, obj: R.obj };
}

function checkWin(R) {
  if (R.phase === 'end' || R.phase === 'lobby') return true;
  const s = spiesAlive(R), c = crewAlive(R);
  let w = null;
  if (s === 0) w = ['crew', 'Все шпионы выброшены в океан.'];
  else if (s >= c) w = ['spies', 'Шпионов на борту столько же, сколько экипажа — лодка захвачена.'];
  else if (R.progress >= 100) w = ['crew', 'Миссия выполнена — лодка дошла до цели.'];
  else if (R.hull <= 0) w = ['spies', 'Корпус не выдержал — лодка потеряна.'];
  if (!w) return false;
  R.phase = 'end'; R.event = null; R.endsAt = 0; R.darkUntil = 0;
  R.winner = { side: w[0], reason: w[1] };
  log(R, (w[0] === 'crew' ? '🏆 Победа экипажа! ' : '🕶 Победа шпионов! ') + w[1], w[0] === 'crew' ? 'ok' : 'bad');
  R.recap = buildRecap(R);
  return true;
}

function pickEventType(R) {
  const roll = rnd(100);
  if (roll < 40) return 'alarm';
  if (roll < 65) return 'order';
  if (roll < 82) return 'reactor';
  return 'silence';
}

function tick(R) {
  if (R.phase === 'lobby' || R.phase === 'end') return;
  const now = Date.now();
  if (R.phase === 'roles') { if (now >= R.endsAt) { startWatch(R); broadcast(R); } return; }
  if (R.phase === 'watch') {
    let ch = false;
    if (now >= R.codes.until) { rotateCodes(R); ch = true; }
    if (R.darkUntil && now >= R.darkUntil) { R.darkUntil = 0; ch = true; }
    const ev = R.event;
    if (ev && ev.type === 'reactor') {
      for (const id of [...ev.holders]) { const p = R.players.find((x) => x.id === id); if (!p || !p.alive || !p.streams.size) ev.holders.delete(id); }
      if (ev.holders.size >= 2) ev.hold++; else ev.hold = 0;
      ch = true;
      if (ev.hold >= REACTOR_HOLD) resolveEvent(R, true);
    }
    if (R.event && now >= R.event.endsAt) { resolveEvent(R, R.event.type === 'silence'); ch = true; }
    if (R.phase === 'watch' && !R.event && now >= R.nextEventAt && R.endsAt - now > 43 * 1000) {
      startEvent(R, pickEventType(R), false); ch = true;
    }
    if (R.phase === 'watch' && !R.event && now >= R.endsAt) { startMeeting(R, null); ch = true; }
    if (ch) broadcast(R);
    return;
  }
  if (R.phase === 'meeting' && now >= R.endsAt) { startVote(R); broadcast(R); }
  else if (R.phase === 'vote' && now >= R.endsAt) { tally(R); broadcast(R); }
  else if (R.phase === 'eject' && now >= R.endsAt) { if (!checkWin(R)) startWatch(R); broadcast(R); }
}
setInterval(() => { for (const R of rooms.values()) { try { tick(R); } catch (e) { console.error(e); } } }, 1000);

// ——— подсказка водолаза ———
function makeHint(R, ghost) {
  const sp = shuffle(R.players.filter((p) => p.alive && p.role === 'spy'));
  const cr = shuffle(R.players.filter((p) => p.alive && p.role === 'crew'));
  const pair = (a, b) => (rnd(2) ? [a, b] : [b, a]).map((x) => x.name).join(' и ');
  if (ghost.role === 'crew') { // правда
    if (sp.length && cr.length && rnd(2)) return `Один из этих двоих — шпион: ${pair(sp[0], cr[0])}.`;
    if (cr.length) return `${cr[0].name} точно не шпион.`;
    return 'Шпионы рядом, будьте внимательны.';
  }
  // шпион-водолаз врёт
  if (cr.length >= 2 && rnd(2)) return `Один из этих двоих — шпион: ${pair(cr[0], cr[1])}.`;
  if (sp.length) return `${sp[0].name} точно не шпион.`;
  if (cr.length >= 2) return `Один из этих двоих — шпион: ${pair(cr[0], cr[1])}.`;
  return 'Шпионы рядом, будьте внимательны.';
}

// ——— действия ———
function join(R, name) {
  name = String(name || '').trim().slice(0, 14);
  if (!name) throw new Error('Введите имя');
  const same = R.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (same) {
    if (same.streams.size > 0) throw new Error('Это имя уже занято');
    return same;
  }
  if (R.phase !== 'lobby') throw new Error('Поход уже начался — дождитесь следующей игры');
  if (R.players.length >= MAX_PLAYERS) throw new Error('Мест нет — максимум ' + MAX_PLAYERS);
  const used = new Set(R.players.map((p) => p.color));
  const p = {
    id: nextId++, token: token(), name, color: COLORS.find((c) => !used.has(c)) || pick(COLORS),
    role: null, special: null, alive: true, streams: new Set(), tasks: [], meetings: 1, sabReadyAt: 0, vote: undefined,
    stats: freshStats(), lastTouch: 0,
  };
  R.players.push(p);
  return p;
}

function removePlayer(R, p) {
  for (const r of p.streams) { sendTo(r, { kicked: true }); try { r.end(); } catch { /* */ } }
  R.players = R.players.filter((x) => x !== p);
}

function act(R, body) {
  const isTv = body.tv === true;
  const p = body.token ? R.players.find((x) => x.token === body.token) : null;
  if (!isTv && !p) throw new Error('Вы не в игре — переподключитесь');
  const host = isTv || R.players[0] === p;
  const now = Date.now();
  if (p) p.lastTouch = now;

  switch (body.type) {
    case 'activity': return; // только отметка «телефон активен», без рассылки
    case 'debug': // только для автотестов: SUB_DEBUG=1
      if (!process.env.SUB_DEBUG) throw new Error('Неизвестное действие');
      if (body.kind === 'quiet') R.nextEventAt = Infinity;
      else if (body.kind === 'expire' && R.event) R.event.endsAt = 0;
      else startEvent(R, body.kind, false);
      break;
    case 'settings': {
      if (!isTv || R.phase !== 'lobby') throw new Error('Нельзя');
      const s = R.settings, v = body.value || {};
      if (v.spies !== undefined) s.spies = Math.max(1, Math.min(4, Number(v.spies) || 1));
      if (v.watch !== undefined) s.watch = Math.max(60, Math.min(600, Number(v.watch) || 150));
      if (v.talk !== undefined) s.talk = Math.max(20, Math.min(300, Number(v.talk) || 90));
      if (v.reveal !== undefined) s.reveal = !!v.reveal;
      if (v.specials !== undefined) s.specials = !!v.specials;
      break;
    }
    case 'start':
      if (!host && !(p && R.phase === 'lobby')) throw new Error('Нет прав');
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Игра уже идёт');
      startGame(R); break;
    case 'lobby':
      if (!host) throw new Error('Нет прав');
      R.phase = 'lobby'; R.event = null; R.lastEvent = null; R.winner = null; R.log = []; R.recap = null; R.flooded = {}; R.darkUntil = 0; R.watchNo = 0; R.progress = 0; R.hull = 100; R.voteResult = null; R.ejected = null; R.caller = null;
      for (const x of R.players) { x.role = null; x.special = null; x.alive = true; x.tasks = []; }
      break;
    case 'task': {
      if (R.phase !== 'watch') throw new Error('Сейчас не вахта');
      if (!p.alive && p.role === 'spy') throw new Error('Вы за бортом');
      const t = p.tasks.find((x) => x.id === body.taskId);
      if (!t || t.done) throw new Error('Задание уже выполнено');
      if (R.flooded[t.comp]) throw new Error(`${t.comp} затоплен — сначала откачайте воду`);
      if (t.type === 'code') {
        const a = String(body.answer || '');
        if (a !== R.codes.lock && a !== R.codes.prevLock) throw new Error('Неверный код. Посмотрите на главный экран');
      }
      if (t.type === 'course') {
        const a = Number(body.answer);
        const d = (x) => Math.min(Math.abs(a - x), 360 - Math.abs(a - x));
        if (!(d(R.codes.course) <= 2 || d(R.codes.prevCourse) <= 2)) throw new Error('Курс не совпадает с главным экраном');
      }
      if (t.type === 'pair') {
        const mate = R.players.find((x) => x.id === t.partnerId);
        if (!mate || String(body.answer || '') !== mate.pairCode) throw new Error(`Неверный код. Попросите ${t.partner} показать свой экран`);
      }
      t.done = true;
      if (p.role === 'crew') { p.stats.tasks++; R.progress = Math.min(100, R.progress + R.perTask); checkWin(R); }
      else p.stats.fakeTasks++;
      break;
    }
    case 'sab': {
      if (R.phase !== 'watch' || p.role !== 'spy' || !p.alive) throw new Error('Сейчас нельзя');
      if (now < p.sabReadyAt) throw new Error('Диверсия перезаряжается');
      if (body.kind === 'alarm') {
        if (R.event) throw new Error('Уже идёт тревога');
        if (R.endsAt - now < 40 * 1000) throw new Error('Вахта скоро закончится — не успеть');
        const comp = COMPS.includes(body.comp) ? body.comp : pick(COMPS);
        startEvent(R, 'alarm', true, comp);
        objProgress(R, 'alarmComp', comp);
      } else if (body.kind === 'silent') {
        R.progress = Math.max(0, R.progress - SILENT_DMG);
        const active = R.players.filter((x) => x.alive && now - (x.lastTouch || 0) < ACTIVE_WINDOW);
        const decoys = shuffle(alive(R).filter((x) => !active.includes(x))).slice(0, Math.max(0, 3 - active.length));
        const list = shuffle([...active, ...decoys]).map((x) => x.name);
        log(R, `⚠ Сбой оборудования: ${pick(COMPS)}. Миссия −${SILENT_DMG}%. Датчики: в момент сбоя телефоны были активны у — ${list.join(', ')}.`, 'bad');
      } else if (body.kind === 'dark') {
        if (R.darkUntil > now) throw new Error('Свет уже отключён');
        R.darkUntil = now + DARK_TIME * 1000;
        log(R, '💡 Отказ освещения: главный экран обесточен на 20 секунд.', 'bad');
        objProgress(R, 'dark');
      } else throw new Error('Неизвестная диверсия');
      p.sabReadyAt = now + SAB_CD * 1000;
      p.stats.sabs++;
      break;
    }
    case 'repair': {
      const ev = R.event;
      if (R.phase !== 'watch' || !ev || (ev.type !== 'alarm' && ev.type !== 'order')) throw new Error('Тревоги нет');
      if (!p.alive) throw new Error('Вы за бортом');
      if (ev.parts.some((x) => x.name === p.name)) throw new Error('Вы уже участвовали');
      if (ev.type === 'order' && String(body.answer || '') !== ev.code) throw new Error('Неверный код приказа — смотрите на главный экран');
      const fake = p.role === 'spy' && body.fake === true;
      ev.parts.push({ name: p.name, real: !fake });
      if (fake) { p.stats.fakes++; objProgress(R, 'fake'); } else { ev.real++; p.stats.repairs++; }
      if (ev.real >= ev.need) resolveEvent(R, true);
      break;
    }
    case 'hold': {
      const ev = R.event;
      if (R.phase !== 'watch' || !ev || ev.type !== 'reactor') return;
      if (!p.alive) throw new Error('Вы за бортом');
      if (body.on) { ev.holders.add(p.id); if (!ev.parts.some((x) => x.name === p.name)) { ev.parts.push({ name: p.name, real: true }); if (p.role === 'crew') p.stats.repairs++; } }
      else { ev.holders.delete(p.id); ev.hold = 0; }
      break;
    }
    case 'silenceTouch': {
      const ev = R.event;
      if (R.phase !== 'watch' || !ev || ev.type !== 'silence' || !p.alive) return;
      if (!ev.violators.includes(p.name)) { ev.violators.push(p.name); p.stats.silenceBreaks++; }
      break;
    }
    case 'pump': {
      if (R.phase !== 'watch' || !p.alive) throw new Error('Сейчас нельзя');
      const f = R.flooded[body.comp];
      if (!f) throw new Error('Этот отсек уже осушен');
      if (f.parts.some((x) => x.name === p.name)) throw new Error('Вы уже откачивали этот отсек');
      const fake = p.role === 'spy' && body.fake === true;
      f.parts.push({ name: p.name, real: !fake });
      if (fake) { p.stats.fakes++; objProgress(R, 'fake'); } else { f.real++; p.stats.pumps++; }
      if (f.real >= PUMP_NEED) { delete R.flooded[body.comp]; log(R, `✓ Вода откачана: ${body.comp}. Откачивали: ${f.parts.map((x) => x.name).join(', ')}.`, 'ok'); }
      break;
    }
    case 'scan': {
      if (p.special !== 'sonar' || !p.alive || p.scanUsed) throw new Error('Нельзя');
      if (!['watch', 'meeting', 'vote'].includes(R.phase)) throw new Error('Сейчас нельзя');
      const t = R.players.find((x) => x.id === Number(body.target));
      if (!t || t === p || !t.alive) throw new Error('Выберите другого игрока');
      p.scanUsed = true;
      p.scan = { name: t.name, spy: t.role === 'spy' };
      break;
    }
    case 'veto':
      if (p.special !== 'captain' || !p.alive || p.vetoUsed) throw new Error('Нельзя');
      if (R.phase !== 'vote') throw new Error('Вето — только во время голосования');
      p.vetoUsed = true; R.veto = true;
      log(R, '⚖ Капитан наложил вето — в этот раз никого не выбросят.', 'alarm');
      tally(R);
      break;
    case 'hint':
      if (p.alive || p.hintUsed) throw new Error('Нельзя');
      if (R.phase !== 'watch' && R.phase !== 'meeting') throw new Error('Подсказку можно передать во время вахты или собрания');
      p.hintUsed = true;
      log(R, `🤿 Водолаз передаёт: ${makeHint(R, p)}`, 'hint');
      break;
    case 'meeting':
      if (R.phase !== 'watch' || !p || !p.alive) throw new Error('Сейчас нельзя');
      if (p.meetings < 1) throw new Error('Вы уже созывали собрание');
      if (R.event) throw new Error('Сначала разберитесь с тревогой!');
      p.meetings--; p.stats.meetings++;
      startMeeting(R, p); break;
    case 'vote': {
      if (R.phase !== 'vote' || !p || !p.alive) throw new Error('Сейчас нельзя голосовать');
      const t = body.target;
      if (t !== 'skip') {
        const tp = R.players.find((x) => x.id === Number(t));
        if (!tp || !tp.alive) throw new Error('Такого игрока нет');
        if (tp === p) throw new Error('За себя голосовать нельзя');
        p.vote = tp.id;
      } else p.vote = 'skip';
      if (alive(R).every((x) => x.vote !== undefined)) tally(R);
      break;
    }
    case 'advance':
      if (!host) throw new Error('Нет прав');
      if (R.phase === 'roles') startWatch(R);
      else if (R.phase === 'meeting') startVote(R);
      else if (R.phase === 'vote') tally(R);
      else if (R.phase === 'eject') { if (!checkWin(R)) startWatch(R); }
      else throw new Error('Нечего пропускать');
      break;
    case 'kick': {
      if (!isTv || (R.phase !== 'lobby' && R.phase !== 'end')) throw new Error('Удалять можно только до начала игры');
      const k = R.players.find((x) => x.id === Number(body.id)); if (k) removePlayer(R, k); break;
    }
    case 'leave':
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Выйти можно только до начала');
      removePlayer(R, p); break;
    default: throw new Error('Неизвестное действие');
  }
  broadcast(R);
}

// ——— HTTP ———
const SSE_HEAD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' };

async function handle(req, res, u) {
  const p = u.pathname;
  if (req.method === 'GET' && p === '/sub/events') {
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
  if (req.method === 'POST' && p === '/sub/api/join') {
    const body = await H.readBody(req);
    const R = getRoom(body.room);
    if (!R) throw new Error('Комната не найдена — проверьте код на экране игры');
    const pl = join(R, body.name);
    H.json(res, 200, { token: pl.token, room: R.code });
    broadcast(R);
    return true;
  }
  if (req.method === 'POST' && p === '/sub/api/act') {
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
