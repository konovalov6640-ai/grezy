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
const SOLO_TYPES = ['code', 'course', 'wires', 'pressure', 'sonar', 'sequence', 'switches', 'morse', 'torpedo', 'ballast', 'leak', 'cargo'];
const TASK_TITLES = {
  code: 'Ввести код шлюза', course: 'Выставить курс', wires: 'Соединить кабели', pressure: 'Стабилизировать давление',
  sonar: 'Отметить цели на сонаре', sequence: 'Повторить сигнал', switches: 'Переключить рубильники', pair: 'Синхронизация систем',
  morse: 'Расшифровать морзянку', torpedo: 'Навести торпедный прицел', ballast: 'Выровнять балласт', leak: 'Заделать течи', cargo: 'Разнести грузы по отсекам',
  crank: 'Провернуть вал вдвоём',
};
const ALARM_TITLES = {
  'Торпедный отсек': 'Пробоина в корпусе', 'Центральный пост': 'Заклинило рули глубины', 'Гидроакустика': 'Отказ гидроакустики',
  'Реакторный отсек': 'Утечка теплоносителя', 'Турбинный отсек': 'Затопление', 'Жилой отсек': 'Отказ системы кислорода',
  'Камбуз': 'Пожар', 'Электроотсек': 'Короткое замыкание',
};
const ORDERS = ['Срочное погружение', 'Манёвр уклонения', 'Зарядить торпедные аппараты', 'Сеанс связи со штабом', 'Продувка балласта', 'Смена курса по приказу штаба'];
const SPECIALS = {
  sonar: { name: 'Акустик', text: 'Один раз за игру можете тайно узнать, шпион ли выбранный игрок.' },
  engineer: { name: 'Инженер', text: 'Дважды за игру можете мгновенно устранить аварию, приказ или реактор — но только в последние 10 секунд. На экране это выглядит как работа «аварийной бригады».' },
  captain: { name: 'Капитан', text: 'Один раз за игру можете наложить вето на голосование — тогда никого не выбросят.' },
  medic: { name: 'Врач', text: 'Раз за вахту можете тайно защитить одного игрока от нападения шпиона. Если шпион нападёт на него — врач спасёт.' },
};

const TASKS_PER_WATCH = 4;
const EVENT_TIME = { alarm: 35, order: 35, silence: 20, reactor: 35, cat: 15, show: 30, rollcall: 5, pitch: 30, radio: 40 };
const RADIO_WORDS = ['ТОРПЕДА', 'ПЕРИСКОП', 'РЕАКТОР', 'ШТУРВАЛ', 'КАМБУЗ', 'КОМПАС', 'СОНАР', 'БАЛЛАСТ', 'ЭКИПАЖ', 'КАПИТАН', 'ШИФРОВКА', 'ГЛУБИНА', 'АКВАЛАНГ', 'СИРЕНА', 'ОКЕАН'];
const CREW_BONUS = 5;
const CRANK_NEED = 3;          // секунд одновременного вращения
const PROGRESS_REFRESH = 20000; // шкала миссии на экранах обновляется порциями — чтобы по ней нельзя было вычислить шпиона
const MAP_TTL = 45000;
const INTRO_TIME = 38;       // длина записанного приветствия + запас
const ENG_FIXES = 2;
const BODY_DELAY = [20, 40];  // через сколько секунд находят тело
const PRESENCE_TTL = 40000;   // сколько «помнится», что игрок был в отсеке
const SENSOR_WINDOW = 60000;  // датчики отсека при находке тела
const ENG_WINDOW = 10;       // аварийный ремонт — только в последние N секунд
const CAT_BONUS = 2, CAT_DMG = 2, CAT_EJECT_DMG = 3, SHOW_BONUS = 3, PITCH_BONUS = 3, PITCH_DMG = 5;
const REACTIONS = ['🤨', '😱', '🐟', '🤡', '😂', '👀', '🔥', '🫡'];
const SHOW_ORDERS = [
  'Весь экипаж хором: «Есть, товарищ командир!»', 'Изобразите кита — все одновременно', 'Каждый называет свою любимую рыбу',
  'Встаньте и отдайте честь главному экрану', 'Спойте первую строчку любой песни про море', 'Покажите, как вы плывёте брассом',
  'Изобразите сирену подводной лодки', 'Сделайте три приседания для бодрости', 'Скажите соседу слева комплимент',
  'Изобразите осьминога, который печатает на клавиатуре', 'Прорычите, как белый медведь на льдине', 'Все хором: «Погружение!»',
];
const JOKE_PROMPTS = [
  'Что шпион прячет у себя в койке?', 'Что на самом деле кричит кок, когда пересаливает борщ?', 'Чем шпион оправдается, если его поймают?',
  'Какую песню капитан поёт в душе?', 'Что написано в секретном дневнике Мурзика?', 'Самая странная вещь, найденная в торпедном аппарате?',
  'Что штаб на самом деле передаёт шифровкой?', 'Какой у лодки пароль от Wi-Fi?', 'Почему акула плывёт за нами уже третий день?',
  'Что вахтенный делает, когда никто не видит?', 'Какой сувенир экипаж привезёт со дна океана?', 'Чего боится настоящий подводник?',
];
const QUIPS = {
  spy: ['{n} был(а) шпионом. Акулы не стали есть — побрезговали.', '{n} — шпион! Отправлен(а) обратно в штаб врага. Без обратного билета.', 'Шпион {n} раскрыт и выпущен. Дельфины уже пишут на него донос.', '{n} был(а) шпионом. Теперь шпионит за медузами.'],
  crew: ['{n} не был(а) шпионом. Ушёл(ла) искать Атлантиду.', '{n} был(а) честным моряком. Теперь работает в цирке у дельфинов.', 'Невиновный {n} в океане. Экипажу должно быть стыдно.', '{n} не шпион. Зато теперь — лучший друг осьминогов.'],
  hidden: ['{n} за бортом. Кем он(а) был(а) — знает только океан.', '{n} уплыл(а) в неизвестность. Тайна осталась тайной.'],
  cat: ['Мурзика выпустили через торпедный аппарат. Он вернулся через пять минут. Обиженный. Миссия −3%.', 'Кот отправился в океан и вернулся с рыбой. Но обиду затаил: миссия −3%.'],
};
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
    settings: { spies: 1, watch: 150, talk: 90, vote: 40, reveal: true, specials: true, intro: true, jokes: true, hunt: false },
    progress: 0, hull: 100, perTask: 3, watchNo: 0, endsAt: 0,
    codes: { lock: '0000', course: 0, until: 0, prevLock: '', prevCourse: -99 },
    event: null, lastEvent: null, nextEventAt: 0,
    flooded: {}, darkUntil: 0, obj: null, veto: false, joke: null, jokeWinner: null, votePhases: 0,
    bodies: [], bodyFound: null, presence: [], huntUsedWatch: 0, progressShown: 0, progressAt: 0, crewBonusWatch: 0,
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

