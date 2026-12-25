'use strict';
// «Грёзы» — игра на ассоциации. Поле на ноутбуке/ТВ, игроки — с телефонов.
// Запуск: node server.js   (нужен Node.js 18+, внешних библиотек нет)
// Работает и дома (ноутбук + Wi-Fi), и на хостинге (Render и т.п.).
// Партии разделены по комнатам: у каждого экрана ТВ свой код.

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { exec } = require('child_process');
const { cardSvg } = require('./cardart');
const sub = require('./sub');
const quiz = require('./quiz');
const draw = require('./draw');
const art = require('./art');
const bunkerGame = require('./bunker');
const dip = require('./dip');
const birzha = require('./birzha');
const brehnya = require('./brehnya');
const agent = require('./agent');
const whois = require('./whois');
const croc = require('./croc');
const opros = require('./opros');
const sled = require('./sled');

const PORT = Number(process.env.PORT) || 8080;
// Публичный адрес на хостинге. Render задаёт RENDER_EXTERNAL_URL сам; можно указать PUBLIC_URL вручную.
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
const HOSTED = !!(PUBLIC_URL || process.env.RENDER);
const ROOM_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const CARDS = path.join(ROOT, 'cards');
const HAND = 6;
const MAX_PLAYERS = 8;
const DECK_SIZE = 98;
const COLORS = ['#ef476f', '#ffd166', '#06d6a0', '#4cc9f0', '#b388ff', '#ff9f1c', '#f15bb5', '#a7c957'];
const IMG_EXT = /\.(jpe?g|png|webp|gif|svg|avif)$/i;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.avif': 'image/avif', '.ico': 'image/x-icon', '.json': 'application/json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
};

// ——— утилиты ———
const rnd = (n) => crypto.randomInt(n);
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const token = () => crypto.randomBytes(12).toString('hex');

let customFiles = [];
function loadCustom() {
  try { return fs.readdirSync(CARDS).filter((f) => IMG_EXT.test(f)).sort(); } catch { return []; }
}

// ——— комнаты ———
const rooms = new Map();
const codeTaken = (c) => rooms.has(c) || sub.hasRoom(c) || quiz.hasRoom(c) || draw.hasRoom(c) || art.hasRoom(c) || bunkerGame.hasRoom(c) || dip.hasRoom(c) || birzha.hasRoom(c) || brehnya.hasRoom(c) || agent.hasRoom(c) || whois.hasRoom(c) || croc.hasRoom(c) || opros.hasRoom(c) || sled.hasRoom(c);
let G = null; // текущая комната (Node однопоточный — выставляем перед каждой операцией)

function makeCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += ROOM_ABC[rnd(ROOM_ABC.length)];
    if (!codeTaken(c)) return c;
  }
}
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
function createRoom(code) {
  code = normCode(code);
  if (code.length !== 4 || codeTaken(code)) code = makeCode();
  const room = {
    code, tv: new Set(), lastActive: Date.now(),
    phase: 'lobby', // lobby | tell | pick | vote | reveal | end
    players: [],
    deck: [], round: 0, st: 0, clue: '',
    subs: {}, table: [], votes: {}, result: null,
    target: 39, winners: [], seedBase: 0,
  };
  rooms.set(code, room);
  return room;
}
function useRoom(code) {
  G = rooms.get(normCode(code)) || null;
  if (G) G.lastActive = Date.now();
  return G;
}
// убираем брошенные комнаты
setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) {
    const online = r.tv.size + r.players.reduce((n, p) => n + p.streams.size, 0);
    if (!online && now - r.lastActive > 3 * 3600e3) rooms.delete(code);
  }
}, 10 * 60e3);
let nextPlayerId = 1;

function buildDeck() {
  customFiles = loadCustom();
  const ids = customFiles.map((_, i) => 'c' + i);
  const gen = Math.max(0, DECK_SIZE - customFiles.length);
  G.seedBase = rnd(1_000_000) * 100;
  for (let i = 0; i < gen; i++) ids.push('g' + (G.seedBase + i));
  return shuffle(ids);
}

