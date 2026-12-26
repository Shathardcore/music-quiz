import { Campaign } from './campaign.js';
import { cleanTitle, norm, trackKey } from './music.js';

export const MODES = ['liked', 'similar', 'backwards', 'notes', 'artists', 'cover', 'popular', 'voice', 'whose', 'conquest'];
export const TYPED_MODES = ['liked', 'similar', 'artists', 'notes', 'backwards']; // где можно вписать название вместо выбора из четырёх
const ROUNDS = [5, 10, 15, 20];
const SECONDS = [10, 20, 30];
const MAX_PLAYERS = 8; // Spotify пускает владельца и 5 друзей, остальные места для гостей
const MAX_ARTISTS = 5;
const CATS = 13; // столько же, сколько в js/cats.js
const MAX_LIKES = 5000;
const MIN_TRACKS = 4;
const MIN_OWNERS = 3; // вдвоём «Чей лайк» решается без музыки
const MAX_POINTS = 100; // за мгновенный ответ, к концу раунда падает до нуля
const MULTIPLIERS = [1, 1.3, 1.6, 2]; // за первый верный ответ подряд, второй, третий, четвёртый и дальше
const COLORS = 8;
const TRIES = 3; // попыток за раунд в режиме «По памяти»
const TWISTS = ['reverse', 'fast', 'slow']; // что происходит со звуком в режиме backwards
const FANS_GAP = 1.15; // во сколько раз должно отличаться число фанатов в «Выше или ниже»
const RANK_GAP = 60_000; // насколько самый популярный трек (0–1 000 000 в Deezer) должен опережать остальные, чтобы ответ был честным
const NEAR = 12; // из скольких соседних по известности песен артиста берутся неверные варианты
const HEARTS = [3, 5, 7];
const EXCUSED = 3; // столько раундов дуэли обрыв связи не стоит сердечка
const DUEL_ROUNDS = 30; // дальше дуэль решают оставшиеся сердечки и очки

const TEAMS = { 2: 4, 3: 5, 4: 7 }; // число команд «Захвата» и сколько для них нужно игроков

const FIELD_REVEAL = 4500; // ответ в «Захвате» виден меньше: треков много

const randomInt = (n) => Math.floor(Math.random() * n);

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const multiplier = (streak) => MULTIPLIERS[Math.min(streak, MULTIPLIERS.length) - 1] ?? 1;

/** Одна и та же песня, даже если у игроков она записана с разным порядком исполнителей. */
const sameSong = (a, b) => norm(a.title) === norm(b.title) && commonArtists(a, b).length > 0;

/** Исполнители трека a, которые есть и у b. В фите может совпасть только один из нескольких. */
function commonArtists(a, b) {
  const names = (t) => [...new Set([t.artist, ...(t.artists ?? t.artist).split(', ')])].filter((name) => norm(name));
  const other = new Set(names(b).map(norm));
  return names(a).filter((name) => other.has(norm(name)));
}

const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function sanitizeLikes(raw) {
  const seen = new Map();
  for (const item of Array.isArray(raw) ? raw.slice(0, MAX_LIKES) : []) {
    const t = { title: text(item?.title, 200), artist: text(item?.artist, 200) };
    if (t.title && t.artist) {
      const isrc = /^[A-Z0-9]{12}$/.test(item.isrc) ? item.isrc : null;
      const id = /^[A-Za-z0-9]{22}$/.test(item.id) ? item.id : null;
      const key = trackKey(t);
      // saved: трек из альбома, плейлиста или истории. Если он есть и в лайках, это лайк.
      const saved = item.saved === true && (!seen.has(key) || seen.get(key).saved === true);
      const fan = item.fan === true && (!seen.has(key) || seen.get(key).fan === true); // популярный трек любимого артиста гостя
      seen.set(key, { title: cleanTitle(t.title), artist: t.artist, artists: text(item.artists, 300) || null, isrc, id, ...(saved && { saved }), ...(fan && { fan }), ...(Number.isSafeInteger(item.deezer) && item.deezer > 0 && { deezer: item.deezer }) });
    }
  }
  return seen;
}

/** Аватарка: номер котёнка или фото профиля с серверов Spotify. Чужие адреса не пропускаем. */
export function sanitizeAvatar(raw) {
  if (Number.isInteger(raw) && raw >= 0 && raw < CATS) return raw;
  const photo = /^https:\/\/([\w-]+\.)*(scdn\.co|spotifycdn\.com|fbsbx\.com)\//;
  return typeof raw === 'string' && raw.length < 1000 && photo.test(raw) ? raw : null;
}

/** Исполнители режима «Артисты»: их ищет ведущий, номера и картинки из Deezer. */
export function sanitizeArtists(raw) {
  const seen = new Map();
  for (const item of raw.slice(0, 20)) {
    const name = text(item?.name, 200);
    const picture = typeof item?.picture === 'string' && item.picture.length < 500 && /^https:\/\/([\w-]+\.)*(dzcdn\.net|deezer\.com)\//.test(item.picture) ? item.picture : null;
    if (Number.isSafeInteger(item?.id) && item.id > 0 && name) seen.set(item.id, { id: item.id, name, picture });
  }
  return [...seen.values()].slice(0, MAX_ARTISTS);
}

/** Очередь берёт треки с конца: сначала те, что есть только у одного игрока. */
const ownFirst = (list) => list.sort((a, b) => b.owners.length - a.owners.length);

const catalogOf = (pool) => [...pool.values()].map(({ title, artist, artists }) => ({ title, artist, artists }));

const newStats = () => ({ right: 0, streak: 0, best: 0, ms: 0, marks: [], move: 0, misses: 0, record: { score: 0, rounds: 0 } });

export class Room {
  constructor(code, music, { loadMs = 6000, revealMs = 8000, backMs = 20_000, graceMs = 6000, fieldTimes = {}, solo = false, save = () => {} } = {}) {
    Object.assign(this, { code, music, loadMs, revealMs, backMs, graceMs, fieldTimes, solo, save });
    this.players = new Map();
    this.hostId = null;
    this.settings = { mode: 'liked', typed: false, duel: false, hearts: 3, rounds: 10, seconds: 20, artists: [], twist: 'reverse', among: 2, higher: false, teams: 0 };
    this.phase = 'lobby';
    this.used = new Set();
    this.turns = new Map(); // сколько треков уже взято от каждого игрока или артиста
    this.last = null; // «Выше или ниже»: артист, с которым сравнивают следующего
    this.heard = new Set(); // и артисты, которые там уже были
    this.round = null;
    this.n = 0;
    this.notice = null; // {key, n}: каждый игрок видит текст на своём языке
    this.gameId = 0;
    this.history = [];
    this.catalog = null; // режим «По памяти»: треки, из которых игроки выбирают ответ
    this.duel = false; // идёт дуэль на вылет, а в игре одному бесконечная игра
    this.spared = false; // все ошиблись на последнем сердечке, поэтому никто не выбыл
    this.campaign = null; // партия «Захвата»
    this.waiting = null; // после возвращения ведущего: id игроков, которых ещё ждём
    this.touched = Date.now();
  }

