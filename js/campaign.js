import { aim, ampsOf, claim, claims, createBoard, fight, isSharing, landScore, lordOf, oneSideLeft, openFights, ranking, shareOut, shared, slice, sourceOf, targets, teamRanking, turnsFor, warTurn } from './board.js';

const TIMES = { aim: 12_000, turn: 6000, away: 600, pause: 450, fight: 3500, cut: 2000, gains: 1600, eachFight: 1700, crowdFight: 1300, intro: 15_000 };
const MAX_EXTRA = 10; // столько дополнительных треков за ход, потом клетка остаётся у хозяина
const RANDOM = (list) => list[Math.floor(Math.random() * list.length)];

/** Партия «Захвата» внутри комнаты. Ход: выбор целей (на войне), мини-раунд по треку от каждого, при ничьих дополнительные треки, раздел или бои. */
export class Campaign {
  /** seats: кто играет, music: чьи треки звучат, teams: {id: команда} или null. */
  constructor(room, { seats, music, shuffle, teams = null }, times = {}) {
    this.room = room;
    this.times = { ...TIMES, ...times };
    let order = shuffle(seats);
    if (teams) order = shuffle([...new Set(Object.values(teams))]).flatMap((n) => order.filter((id) => teams[id] === n)); // замки команды стоят рядом
    this.data = {
      board: createBoard(order, teams),
      stage: 'start', // start, intro, aim, tracks, extra, share, fight
      perTurn: music.length,
      lineup: Array.from({ length: turnsFor(seats.length) }, () => shuffle(music)).flat(), // хозяин каждого трека партии
      heard: 0, // сколько из них уже прозвучало
      sums: {}, // верные ответы в мини-раунде
      duels: [], // бои этого хода: сразу после мини-раунда и пока идут дополнительные треки
      extra: 0, // сколько дополнительных треков прозвучало в этом ходу
      order: [], // места в последнем мини-раунде
      quota: {}, // сколько клеток досталось каждому в этом разделе
      last: null, // кто взял последнюю клетку
      claimed: [], // какие клетки уже взяты в этом разделе
    };
  }

  static restore(room, data, times = {}) {
    const campaign = Object.create(Campaign.prototype);
    return Object.assign(campaign, { room, data, times: { ...TIMES, ...times } });
  }

  get board() {
    return this.data.board;
  }

  plays(id) {
    return this.board.ids.includes(id);
  }

  /** Следующий шаг партии. true: дальше не трек, комната ждёт игроков или закончила. */
  advance() {
    const { data, board, room } = this;
    if (data.stage === 'start') { // правила в трёх строках, дальше когда все нажали «Понятно»
      data.stage = 'intro';
      this.ready = new Set();
      this.show('intro', this.times.intro, () => room.nextRound(room.gameId));
      return true;
    }
    if (data.stage === 'tracks') {
      if (data.heard < board.turn * data.perTurn) return false;
      if (isSharing(board)) {
        data.order = this.bySum();
        shareOut(board, data.order, data.sums);
        data.quota = { ...board.quota };
        data.claimed = [];
        data.last = null;
        this.openShare();
        return true;
      }
      data.duels = openFights(board, data.sums);
      data.stage = 'extra';
    }
    if (data.stage === 'extra') {
      const here = (id) => Boolean(room.players.get(id)?.send);
      for (const f of data.duels) if (f.won === null && (data.extra >= MAX_EXTRA || (!here(f.by) && !here(f.owner)))) f.won = false;
      if (this.fighters().length) return false;
      this.openFight();
      return true;
    }
    if (data.stage === 'share' && !shared(board)) { // ведущий обновил страницу посреди раздела
      this.openShare();
      return true;
    }
    if (data.stage !== 'aim') {
      if (board.turn >= turnsFor(board.ids.length) || oneSideLeft(board)) {
        room.finish();
        return true;
      }
      board.turn++;
      data.sums = {};
      data.duels = [];
      data.extra = 0;
      data.stage = isSharing(board) ? 'tracks' : 'aim';
    }
    if (data.stage === 'tracks') return false;
    this.show('aim', this.times.aim, () => this.closeAim());
    return true;
  }

  openFight() {
    const { board, data, times, room } = this;
    fight(board, data.duels);
    this.settle();
    data.stage = 'fight';
    this.show('fight', times.fight + this.fightStep() * board.fights.length + (board.cuts.length ? times.cut : 0) + (board.gains.length ? times.gains : 0), () => room.nextRound(room.gameId));
  }

  /** Чей бой ещё не решён. */
  fighters() {
    return [...new Set(this.data.duels.filter((f) => f.won === null).flatMap((f) => [f.by, f.owner]))];
  }

  get isExtra() {
    return this.data.stage === 'extra';
  }

  /** Кто отвечает на трек: все, а на дополнительный только те, у кого ничья. */
  answers(id) {
    return this.isExtra ? this.fighters().includes(id) : this.plays(id);
  }

  /** Сколько неверных вариантов убирают усилители игрока: они работают на войне. */
  muted(id) {
    return this.answers(id) && !isSharing(this.board) ? ampsOf(this.board, id) : 0;
  }