const stPlayer = () => G.players[G.st];
const byToken = (t) => G.players.find((p) => p.token === t);
const byId = (id) => G.players.find((p) => p.id === id);
const need = () => (G.players.length === 3 ? 2 : 1); // при 3 игроках каждый выкладывает 2 карты
const others = () => G.players.filter((p) => p !== stPlayer());

function doneFlag(p) {
  if (G.phase === 'tell') return p === stPlayer() ? false : null;
  if (G.phase === 'pick') return p === stPlayer() ? null : !!G.subs[p.id];
  if (G.phase === 'vote') return p === stPlayer() ? null : G.votes[p.id] !== undefined;
  return null;
}

function publicState() {
  const st = stPlayer();
  const showOwners = G.phase === 'reveal' || G.phase === 'end';
  const table = (G.phase === 'vote' || showOwners) ? G.table.map((t, i) => ({
    card: t.card,
    owner: showOwners ? t.owner : undefined,
    voters: showOwners ? Object.keys(G.votes).filter((v) => G.votes[v] === i).map(Number) : undefined,
  })) : [];
  return {
    room: G.code, phase: G.phase, round: G.round, target: G.target, deckLeft: G.deck.length, clue: G.clue,
    storyteller: st && G.phase !== 'lobby' ? st.id : null,
    need: need(),
    players: G.players.map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, online: p.streams.size > 0, done: doneFlag(p) })),
    subsCount: Object.values(G.subs).reduce((s, a) => s + a.length, 0),
    table, result: G.result, winners: G.winners,
  };
}

function privateState(p) {
  const s = publicState();
  s.me = { id: p.id, name: p.name, color: p.color, score: p.score, hand: p.hand, isHost: G.players[0] === p };
  s.mySubs = G.subs[p.id] || [];
  s.myVote = G.votes[p.id] === undefined ? null : G.votes[p.id];
  s.myCards = G.table.map((t, i) => (t.owner === p.id ? i : -1)).filter((i) => i >= 0);
  return s;
}

// ——— рассылка обновлений (Server-Sent Events) ———
function sendTo(res, obj) { try { res.write('data: ' + JSON.stringify(obj) + '\n\n'); } catch { /* ignore */ } }
function broadcast() {
  const pub = publicState();
  pub.info = netInfo();
  for (const r of G.tv) sendTo(r, pub);
  for (const p of G.players) { const s = privateState(p); for (const r of p.streams) sendTo(r, s); }
}
setInterval(() => {
  for (const room of rooms.values()) {
    for (const r of room.tv) r.write(': ping\n\n');
    for (const p of room.players) for (const r of p.streams) r.write(': ping\n\n');
  }
}, 15000);

// ——— игровая логика ———
function deal(p) { while (p.hand.length < HAND && G.deck.length) p.hand.push(G.deck.pop()); }

function startGame() {
  if (G.players.length < 3) throw new Error('Нужно минимум 3 игрока');
  G.deck = buildDeck();
  for (const p of G.players) { p.score = 0; p.hand = []; deal(p); }
  G.st = rnd(G.players.length);
  G.round = 1; G.winners = []; G.log = [];
  newRound();
}

function newRound() {
  G.phase = 'tell'; G.clue = ''; G.subs = {}; G.table = []; G.votes = {}; G.result = null;
}

function toVote() {
  const t = [];
  for (const [id, cards] of Object.entries(G.subs)) for (const c of cards) t.push({ card: c, owner: Number(id) });
  G.table = shuffle(t); G.votes = {}; G.phase = 'vote';
}

function checkPick() {
  if (others().every((p) => G.subs[p.id])) toVote();
}
function checkVote() {
  if (others().every((p) => G.votes[p.id] !== undefined)) reveal();
}