  // ---------- снимок ----------

  /** Всё, что нужно для продолжения после перезагрузки. Лайки игроки пришлют снова, пул сохраняется отдельно. */
  snapshot() {
    const { settings, phase, total, duel, spared, notice, hostId, history, used, contenders, names, waiting, campaign } = this;
    const players = [...this.players.values()].map(({ send, likes, ...p }) => ({ ...p, here: Boolean(send) || Boolean(waiting?.has(p.id)) }));
    const { prev = null, next } = this.round?.versus ?? {};
    return { settings, phase, total, duel, spared, notice, hostId, history, used, contenders, names, players, campaign: campaign?.data ?? null, heard: this.heard, last: phase === 'reveal' ? next ?? null : prev };
  }

  /** Прерванный раунд играется заново с другим треком, когда вернутся те, кто был в игре. Первым входит ведущий. */
  restore({ players, campaign, ...saved }, pool, host) {
    Object.assign(this, saved);
    this.campaign = campaign ? Campaign.restore(this, campaign, this.fieldTimes) : null;
    if (this.phase === 'lobby') players = [];
    this.players = new Map(players.map(({ here, ...p }) => [p.id, { ...p, likes: new Map(), send: null }]));
    this.n = this.history.length;
    this.pool = pool;
    if (pool && this.isTyped()) this.catalog = catalogOf(pool);
    const playing = !['lobby', 'final'].includes(this.phase);
    if (playing) {
      this.phase = 'loading';
      this.waiting = new Set(players.filter((p) => p.here && p.id !== host.id).map((p) => p.id));
    }
    this.join(host);
    if (!playing) return;
    if (!pool) {
      this.toLobby();
      return;
    }
    this.next = this.prepare();
    this.after(this.backMs, () => this.resume());
    if (!this.waiting.size) this.resume();
  }

  resume() {
    if (!this.waiting) return;
    this.waiting = null;
    clearTimeout(this.timer);
    this.nextRound(this.gameId);
  }

  // ---------- игроки ----------

  join({ id, name, send }) {
    let p = this.players.get(id);
    if (p) {
      p.name = name || p.name;
      if (p.send && p.send !== send) p.send({ type: 'replaced' });
    } else {
      if (this.online().length >= MAX_PLAYERS) return null;
      p = { id, publicId: Math.random().toString(36).slice(2, 10), name: name || '?', likes: new Map(), guest: false, artists: new Set(), saved: false, avatar: null, team: null, score: 0, stats: newStats(), hearts: 0, outAt: 0, lost: false, excused: 0 };
      const taken = new Set([...this.players.values()].map((q) => q.color));
      p.color = [...Array(COLORS).keys()].find((c) => !taken.has(c)) ?? 0;
      this.players.set(id, p);
      this.toSmallest(p);
    }
    p.send = send;
    p.goneAt = 0;
    this.sendCatalog(p);
    this.pickHost();
    this.broadcast();
    if (this.waiting?.delete(id) && !this.waiting.size) this.resume();
    return p;
  }

  sendCatalog(p) {
    if (this.catalog) p.send({ type: 'catalog', tracks: this.catalog, from: 0 });
  }

  /** Новые треки в конец списка подсказок. Номера прежних не меняются. */
  extendCatalog(tracks) {
    const known = new Set(this.catalog.map(trackKey));
    const from = this.catalog.length;
    const added = catalogOf(new Map(tracks.map((t) => [trackKey(t), t]))).filter((t) => !known.has(trackKey(t)));
    this.catalog.push(...added);
    for (const p of this.online()) p.send({ type: 'catalog', tracks: added, from });
  }

  leave(id, send) {
    const p = this.players.get(id);
    if (!p || p.send !== send) return;
    p.send = null;
    p.goneAt = Date.now();
    if (this.phase === 'play') setTimeout(() => this.checkAnswers(), this.graceMs + 20);
    if (this.phase === 'lobby') this.players.delete(id);
    this.pickHost();
    this.checkReady();
    this.checkAnswers();
    this.campaign?.check();
    this.broadcast();
  }

  online() {
    return [...this.players.values()].filter((p) => p.send);
  }

  /** В дуэли отвечают только те, у кого остались сердечки. */
  active(p) {
    if (this.campaign) return this.campaign.answers(p.id);
    return !this.duel || p.hearts > 0;
  }

  pickHost() {
    if (!this.players.get(this.hostId)?.send) this.hostId = this.online()[0]?.id ?? this.hostId;
  }

  /** Ведущий вышел сам: остальным незачем пытаться вернуться. */
  dismiss() {
    for (const p of this.online()) if (p.id !== this.hostId) p.send({ type: 'closed' });
  }

  close() {
    this.closed = true;
    this.gameId++;
    clearTimeout(this.timer);
  }

  // ---------- команды ----------