  /** Чей трек звучит следующим в мини-раунде. */
  get nextOwner() {
    return this.data.lineup[this.data.heard];
  }

  /** Готовит музыку заранее: следующий трек партии и дополнительный на случай ничьей. */
  queue() {
    const { board, data, room } = this;
    if (!this.isExtra) room.next = data.heard + 1 < data.lineup.length ? room.prepare(data.lineup[data.heard + 1]) : Promise.resolve(null);
    const lastTrack = data.heard + 1 === board.turn * data.perTurn;
    if (this.isExtra || (lastTrack && !isSharing(board))) this.spare = room.next.then(() => this.prepareExtra(this.isExtra ? data.extra + 1 : 0));
  }

  /** n: который это дополнительный трек, чтобы бьющиеся чередовались. */
  prepareExtra(n) {
    const { room } = this;
    const ids = this.isExtra ? this.fighters() : this.board.ids;
    return room.prepareExtra(ids, this.board.turn + n);
  }

  /** Следующий трек: из мини-раунда или дополнительный. */
  async nextTrack() {
    if (!this.isExtra) return this.room.next;
    this.spare ??= this.prepareExtra(this.data.extra);
    const round = await this.spare;
    this.spare = null;
    return round;
  }

  /** Дополнительного трека не нашлось: клетки остаются у хозяев. */
  giveUp() {
    for (const f of this.data.duels) f.won ??= false;
    this.openFight();
  }

  /** Ответ показан: right это множество тех, кто угадал. */
  scored(right) {
    const { data } = this;
    if (!this.isExtra) {
      data.heard++;
      for (const id of this.board.ids) data.sums[id] = (data.sums[id] ?? 0) + (right.has(id) ? 1 : 0);
      return;
    }
    data.extra++;
    for (const f of data.duels) {
      f.fresh = false;
      if (f.won !== null) continue;
      const [mine, theirs] = [right.has(f.by), right.has(f.owner)];
      f.score = [f.score[0] + mine, f.score[1] + theirs];
      f.fresh = true; // решался на этом треке
      if (mine !== theirs) f.won = mine;
    }
  }

  /** Время на один бой: когда их много, они чуть быстрее. */
  fightStep() {
    const { eachFight, crowdFight } = this.times;
    return this.board.fights.length > 4 ? Math.min(eachFight, crowdFight) : eachFight;
  }

  show(phase, ms, then) {
    this.startedAt = Date.now();
    this.endsAt = this.startedAt + ms;
    this.room.phase = phase;
    this.room.round = null;
    this.room.after(ms, then);
    this.room.broadcast();
  }

  /** Очередь на разделе: у кого больше верных ответов, а при равенстве у кого меньше земли. Дальше жребий. */
  bySum() {
    const { sums, board } = this.data;
    const lot = new Map(board.ids.map((id) => [id, Math.random()]));
    return [...board.ids].sort((a, b) => (sums[b] ?? 0) - (sums[a] ?? 0) || landScore(board, a) - landScore(board, b) || lot.get(a) - lot.get(b));
  }

  /** Очки в таблице: земля. */
  settle() {
    for (const p of this.room.players.values()) p.score = this.plays(p.id) ? landScore(this.board, p.id) : 0;
  }

  // ---------- раздел ----------

  /** Землю берут по одной клетке по кругу, от первого места к последнему. У кого клетки кончились, того пропускают. */
  openShare() {
    const { board, data, times, room } = this;
    data.stage = 'share';
    const next = data.order.indexOf(data.last) + 1;
    this.picker = [...data.order.slice(next), ...data.order.slice(0, next)].find((id) => board.quota[id]) ?? null;
    this.choosing = Boolean(this.picker);
    if (!this.picker) {
      room.nextRound(room.gameId);
      return;
    }
    this.show('share', room.players.get(this.picker)?.send ? times.turn : times.away, () => this.take(this.picker, RANDOM(claims(board, this.picker))));
  }

  /** Клетка взята: короткая пауза, чтобы все её увидели, и ход следующего. Не успел, клетка достаётся наугад. */
  take(id, key) {
    const { board, data, room, times } = this;
    if (!this.choosing || id !== this.picker || !claim(board, id, key)) return;
    this.choosing = false;
    data.claimed.push(key);
    data.last = id;
    this.settle();
    room.after(times.pause, () => this.openShare());
    room.broadcast();
  }

  // ---------- война ----------

  /** Что отрежет каждый возможный захват игрока: {клетка: [клетки]}. Пока выбирают цели, поле не меняется, поэтому считается раз за ход. */
  slices(id) {
    const { board } = this;
    if (this.sliced?.turn !== board.turn) this.sliced = { turn: board.turn, of: {} };
    const known = (this.sliced.of[id] ??= {});
    for (const key of targets(board, id)) known[key] ??= slice(board, id, key);
    return Object.fromEntries(Object.entries(known).filter(([, keys]) => keys.length));
  }