function reveal() {
  const st = stPlayer();
  const stIdx = G.table.findIndex((t) => t.owner === st.id);
  const voters = Object.keys(G.votes).map(Number).filter((id) => byId(id));
  const guessers = voters.filter((v) => G.votes[v] === stIdx);
  const delta = {};
  for (const p of G.players) delta[p.id] = 0;
  const bonus = () => { for (const v of voters) { const t = G.table[G.votes[v]]; if (t && t.owner !== st.id && delta[t.owner] !== undefined) delta[t.owner] += 1; } };
  let kind;
  if (!voters.length) kind = 'novotes';
  else if (guessers.length === voters.length) { kind = 'all'; delta[st.id] -= 3; }
  else if (guessers.length === 0) { kind = 'nobody'; delta[st.id] -= 2; bonus(); }
  else { kind = 'some'; delta[st.id] += 3 + guessers.length; for (const g of guessers) delta[g] += 3; bonus(); }
  const applied = {};
  for (const p of G.players) { const before = p.score; p.score = Math.max(0, p.score + delta[p.id]); applied[p.id] = p.score - before; }
  G.result = { kind, stCard: stIdx, guessers, delta: applied };
  G.phase = 'reveal';
}

function nextRound() {
  for (const p of G.players) deal(p);
  const someoneWon = G.players.some((p) => p.score >= G.target);
  const deckOut = G.players.some((p) => p.hand.length < HAND);
  if (someoneWon || deckOut || G.players.length < 3) return endGame();
  G.st = (G.st + 1) % G.players.length;
  G.round++;
  newRound();
}

function endGame() {
  G.phase = 'end';
  const max = Math.max(...G.players.map((p) => p.score));
  G.winners = G.players.filter((p) => p.score === max).map((p) => p.id);
}

function removePlayer(p) {
  const idx = G.players.indexOf(p);
  if (idx < 0) return;
  for (const r of p.streams) { sendTo(r, { kicked: true }); try { r.end(); } catch { /* */ } }
  const wasSt = idx === G.st;
  const inRound = ['tell', 'pick', 'vote'].includes(G.phase);
  G.players.splice(idx, 1);
  if (G.phase === 'lobby' || G.phase === 'end') { if (G.st >= G.players.length) G.st = 0; return; }
  if (G.players.length < 3) { endGame(); return; }
  if (inRound && wasSt) {
    // ведущий ушёл — раунд отменяется, ведущим становится следующий по кругу
    G.st = idx % G.players.length;
    for (const pl of G.players) deal(pl);
    newRound();
    return;
  }
  if (idx < G.st) G.st--;
  else if (wasSt) G.st = (G.st - 1 + G.players.length) % G.players.length; // в «reveal»: следующий раунд перейдёт к нужному игроку
  if (G.st >= G.players.length) G.st = 0;
  if (G.phase === 'pick') { delete G.subs[p.id]; checkPick(); }
  else if (G.phase === 'vote') { delete G.votes[p.id]; checkVote(); }
}

function join(name) {
  name = String(name || '').trim().slice(0, 16);
  if (!name) throw new Error('Введите имя');
  const same = G.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (same) {
    if (same.streams.size > 0) throw new Error('Это имя уже занято');
    return same; // переподключение со смены телефона/очистки браузера
  }
  if (G.players.length >= MAX_PLAYERS) throw new Error('Мест нет — максимум ' + MAX_PLAYERS + ' игроков');
  const used = new Set(G.players.map((p) => p.color));
  const color = COLORS.find((c) => !used.has(c)) || COLORS[0];
  const p = { id: nextPlayerId++, token: token(), name, color, score: 0, hand: [], streams: new Set() };
  G.players.push(p);
  if (G.phase !== 'lobby' && G.phase !== 'end') deal(p); // поздний вход: сразу получает руку
  return p;
}

