// Общая таблица рекордов. Сервер один на Guezus и Gamezus, его код в репозитории gamezus, папка worker.
// Туда уходят только имя, номер котёнка и очки: ни музыки, ни фото и имён из Spotify и YouTube.

const URL = 'https://gamezus.shathardcore.workers.dev/records/';
const BOARD = /^(typed|(liked|similar|notes)(-hard)?):(5|10|15|20|endless):(10|20|30)$/;
export const isBoard = (board) => BOARD.test(board);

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

/** Какие рекорды ещё не в таблице. sent: что и под каким именем отправлено в прошлый раз. */
export function unsent(best, sent, name, avatar) {
  const renamed = sent?.name !== name || sent?.avatar !== avatar;
  return Object.entries(best ?? {}).filter(([board, score]) => isBoard(board) && score > 0 && (renamed || sent.best[board] !== score));
}

/** store: хранилище из app.js. Ключ игрока секретный: по нему сервер узнаёт, чьи строки менять. */
export function createRecords(store) {
  const joined = () => Boolean(store.get('recordsKey'));

  let queue = Promise.resolve();
  /** Отправляет новые рекорды. Неотправленные уйдут в следующий раз. */
  function sync(name, avatar) {
    const run = async () => {
      if (!joined()) return;
      const best = store.get('records2');
      const list = unsent(best, store.get('recordsSent'), name, avatar);
      if (!list.length) return;
      const rounds = store.get('recordRounds') ?? {};
      await call('save', { key: store.get('recordsKey'), name, avatar, records: list.map(([board, score]) => ({ board, score, rounds: rounds[board] })) });
      store.set('recordsSent', { name, avatar, best });
    };
    return (queue = queue.catch(() => {}).then(run));
  }

  return {
    joined,
    sync,
    join(name, avatar) {
      if (!joined()) store.set('recordsKey', [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''));
      return sync(name, avatar);
    },
    async forget() {
      await queue.catch(() => {});
      await call('forget', { key: store.get('recordsKey') });
      store.set('recordsKey', null);
      store.set('recordsSent', null);
    },
    top: (board) => call('top', { board, key: store.get('recordsKey') ?? undefined }),
  };
}