  handle(id, msg) {
    const p = this.players.get(id);
    if (!p) return;
    this.touched = Date.now();
    const host = id === this.hostId;
    switch (msg.type) {
      case 'likes': // у гостя вместо лайков песни из его списка и популярные треки любимых артистов
        p.likes = sanitizeLikes(msg.tracks);
        p.saved = [...p.likes.values()].some((x) => x.saved);
        p.guest = msg.guest === true;
        p.artists = new Set((p.guest && Array.isArray(msg.artists) ? msg.artists : []).slice(0, MAX_ARTISTS).map((a) => norm(text(a, 200))).filter(Boolean));
        p.avatar = sanitizeAvatar(msg.avatar);
        this.notice = null;
        break;
      case 'settings':
        if (!host || this.phase !== 'lobby') return;
        if (MODES.includes(msg.mode) && !(this.solo && ['whose', 'conquest'].includes(msg.mode))) this.setMode(msg.mode);
        if (typeof msg.typed === 'boolean') this.settings.typed = msg.typed;
        if (typeof msg.duel === 'boolean') this.settings.duel = msg.duel;
        if ([2, 3, 4].includes(msg.among)) this.settings.among = msg.among;
        if ([0, 2, 3, 4].includes(msg.teams) && msg.teams !== this.settings.teams) this.deal(msg.teams);
        if (typeof msg.higher === 'boolean') this.settings.higher = msg.higher;
        if (TWISTS.includes(msg.twist)) this.settings.twist = msg.twist;
        if (Array.isArray(msg.artists)) this.settings.artists = sanitizeArtists(msg.artists);
        if (HEARTS.includes(msg.hearts)) this.settings.hearts = msg.hearts;
        if (ROUNDS.includes(msg.rounds)) this.settings.rounds = msg.rounds;
        if (SECONDS.includes(msg.seconds)) this.settings.seconds = msg.seconds;
        break;
      case 'team': { // ведущий переводит любого, остальные только себя
        const q = [...this.players.values()].find((x) => x.publicId === msg.id);
        if (!q || !(host || q === p) || this.phase !== 'lobby' || !this.settings.teams) return;
        q.team = (q.team + 1) % this.settings.teams;
        this.notice = null;
        break;
      }
      case 'start':
        if (host && ['lobby', 'final'].includes(this.phase)) this.start();
        return;
      case 'lobby':
        if (host) this.toLobby();
        return;
      case 'ready':
        if (this.phase === 'loading' && msg.n === this.n) {
          this.round?.ready.add(id);
          this.checkReady();
        }
        return;
      case 'next': // одному незачем ждать, пока все посмотрят ответ
        if (this.solo && this.phase === 'reveal' && msg.n === this.n) {
          clearTimeout(this.timer);
          this.nextRound(this.gameId);
        }
        return;
      case 'answer':
        this.answer(p, msg);
        return;
      case 'tap':
        this.campaign?.tap(p, msg.key);
        return;
      default:
        return;
    }
    this.broadcast();
  }

  /** Раздаёт игроков по командам поровну. */
  deal(teams) {
    this.settings.teams = teams;
    this.notice = null;
    [...this.players.values()].forEach((p, i) => (p.team = teams ? i % teams : null));
  }

  toSmallest(p) {
    const { teams } = this.settings;
    const size = (n) => this.online().filter((q) => q !== p && q.team === n).length;
    p.team = teams ? [...Array(teams).keys()].sort((a, b) => size(a) - size(b) || a - b)[0] : null;
  }

  inTeams() {
    return this.settings.mode === 'conquest' && this.settings.teams > 0;
  }

  /** Почему команды ещё не готовы, или null. */
  teamsProblem() {
    const { teams } = this.settings;
    const sizes = [...Array(teams).keys()].map((n) => this.online().filter((p) => p.team === n).length);
    if (this.online().length < TEAMS[teams]) return { key: 'needPlayers', n: TEAMS[teams] };
    return Math.max(...sizes) - Math.min(...sizes) > 1 ? { key: 'unevenTeams' } : null;
  }

  /** В «Захвате» треков в несколько раз больше, поэтому по умолчанию они короче. Потом секунды возвращаются. */
  setMode(mode) {
    const { settings } = this;
    if (mode === 'conquest' && settings.mode !== mode) {
      this.usualSeconds = settings.seconds;
      settings.seconds = 10;
    } else if (mode !== 'conquest' && settings.mode === 'conquest') settings.seconds = this.usualSeconds ?? 20;
    settings.mode = mode;
  }

  toLobby(notice = null) {
    this.gameId++;
    clearTimeout(this.timer);
    this.phase = 'lobby';
    this.waiting = null;
    this.duel = false;
    this.campaign = null;
    this.round = null;
    this.notice = notice;
    for (const p of [...this.players.values()]) if (!p.send) this.players.delete(p.id);
    this.pickHost();
    this.broadcast();
  }

  start() {
    if (this.settings.mode === 'artists') this.gatherArtists();
    else this.begin(this.gatherLikes());
  }

  /** Треки выбранных исполнителей. Хозяин трека здесь исполнитель, поэтому они звучат по очереди. */
  async gatherArtists() {
    const { artists } = this.settings;
    if (!artists.length) {
      this.toLobby({ key: 'needArtists' });
      return;
    }
    const gameId = ++this.gameId;
    clearTimeout(this.timer);
    Object.assign(this, { phase: 'loading', round: null, n: 0, history: [], notice: null, duel: false, campaign: null });
    this.save('pool', null); // пул прошлой игры к этой не относится
    this.broadcast();
    const lists = await Promise.all(artists.map((a) => this.music.artistTracks(a).catch(() => null)));
    if (gameId !== this.gameId) return;
    if (lists.includes(null)) {
      this.toLobby({ key: 'noClips' });
      return;
    }
    const pool = new Map();
    const byTitle = new Map();
    lists.forEach((list, i) => {
      for (const track of list) {
        const title = norm(track.title);
        const same = byTitle.get(title) ?? [];
        if (same.some((t) => sameSong(t, track))) continue; // совместная песня двух выбранных
        byTitle.set(title, [...same, track]);
        const key = trackKey(track);
        pool.set(key, { ...track, key, owners: [`artist:${artists[i].id}`], savers: new Set(), fans: new Set() });
      }
    });
    this.begin(pool);
  }

  gatherLikes() {
    const pool = new Map();
    for (const p of this.online()) {
      for (const [key, { saved, fan, ...track }] of p.likes) {
        if (!pool.has(key)) pool.set(key, { ...track, key, owners: [], savers: new Set(), fans: new Set() });
        pool.get(key).owners.push(p.id);
        if (saved) pool.get(key).savers.add(p.id);
        if (fan) pool.get(key).fans.add(p.id);
      }
    }
    // Чужой лайк на любимого артиста гостя тоже его музыка, иначе в «Чей лайк» верный ответ засчитался бы как ошибка.
    for (const p of this.online()) {
      for (const t of p.artists.size ? pool.values() : []) {
        if (!p.artists.has(norm(t.artist)) || t.owners.includes(p.id)) continue;
        t.owners.push(p.id);
        t.fans.add(p.id);
      }
    }
    return pool;
  }