  /** Кто в игре, но не выбрал цель, нападает наугад на обычную клетку. */
  closeAim() {
    const { board, data, room } = this;
    for (const id of board.ids) {
      if (board.aims[id] || !room.players.get(id)?.send) continue;
      const list = targets(board, id);
      const lands = list.filter((k) => !board.cells[k].towers);
      if (list.length) aim(board, id, RANDOM(lands.length ? lands : list));
    }
    data.stage = 'tracks';
    room.nextRound(room.gameId);
  }

  /** Нажатие на клетку. */
  tap(p, key) {
    if (typeof key !== 'string' || !this.plays(p.id)) return;
    const { room, board } = this;
    if (room.phase === 'intro' && key === 'ready') this.ready.add(p.id);
    else if (room.phase === 'share') {
      this.take(p.id, key);
      return;
    } else if (room.phase !== 'aim' || !aim(board, p.id, key)) return;
    room.broadcast();
    this.check();
  }

  /** Все, кто на связи, выбрали: ждать незачем. На войне остаётся секунда, чтобы передумать. */
  check() {
    const { room, board } = this;
    const here = board.ids.filter((id) => room.players.get(id)?.send);
    if (!here.length) return;
    if (room.phase === 'intro' && here.every((id) => this.ready.has(id))) room.nextRound(room.gameId);
    if (room.phase === 'share' && this.choosing && !here.includes(this.picker)) this.take(this.picker, RANDOM(claims(board, this.picker)));
    if (room.phase === 'aim' && here.every((id) => board.aims[id] || !targets(board, id).length)) {
      this.endsAt = Math.min(this.endsAt, Date.now() + 1000);
      room.after(Math.max(0, this.endsAt - Date.now()), () => this.closeAim());
    }
  }

  places() {
    const { board, room } = this;
    const music = (id) => room.players.get(id)?.stats.right ?? 0;
    if (board.teams) {
      const teams = teamRanking(board, music);
      const place = (id) => 1 + teams.slice(0, teams.findIndex((team) => team.includes(id))).flat().length;
      return new Map([...room.players.keys()].map((id) => [id, this.plays(id) ? place(id) : board.ids.length + 1]));
    }
    const order = ranking(board, music);
    return new Map([...this.room.players.keys()].map((id) => [id, order.includes(id) ? order.indexOf(id) + 1 : this.board.ids.length + 1]));
  }

  // ---------- что видит игрок ----------

  view(p) {
    const { room, board, data } = this;
    const shown = (id) => room.players.get(id)?.publicId ?? null;
    const { phase } = room;
    const picking = this.plays(p.id) && (phase === 'aim' ? targets(board, p.id) : phase === 'share' && this.choosing && p.id === this.picker ? claims(board, p.id) : []);
    const raid = ([by, to]) => ({ by: shown(by), to, from: sourceOf(board, by, to) });
    return {
      cells: Object.entries(board.cells).map(([key, c]) => ({ key, ...c, owner: c.owner && shown(c.owner) })),
      sharing: isSharing(board),
      turn: isSharing(board) ? { n: board.turn, of: null } : warTurn(board),
      track: { n: Math.min(data.perTurn, Math.max(1, data.heard - (board.turn - 1) * data.perTurn + (phase === 'reveal' ? 0 : 1))), of: data.perTurn },
      extra: this.isExtra ? Math.max(1, data.extra + (phase === 'reveal' ? 0 : 1)) : 0,
      lords: Object.fromEntries(Object.keys(board.lords).map((id) => [shown(id), shown(lordOf(board, id))])),
      sums: Object.fromEntries(board.ids.map((id) => [shown(id), data.sums[id] ?? 0])),
      seats: board.ids.map(shown),
      raids: phase === 'fight' ? [] : Object.entries(board.aims).map(raid),
      duels: this.isExtra ? data.duels.map((f) => ({ ...f, by: shown(f.by), owner: shown(f.owner) })) : [],
      fights: phase === 'fight' ? board.fights.map((f) => ({ ...f, by: shown(f.by), owner: shown(f.owner) })) : [],
      slices: phase === 'aim' && this.plays(p.id) ? this.slices(p.id) : {},
      cuts: phase === 'fight' ? board.cuts.map((c) => ({ ...c, by: shown(c.by), owner: shown(c.owner) })) : [],
      gains: phase === 'fight' ? board.gains.map((g) => ({ ...g, id: shown(g.id) })) : [],
      goal: board.goals[p.id] ?? null, // тайное: каждый видит только своё
      picking: picking || [],
      ready: phase === 'intro' ? [...this.ready].map(shown) : [],
      // Раздел: очередь, кто сколько клеток берёт и сколько осталось, кто ходит, что уже взято.
      share: phase === 'share' ? { queue: data.order.map((id) => ({ id: shown(id), all: data.quota[id], left: board.quota[id] })), picker: shown(this.picker), claimed: data.claimed } : null,
      step: this.fightStep(),
      leftMs: ['intro', 'aim', 'share', 'fight'].includes(phase) ? Math.max(0, this.endsAt - Date.now()) : 0,
      fullMs: this.endsAt - this.startedAt || 0,
    };
  }
}
