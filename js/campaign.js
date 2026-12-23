import { aim, claim, claims, createBoard, fight, isSharing, landScore, lordOf, oneSideLeft, ranking, shareOut, shared, sourceOf, targets, teamRanking, turnsFor, warTurn } from './board.js';

const TIMES = { aim: 12_000, turn: 3000, cell: 1700, away: 700, pause: 700, fight: 3500, eachFight: 1700, crowdFight: 1300, intro: 15_000 };
const RANDOM = (list) => list[Math.floor(Math.random() * list.length)];

/** Партия «Захвата» внутри комнаты. Ход: выбор целей (на войне), мини-раунд по треку от каждого, раздел или бои. */
export class Campaign {
  /** seats: кто играет, music: чьи треки звучат, teams: {id: команда} или null. */
  constructor(room, { seats, music, shuffle, teams = null }, times = {}) {
    this.room = room;
    this.times = { ...TIMES, ...times };
    let order = shuffle(seats);
    if (teams) order = shuffle([...new Set(Object.values(teams))]).flatMap((n) => order.filter((id) => teams[id] === n)); // замки команды стоят рядом
    this.data = {
      board: createBoard(order, teams),
      stage: 'start', // start, intro, aim, tracks, share, fight
      perTurn: music.length,
      lineup: Array.from({ length: turnsFor(seats.length) }, () => shuffle(music)).flat(), // хозяин каждого трека партии
      sums: {},
      order: [], // места в последнем мини-раунде
      quota: {}, // сколько клеток досталось каждому в этом разделе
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
      if (room.n < board.turn * data.perTurn) return false;
      if (isSharing(board)) {
        data.order = this.bySum();
        shareOut(board, data.order);
        data.quota = { ...board.quota };
        data.claimed = [];
        this.openShare();
      } else {
        fight(board, data.sums);
        this.settle();
        data.stage = 'fight';
        this.show('fight', this.times.fight + this.fightStep() * board.fights.length, () => room.nextRound(room.gameId));
      }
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
      data.stage = isSharing(board) ? 'tracks' : 'aim';
    }
    if (data.stage === 'tracks') return false;
    this.show('aim', this.times.aim, () => this.closeAim());
    return true;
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

  bySum() {
    const { sums, board } = this.data;
    const ms = (id) => this.room.players.get(id)?.stats.ms ?? 0;
    return [...board.ids].sort((a, b) => (sums[b] ?? 0) - (sums[a] ?? 0) || ms(a) - ms(b));
  }

  addPoints(id, points) {
    this.data.sums[id] = (this.data.sums[id] ?? 0) + points;
  }

  /** Очки в таблице: земля. */
  settle() {
    for (const p of this.room.players.values()) p.score = this.plays(p.id) ? landScore(this.board, p.id) : 0;
  }

  // ---------- раздел ----------

  /** Землю берут по одному, от первого места к последнему: так видно, кто что взял. */
  openShare() {
    const { board, data, times, room } = this;
    data.stage = 'share';
    this.picker = data.order.find((id) => board.quota[id]) ?? null;
    if (!this.picker) {
      room.nextRound(room.gameId);
      return;
    }
    const here = room.players.get(this.picker)?.send;
    this.show('share', here ? times.turn + times.cell * board.quota[this.picker] : times.away, () => this.closeTurn());
  }

  /** Что игрок не успел взять, достаётся ему наугад. Потом короткая пауза, чтобы все увидели его землю. */
  closeTurn() {
    const { board, picker, room } = this;
    while (board.quota[picker]) this.take(picker, RANDOM(claims(board, picker)));
    room.after(this.times.pause, () => this.openShare());
    room.broadcast();
  }

  take(id, key) {
    if (!claim(this.board, id, key)) return false;
    this.data.claimed.push(key);
    this.settle();
    return true;
  }

  // ---------- война ----------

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
      if (p.id !== this.picker || !this.take(p.id, key)) return;
      if (!board.quota[p.id]) {
        this.closeTurn();
        return;
      }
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
    if (room.phase === 'share' && board.quota[this.picker] && !here.includes(this.picker)) this.closeTurn();
    if (room.phase === 'aim' && here.every((id) => board.aims[id] || !targets(board, id).length)) {
      this.endsAt = Math.min(this.endsAt, Date.now() + 1000);
      room.after(Math.max(0, this.endsAt - Date.now()), () => this.closeAim());
    }
  }

  places() {
    const { board, room } = this;
    const music = (id) => room.players.get(id)?.stats.points ?? 0;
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
    const picking = this.plays(p.id) && (phase === 'aim' ? targets(board, p.id) : phase === 'share' && p.id === this.picker ? claims(board, p.id) : []);
    const raid = ([by, to]) => ({ by: shown(by), to, from: sourceOf(board, by, to) });
    return {
      radius: board.radius,
      cells: Object.entries(board.cells).map(([key, c]) => ({ key, ...c, owner: c.owner && shown(c.owner) })),
      sharing: isSharing(board),
      turn: isSharing(board) ? { n: board.turn, of: null } : warTurn(board),
      track: { n: Math.max(1, room.n - (board.turn - 1) * data.perTurn), of: data.perTurn },
      lords: Object.fromEntries(Object.keys(board.lords).map((id) => [shown(id), shown(lordOf(board, id))])),
      sums: Object.fromEntries(board.ids.map((id) => [shown(id), data.sums[id] ?? 0])),
      seats: board.ids.map(shown),
      raids: phase === 'fight' ? [] : Object.entries(board.aims).map(raid),
      fights: phase === 'fight' ? board.fights.map((f) => ({ ...f, by: shown(f.by), owner: shown(f.owner) })) : [],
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