  begin(pool) {
    this.pool = pool;
    if (this.pool.size < MIN_TRACKS) {
      this.toLobby({ key: 'needTracks', n: MIN_TRACKS });
      return;
    }
    this.contenders = this.online().filter((p) => p.likes.size).map((p) => p.id);
    if (this.settings.mode === 'whose' && this.contenders.length < MIN_OWNERS) {
      this.toLobby({ key: 'needOwners', n: MIN_OWNERS });
      return;
    }
    const field = this.settings.mode === 'conquest';
    const series = this.solo && this.isHigher(); // одна ошибка заканчивает серию, раунды не нужны
    const duel = series || (this.settings.duel && !['whose', 'conquest'].includes(this.settings.mode));
    if ((duel || field) && !this.solo && this.online().length < 2) {
      this.toLobby({ key: 'needRival' });
      return;
    }
    const problem = this.inTeams() && this.teamsProblem();
    if (problem) {
      this.toLobby(problem);
      return;
    }
    this.duel = duel;
    const teams = this.inTeams() ? Object.fromEntries(this.online().map((p) => [p.id, p.team])) : null;
    this.campaign = field ? new Campaign(this, { seats: this.online().map((p) => p.id), music: this.contenders, shuffle, teams }, this.fieldTimes) : null;
    this.total = field ? Infinity : duel ? (this.solo ? Infinity : DUEL_ROUNDS) : this.settings.rounds;
    this.gameId++;
    this.n = 0;
    this.history = [];
    this.notice = null;
    this.names = new Map([...this.players.values()].map((p) => [p.id, p.name]));
    for (const p of this.players.values()) Object.assign(p, { score: 0, stats: newStats(), hearts: series ? 1 : duel ? this.settings.hearts : 0, outAt: 0, lost: false, excused: 0 });
    this.campaign?.settle();
    this.catalog = this.isTyped() ? catalogOf(this.pool) : null;
    this.save('pool', this.pool);
    this.online().forEach((p) => this.sendCatalog(p));
    this.last = null;
    this.heard.clear();
    this.queues = null;
    this.turns.clear();
    this.next = this.prepare();
    this.nextRound(this.gameId);
  }

  // ---------- выбор треков ----------

  /** Чей трек следующий. Тысяча чужих лайков не вытесняет твои двадцать, но порядок не угадать. */
  pickQueue() {
    const queues = this.queues.filter((q) => q.list.length);
    const least = Math.min(...queues.map((q) => this.turns.get(q.owner) ?? 0));
    const weight = (q) => 0.5 ** ((this.turns.get(q.owner) ?? 0) - least); // каждый лишний трек вдвое снижает шанс
    let at = Math.random() * queues.reduce((sum, q) => sum + weight(q), 0);
    return queues.find((q) => (at -= weight(q)) < 0) ?? queues.at(-1);
  }

  draw(owner = null) {
    if (!this.queues) {
      const byOwner = new Map();
      for (const t of this.pool.values()) {
        if (this.settings.mode !== 'similar' && this.used.has(t.key)) continue;
        if (this.settings.mode === 'whose' && t.owners.length >= this.contenders.length) continue; // лайкнули все
        for (const o of t.owners) byOwner.set(o, [...(byOwner.get(o) ?? []), t]);
      }
      this.queues = [...byOwner.entries()].map(([owner, list]) => ({ owner, list: this.campaign ? ownFirst(shuffle(list)) : shuffle(list) }));
      this.drawn = new Set();
    }
    for (;;) {
      const q = this.queues.find((x) => x.owner === owner && x.list.length) ?? this.pickQueue();
      if (!q) return null;
      const track = q.list.pop();
      if (this.drawn.has(track.key) || (this.settings.mode !== 'similar' && this.used.has(track.key))) continue; // мог прозвучать соперником
      this.drawn.add(track.key);
      this.turns.set(q.owner, (this.turns.get(q.owner) ?? 0) + 1);
      return { track, owner: q.owner };
    }
  }

  /** Весь пул в случайном порядке, где у каждого игрока поровну мест: иначе варианты были бы почти все от того, у кого лайков больше. */
  mixed() {
    const lists = new Map();
    for (const t of this.pool.values()) for (const o of t.owners) (lists.get(o) ?? lists.set(o, []).get(o)).push(t);
    const queues = [...lists.values()].map(shuffle);
    const order = new Set();
    while (queues.length) {
      const at = randomInt(queues.length);
      const track = queues[at].pop();
      if (track) order.add(track);
      else queues.splice(at, 1);
    }
    return this.freshFirst([...order]);
  }

  /** Уже звучавшее в конец: про такой вариант известно, что он неверный. */
  freshFirst(list) {
    const old = (t) => this.used.has(t.key ?? trackKey(t));
    return [...list.filter((t) => !old(t)), ...list.filter(old)];
  }

  /** owner: в «Захвате» за ход звучит по треку каждого. */
  async prepare(owner = this.campaign?.nextOwner) {
    let recycled = false;
    for (let attempt = 0; attempt < 15; attempt++) {
      const pick = this.draw(attempt < 10 ? owner : null);
      if (!pick) {
        if (recycled) return null;
        recycled = true;
        this.queues = null;
        this.heard.clear();
        this.used = new Set([...this.used].slice(-Math.floor(this.used.size / 2))); // всё уже звучало, возвращаем то, что было давно
        continue;
      }
      const round = await this.pickRound(pick).catch(() => null);
      if (round) {
        this.used.add(round.answer.key);
        return round;
      }
    }
    return null;
  }

  /**
   * Дополнительный трек «Захвата» не должен помогать никому из бьющихся: сначала похожий, которого нет ни у кого в лайках,
   * потом трек того, кто не бьётся, и только если таких нет, треки самих бьющихся. От чьей музыки он пойдёт, решает случай.
   */
  async prepareExtra(ids) {
    const any = (list) => list[randomInt(list.length)];
    const fighting = this.contenders.filter((id) => ids.includes(id));
    const near = any(fighting.length ? fighting : this.contenders);
    const seeds = shuffle([...this.pool.values()].filter((track) => track.owners.includes(near)));
    for (const track of seeds.slice(0, 5)) {
      const round = await this.similarRound({ track, owner: near }).catch(() => null);
      if (!round) continue;
      this.used.add(round.answer.key);
      return round;
    }
    const others = this.contenders.filter((id) => !ids.includes(id));
    return this.prepare(any(others.length ? others : this.contenders));
  }

  /** Откуда трек: names лайкнули его, savers слушают без лайка, fans назвали артиста любимым. */
  credit(track, owners = track.owners) {
    const list = (wanted) => owners.filter(wanted).map((o) => this.names.get(o)).filter(Boolean);
    const fan = (o) => track.fans?.has(o); // в игре, сохранённой до обновления, этого нет
    const saver = (o) => track.savers.has(o);
    return { names: list((o) => !fan(o) && !saver(o)), savers: list(saver), fans: list(fan) };
  }