function act(body) {
  const type = body.type;
  const isTv = body.tv === true;
  const p = body.token ? byToken(body.token) : null;
  if (!isTv && !p) throw new Error('Вы не в игре — переподключитесь');
  const host = isTv || (p && G.players[0] === p);

  switch (type) {
    case 'start':
      if (!host && !(p && G.phase === 'lobby')) throw new Error('Нет прав');
      if (G.phase !== 'lobby' && G.phase !== 'end') throw new Error('Игра уже идёт');
      startGame(); break;
    case 'target':
      if (!isTv || G.phase !== 'lobby') throw new Error('Нельзя');
      G.target = Math.min(99, Math.max(10, Number(body.value) || 39)); break;
    case 'tell': {
      if (G.phase !== 'tell' || p !== stPlayer()) throw new Error('Сейчас не ваш ход');
      if (!p.hand.includes(body.card)) throw new Error('Такой карты нет');
      p.hand = p.hand.filter((c) => c !== body.card);
      G.subs[p.id] = [body.card];
      G.clue = String(body.clue || '').trim().slice(0, 90);
      G.phase = 'pick'; break;
    }
    case 'submit': {
      if (G.phase !== 'pick' || p === stPlayer()) throw new Error('Сейчас нельзя выкладывать карту');
      if (G.subs[p.id]) throw new Error('Вы уже выложили карту');
      const cards = Array.isArray(body.cards) ? [...new Set(body.cards)] : [];
      if (cards.length !== need() || !cards.every((c) => p.hand.includes(c))) throw new Error('Выберите ' + need() + ' карт(ы) из руки');
      p.hand = p.hand.filter((c) => !cards.includes(c));
      G.subs[p.id] = cards;
      checkPick(); break;
    }
    case 'vote': {
      if (G.phase !== 'vote' || p === stPlayer()) throw new Error('Сейчас нельзя голосовать');
      const i = Number(body.index);
      if (!G.table[i]) throw new Error('Нет такой карты');
      if (G.table[i].owner === p.id) throw new Error('За свою карту голосовать нельзя');
      G.votes[p.id] = i;
      checkVote(); break;
    }
    case 'next':
      if (G.phase !== 'reveal') throw new Error('Рано');
      if (!host && p !== stPlayer()) throw new Error('Следующий раунд запускает ведущий');
      nextRound(); break;
    case 'skip': // не ждать отключившихся
      if (!host) throw new Error('Нет прав');
      if (G.phase === 'tell') { G.st = (G.st + 1) % G.players.length; }
      else if (G.phase === 'pick') { if (Object.keys(G.subs).length < 2) throw new Error('Нужна хотя бы одна карта кроме карты ведущего'); toVote(); }
      else if (G.phase === 'vote') reveal();
      break;
    case 'kick': {
      if (!isTv) throw new Error('Нет прав');
      const k = byId(Number(body.id)); if (k) removePlayer(k); break;
    }
    case 'leave':
      if (G.phase !== 'lobby' && G.phase !== 'end') throw new Error('Выйти можно в лобби');
      removePlayer(p); break;
    case 'lobby':
      if (!host) throw new Error('Нет прав');
      G.round = 0; G.winners = []; newRound(); G.phase = 'lobby';
      for (const pl of G.players) { pl.score = 0; pl.hand = []; }
      break;
    default: throw new Error('Неизвестное действие');
  }
  broadcast();
}

