// Общая таблица рекордов. Сервер один на Guezus и Gamezus, его код в репозитории gamezus, папка worker.
// Участвуют все, кто не убрал себя. Туда уходят введённое имя, очки и номер котёнка, а фото из Spotify только по выбору игрока. Музыка не уходит.

const URL = 'https://gamezus.shathardcore.workers.dev/records/';
const BOARD = /^(typed|cover|popular|voice|(liked|similar|notes|artists|backwards)(-hard|-typed)?):(5|10|15|20|endless):(10|20|30)$|^higher:endless:(10|20|30)$/;
const isBoard = (board) => BOARD.test(board);
const SONGS = ['liked', 'similar', 'backwards', 'notes', 'artists']; // угадывают трек по звуку
/**
 * Доска партии. «-hard» осталось от прежнего рубильника: варианты одного артиста теперь всегда, и старые такие рекорды
 * сравнимы с новыми. Доски тех же режимов без «-hard» набраны с простыми вариантами и больше не показываются.
 */
export const boardOf = ({ mode, typed, rounds, seconds }) => `${mode}${typed ? '-typed' : SONGS.includes(mode) ? '-hard' : ''}:${rounds}:${seconds}`;
export const withBonus = (score) => Math.round(score * 1.2);

/** Таблица, куда идёт результат: режим, «higher», «endless» (одна на все режимы) или null, если партия не в зачёт. */
export function tableOf(board) {
  const [kind, rounds, time] = board.split(':');
  if (!isBoard(board) || time !== '20' || SONGS.includes(kind)) return null;
  if (kind === 'higher') return 'higher';
  if (rounds === 'endless') return 'endless';
  // «По памяти» раньше был режимом на лайках
  return rounds !== '10' ? null : kind === 'typed' ? 'liked' : kind.split('-')[0];
}
export const TABLES = [...SONGS, 'cover', 'popular', 'higher', 'voice', 'endless'];
/** Доски сервера, из которых складывается таблица. */
export const boardsOf = (table) => ['higher', 'typed', 'cover', 'popular', 'voice', ...SONGS.flatMap((k) => [`${k}-hard`, `${k}-typed`])]
  .flatMap((k) => [`${k}:10:20`, `${k}:endless:20`]).filter((board) => tableOf(board) === table);

/** Прежние рекорды режима «По памяти» получают тот же множитель, что и рубильник. Возвращает новое содержимое или null. */
export function withOldTyped(best) {
  const moved = Object.entries(best ?? {}).filter(([board]) => board.startsWith('typed:'))
    .map(([board, score]) => [`liked-${board}`, withBonus(score)]).filter(([board, score]) => !(best[board] >= score));
  return moved.length ? { ...best, ...Object.fromEntries(moved) } : null;
}

const AGAIN = [600, 2000]; // паузы перед повторами, когда связи с сервером нет
async function call(path, body) {
  for (let tries = 0; ; tries++) {
    try {
      const res = await fetch(URL + path, {
        method: 'POST',
        // Без content-type браузер не делает лишний предварительный запрос
        body: JSON.stringify({ game: 'guezus', ...body }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return await res.json();
      throw Object.assign(new Error(`records ${path}: ${res.status}`), { final: res.status < 500 });
    } catch (e) {
      if (e.final || e.name === 'TimeoutError' || tries === AGAIN.length) throw e;
    }
    await new Promise((resolve) => setTimeout(resolve, AGAIN[tries]));
  }
}

/** Какие рекорды ещё не в таблице. sent: что и с какой карточкой {name, avatar, photo} отправлено в прошлый раз. */
export function unsent(best, sent, card) {
  const renamed = ['name', 'avatar', 'photo'].some((k) => (sent?.[k] ?? null) !== (card[k] ?? null));
  return Object.entries(best ?? {}).filter(([board, score]) => tableOf(board) && score > 0 && (renamed || sent.best[board] !== score));
}

/**
 * Сервер узнаёт игрока по ключу, а ключ свой у каждого браузера и телефона. Одно и то же фото Spotify это один человек,
 * поэтому остаётся его лучшая строка. По нику не объединяем: он может совпасть у разных людей.
 */
export function onePerPerson({ rows, me, total, ...rest }) {
  const best = new Map();
  const kept = [];
  for (const row of rows) {
    const same = row.photo && best.get(row.photo);
    if (same) {
      same.me ||= row.me;
      continue;
    }
    const mine = { ...row, place: kept.length + 1 };
    kept.push(mine);
    if (row.photo) best.set(row.photo, mine);
  }
  const hidden = rows.length - kept.length;
  if (me?.photo && best.has(me.photo)) best.get(me.photo).me = true;
  return { ...rest, rows: kept, me: kept.find((r) => r.me) ?? (me && { ...me, place: me.place - hidden }), total: total - hidden };
}

/**
 * store: хранилище из app.js. recordsKey: секретный ключ игрока, по нему сервер узнаёт, чьи строки менять.
 * recordsOut: игрок убрал себя. recordsSeen: игрок уже видел, что результаты попадают в общую таблицу, раньше ничего не уходит.
 */
export function createRecords(store) {
  const joined = () => !store.get('recordsOut');
  if (store.get('recordsKey')) store.set('recordsSeen', true); // участвовал, когда для этого нужно было нажать кнопку

  // Всё, что меняет ключ, идёт по очереди, в том числе между вкладкой и установленным приложением: у них одно хранилище.
  // Иначе ключей могло стать два, и строка с первым навсегда оставалась в таблице вторым «я».
  let queue = Promise.resolve();
  const inTurn = (run) => (queue = queue.catch(() => {}).then(() => (navigator.locks ? navigator.locks.request('guezus-records', run) : run())));

  /** Отправляет новые рекорды. Неотправленные уйдут в следующий раз. */
  async function save(card) {
    if (!joined() || !store.get('recordsSeen')) return;
    const best = store.get('records2');
    const list = unsent(best, store.get('recordsSent'), card);
    if (!list.length) return;
    if (!store.get('recordsKey')) store.set('recordsKey', [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''));
    const rounds = store.get('recordRounds') ?? {};
    const records = list.map(([board, score]) => ({ board, score, rounds: rounds[board] }));
    for (let i = 0; i < records.length; i += 40) await call('save', { key: store.get('recordsKey'), ...card, records: records.slice(i, i + 40) }); // больше сервер за раз не берёт
    store.set('recordsSent', { ...card, best });
  }
  async function erase() {
    if (store.get('recordsKey')) await call('forget', { key: store.get('recordsKey') });
    store.set('recordsKey', null);
    store.set('recordsSent', null);
  }

  return {
    joined,
    seen: () => store.set('recordsSeen', true),
    sync: (card) => inTurn(() => save(card)),
    join: (card) => inTurn(async () => {
      if (joined()) return; // второе нажатие, пока шло первое
      await erase(); // прошлое удаление могло не дойти до сервера
      store.set('recordsOut', false);
      store.set('recordsSeen', true);
      await save(card);
    }),
    /** Новые результаты не уходят сразу, даже если сервер не ответил. Пока ключ на месте, удаление можно повторить. */
    forget() {
      store.set('recordsOut', true);
      return inTurn(() => (joined() ? undefined : erase()));
    },
    /** Лучшие в таблице, у игрока одна строка. boards в ответе: [[таблица, игроков]] по всей игре. */
    top: async (table) => onePerPerson(await call('top', { boards: boardsOf(table), key: store.get('recordsKey') ?? undefined })),
  };
}