  pickRound(pick) {
    if (this.settings.mode === 'similar') return this.similarRound(pick);
    if (this.settings.mode === 'whose') return this.whoseRound(pick);
    if (this.settings.mode === 'voice') return this.voiceRound(pick);
    if (this.settings.mode === 'cover') return this.coverRound(pick);
    if (this.isHigher()) return this.higherRound(pick);
    if (this.settings.mode === 'popular') return this.popularRound(pick);
    return this.likedRound(pick);
  }

  async whoseRound({ track }) {
    const media = await this.music.preview(track);
    if (!media) return null;
    const options = this.contenders.map((id) => ({ title: this.names.get(id), player: this.players.get(id)?.publicId }));
    const correct = track.owners.map((id) => this.contenders.indexOf(id)).filter((i) => i >= 0);
    return this.makeRound(track, options, correct, media, { kind: 'whose', ...this.credit(track) }, track);
  }

  /**
   * Четыре фото, на одном тот, кто поёт. Неверные похожи на него, чтобы жанр ничего не выдал, но хотя бы два из них тоже
   * из музыки игроков: иначе верным почти всегда был бы единственный знакомый.
   */
  async voiceRound({ track }) {
    const found = await this.music.voice(track);
    if (!found) return null;
    const known = new Set([...this.pool.values()].map((t) => norm(t.artist)));
    const ours = shuffle(found.rivals.filter((r) => known.has(norm(r.title)))).slice(0, 3);
    const tried = new Set([track.artist, ...ours.map((r) => r.title)].map(norm));
    for (const t of ours.length < 2 ? this.mixed() : []) {
      if (ours.length === 2 || tried.size > 8) break;
      if (tried.has(norm(t.artist)) || !found.fits(t.artist)) continue;
      tried.add(norm(t.artist));
      const person = await this.music.singer(t).catch(() => null);
      if (person) ours.push(person);
    }
    const rivals = [...ours, ...shuffle(found.rivals.slice(0, 10).filter((r) => !ours.includes(r)))].slice(0, 3);
    if (rivals.length < 3) return null;
    const options = shuffle([found.singer, ...rivals]);
    return this.makeRound(track, options, [options.indexOf(found.singer)], found.media, { kind: 'liked', ...this.credit(track) });
  }

  /** Обложка бывает одна у многих песен артиста, поэтому все варианты от разных артистов. */
  async coverRound({ track }) {
    const media = await this.music.preview(track);
    if (!media?.cover) return null;
    const others = (candidates) => {
      const picked = [];
      for (const c of candidates) {
        if (picked.length < 3 && [track, ...picked].every((o) => !commonArtists(o, c).length)) picked.push(c);
      }
      return picked;
    };
    let options = others(this.mixed());
    if (options.length < 3) options = others([...options, ...shuffle(await this.music.similar(track))]);
    if (options.length < 3) return null;
    return this.trackRound(track, options, media, { kind: 'liked', ...this.credit(track) });
  }

  /** Два трека из общего пула, верный тот, который в Deezer слушают чаще. */
  async popularRound({ track }) {
    const first = await this.music.popularity(track);
    if (!first) return null;
    const { among } = this.settings;
    const found = [{ track, media: first }];
    const rivals = shuffle([...this.pool.values()].filter((t) => t.key !== track.key));
    // Сначала те, кого ещё не было, и другие артисты.
    const order = (t) => (this.used.has(t.key) ? 2 : 0) + (commonArtists(t, track).length ? 1 : 0);
    for (const rival of rivals.sort((a, b) => order(a) - order(b)).slice(0, 4 + 4 * among)) {
      if (found.length === among) break;
      const media = await this.music.popularity(rival).catch(() => null);
      const top = Math.max(...found.map((x) => x.media.rank));
      if (media && Math.abs(top - media.rank) >= RANK_GAP) found.push({ track: rival, media });
    }
    if (found.length < 2) return null; // подошло меньше, чем просили: играем с теми, что есть
    const list = shuffle(found);
    const best = list.reduce((top, x, i) => (x.media.rank > list[top].media.rank ? i : top), 0);
    const options = list.map((x) => ({ title: x.track.title, artist: x.track.artist, artists: x.track.artists ?? null, rank: x.media.rank }));
    for (const x of list) this.used.add(x.track.key);
    const winner = list[best].track;
    const round = this.makeRound(winner, options, [best], list[best].media, { kind: 'liked', ...this.credit(winner) });
    const clips = list.map((x) => x.media.audio);
    return { ...round, audio: clips[0], clips }; // своим адресом звук ответа выдал бы его
  }

  /** «По памяти»: вместо вариантов строка ввода. */
  isTyped() {
    return this.settings.typed && TYPED_MODES.includes(this.settings.mode);
  }

  isHigher() {
    return this.settings.mode === 'popular' && this.settings.higher;
  }

  /**
   * «Выше или ниже»: популярнее ли новый артист прошлого. Угаданный артист сам становится прошлым.
   * Ответ выбирает монета, и под него ищется артист: у случайных артистов «выше» и «ниже» чаще чередуются, и угадывать можно без музыки.
   */
  async higherRound({ track }) {
    const prev = this.last;
    const up = Math.random() < 0.5;
    // Половина артистов со стороны, иначе у гостя с пятью любимыми они сразу пошли бы по кругу.
    const near = [...new Map(shuffle(await this.music.similar(track).catch(() => [])).map((t) => [norm(t.artist), t])).values()].slice(0, 6);
    const fits = []; // подошли монете
    const rest = [];
    for (const t of Math.random() < 0.5 ? [...near, track] : [track, ...near]) {
      const name = norm(t.artist);
      if (this.heard.has(name) || name === norm(prev?.artist ?? '') || [...fits, ...rest].some((x) => norm(x.t.artist) === name)) continue;
      const next = await this.music.fans(t).catch(() => null);
      if (!next) continue;
      if (prev && Math.max(prev.fans, next.fans) < Math.min(prev.fans, next.fans) * FANS_GAP) continue;
      (!prev || (next.fans > prev.fans) === up ? fits : rest).push({ t, next });
      if (fits.length === (prev ? 2 : 1)) break;
    }
    // Из двух подходящих берём ближнего к прошлому: после самого большого артиста дальше было бы только «ниже».
    const gap = ({ next }) => Math.abs(Math.log(next.fans / (prev?.fans ?? next.fans)));
    const closest = (list) => list.sort((x, y) => gap(x) - gap(y));
    for (const { t, next } of [...closest(fits), ...closest(rest)]) {
      const media = await this.media({ ...t, deezer: t.deezer ?? t.id }).catch(() => null);
      if (!media) continue;
      this.heard.add(norm(t.artist));
      this.last = next;
      if (!prev) return this.higherRound({ track }); // это самый первый артист, с ним сравним следующего
      const origin = t === track ? { kind: 'liked', ...this.credit(track) } : { kind: 'similar', ...this.credit(track), artist: track.artist };
      const round = this.makeRound(t, [{ way: 'up' }, { way: 'down' }], [next.fans > prev.fans ? 0 : 1], media, origin);
      return { ...round, versus: { prev, next } };
    }
    return null;
  }