// ——— сеть ———
function netInfo() {
  if (PUBLIC_URL) return { port: PORT, urls: [PUBLIC_URL + '/'], names: ['интернет'], hosted: true };
  const ips = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) ips.push({ name, ip: a.address });
    }
  }
  const VIRT = /vmware|virtualbox|vbox|docker|veth|wsl|hyper-v|vethernet|utun|tun|tap|wintun|wireguard|wg\d|openvpn|vpn|radmin|hamachi|outline|amnezia|nekoray|v2ray|xray|clash|hiddify|sing-?box|zerotier|tailscale|bluetooth|loopback|npcap/i;
  const WIFI = /wi-?fi|wlan|wireless|беспровод|en0|en1|ethernet|eth\d|enp|wlp|подключение по локальной сети/i;
  const score = (x) => (/^192\.168\./.test(x.ip) ? 0 : /^10\./.test(x.ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(x.ip) ? 2 : 5)
    + (VIRT.test(x.name) ? 20 : 0) + (WIFI.test(x.name) ? -1 : 0);
  const list = ips.filter((x) => !/^169\.254\.|^198\.1[89]\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(x.ip));
  list.sort((a, b) => score(a) - score(b));
  const out = list.length ? list : ips;
  return { port: PORT, urls: out.map((x) => `http://${x.ip}:${PORT}/`), names: out.map((x) => x.name) };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 400000) { reject(new Error('Слишком большой запрос')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { reject(new Error('Плохой запрос')); } });
  });
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

const svgCache = new Map();
function serveCard(res, id) {
  if (/^g\d+$/.test(id)) {
    let svg = svgCache.get(id);
    if (!svg) { svg = cardSvg(Number(id.slice(1))); svgCache.set(id, svg); if (svgCache.size > 400) svgCache.delete(svgCache.keys().next().value); }
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
    return res.end(svg);
  }
  if (/^c\d+$/.test(id)) {
    const file = customFiles[Number(id.slice(1))];
    if (file) {
      const fp = path.join(CARDS, file);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'public, max-age=3600' });
      return fs.createReadStream(fp).on('error', () => res.end()).pipe(res);
    }
  }
  res.writeHead(404); res.end();
}

// Статика: сжатие gzip для текстовых файлов, ETag (браузер не качает файл повторно, если он не менялся),
// кэш в памяти (файл читается и сжимается один раз, пока не изменится на диске).
const zlib = require('zlib');
const staticCache = new Map();
const ZIP_EXT = new Set(['.html', '.js', '.css', '.svg', '.json', '.txt']);
const LONG_CACHE = new Set(['qrcode.js']); // редко меняются — браузер хранит сутки
function loadStatic(fp, cb) {
  fs.stat(fp, (err, st) => {
    if (err || !st.isFile()) return cb(err || new Error('not file'));
    const c = staticCache.get(fp);
    if (c && c.mtime === st.mtimeMs && c.size === st.size) return cb(null, c);
    fs.readFile(fp, (err2, buf) => {
      if (err2) return cb(err2);
      const ext = path.extname(fp).toLowerCase();
      const e = { mtime: st.mtimeMs, size: st.size, buf, ext,
        etag: '"' + crypto.createHash('sha1').update(buf).digest('base64').slice(0, 16) + '"',
        gz: ZIP_EXT.has(ext) && buf.length > 1024 ? zlib.gzipSync(buf, { level: 9 }) : null };
      staticCache.set(fp, e);
      cb(null, e);
    });
  });
}
function serveStatic(req, res, rel) {
  const fp = path.normalize(path.join(PUB, rel));
  if (!fp.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  loadStatic(fp, (err, e) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Не найдено'); }
    const long = LONG_CACHE.has(path.basename(fp)) || e.ext === '.mp3';
    const head = { 'Content-Type': MIME[e.ext] || 'application/octet-stream', 'Cache-Control': long ? 'public, max-age=86400' : 'no-cache', ETag: e.etag };
    if (e.gz) head.Vary = 'Accept-Encoding';
    if (req.headers['if-none-match'] === e.etag) { res.writeHead(304, head); return res.end(); }
    const useGz = e.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    const body = useGz ? e.gz : e.buf;
    if (useGz) head['Content-Encoding'] = 'gzip';
    head['Content-Length'] = body.length;
    res.writeHead(200, head);
    res.end(req.method === 'HEAD' ? undefined : body);
  });
}