const live = (p) => p.alive && !p.killed;           // по-настоящему жив (с учётом тайного устранения)
const alive = (R) => R.players.filter((p) => p.alive); // жив для всех на экране
const living = (R) => R.players.filter(live);
const spiesAlive = (R) => R.players.filter((p) => live(p) && p.role === 'spy').length;
const crewAlive = (R) => R.players.filter((p) => live(p) && p.role === 'crew').length;
const freshStats = () => ({ tasks: 0, fakeTasks: 0, repairs: 0, fakes: 0, sabs: 0, meetings: 0, silenceBreaks: 0, pumps: 0, votesForSpy: 0, votesCast: 0, votesAgainst: 0, votesAny: 0, jokesWon: 0, catPets: 0, rollcallMiss: 0, engFixes: 0, kills: 0, saves: 0, bodiesFound: 0 });
const fill = (t, name) => t.replace(/\{n\}/g, name);

// ——— состояние для клиентов ———
function eventView(ev, withReal) {
  if (!ev) return null;
  const v = {
    id: ev.id, type: ev.type, title: ev.title, comp: ev.comp, need: ev.need, real: ev.real,
    names: ev.parts.map((x) => x.name), endsAt: ev.endsAt,
    holders: ev.type === 'reactor' ? [...ev.holders].map((id) => ev.nameOf[id]).filter(Boolean) : undefined,
    hold: ev.hold, holdNeed: REACTOR_HOLD, violators: ev.violators,
    confirmer: ev.confirmerName, target: ev.targetName, petter: ev.petter, scrambled: ev.scrambled,
  };
  return v;
}
function mapView(R) {
  if (R.phase !== 'watch') return null;
  const now = Date.now();
  const here = R.players.filter((p) => p.alive && p.loc && now - p.locAt < MAP_TTL);
  if (R.settings.hunt) { // в «Охоте» — только сколько людей в отсеке
    const counts = {};
    for (const p of here) counts[p.loc] = (counts[p.loc] || 0) + 1;
    return { counts };
  }
  return { players: here.map((p) => ({ id: p.id, name: p.name, color: p.color, comp: p.loc })) };
}
function floodView(R) {
  return Object.entries(R.flooded).map(([comp, f]) => ({ comp, real: f.real, need: PUMP_NEED, names: f.parts.map((x) => x.name) }));
}
function jokeView(R, p) {
  const j = R.joke;
  if (!j) return null;
  const v = { prompt: j.prompt, stage: j.stage, until: j.until, count: Object.keys(j.answers).length, total: R.players.length, winner: j.winner };
  if (j.stage !== 'write') v.list = j.order.map((k) => ({ k, text: j.answers[k], votes: j.stage === 'done' ? Object.values(j.votes).filter((x) => x === k).length : undefined }));
  if (p) { v.mine = j.answers[p.id] || null; v.myKey = String(p.id); v.myVote = j.votes[p.id] || null; }
  return v;
}
function baseState(R) {
  const ended = R.phase === 'end';
  const le = R.lastEvent ? { ...R.lastEvent } : null;
  if (le) delete le.parts;
  return {
    game: 'sub', room: R.code, phase: R.phase, now: Date.now(), endsAt: R.endsAt, paused: !!R.paused, watchNo: R.watchNo,
    settings: R.settings, progress: Math.round((ended ? R.progress : R.progressShown) * 10) / 10, hull: R.hull, map: mapView(R),
    spiesTotal: R.players.filter((p) => p.role === 'spy').length || R.settings.spies,
    spiesLeft: R.settings.reveal || ended ? spiesAlive(R) : null,
    players: R.players.map((p) => ({
      id: p.id, name: p.name, color: p.color, alive: p.alive, online: p.streams.size > 0,
      voted: R.phase === 'vote' && p.alive ? p.vote !== undefined : undefined,
      role: ended || (R.settings.reveal && !p.alive) ? p.role : undefined,
      special: ended ? p.special : undefined,
    })),
    event: eventView(R.event), flooded: floodView(R), darkUntil: R.darkUntil, joke: jokeView(R, null),
    jokeWinner: R.jokeWinner ? (R.players.find((x) => x.id === R.jokeWinner) || {}).name : null,
    lastEvent: le, log: ended ? R.log.slice() : R.log.slice(-7), caller: R.caller, voteResult: R.voteResult, bodyFound: R.bodyFound,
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
  const s = baseState(R);
  s.joke = jokeView(R, p);
  const started = R.phase !== 'lobby';
  s.me = {
    id: p.id, name: p.name, color: p.color, alive: p.alive, isHost: R.players[0] === p,
    role: started ? p.role : null, special: started ? p.special : null,
    specialInfo: started && p.special ? SPECIALS[p.special] : null,
    tasks: p.tasks.map((t) => (t.type === 'crank' ? { ...t, partnerOn: !!(R.players.find((x) => x.id === t.partnerId) || {}).cranking, meOn: !!p.cranking } : t)), meetings: p.meetings, sabReadyAt: p.sabReadyAt, pairCode: p.pairCode,
    vote: p.vote === undefined ? null : p.vote,
    repaired: R.event ? R.event.parts.some((x) => x.name === p.name) || (R.event.type === 'silence' && R.event.violators.includes(p.name)) : false,
    holding: R.event && R.event.type === 'reactor' ? R.event.holders.has(p.id) : false,
    pumped: Object.entries(R.flooded).filter(([, f]) => f.parts.some((x) => x.name === p.name)).map(([c]) => c),
    scan: p.scan, scanUsed: p.scanUsed, vetoUsed: p.vetoUsed, hintUsed: p.hintUsed, engFixes: p.engFixes,
    killed: !!p.killed, killMsg: p.killMsg || null, shieldTarget: p.shieldTarget || null, protectUsed: p.protectWatch === protectWatchFor(R), saved: p.savedMsg || null,
    confirmer: R.event && R.event.type === 'show' && R.event.confirmerId === p.id,
    called: R.event && R.event.type === 'rollcall' && R.event.targetId === p.id,
    stats: p.stats,
  };
  s.mates = started && p.role === 'spy' ? R.players.filter((x) => x.role === 'spy' && x !== p).map((x) => ({ name: x.name, color: x.color, alive: x.alive })) : [];
  s.obj = started && p.role === 'spy' && R.obj ? R.obj : null;
  if (started && p.role === 'spy' && R.settings.hunt) {
    const now = Date.now();
    s.hunt = {
      active: R.phase === 'watch' && R.watchNo >= 2 && live(p), used: R.huntUsedWatch === R.watchNo, fromWatch: 2, myLoc: p.loc || null,
      rooms: COMPS.map((c) => ({ comp: c, names: R.players.filter((x) => live(x) && x.role === 'crew' && x.loc === c && now - x.locAt < PRESENCE_TTL).map((x) => ({ id: x.id, name: x.name })) })),
    };
  }
  s.comps = COMPS;
  s.reactions = REACTIONS;
  s.engWindow = ENG_WINDOW;
  return s;
}

const protectWatchFor = (R) => (R.phase === 'watch' ? R.watchNo : R.watchNo + 1);
function markPresence(R, p, comp) {
  const now = Date.now();
  p.loc = comp; p.locAt = now;
  R.presence.push({ name: p.name, comp, t: now });
  R.presence = R.presence.filter((x) => now - x.t < 3 * 60000);
}
function discoverBody(R, b, finder) {
  b.found = true;
  const v = R.players.find((x) => x.id === b.victimId);
  if (!v) return;
  v.alive = false;
  const now = Date.now();
  const aliveNames = new Set(R.players.filter((x) => x.alive).map((x) => x.name));
  const sensors = [...new Set(R.presence.filter((x) => x.comp === b.comp && x.t >= b.killedAt - SENSOR_WINDOW && x.t <= now && x.name !== v.name && aliveNames.has(x.name)).map((x) => x.name))];
  R.bodyFound = { name: v.name, color: v.color, comp: b.comp, finder: finder ? finder.name : null, sensors };
  if (finder) finder.stats.bodiesFound++;
  log(R, `☠ ${finder ? finder.name + ' нашёл(ла)' : 'Обход обнаружил'} тело: ${v.name} — ${b.comp}. Датчики отсека за последнюю минуту: ${sensors.length ? sensors.join(', ') : 'никого'}.`, 'bad');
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

function showProgress(R) { R.progressShown = R.progress; R.progressAt = Date.now(); }
function tvOnly(R, msg) { for (const r of R.tv) sendTo(r, msg); }
function log(R, text, kind = '') { R.log.push({ t: Date.now(), w: R.watchNo, text, kind }); if (R.log.length > 300) R.log.shift(); }
function hurt(R, n) { R.hull = Math.max(0, R.hull - n); }

// ——— тайная цель шпионов ———
function makeObjective() {
  const comp = pick(COMPS);
  return pick([
    { kind: 'alarmComp', comp, need: 2, text: `Устроить 2 аварии: ${comp} (выбирайте отсек при диверсии)` },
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
    const pool = R.settings.hunt ? ['sonar', 'medic', 'engineer', 'captain'] : ['sonar', 'engineer', 'captain'];
    const list = pool.slice(0, Math.max(0, crew.length - 2));
    list.forEach((sp, i) => { crew[i].special = sp; });
  }
  for (const p of R.players) {
    Object.assign(p, { alive: true, meetings: 1, sabReadyAt: 0, tasks: [], vote: undefined, scan: null, scanUsed: false, vetoUsed: false, hintUsed: false, pairCode: null, lastTouch: 0, engFixes: ENG_FIXES, lastReact: 0, killed: false, killMsg: null, savedMsg: null, shieldWatch: 0, shieldTarget: null, protectWatch: 0, loc: null, locAt: 0, stats: freshStats() });
  }
  R.perTask = 100 / ((n - s) * TASKS_PER_WATCH * 2.5);
  Object.assign(R, { progressShown: 0, progressAt: 0, crewBonusWatch: 0 });
  Object.assign(R, { progress: 0, hull: 100, watchNo: 0, log: [], winner: null, event: null, lastEvent: null, voteResult: null, ejected: null, caller: null, flooded: {}, darkUntil: 0, veto: false, recap: null, joke: null, jokeWinner: null, votePhases: 0, bodies: [], bodyFound: null, presence: [], huntUsedWatch: 0 });
  R.obj = { ...makeObjective(), count: 0, done: false };
  if (R.settings.intro) { R.phase = 'intro'; R.endsAt = Date.now() + INTRO_TIME * 1000; }
  else { R.phase = 'roles'; R.endsAt = Date.now() + ROLE_TIME * 1000; }
  log(R, `Лодка вышла в поход. На борту ${n} человек, среди них ${s === 1 ? 'один шпион' : s + ' шпиона'}.${R.settings.hunt ? ' Режим «Охота»: со второй вахты шпионы могут устранять.' : ''}`);
}

function toRoles(R) { R.phase = 'roles'; R.endsAt = Date.now() + ROLE_TIME * 1000; }

function startWatch(R) {
  R.watchNo++;
  R.joke = null; R.jokeWinner = null; R.bodyFound = null;
  for (const p of R.players) { p.killMsg = null; p.savedMsg = null; }
  if (R.settings.hunt && R.watchNo === 2) log(R, '🔪 С этой вахты шпионы выходят на охоту. Будьте осторожны в отсеках.', 'alarm');
  R.phase = 'watch';
  R.endsAt = Date.now() + R.settings.watch * 1000;
  R.event = null; R.lastEvent = null; R.caller = null; R.voteResult = null; R.ejected = null; R.darkUntil = 0;
  // пары для «Синхронизации» — только живые
  const lv = shuffle(alive(R));
  const partner = new Map(), pairType = new Map(), pairComp = new Map();
  for (let i = 0; i + 1 < lv.length; i += 2) { partner.set(lv[i], lv[i + 1]); partner.set(lv[i + 1], lv[i]); }
  for (const p of R.players) {
    p.vote = undefined;
    p.pairCode = code4();
    if (!p.alive && p.role === 'spy') { p.tasks = []; continue; }
    const comps = shuffle(COMPS.slice());
    const mate = partner.get(p);
    const nSolo = mate ? TASKS_PER_WATCH - 1 : TASKS_PER_WATCH;
    const types = shuffle(SOLO_TYPES.slice()).slice(0, nSolo);
    p.tasks = types.map((t, i) => ({ id: `${R.watchNo}-${i}-${rnd(1e6)}`, type: t, title: TASK_TITLES[t], comp: comps[i], done: false }));
    if (mate) {
      const pt = pairType.get(p) || pairType.get(mate) || (rnd(2) ? 'crank' : 'pair');
      pairType.set(p, pt);
      const comp = pairComp.get(mate) || comps[nSolo];
      pairComp.set(p, comp);
      p.tasks.splice(rnd(p.tasks.length + 1), 0, { id: `${R.watchNo}-p-${rnd(1e6)}`, type: pt, title: TASK_TITLES[pt], comp, partner: mate.name, partnerId: mate.id, done: false, crank: 0 });
    }
  }
  for (const p of R.players) p.cranking = null;
  showProgress(R);
  rotateCodes(R);
  R.nextEventAt = Date.now() + rint(30, 50) * 1000;
  log(R, `Вахта ${R.watchNo} началась.`);
}

function startEvent(R, type, bySpy, comp) {
  const n = living(R).length;
  const need = Math.max(2, Math.min(4, Math.ceil(n * 0.45)));
  let title;
  if (type === 'alarm') { comp = comp || pick(COMPS); title = ALARM_TITLES[comp]; }
  else if (type === 'order') { comp = 'Центральный пост'; title = pick(ORDERS); }
  else if (type === 'silence') { comp = 'Гидроакустика'; title = 'Режим тишины'; }
  else if (type === 'reactor') { comp = 'Реакторный отсек'; title = 'Нестабильный реактор'; }
  else if (type === 'cat') { comp = 'Центральный пост'; title = 'Мурзик уснул на пульте'; }
  else if (type === 'show') { comp = 'Центральный пост'; title = pick(SHOW_ORDERS); }
  else if (type === 'rollcall') { comp = 'Центральный пост'; title = 'Перекличка'; }
  else if (type === 'radio') { comp = 'Гидроакустика'; title = 'Радиоперехват'; }
  else { comp = 'Турбинный отсек'; title = 'Сильная качка'; }
  const nameOf = {};
  for (const p of R.players) nameOf[p.id] = p.name;
  R.event = {
    id: rnd(1e9), type, title, comp, need, real: 0, parts: [], bySpy, code: code4(),
    endsAt: Date.now() + EVENT_TIME[type] * 1000, holders: new Set(), hold: 0, violators: [], nameOf,
  };
  const ev = R.event;
  if (type === 'show') {
    const lv = living(R);
    const cap = lv.find((x) => x.special === 'captain');
    const c = cap || pick(lv);
    ev.confirmerId = c.id; ev.confirmerName = c.name;
  }
  if (type === 'radio') {
    ev.word = pick(RADIO_WORDS);
    let sc = ev.word;
    for (let i = 0; i < 10 && sc === ev.word; i++) sc = shuffle(ev.word.split('')).join('');
    ev.scrambled = sc;
  }
  if (type === 'rollcall') { const t = pick(living(R)); ev.targetId = t.id; ev.targetName = t.name; ev.title = `Матрос ${t.name}, доложить!`; }
  R.lastEvent = null;
  const txt = {
    alarm: `🚨 ${title}: ${comp}!`, order: `📡 Срочный приказ: ${title}`,
    silence: '🤫 Рядом вражеская субмарина — режим тишины! Не трогайте телефоны.', reactor: '☢ Реактор нестабилен — двое должны одновременно удерживать стержни!',
    cat: '🐈 Корабельный кот Мурзик уснул на пульте управления! Кто-нибудь, погладьте его.', show: `🎭 Приказ штаба: ${title}`,
    rollcall: `📣 Перекличка: матрос ${ev.targetName || ''}, доложить!`, radio: '📻 Радиоперехват! Расшифруйте сообщение врага — в нём подсказка о шпионе.', pitch: '🌊 Сильная качка! Удерживайте равновесие — наклоняйте телефон.',
  }[type];
  log(R, txt, 'alarm');
}

function resolveEvent(R, ok) {
  const ev = R.event;
  if (!ev) return;
  const who = ev.parts.length ? ev.parts.map((x) => x.name).join(', ') : 'никто';
  let text = '';
  if (ok && ev.engFixed) text = `🛠 Аварийная бригада в последний момент справилась: «${ev.title}».`;
  else if (ev.type === 'alarm') {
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
  } else if (ev.type === 'cat') {
    if (ok) { R.progress = Math.min(100, R.progress + CAT_BONUS); text = `🐈 ${ev.petter} погладил(а) Мурзика — он замурчал. Миссия +${CAT_BONUS}%.`; }
    else { R.progress = Math.max(0, R.progress - CAT_DMG); text = `🐈 Мурзика никто не погладил. Он нажал хвостом не ту кнопку: миссия −${CAT_DMG}%.`; }
  } else if (ev.type === 'show') {
    if (ok) { R.progress = Math.min(100, R.progress + SHOW_BONUS); text = `🎭 Приказ штаба выполнен (подтвердил(а) ${ev.confirmerName}): миссия +${SHOW_BONUS}%.`; }
    else text = '🎭 Приказ штаба не подтверждён. Штаб разочарован, но молчит.';
  } else if (ev.type === 'rollcall') {
    if (ok) text = `🫡 ${ev.targetName} на посту!`;
    else { text = `😴 ${ev.targetName} спит на посту!`; const t = R.players.find((x) => x.id === ev.targetId); if (t) t.stats.rollcallMiss++; }
  } else if (ev.type === 'radio') {
    if (ok) text = `📻 ${ev.solver} расшифровал(а) перехват («${ev.word}»). Враг передаёт: ${makeHint(R, { role: 'crew' })}`;
    else text = `📻 Перехват не расшифрован — это было слово «${ev.word}».`;
  } else if (ev.type === 'pitch') {
    if (ok) { R.progress = Math.min(100, R.progress + PITCH_BONUS); text = `✓ Качку выдержали (${who}). Миссия +${PITCH_BONUS}%.`; }
    else { hurt(R, PITCH_DMG); text = `✗ Экипаж не удержался на ногах — корпус −${PITCH_DMG}%. Справились: ${ev.real} из ${ev.need}.`; }
  }
  const suspicious = (ev.type === 'alarm' || ev.type === 'order') && !ok && ev.parts.length >= ev.need;
  if (suspicious) text += ' Кто-то только делал вид!';
  log(R, text, ok ? 'ok' : 'bad');
  R.lastEvent = { type: ev.type, title: ev.title, ok, names: ev.parts.map((x) => x.name), real: ev.real, need: ev.need, violators: ev.violators, suspicious, engFixed: !!ev.engFixed, petter: ev.petter, target: ev.targetName, solver: ev.solver, at: Date.now() };
  R.event = null;
  R.nextEventAt = Date.now() + (['cat', 'rollcall'].includes(ev.type) ? rint(20, 35) : rint(40, 70)) * 1000;
  showProgress(R);
  checkWin(R);
}

function startMeeting(R, caller, byBody = false) {
  showProgress(R);
  for (const p of R.players) p.cranking = null;
  for (const b of R.bodies) if (!b.found) discoverBody(R, b, null);
  const fl = Object.keys(R.flooded);
  if (fl.length) { hurt(R, FLOOD_DMG * fl.length); log(R, `🌊 Затопленные отсеки (${fl.join(', ')}) повредили корпус: −${FLOOD_DMG * fl.length}%.`, 'bad'); }
  if (checkWin(R)) return;
  R.phase = 'meeting';
  R.endsAt = Date.now() + R.settings.talk * 1000;
  R.caller = caller ? caller.name : null;
  R.event = null; R.darkUntil = 0;
  for (const p of R.players) p.vote = undefined;
  R.joke = R.settings.jokes ? { prompt: pick(JOKE_PROMPTS), stage: 'write', until: Date.now() + Math.round(R.settings.talk * 0.45) * 1000, answers: {}, votes: {}, order: [], winner: null } : null;
  log(R, byBody ? '📢 Экстренное собрание: найдено тело!' : caller ? `📢 ${caller.name} созвал(а) экстренное собрание.` : `Вахта ${R.watchNo} окончена. Собрание в кают-компании.`);
}

function jokeToVote(R) {
  const j = R.joke;
  if (!j || j.stage !== 'write') return;
  j.order = shuffle(Object.keys(j.answers));
  j.stage = j.order.length >= 2 ? 'vote' : 'done';
}
function finishJoke(R) {
  const j = R.joke;
  R.jokeWinner = null;
  if (!j) return;
  if (j.stage === 'write') jokeToVote(R);
  if (j.stage === 'vote') {
    const cnt = {};
    for (const k of Object.values(j.votes)) cnt[k] = (cnt[k] || 0) + 1;
    let best = null, bestN = 0;
    for (const k of j.order) if ((cnt[k] || 0) > bestN) { best = k; bestN = cnt[k]; }
    j.stage = 'done';
    if (best) {
      const w = R.players.find((x) => String(x.id) === best);
      if (w) {
        w.stats.jokesWon++;
        j.winner = { name: w.name, text: j.answers[best], votes: bestN };
        if (w.alive) R.jokeWinner = w.id;
        log(R, `🎤 Лучшая байка — ${w.name}: «${j.answers[best]}»${w.alive ? ' Его (её) голос сейчас весит 1,5.' : ''}`, 'hint');
      }
    }
  }
}

function startVote(R) {
  finishJoke(R);
  R.phase = 'vote';
  R.votePhases++;
  R.veto = false;
  R.endsAt = Date.now() + R.settings.vote * 1000;
  for (const p of R.players) p.vote = undefined;
}

function tally(R) {
  const voters = alive(R);
  const counts = {};
  const skip = [], none = [];
  const wt = (v) => (R.jokeWinner === v.id ? 1.5 : 1);
  const sum = {};
  for (const v of voters) {
    if (v.vote === undefined) { none.push(v.id); continue; }
    v.stats.votesAny++;
    if (v.vote === 'skip') { skip.push(v.id); continue; }
    (counts[v.vote] = counts[v.vote] || []).push(v.id);
    sum[v.vote] = (sum[v.vote] || 0) + wt(v);
    if (v.vote === 'cat') continue;
    v.stats.votesCast++;
    const t = R.players.find((x) => x.id === v.vote);
    if (t) { t.stats.votesAgainst++; if (t.role === 'spy') v.stats.votesForSpy++; }
  }
  let top = null, topN = 0, tie = false;
  for (const [id, n] of Object.entries(sum)) {
    if (n > topN) { top = id; topN = n; tie = false; }
    else if (n === topN) tie = true;
  }
  const skipN = skip.reduce((a, id) => a + wt({ id }), 0) + none.length;
  const decided = !R.veto && top !== null && !tie && topN > skipN;
  R.voteResult = { counts, skip, none, tie, veto: R.veto, weighted: R.jokeWinner };
  R.ejected = null;
  if (decided && top === 'cat') {
    R.progress = Math.max(0, R.progress - CAT_EJECT_DMG);
    const quip = pick(QUIPS.cat);
    R.ejected = { cat: true, name: 'Мурзик', color: '#ffb547', role: null, quip };
    log(R, '🐈 ' + quip, 'bad');
  } else if (decided) {
    const ej = R.players.find((p) => p.id === Number(top));
    if (ej) {
      ej.alive = false;
      const quip = fill(pick(R.settings.reveal ? QUIPS[ej.role] : QUIPS.hidden), ej.name);
      R.ejected = { id: ej.id, name: ej.name, color: ej.color, role: R.settings.reveal ? ej.role : null, quip };
      log(R, `🚀 ${quip}`, ej.role === 'spy' && R.settings.reveal ? 'ok' : 'bad');
    }
  }
  if (!R.ejected && !R.veto) log(R, tie ? 'Голоса разделились — никого не выбросили.' : 'Решили никого не выбрасывать.');
  R.phase = 'eject';
  R.endsAt = Date.now() + EJECT_TIME * 1000;
}

function buildRecap(R) {
  const list = R.players.map((p) => ({ id: p.id, name: p.name, color: p.color, role: p.role, special: p.special ? SPECIALS[p.special].name : null, alive: p.alive, stats: p.stats }));
  const crewScore = (x) => x.stats.tasks + x.stats.repairs * 2 + x.stats.pumps * 2 + x.stats.votesForSpy * 2 + x.stats.saves * 3 + x.stats.bodiesFound - x.stats.silenceBreaks;
  const spyScore = (x) => x.stats.sabs * 2 + x.stats.fakes * 2 + x.stats.kills * 3 + (x.alive ? 3 : 0);
  const crew = list.filter((x) => x.role === 'crew').sort((a, b) => crewScore(b) - crewScore(a));
  const spies = list.filter((x) => x.role === 'spy').sort((a, b) => spyScore(b) - spyScore(a));
  const titles = [];
  const top = (arr, f, min = 1) => { let b = null; for (const x of arr) if (f(x) >= min && (!b || f(x) > f(b))) b = x; return b; };
  const add = (emoji, title, x, why) => { if (x) titles.push({ emoji, title, id: x.id, name: x.name, why }); };
  add('🔪', 'Тихий охотник', top(list.filter((x) => x.role === 'spy'), (x) => x.stats.kills), 'устранил(а) больше всех');
  add('💉', 'Ангел-хранитель', top(list, (x) => x.stats.saves), 'спас(ла) от нападения');
  add('🔦', 'Следопыт', top(list, (x) => x.stats.bodiesFound), 'нашёл(ла) тело');
  add('😱', 'Главный паникёр', top(list, (x) => x.stats.silenceBreaks), 'шумел(а) в режиме тишины');
  add('🎭', 'Мастер делать вид', top(list, (x) => x.stats.fakes), 'чаще всех «чинил(а)» понарошку');
  add('🤨', 'Самый подозрительный', top(list.filter((x) => x.role === 'crew'), (x) => x.stats.votesAgainst), 'невиновен, но собрал(а) больше всех голосов');
  add('🎤', 'Лучший рассказчик', top(list, (x) => x.stats.jokesWon), 'автор лучших баек');
  add('🐈', 'Любимец Мурзика', top(list, (x) => x.stats.catPets), 'гладил(а) кота');
  add('😴', 'Соня на посту', top(list, (x) => x.stats.rollcallMiss), 'проспал(а) перекличку');
  if (R.votePhases > 0) add('🐟', 'Рыба-молчун', list.find((x) => x.stats.votesAny === 0), 'ни разу не проголосовал(а)');
  return { players: list, mvp: crew[0] ? crew[0].id : null, bestSpy: spies[0] ? spies[0].id : null, obj: R.obj, titles };
}

function checkWin(R) {
  if (R.phase === 'end' || R.phase === 'lobby') return true;
  const s = spiesAlive(R), c = crewAlive(R);
  let w = null;
  if (s === 0) w = ['crew', 'Все шпионы выброшены в океан.'];
  else if (s >= c) w = ['spies', R.players.some((x) => x.killed && x.alive) ? 'Шпионы тайно устранили слишком многих — лодка захвачена.' : 'Шпионов на борту столько же, сколько экипажа — лодка захвачена.'];
  else if (R.progress >= 100) w = ['crew', 'Миссия выполнена — лодка дошла до цели.'];
  else if (R.hull <= 0) w = ['spies', 'Корпус не выдержал — лодка потеряна.'];
  if (!w) return false;
  R.phase = 'end'; R.event = null; R.endsAt = 0; R.darkUntil = 0;
  for (const x of R.players) if (x.killed) x.alive = false;
  R.winner = { side: w[0], reason: w[1] };
  log(R, (w[0] === 'crew' ? '🏆 Победа экипажа! ' : '🕶 Победа шпионов! ') + w[1], w[0] === 'crew' ? 'ok' : 'bad');
  R.recap = buildRecap(R);
  return true;
}

function pickEventType(R) {
  const w = [['alarm', 24], ['order', 13], ['reactor', 13], ['silence', 9], ['cat', 9], ['show', 9], ['rollcall', 8], ['pitch', 8], ['radio', 9]];
  let roll = rnd(w.reduce((a, x) => a + x[1], 0));
  for (const [t, n] of w) { if (roll < n) return t; roll -= n; }
  return 'alarm';
}

function tick(R) {
  if (R.phase === 'lobby' || R.phase === 'end' || R.paused) return;
  const now = Date.now();
  if (R.phase === 'intro') { if (now >= R.endsAt) { toRoles(R); broadcast(R); } return; }
  if (R.phase === 'roles') { if (now >= R.endsAt) { startWatch(R); broadcast(R); } return; }
  if (R.phase === 'watch') {
    const due = R.bodies.find((b) => !b.found && now >= b.discoverAt);
    if (due) { discoverBody(R, due, null); startMeeting(R, null, true); broadcast(R); return; }
    let ch = false;
    if (now >= R.codes.until) { rotateCodes(R); ch = true; }
    if (now - R.progressAt >= PROGRESS_REFRESH) { showProgress(R); ch = true; }
    // вал вдвоём: оба держат одновременно
    for (const p of R.players) {
      const t = p.cranking && p.tasks.find((x) => x.id === p.cranking && !x.done);
      if (!t || p.id > t.partnerId) continue; // каждую пару считаем один раз
      const mate = R.players.find((x) => x.id === t.partnerId);
      const mt = mate && mate.cranking && mate.tasks.find((x) => x.id === mate.cranking && !x.done);
      if (!mt) { t.crank = 0; continue; }
      t.crank = (t.crank || 0) + 1; mt.crank = t.crank; ch = true;
      if (t.crank >= CRANK_NEED) { finishTask(R, p, t); finishTask(R, mate, mt); p.cranking = null; mate.cranking = null; }
    }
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
  if (R.phase === 'meeting' && R.joke && R.joke.stage === 'write' && (now >= R.joke.until || Object.keys(R.joke.answers).length >= R.players.length)) { jokeToVote(R); broadcast(R); }
  if (R.phase === 'meeting' && now >= R.endsAt) { startVote(R); broadcast(R); }
  else if (R.phase === 'vote' && now >= R.endsAt) { tally(R); broadcast(R); }
  else if (R.phase === 'eject' && now >= R.endsAt) { if (!checkWin(R)) startWatch(R); broadcast(R); }
}
setInterval(() => { for (const R of rooms.values()) { try { tick(R); } catch (e) { console.error(e); } } }, 1000);

function finishTask(R, p, t) {
  t.done = true;
  if (p.role === 'crew') { p.stats.tasks++; R.progress = Math.min(100, R.progress + R.perTask); }
  else p.stats.fakeTasks++;
  tvOnly(R, { flash: { comp: t.comp } });
  // бонус экипажа: все живые члены экипажа сделали все задания вахты
  if (R.crewBonusWatch !== R.watchNo) {
    const crew = R.players.filter((x) => live(x) && x.role === 'crew');
    if (crew.length && crew.every((x) => x.tasks.every((y) => y.done))) {
      R.crewBonusWatch = R.watchNo;
      R.progress = Math.min(100, R.progress + CREW_BONUS);
      showProgress(R);
      log(R, `🎉 Экипаж выполнил все задания вахты! Миссия +${CREW_BONUS}%.`, 'ok');
      tvOnly(R, { celebrate: { emoji: '🎉', text: `Экипаж выполнил все задания вахты! +${CREW_BONUS}%`, say: 'Отличная работа, экипаж! Все задания вахты выполнены.' } });
    }
  }
  checkWin(R);
}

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
  if (R.phase === 'lobby' || R.phase === 'end') return;
  log(R, `👋 ${p.name} покинул(а) лодку.`);
  // напарник по «Синхронизации» получает обычное задание вместо парного
  for (const x of R.players) for (const t of x.tasks) {
    if (t.type === 'pair' && t.partnerId === p.id && !t.done) { const nt = pick(SOLO_TYPES.filter((y) => !x.tasks.some((z) => z.type === y))); Object.assign(t, { type: nt, title: TASK_TITLES[nt], partner: undefined, partnerId: undefined }); }
  }
  const ev = R.event;
  if (ev) {
    ev.holders.delete(p.id);
    if ((ev.type === 'show' && ev.confirmerId === p.id) || (ev.type === 'rollcall' && ev.targetId === p.id)) { R.event = null; R.nextEventAt = Date.now() + 20000; }
  }
  if (R.joke) { delete R.joke.answers[p.id]; delete R.joke.votes[p.id]; R.joke.order = R.joke.order.filter((k) => k !== String(p.id)); }
  if (R.jokeWinner === p.id) R.jokeWinner = null;
  R.bodies = R.bodies.filter((b) => b.victimId !== p.id);
  for (const x of R.players) if (x.vote === p.id) x.vote = undefined;
  if (checkWin(R)) return;
  if (R.phase === 'vote' && alive(R).every((x) => x.vote !== undefined)) tally(R);
}

// ——— пауза ———
function togglePause(R) {
  if (R.paused) {
    const dt = Date.now() - R.paused.at;
    R.paused = null;
    const sh = (o, k) => { if (o && o[k]) o[k] += dt; };
    sh(R, 'endsAt'); sh(R, 'nextEventAt'); sh(R, 'darkUntil'); sh(R, 'progressAt'); sh(R.codes, 'until'); sh(R.event, 'endsAt'); sh(R.joke, 'until');
    for (const b of R.bodies || []) sh(b, 'discoverAt');
    for (const p of R.players) { sh(p, 'sabReadyAt'); sh(p, 'locAt'); }
    return;
  }
  if (['lobby', 'end'].includes(R.phase)) throw new Error('Сейчас нечего ставить на паузу');
  R.paused = { at: Date.now() };
}
function act(R, body) {
  const isTv = body.tv === true;
  const p = body.token ? R.players.find((x) => x.token === body.token) : null;
  if (!isTv && !p) throw new Error('Вы не в игре — переподключитесь');
  const host = isTv || R.players[0] === p;
  if (body.type === 'pause') { if (!isTv) throw new Error('Пауза — с главного экрана'); togglePause(R); broadcast(R); return; }
  if (R.paused && !['letter', 'kick', 'lobby', 'settings', 'react', 'leave', 'reaction'].includes(body.type)) throw new Error('Игра на паузе — подождите');
  if (body.type === 'lobby' && R.paused) R.paused = null;
  const now = Date.now();
  if (p) p.lastTouch = now;

  switch (body.type) {
    case 'activity': return; // только отметка «телефон активен», без рассылки
    case 'loc': { // игрок открыл задание в отсеке — датчики и находка тела
      if (R.phase !== 'watch' || !COMPS.includes(body.comp)) return;
      if (!p.alive && p.role === 'spy') return;
      markPresence(R, p, body.comp);
      if (R.tv.size) tvOnly(R, tvState(R)); // фишки на схеме лодки
      const b = live(p) && R.bodies.find((x) => !x.found && x.comp === body.comp && x.victimId !== p.id);
      if (!b) { // шпионам — свежая картина по отсекам
        if (R.settings.hunt) for (const x of R.players) if (x.role === 'spy' && x.streams.size) { const st = phoneState(R, x); for (const r of x.streams) sendTo(r, st); }
        return;
      }
      discoverBody(R, b, p);
      startMeeting(R, p, true);
      break;
    }
    case 'crank': {
      if (R.phase !== 'watch') return;
      const t = p.tasks.find((x) => x.id === body.taskId && x.type === 'crank' && !x.done);
      if (!t) return;
      if (R.flooded[t.comp]) throw new Error(`${t.comp} затоплен — сначала откачайте воду`);
      p.cranking = body.on ? t.id : null;
      if (!body.on) { t.crank = 0; const mate = R.players.find((x) => x.id === t.partnerId); const mt = mate && mate.tasks.find((x) => x.partnerId === p.id && x.type === 'crank'); if (mt) mt.crank = 0; }
      break;
    }
    case 'decode': {
      const ev = R.event;
      if (R.phase !== 'watch' || !ev || ev.type !== 'radio') throw new Error('Перехват уже закончился');
      if (!live(p)) throw new Error('Вы не можете участвовать');
      const norm2 = (x) => String(x || '').toUpperCase().replace(/Ё/g, 'Е').replace(/[^А-ЯA-Z]/g, '');
      if (norm2(body.text) !== norm2(ev.word)) throw new Error('Не то слово — попробуйте ещё');
      ev.solver = p.name;
      resolveEvent(R, true);
      break;
    }
    case 'move': {
      if (R.phase !== 'watch' || p.role !== 'spy' || !live(p) || !R.settings.hunt) throw new Error('Нельзя');
      if (!COMPS.includes(body.comp)) throw new Error('Нет такого отсека');
      markPresence(R, p, body.comp);
      break;
    }
    case 'kill': {
      if (!R.settings.hunt || p.role !== 'spy' || !live(p)) throw new Error('Нельзя');
      if (R.phase !== 'watch' || R.watchNo < 2) throw new Error('Охота начинается со второй вахты');
      if (R.huntUsedWatch === R.watchNo) throw new Error('В эту вахту ваша команда уже нападала');
      const t = R.players.find((x) => x.id === Number(body.target));
      if (!t || !live(t) || t.role !== 'crew') throw new Error('Цель недоступна');
      if (!p.loc || t.loc !== p.loc || now - t.locAt > PRESENCE_TTL) throw new Error('Цель уже ушла из отсека');
      R.huntUsedWatch = R.watchNo;
      markPresence(R, p, p.loc);
      if (t.shieldWatch === R.watchNo) {
        p.killMsg = `${t.name} был(а) под защитой врача — нападение сорвалось!`;
        const medic = R.players.find((x) => x.special === 'medic' && x.shieldTarget === t.name);
        if (medic) { medic.stats.saves++; medic.savedMsg = `На ${t.name} напали — и вы спасли!`; }
        log(R, `💉 Врач спас кого-то от нападения — ${p.loc}!`, 'ok');
        break;
      }
      t.killed = true;
      p.stats.kills++;
      p.killMsg = `${t.name} устранён(а). Тело найдут не сразу — ведите себя естественно.`;
      R.bodies.push({ victimId: t.id, comp: p.loc, killedAt: now, discoverAt: now + rint(BODY_DELAY[0], BODY_DELAY[1]) * 1000, found: false });
      if (R.event) R.event.holders.delete(t.id);
      checkWin(R);
      break;
    }
    case 'protect': {
      if (p.special !== 'medic' || !live(p)) throw new Error('Нельзя');
      if (!['roles', 'watch', 'meeting', 'vote', 'eject'].includes(R.phase)) throw new Error('Сейчас нельзя');
      const W = protectWatchFor(R);
      if (p.protectWatch === W) throw new Error('В эту вахту вы уже выбрали, кого защищать');
      const t = R.players.find((x) => x.id === Number(body.target));
      if (!t || !t.alive || t === p) throw new Error('Выберите другого игрока');
      t.shieldWatch = W; p.shieldTarget = t.name; p.protectWatch = W;
      break;
    }
    case 'react': {
      if (!['meeting', 'vote', 'eject', 'end'].includes(R.phase)) return;
      if (!REACTIONS.includes(body.e) || now - (p.lastReact || 0) < 700) return;
      p.lastReact = now;
      for (const r of R.tv) sendTo(r, { react: { id: p.id, name: p.name, color: p.color, e: body.e } });
      return;
    }
    case 'debug': // только для автотестов: SUB_DEBUG=1
      if (!process.env.SUB_DEBUG) throw new Error('Неизвестное действие');
      if (body.kind === 'quiet') R.nextEventAt = Infinity;
      else if (body.kind === 'expire' && R.event) R.event.endsAt = 0;
      else if (body.kind === 'body') { const b = R.bodies.find((x) => !x.found); if (b) b.discoverAt = 0; }
      else if (body.kind === 'watch2') { R.watchNo = Math.max(R.watchNo, 2); }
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
      if (v.intro !== undefined) s.intro = !!v.intro;
      if (v.jokes !== undefined) s.jokes = !!v.jokes;
      if (v.hunt !== undefined) s.hunt = !!v.hunt;
      break;
    }
    case 'start':
      if (!host && !(p && R.phase === 'lobby')) throw new Error('Нет прав');
      if (R.phase !== 'lobby' && R.phase !== 'end') throw new Error('Игра уже идёт');
      startGame(R); break;
    case 'lobby':
      if (!host) throw new Error('Нет прав');
      R.phase = 'lobby'; R.event = null; R.lastEvent = null; R.winner = null; R.log = []; R.recap = null; R.flooded = {}; R.darkUntil = 0; R.watchNo = 0; R.progress = 0; R.hull = 100; R.voteResult = null; R.ejected = null; R.caller = null; R.joke = null; R.jokeWinner = null; R.bodies = []; R.bodyFound = null;
      for (const x of R.players) { x.role = null; x.special = null; x.alive = true; x.killed = false; x.tasks = []; }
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
      if (t.type === 'crank') throw new Error('Вал проворачивается вдвоём — держите кнопку вместе с напарником');
      finishTask(R, p, t);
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
        showProgress(R);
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
      const fake = (p.role === 'spy' && body.fake === true) || p.killed;
      ev.parts.push({ name: p.name, real: !fake });
      if (p.killed) { /* призрак лишь делает вид */ } else if (fake) { p.stats.fakes++; objProgress(R, 'fake'); } else { ev.real++; p.stats.repairs++; }
      if (ev.real >= ev.need) resolveEvent(R, true);
      break;
    }
    case 'hold': {
      const ev = R.event;
      if (R.phase !== 'watch' || !ev || ev.type !== 'reactor') return;
      if (!p.alive) throw new Error('Вы за бортом');
      if (p.killed) return;
      if (body.on) { ev.holders.add(p.id); if (!ev.parts.some((x) => x.name === p.name)) { ev.parts.push({ name: p.name, real: true }); if (p.role === 'crew') p.stats.repairs++; } }
      else { ev.holders.delete(p.id); ev.hold = 0; }
      break;
    }
    case 'engfix': {
      const ev = R.event;
      if (p.special !== 'engineer' || !live(p)) throw new Error('Нельзя');
      if (p.engFixes < 1) throw new Error('Аварийный ремонт уже использован дважды');
      if (R.phase !== 'watch' || !ev || !['alarm', 'order', 'reactor'].includes(ev.type)) throw new Error('Чинить нечего');
      if (ev.endsAt - now > ENG_WINDOW * 1000) throw new Error(`Аварийный ремонт — только в последние ${ENG_WINDOW} секунд`);
      p.engFixes--; p.stats.engFixes++;
      ev.engFixed = true;
      resolveEvent(R, true);
      break;
    }
    case 'pet': {
      const ev = R.event;
      if (R.phase !== 'watch' || !ev || ev.type !== 'cat') throw new Error('Мурзик уже ушёл');
      if (!p.alive) throw new Error('Вы за бортом');
      ev.petter = p.name; p.stats.catPets++;
      resolveEvent(R, true);
      break;
    }
    case 'showDone': {
      const ev = R.event;
      if (R.phase !== 'watch' || !ev || ev.type !== 'show' || ev.confirmerId !== p.id) throw new Error('Нельзя');
      resolveEvent(R, true);
      break;
    }
    case 'here': {
      const ev = R.event;
      if (R.phase !== 'watch' || !ev || ev.type !== 'rollcall' || ev.targetId !== p.id) throw new Error('Поздно!');
      resolveEvent(R, true);
      break;
    }
    case 'balance': {
      const ev = R.event;
      if (R.phase !== 'watch' || !ev || ev.type !== 'pitch') throw new Error('Качка закончилась');
      if (!p.alive) throw new Error('Вы за бортом');
      if (ev.parts.some((x) => x.name === p.name)) return;
      ev.parts.push({ name: p.name, real: !p.killed }); if (!p.killed) ev.real++;
      if (ev.real >= ev.need) resolveEvent(R, true);
      break;
    }
    case 'joke': {
      const j = R.joke;
      if (R.phase !== 'meeting' || !j || j.stage !== 'write') throw new Error('Приём баек закрыт');
      const text = String(body.text || '').trim().slice(0, 70);
      if (!text) throw new Error('Напишите что-нибудь');
      j.answers[p.id] = text;
      break;
    }
    case 'jokeVote': {
      const j = R.joke;
      if (!j || j.stage !== 'vote') throw new Error('Голосование за байки закрыто');
      if (!j.order.includes(String(body.k))) throw new Error('Нет такой байки');
      if (String(body.k) === String(p.id)) throw new Error('За свою байку нельзя');
      j.votes[p.id] = String(body.k);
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
      const fake = (p.role === 'spy' && body.fake === true) || p.killed;
      f.parts.push({ name: p.name, real: !fake });
      if (p.killed) { /* призрак */ } else if (fake) { p.stats.fakes++; objProgress(R, 'fake'); } else { f.real++; p.stats.pumps++; }
      if (f.real >= PUMP_NEED) { delete R.flooded[body.comp]; log(R, `✓ Вода откачана: ${body.comp}. Откачивали: ${f.parts.map((x) => x.name).join(', ')}.`, 'ok'); }
      break;
    }
    case 'scan': {
      if (p.special !== 'sonar' || !live(p) || p.scanUsed) throw new Error('Нельзя');
      if (!['watch', 'meeting', 'vote'].includes(R.phase)) throw new Error('Сейчас нельзя');
      const t = R.players.find((x) => x.id === Number(body.target));
      if (!t || t === p || !t.alive) throw new Error('Выберите другого игрока');
      p.scanUsed = true;
      p.scan = { name: t.name, spy: t.role === 'spy' };
      break;
    }
    case 'veto':
      if (p.special !== 'captain' || !live(p) || p.vetoUsed) throw new Error('Нельзя');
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
      if (p.killed) throw new Error('Вы устранены — тише! Пусть экипаж сам найдёт тело.');
      if (p.meetings < 1) throw new Error('Вы уже созывали собрание');
      if (R.event) throw new Error('Сначала разберитесь с тревогой!');
      p.meetings--; p.stats.meetings++;
      startMeeting(R, p); break;
    case 'vote': {
      if (R.phase !== 'vote' || !p || !p.alive) throw new Error('Сейчас нельзя голосовать');
      const t = body.target;
      if (t === 'cat') p.vote = 'cat';
      else if (t !== 'skip') {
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
      if (R.phase === 'intro') toRoles(R);
      else if (R.phase === 'roles') startWatch(R);
      else if (R.phase === 'meeting') startVote(R);
      else if (R.phase === 'vote') tally(R);
      else if (R.phase === 'eject') { if (!checkWin(R)) startWatch(R); }
      else throw new Error('Нечего пропускать');
      break;
    case 'kick': {
      if (!isTv) throw new Error('Нет прав');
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
  if (req.method === 'GET' && p === '/sub/api/players') { // список для экрана «Вы кто-то из них?»
    const R = getRoom(u.searchParams.get('room'));
    if (!R) { H.json(res, 404, { error: 'Комната не найдена' }); return true; }
    H.json(res, 200, { phase: R.phase, players: R.players.map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    return true;
  }
  if (req.method === 'POST' && p === '/sub/api/rejoin') { // вернуться в игру за выбранного игрока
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