  /** Отрывок трека. Задом наперёд играет только такой, который браузер может скачать и развернуть. */
  async media(track) {
    if (this.settings.mode === 'backwards' && this.settings.twist === 'reverse') return this.music.reversible(track);
    return (track.deezer && await this.music.previewById(track.deezer)) || this.music.preview(track);
  }

  /**
   * Неверные варианты из песен того же артиста, а если их мало, из spare и общего пула. По ним самим ответ угадать нельзя:
   * лайкнутые песни артиста идут первыми, остальные примерно той же известности, а уже звучавшие последними.
   * hits: ответ взят из стольких главных песен артиста, которого никто не лайкал.
   */
  async lookalikesOf(track, spare, hits = 0) {
    const own = (await this.music.sameArtist(track).catch(() => [])).map((t) => ({ ...t, key: trackKey(t) }));
    // Подпись берём из того же списка, что и неверные варианты, чтобы ответ не выдавало другое написание.
    const at = own.findIndex((t) => norm(t.title) === norm(track.title));
    const from = Math.max(0, Math.min(own.length - NEAR, (at < 0 ? own.length : at) - randomInt(NEAR)));
    const near = hits ? own.slice(0, hits) : own.slice(from, from + NEAR);
    const singer = `${norm(track.artist)}|`;
    const liked = [...this.pool.values()].filter((t) => t.key.startsWith(singer));
    const strange = (list) => shuffle(list.filter((t) => !this.pool.has(t.key)));
    const order = hits ? [...strange(near), ...strange(own), ...shuffle(own)] : [...shuffle(liked), ...shuffle(near), ...shuffle(own)];
    let options = this.lookalikes(track, this.freshFirst(order));
    if (options.length < 3) {
      const others = await Promise.resolve(spare()).catch(() => []);
      options = this.lookalikes(track, [...options, ...this.freshFirst(shuffle(others)), ...this.mixed()]);
    }
    return { answer: { ...track, title: own[at]?.title ?? track.title, artists: own[at]?.artists ?? track.artists }, options };
  }

  lookalikes(answer, candidates) {
    const picked = [];
    for (const c of candidates) {
      const t = norm(c.title);
      // «Song» и «Song / Another Song» вместе были бы двумя верными ответами.
      const twin = [answer, ...picked].some((o) => t.includes(norm(o.title)) || norm(o.title).includes(t));
      if (t && !twin) picked.push(c);
      if (picked.length === 3) break;
    }
    return picked;
  }

  async likedRound({ track }) {
    const media = await this.media(track);
    if (!media) return null;
    const origin = { kind: 'liked', ...this.credit(track) };
    if (this.isTyped()) return this.makeRound(track, [], [], media, origin); // вариантов нет, игрок присылает номер трека из общего списка
    const { answer, options } = await this.lookalikesOf(track, () => this.music.similar(track));
    return options.length < 3 ? null : this.trackRound(answer, options, media, origin);
  }

  async similarRound({ track, owner }) {
    const list = shuffle(await this.music.similar(track)).map((t) => ({ ...t, key: trackKey(t) }));
    const found = list.find((t) => !this.pool.has(t.key) && !this.used.has(t.key));
    if (!found) return null;
    const typed = this.isTyped();
    const { answer, options } = typed ? { answer: found, options: [] } : await this.lookalikesOf(found, () => list, 8);
    if (!typed && options.length < 3) return null;
    const media = await this.music.previewById(found.id);
    if (!media) return null;
    if (typed) this.extendCatalog(list); // самого трека в пуле нет, вместе с ним в подсказки идут и остальные похожие
    const origin = { kind: 'similar', ...this.credit(track, [owner]), artist: track.artist };
    return typed ? this.makeRound(answer, [], [], media, origin) : this.trackRound(answer, options, media, origin);
  }

  trackRound(answer, wrong, media, origin) {
    const options = shuffle([answer, ...wrong]);
    const shown = options.map((o) => ({ title: o.title, artist: o.artist, artists: o.artists ?? null }));
    return this.makeRound(answer, shown, [options.indexOf(answer)], media, origin);
  }

  /** owned: трек режима «Чей лайк». Его владельцам ответ известен заранее, они получают очки за чужие ошибки. */
  makeRound(answer, options, correct, media, origin, owned = null) {
    const { title, artist, artists = null, id = null } = answer;
    const wrong = shuffle(options.map((_, i) => i).filter((i) => !correct.includes(i)));
    return {
      wrong,
      answer: { key: answer.key ?? trackKey(answer), title, artist, artists, cover: media.cover, id: origin.kind === 'similar' ? null : id, isrc: answer.isrc ?? media.isrc ?? null },
      audio: media.audio,
      options,
      correct,
      origin,
      bluffers: new Set(owned?.owners),
      savers: new Set(owned?.savers),
      ready: new Set(),
      answers: new Map(),
      misses: new Map(), // «По памяти»: неверные попытки каждого игрока
    };
  }

  // ---------- ход раунда ----------

  finish(notice = null) {
    this.phase = 'final';
    this.round = null;
    this.notice = notice;
    this.broadcast();
  }

  async nextRound(gameId) {
    if (this.campaign?.advance()) return;
    const alive = [...this.players.values()].filter((p) => p.hearts > 0).length;
    if (this.n >= this.total || (this.duel && alive < (this.solo ? 1 : 2))) {
      this.finish(this.notice);
      return;
    }
    this.phase = 'loading';
    this.round = null;
    this.broadcast();
    const round = await (this.campaign ? this.campaign.nextTrack() : this.next);
    if (gameId !== this.gameId) return;
    if (!round && this.campaign?.isExtra) {
      this.campaign.giveUp();
      return;
    }
    if (!round) {
      if (this.n > 0) this.finish({ key: 'shortGame' });
      else this.toLobby({ key: 'noClips' });
      return;
    }
    this.n++;
    this.round = round;
    this.broadcast();
    this.after(this.loadMs, () => this.play());
    this.checkReady();
  }

