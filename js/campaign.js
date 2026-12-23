import { aim, claim, claims, createBoard, fight, isSharing, landScore, lordOf, oneSideLeft, ranking, shareOut, shared, sourceOf, targets, teamRanking, turnsFor, warTurn } from './board.js';

const HEAD_START = 1500; // настолько каждый следующий по сумме начинает делить землю позже
const TIMES = { aim: 12_000, cell: 3500, share: 4000, fight: 3700, eachFight: 1100, intro: 15_000 };
const RANDOM = (list) => list[Math.floor(Math.random() * list.length)];

/** Партия «Захвата» внутри комнаты. Ход: выбор целей (на войне), мини-раунд по треку от каждого, раздел или бои. */
export class Campaign {
  /** seats: кто играет, music: чьи треки звучат, teams: {id: команда} или null. */
  constructor(room, { seats, music, shuffle, teams = null }, times = {}) {
    this.room = room;
    this.times = { headStart: HEAD_START, ...TIMES, ...times };
    let order = shuffle(seats);
    if (teams) order = shuffle([...new Set(Object.values(teams))]).flatMap((n) => order.filter((id) => teams[id] === n)); // замки команды стоят рядом
    this.data = {
      board: createBoard(order, teams),
      stage: 'start', // start, intro, aim, tracks, share, fight
      perTurn: music.length,
      lineup: Array.from({ length: turnsFor(seats.length) }, () => shuffle(music)).flat(), // хозяин каждого трека партии
      sums: {},
      order: [], // места в последнем мини-раунде
    };
  }

  static restore(room, data, times = {}) {
    const campaign = Object.create(Campaign.prototype);
    return Object.assign(campaign, { room, data, times: { headStart: HEAD_START, ...TIMES, ...times } });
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
        this.openShare();
      } else {
        fight(board, data.sums);
        this.settle();
        data.stage = 'fight';
        this.show('fight', this.times.fight + this.times.eachFight * board.fights.length, () => room.nextRound(room.gameId));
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

  openShare() {
    this.data.stage = 'share';
    const { headStart, cell, share } = this.times;
    const most = Math.max(...Object.values(this.board.quota));
    this.show('share', headStart * this.board.ids.length + share + cell * most, () => this.closeShare());
  }

  /** Чем ниже сумма, тем позже можно брать землю. */
  waitMs(id) {
    return Math.max(0, this.startedAt + this.data.order.indexOf(id) * this.times.headStart - Date.now());
  }

  closeShare() {
    const { board, data } = this;
    while (!shared(board)) {
      for (const id of data.order) {
        const list = claims(board, id);
        if (list.length) claim(board, id, RANDOM(list));
      }
    }
    this.settle();
    this.room.nextRound(this.room.gameId);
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
      if (this.waitMs(p.id) > 150 || !claim(board, p.id, key)) return; // запас на задержку связи
      this.settle();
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
    if (room.phase === 'share' && here.every((id) => !board.quota[id])) this.closeShare();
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
    const picking = this.plays(p.id) && (phase === 'aim' ? targets(board, p.id) : phase === 'share' ? claims(board, p.id) : []);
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
      left: board.quota[p.id] ?? 0,
      waitMs: phase === 'share' && this.plays(p.id) ? this.waitMs(p.id) : 0,
      leftMs: ['intro', 'aim', 'share', 'fight'].includes(phase) ? Math.max(0, this.endsAt - Date.now()) : 0,
      fullMs: this.endsAt - this.startedAt || 0,
    };
  }
}