for (const m of [sub, quiz, draw, art, bunkerGame, dip, birzha, brehnya, agent, whois, croc, opros, sled]) m.init({ readBody, json, netInfo: () => netInfo(), codeTaken });

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname;
  try {
    if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
    if (p.startsWith('/sub/events') || p.startsWith('/sub/api/')) { if (await sub.handle(req, res, u)) return; }
    if (p.startsWith('/quiz/events') || p.startsWith('/quiz/api/')) { if (await quiz.handle(req, res, u)) return; }
    if (p.startsWith('/draw/events') || p.startsWith('/draw/api/') || p.startsWith('/draw/img/')) { if (await draw.handle(req, res, u)) return; }
    if (p.startsWith('/art/events') || p.startsWith('/art/api/') || p.startsWith('/art/card/')) { if (await art.handle(req, res, u)) return; }
    if (p.startsWith('/bunker/events') || p.startsWith('/bunker/api/')) { if (await bunkerGame.handle(req, res, u)) return; }
    if (p.startsWith('/dip/events') || p.startsWith('/dip/api/')) { if (await dip.handle(req, res, u)) return; }
    if (p.startsWith('/birzha/events') || p.startsWith('/birzha/api/')) { if (await birzha.handle(req, res, u)) return; }
    if (p.startsWith('/brehnya/events') || p.startsWith('/brehnya/api/')) { if (await brehnya.handle(req, res, u)) return; }
    if (p.startsWith('/agent/events') || p.startsWith('/agent/api/')) { if (await agent.handle(req, res, u)) return; }
    if (p.startsWith('/whois/events') || p.startsWith('/whois/api/')) { if (await whois.handle(req, res, u)) return; }
    if (p.startsWith('/croc/events') || p.startsWith('/croc/api/')) { if (await croc.handle(req, res, u)) return; }
    if (p.startsWith('/opros/events') || p.startsWith('/opros/api/')) { if (await opros.handle(req, res, u)) return; }
    if (p.startsWith('/sled/events') || p.startsWith('/sled/api/')) { if (await sled.handle(req, res, u)) return; }
    if (req.method === 'GET' && p === '/api/which') {
      const c = normCode(u.searchParams.get('code'));
      if (rooms.has(c)) return json(res, 200, { game: 'grezy', url: '/p?r=' + c });
      if (sub.hasRoom(c)) return json(res, 200, { game: 'sub', url: '/sub?r=' + c });
      if (quiz.hasRoom(c)) return json(res, 200, { game: 'quiz', url: '/quiz?r=' + c });
      if (draw.hasRoom(c)) return json(res, 200, { game: 'draw', url: '/draw?r=' + c });
      if (art.hasRoom(c)) return json(res, 200, { game: 'art', url: '/art?r=' + c });
      if (bunkerGame.hasRoom(c)) return json(res, 200, { game: 'bunker', url: '/bunker?r=' + c });
      if (dip.hasRoom(c)) return json(res, 200, { game: 'dip', url: '/dip?r=' + c });
      if (birzha.hasRoom(c)) return json(res, 200, { game: 'birzha', url: '/birzha?r=' + c });
      if (brehnya.hasRoom(c)) return json(res, 200, { game: 'brehnya', url: '/brehnya?r=' + c });
      if (agent.hasRoom(c)) return json(res, 200, { game: 'agent', url: '/agent?r=' + c });
      if (whois.hasRoom(c)) return json(res, 200, { game: 'whois', url: '/whois?r=' + c });
      if (croc.hasRoom(c)) return json(res, 200, { game: 'croc', url: '/croc?r=' + c });
      if (opros.hasRoom(c)) return json(res, 200, { game: 'opros', url: '/opros?r=' + c });
      if (sled.hasRoom(c)) return json(res, 200, { game: 'sled', url: '/sled?r=' + c });
      return json(res, 404, { error: 'Комната не найдена — проверьте код на экране игры' });
    }
    if (req.method === 'GET' && p === '/ping') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end('ok'); }
    if (req.method === 'GET' && p === '/events') {
      const code = u.searchParams.get('room');
      if (u.searchParams.get('tv')) {
        // экран ТВ: подключается к своей комнате или создаёт новую
        if (!useRoom(code)) { G = createRoom(code); }
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.write('retry: 2000\n\n');
        const room = G;
        room.tv.add(res);
        req.on('close', () => { room.tv.delete(res); room.lastActive = Date.now(); });
        const s = publicState(); s.info = netInfo(); sendTo(res, s);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 2000\n\n');
      const pl = useRoom(code) && byToken(u.searchParams.get('token') || '');
      if (!pl) { sendTo(res, { unknown: true, noRoom: !G }); return res.end(); }
      const room = G;
      pl.streams.add(res);
      req.on('close', () => { pl.streams.delete(res); G = room; room.lastActive = Date.now(); broadcast(); });
      broadcast();
      return;
    }
    if (req.method === 'GET' && p === '/api/room') {
      const r = rooms.get(normCode(u.searchParams.get('code')));
      return json(res, r ? 200 : 404, r ? { ok: true, players: r.players.length, phase: r.phase } : { error: 'Комната не найдена — проверьте код на экране игры' });
    }
    if (req.method === 'GET' && p === '/api/players') {
      if (!useRoom(u.searchParams.get('room'))) return json(res, 404, { error: 'Комната не найдена' });
      return json(res, 200, { phase: G.phase, players: G.players.map((x) => ({ id: x.id, name: x.name, color: x.color, online: x.streams.size > 0 })) });
    }
    if (req.method === 'POST' && p === '/api/rejoin') {
      const body = await readBody(req);
      if (!useRoom(body.room)) throw new Error('Комната не найдена — проверьте код на экране игры');
      const pl = G.players.find((x) => x.id === Number(body.id));
      if (!pl) throw new Error('Такого игрока уже нет в игре');
      pl.token = token();
      for (const r of pl.streams) { sendTo(r, { replaced: true }); try { r.end(); } catch { /* */ } }
      pl.streams.clear();
      json(res, 200, { token: pl.token, room: G.code });
      return broadcast();
    }
    if (req.method === 'POST' && p === '/api/join') {
      const body = await readBody(req);
      if (!useRoom(body.room)) throw new Error('Комната не найдена — проверьте код на экране игры');
      const pl = join(body.name);
      json(res, 200, { token: pl.token, room: G.code });
      return broadcast();
    }
    if (req.method === 'POST' && p === '/api/act') {
      const body = await readBody(req);
      if (!useRoom(body.room)) throw new Error('Игра не найдена — возможно, сервер перезапускался. Обновите страницу.');
      act(body);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && p.startsWith('/card/')) return serveCard(res, p.slice(6));
    if (req.method === 'GET') {
      if (p === '/') return serveStatic(req, res, 'index.html');
      if (p === '/p') return serveStatic(req, res, 'phone.html');
      if (p === '/tv') return serveStatic(req, res, 'tv.html');
      if (p === '/sub' || p === '/sub/') return serveStatic(req, res, 'sub.html');
      if (p === '/sub/tv') return serveStatic(req, res, 'sub-tv.html');
      if (p === '/quiz' || p === '/quiz/') return serveStatic(req, res, 'quiz.html');
      if (p === '/quiz/tv') return serveStatic(req, res, 'quiz-tv.html');
      if (p === '/draw' || p === '/draw/') return serveStatic(req, res, 'draw.html');
      if (p === '/draw/tv') return serveStatic(req, res, 'draw-tv.html');
      if (p === '/art' || p === '/art/') return serveStatic(req, res, 'art.html');
      if (p === '/art/tv') return serveStatic(req, res, 'art-tv.html');
      if (p === '/bunker' || p === '/bunker/') return serveStatic(req, res, 'bunker.html');
      if (p === '/bunker/tv') return serveStatic(req, res, 'bunker-tv.html');
      if (p === '/dip' || p === '/dip/') return serveStatic(req, res, 'dip.html');
      if (p === '/dip/tv') return serveStatic(req, res, 'dip-tv.html');
      if (p === '/birzha' || p === '/birzha/') return serveStatic(req, res, 'birzha.html');
      if (p === '/birzha/tv') return serveStatic(req, res, 'birzha-tv.html');
      if (p === '/brehnya' || p === '/brehnya/') return serveStatic(req, res, 'brehnya.html');
      if (p === '/brehnya/tv') return serveStatic(req, res, 'brehnya-tv.html');
      if (p === '/agent' || p === '/agent/') return serveStatic(req, res, 'agent.html');
      if (p === '/agent/tv') return serveStatic(req, res, 'agent-tv.html');
      if (p === '/whois' || p === '/whois/') return serveStatic(req, res, 'whois.html');
      if (p === '/whois/tv') return serveStatic(req, res, 'whois-tv.html');
      if (p === '/croc' || p === '/croc/') return serveStatic(req, res, 'croc.html');
      if (p === '/croc/tv') return serveStatic(req, res, 'croc-tv.html');
      if (p === '/opros' || p === '/opros/') return serveStatic(req, res, 'opros.html');
      if (p === '/opros/tv') return serveStatic(req, res, 'opros-tv.html');
      if (p === '/sled' || p === '/sled/') return serveStatic(req, res, 'sled.html');
      if (p === '/sled/tv') return serveStatic(req, res, 'sled-tv.html');
      return serveStatic(req, res, p.slice(1));
    }
    res.writeHead(405); res.end();
  } catch (e) {
    json(res, 400, { error: e.message || 'Ошибка' });
  }
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`\nПорт ${PORT} занят. Возможно, игра уже запущена. Закройте другое окно или запустите так: PORT=8081 node server.js\n`);
  else console.error(e);
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  if (HOSTED) {
    console.log(`Игры запущены на порту ${PORT}. Грёзы: ${PUBLIC_URL || ''}/tv  Глубина: ${PUBLIC_URL || ''}/sub/tv  Знаток: ${PUBLIC_URL || ''}/quiz/tv  Телефон: ${PUBLIC_URL || ''}/draw/tv  Вернисаж: ${PUBLIC_URL || ''}/art/tv  Бункер: ${PUBLIC_URL || ''}/bunker/tv  Альянсы: ${PUBLIC_URL || ''}/dip/tv  Биржа: ${PUBLIC_URL || ''}/birzha/tv  Брехня: ${PUBLIC_URL || ''}/brehnya/tv  Тайный агент: ${PUBLIC_URL || ''}/agent/tv  Кто из нас: ${PUBLIC_URL || ''}/whois/tv  Крокодил: ${PUBLIC_URL || ''}/croc/tv  Опрос показал: ${PUBLIC_URL || ''}/opros/tv  Следствие: ${PUBLIC_URL || ''}/sled/tv`);
    return;
  }
  const info = netInfo();
  const tv = `http://localhost:${PORT}/`;
  console.log('\n  ✦ Грёзы — игра на ассоциации ✦\n');
  console.log('  Выбор игры (ноутбук / ТВ):  ' + tv);
  console.log('  Адреса для телефонов:' + (info.urls.length ? '' : ' (нет сети — подключитесь к Wi-Fi)'));
  info.urls.forEach((u, i) => console.log(`    ${i ? '   ' : '→  '}${u}   (${info.names[i]})`));
  console.log('\n  Если телефоны не подключаются: выключите VPN на ноутбуке и телефонах,');
  console.log('  проверьте, что все в одной Wi-Fi сети, и запустите fix-firewall-windows.bat (для Windows).');
  console.log('\n  Не закрывайте это окно, пока идёт игра.\n');
  if (!process.env.NO_OPEN) {
    const cmd = process.platform === 'win32' ? `start "" "${tv}"` : process.platform === 'darwin' ? `open "${tv}"` : `xdg-open "${tv}"`;
    exec(cmd, () => {});
  }
});