  after(ms, fn) {
    clearTimeout(this.timer);
    if (!this.closed) this.timer = setTimeout(fn, ms);
  }

  checkReady() {
    if (this.phase !== 'loading' || !this.round) return;
    if (this.online().every((p) => this.round.ready.has(p.id))) this.play();
  }

  play() {
    if (this.phase !== 'loading' || !this.round) return;
    this.phase = 'play';
    this.startedAt = Date.now();
    this.after(this.settings.seconds * 1000, () => this.reveal());
    if (this.campaign) this.campaign.queue();
    else if (this.n < this.total) this.next = this.prepare();
    this.broadcast();
  }

  answer(p, { n, choice }) {
    if (this.phase !== 'play' || n !== this.n || !this.active(p) || this.round.answers.has(p.id)) return;
    const typed = this.isTyped(); // здесь -1 значит «не знаю»
    if (!Number.isInteger(choice) || choice < (typed ? -1 : 0) || choice >= (typed ? this.catalog : this.round.options).length) return;
    const misses = this.round.misses.get(p.id) ?? [];
    if (misses.includes(choice)) return; // повтор попытку не тратит
    const total = this.settings.seconds * 1000;
    const ms = Math.min(total, Date.now() - this.startedAt);
    const right = typed ? choice >= 0 && sameSong(this.catalog[choice], this.round.answer)
      : !this.round.bluffers.has(p.id) && this.round.correct.includes(choice);
    if (typed && !right && choice >= 0) {
      this.round.misses.set(p.id, [...misses, choice]);
      if (misses.length + 1 < TRIES) {
        this.broadcast();
        return;
      }
    }
    const points = right ? Math.round(MAX_POINTS * (1 - ms / total)) : 0;
    this.round.answers.set(p.id, { choice, points, right, ms });
    this.broadcast();
    this.checkAnswers();
  }

  checkAnswers() {
    if (this.phase !== 'play') return;
    // Только что пропавший мог просто обновить страницу, раунд немного ждёт и его.
    const expected = [...this.players.values()].filter((p) => this.active(p) && (p.send || Date.now() - p.goneAt < this.graceMs));
    if (this.online().length && expected.every((p) => this.round.answers.has(p.id))) this.reveal();
  }

  reveal() {
    if (this.phase !== 'play') return;
    this.phase = 'reveal';
    if (this.isTyped()) this.collectGuesses();
    const { answers, bluffers, answer } = this.round;
    const fooled = [...answers].filter(([id, a]) => !bluffers.has(id) && !a.right).length;
    const guessers = [...this.players.values()].filter((p) => !bluffers.has(p.id) && (p.send || answers.has(p.id))).length;
    const bluff = guessers ? Math.round((MAX_POINTS * fooled) / guessers) : 0;
    const before = this.places();
    const watching = new Set([...this.players.values()].filter((p) => !this.active(p)));
    for (const p of this.players.values()) {
      if (watching.has(p)) this.skip(p);
      else this.settle(p, answers.get(p.id), bluffers.has(p.id), bluff);
    }
    if (this.duel) this.takeHearts(answers);
    this.campaign?.scored(new Set([...answers].filter(([, a]) => a.right).map(([id]) => id)));
    const after = this.places();
    for (const p of this.players.values()) p.stats.move = this.n > 1 ? before.get(p.id) - after.get(p.id) : 0;
    this.history.push({ ...answer, right: [...answers.values()].filter((a) => a.right).length });
    const { gameId } = this;
    this.after(this.campaign ? Math.min(this.revealMs, FIELD_REVEAL) : this.revealMs, () => this.nextRound(gameId));
    this.broadcast();
  }

  /** После раунда ввод показывается как обычные варианты: верный трек и всё, что вписали вместо него. */
  collectGuesses() {
    const { answer, answers, misses, options, correct } = this.round;
    // Время вышло или нажато «Не знаю» после промаха: показываем последнюю попытку.
    for (const [id, tries] of misses) {
      const last = answers.get(id) ?? { points: 0, right: false, ms: this.settings.seconds * 1000 };
      if (!last.right) answers.set(id, { ...last, choice: tries.at(-1) });
    }
    const guessed = [];
    options.push({ title: answer.title, artist: answer.artist, artists: answer.artists });
    correct.push(0);
    for (const a of answers.values()) {
      if (a.choice < 0) continue;
      if (!a.right && !guessed.includes(a.choice)) {
        guessed.push(a.choice);
        options.push(this.catalog[a.choice]);
      }
      a.choice = a.right ? 0 : guessed.indexOf(a.choice) + 1;
    }
  }

  /** Раунд для того, кто выбыл из дуэли или вошёл посреди неё. */
  skip(p) {
    Object.assign(p, { base: 0, multiplier: 1, gained: 0 });
    while (p.stats.marks.length < this.n) p.stats.marks.push('out');
  }

  /** Кто не угадал или не ответил, теряет сердечко. Если это конец сразу для всех оставшихся, раунд прощается. */
  takeHearts(answers) {
    const alive = [...this.players.values()].filter((p) => p.hearts > 0 && !this.isExcused(p, answers));
    const losers = alive.filter((p) => !answers.get(p.id)?.right);
    this.spared = !this.solo && alive.length > 0 && losers.length === alive.length && alive.every((p) => p.hearts === 1);
    for (const p of this.players.values()) p.lost = !this.spared && losers.includes(p);
    for (const p of losers) {
      if (this.spared) break;
      p.hearts--;
      if (!p.hearts) p.outAt = this.n;
    }
  }

  /** Пропала связь: первые раунды без игрока ему прощаются. */
  isExcused(p, answers) {
    if (p.send || answers.has(p.id) || p.excused >= EXCUSED) return false;
    p.excused++;
    return true;
  }

  /** Очки раунда: 0–100 за скорость, умноженные на серию верных ответов. Блеф серию не трогает и не умножается. */
  settle(p, a, bluffer, bluff) {
    const s = p.stats;
    if (!bluffer) s.streak = a?.right ? s.streak + 1 : 0;
    p.base = bluffer ? bluff : this.campaign ? Number(Boolean(a?.right)) : (a?.points ?? 0); // в «Захвате» скорость не важна
    p.multiplier = bluffer || this.campaign ? 1 : multiplier(s.streak);
    p.gained = Math.round(p.base * p.multiplier);
    if (!this.campaign) p.score += p.gained; // там счёт партии даёт земля
    this.keepRecord(s, p.gained, Boolean(a?.right));
    while (s.marks.length < this.n - 1) s.marks.push('none'); // вошёл посреди игры
    s.marks.push(bluffer ? 'own' : a?.right ? 'right' : a ? 'wrong' : 'none');
    if (bluffer) return;
    s.best = Math.max(s.best, s.streak);
    if (a?.right) {
      s.right++;
      s.ms += a.ms;
    }
  }

