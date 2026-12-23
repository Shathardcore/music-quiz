// Общая таблица рекордов. Сервер один на Guezus и Gamezus, его код в репозитории gamezus, папка worker.
// Туда уходят введённое имя, очки и номер котёнка, а фото из Spotify только по выбору игрока. Музыка не уходит.

const URL = 'https://gamezus.shathardcore.workers.dev/records/';
const BOARD = /^(typed|cover|popular|(liked|similar|notes|artists|backwards)(-hard)?):(5|10|15|20|endless):(10|20|30)$|^higher:endless:(10|20|30)$/;
const isBoard = (board) => BOARD.test(board);
/** Все таблицы режима: с хардом и без, с любым числом раундов и секунд. Сервер сливает их в одну. */
export const boardsOf = (mode, endless) => [mode, `${mode}-hard`].flatMap((name) => (endless ? ['endless'] : [5, 10, 15, 20])
  .flatMap((rounds) => [10, 20, 30].map((time) => `${name}:${rounds}:${time}`))).filter(isBoard);

async function call(path, body) {
  const res = await fetch(URL + path, {
    method: 'POST',
    // Без content-type браузер не делает лишний предварительный запрос
    body: JSON.stringify({ game: 'guezus', ...body }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`records ${path}: ${res.status}`);
  return res.json();
}

/** Какие рекорды ещё не в таблице. sent: что и с какой карточкой {name, avatar, photo} отправлено в прошлый раз. */
export function unsent(best, sent, card) {
  const renamed = ['name', 'avatar', 'photo'].some((k) => (sent?.[k] ?? null) !== (card[k] ?? null));
  return Object.entries(best ?? {}).filter(([board, score]) => isBoard(board) && score > 0 && (renamed || sent.best[board] !== score));
}

/** store: хранилище из app.js. Ключ игрока секретный: по нему сервер узнаёт, чьи строки менять. */
export function createRecords(store) {
  const joined = () => Boolean(store.get('recordsKey'));

  let queue = Promise.resolve();
  /** Отправляет новые рекорды. Неотправленные уйдут в следующий раз. */
  function sync(card) {
    const run = async () => {
      if (!joined()) return;
      const best = store.get('records2');
      const list = unsent(best, store.get('recordsSent'), card);
      if (!list.length) return;
      const rounds = store.get('recordRounds') ?? {};
      const records = list.map(([board, score]) => ({ board, score, rounds: rounds[board] }));
      for (let i = 0; i < records.length; i += 40) await call('save', { key: store.get('recordsKey'), ...card, records: records.slice(i, i + 40) }); // больше сервер за раз не берёт
      store.set('recordsSent', { ...card, best });
    };
    return (queue = queue.catch(() => {}).then(run));
  }

  return {
    joined,
    sync,
    join(card) {
      if (!joined()) store.set('recordsKey', [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''));
      return sync(card);
    },
    async forget() {
      await queue.catch(() => {});
      await call('forget', { key: store.get('recordsKey') });
      store.set('recordsKey', null);
      store.set('recordsSent', null);
    },
    /** Лучшие в режиме, у игрока одна строка. boards в ответе: [[таблица, игроков]] по всей игре. */
    top: (mode, endless) => call('top', { boards: boardsOf(mode, endless), key: store.get('recordsKey') ?? undefined }),
  };
}