  /** Счёт для таблицы рекордов. В комнате сердечек бывает больше, поэтому он, как в игре одному, растёт только до третьей ошибки, в «Выше или ниже» до первой. */
  keepRecord(s, gained, right) {
    const lives = this.isHigher() ? 1 : this.duel ? 3 : Infinity;
    if (s.misses >= lives) return;
    if (!right) s.misses++;
    s.record.score += gained;
    s.record.rounds++;
  }

  places() {
    if (this.campaign) return this.campaign.places();
    const list = [...this.players.values()];
    // В дуэли место решают сердечки, у выбывших то, как долго продержались, и только потом очки.
    const better = (a, b) => (this.duel ? a.hearts - b.hearts || a.outAt - b.outAt : 0) || a.score - b.score;
    return new Map(list.map((p) => [p.id, 1 + list.filter((q) => better(q, p) > 0).length]));
  }

  // ---------- что видит игрок ----------

  view(p) {
    const r = this.round;
    const open = this.phase === 'reveal';
    const places = this.places();
    const inTeams = this.inTeams();
    const mates = [...this.players.values()];
    let options = r?.options;
    let mine = r?.answers.get(p.id)?.choice ?? null;
    if (this.phase === 'play' && this.isTyped() && mine >= 0 && mine !== null) {
      options = [this.catalog[mine]]; // пока раунд идёт, игрок видит только свой ответ
      mine = 0;
    }
    const shown = ({ key, title, artist, artists, cover, id, isrc }) => ({ title, artist, artists, cover, id, isrc, liked: p.likes.has(key) && !p.likes.get(key).saved });
    return {
      type: 'state',
      code: this.code,
      solo: this.solo,
      phase: this.phase,
      settings: this.settings,
      duel: this.duel,
      spared: open && this.spared,
      notice: this.notice,
      waiting: this.waiting ? [...this.waiting].map((id) => this.players.get(id)?.name).filter(Boolean) : null,
      me: p.publicId,
      record: p.stats.record, // у каждого свой, отправляет его браузер самого игрока
      isHost: p.id === this.hostId,
      n: this.n,
      players: [...this.players.values()].map((q) => ({
        id: q.publicId,
        name: q.name,
        color: inTeams ? q.team : q.color, // в командной игре цвет общий, клетки товарищей отличает оттенок
        team: inTeams ? q.team : null,
        shade: inTeams ? mates.filter((x) => x.team === q.team).indexOf(q) : 0,
        place: places.get(q.id),
        host: q.id === this.hostId,
        online: Boolean(q.send),
        likes: q.likes.size,
        fan: [...q.likes.values()].filter((x) => x.fan).length, // сколько из них просто популярные треки любимых артистов
        guest: q.guest,
        saved: q.saved,
        artists: q.artists.size,
        avatar: q.avatar,
        score: q.score,
        hearts: this.duel ? q.hearts : null,
        lost: open && q.lost,
        answered: r?.answers.has(q.id) ?? false,
        gained: open ? (q.gained ?? 0) : null,
        base: open ? (q.base ?? 0) : null,
        multiplier: open ? (q.multiplier ?? 1) : null,
        next: this.campaign ? 1 : multiplier(q.stats.streak + 1), // множитель следующего верного ответа
        ms: open ? (r.answers.get(q.id)?.ms ?? null) : null,
        stats: {
          right: q.stats.right,
          total: q.stats.marks.filter((m) => m !== 'own' && m !== 'out').length,
          streak: q.stats.streak,
          best: q.stats.best,
          avgMs: q.stats.right ? Math.round(q.stats.ms / q.stats.right) : null,
          marks: q.stats.marks,
          move: open ? q.stats.move : 0,
        },
      })),
      field: this.campaign?.view(p) ?? null,
      round: r && {
        audio: r.audio,
        clips: r.clips ?? null, // «Что популярнее»: отрывки всех вариантов по порядку
        photos: this.settings.mode === 'voice' ? r.options.map((o) => o.photo) : null, // чтобы загрузились до начала раунда
        picture: this.settings.mode === 'cover' ? r.answer.cover : null,
        versus: r.versus && this.phase !== 'loading' ? { prev: r.versus.prev, next: open ? r.versus.next : { ...r.versus.next, fans: null } } : null,
        typed: this.isTyped(),
        kind: this.isHigher() ? 'higher' : this.settings.mode,
        bluff: this.phase !== 'loading' && r.bluffers.has(p.id),
        saver: this.phase !== 'loading' && r.savers.has(p.id), // трек игрока, но без лайка
        // В «Чей лайк» угадывают игрока, поэтому сам трек виден сразу.
        about: this.settings.mode === 'whose' && this.phase !== 'loading' ? shown(r.answer) : null,
        options: this.phase === 'loading' ? null : open ? options : options.map(({ rank, ...o }) => (o.photo ? { photo: o.photo } : o)), // имя под фото выдало бы ответ
        mine,
        muted: this.phase !== 'loading' && this.campaign ? r.wrong.slice(0, this.campaign.muted(p.id)) : [], // что убрал усилитель
        misses: this.phase === 'play' ? (r.misses.get(p.id) ?? []).map((i) => ({ index: i, ...this.catalog[i], common: commonArtists(this.catalog[i], r.answer) })) : [],
        triesLeft: TRIES - (r.misses.get(p.id)?.length ?? 0),
        leftMs: this.phase === 'play' ? Math.max(0, this.settings.seconds * 1000 - (Date.now() - this.startedAt)) : 0,
        correct: open ? r.correct : null,
        answer: open ? shown(r.answer) : null,
        picks: open ? r.options.map((_, i) => [...r.answers].filter(([, a]) => a.choice === i).map(([id]) => this.players.get(id)?.publicId)) : null,
        origin: open ? r.origin : null,
      },
      history: this.phase === 'final' ? this.history.map((h) => ({ ...shown(h), right: h.right })) : null,
    };
  }

  broadcast() {
    if (this.closed) return; // при закрытии все «уходят»: ведущему это не показываем и не сохраняем
    for (const p of this.online()) p.send(this.view(p));
    this.save('room', this.snapshot());
  }
}
