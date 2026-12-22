// Память о комнате: где сидел игрок (seat) и снимок игры ведущего, чтобы вернуться после обновления или закрытия вкладки.

const KEEP_MS = 3 * 3600_000;
const DAY_MS = 24 * 3600_000;

// ---------- место игрока ----------

const parse = (text) => {
  try { return JSON.parse(text); } catch { return null; }
};
const read = (storage) => {
  try {
    const seat = parse(globalThis[storage].getItem('seat'));
    return seat && Date.now() - seat.at < KEEP_MS ? seat : null;
  } catch { return null; }
};
const erase = (storage, id) => {
  try {
    if (parse(globalThis[storage].getItem('seat'))?.id === id) globalThis[storage].removeItem('seat');
  } catch { /* приватный режим */ }
};

/** seat: {role: 'host' | 'guest' | 'solo', id, code, name}. В sessionStorage место этой вкладки, в localStorage последнее в браузере. */
export function saveSeat(seat) {
  const text = JSON.stringify({ ...seat, at: Date.now() });
  for (const storage of ['sessionStorage', 'localStorage']) {
    try { globalThis[storage].setItem('seat', text); } catch { /* приватный режим */ }
  }
}

export const tabSeat = () => read('sessionStorage');

/** Место закрытой вкладки. Если его держит другая открытая вкладка, вернуться туда нельзя. */
export async function freeSeat() {
  const seat = read('localStorage');
  if (!seat || seat.id === claimed) return seat;
  const held = (await globalThis.navigator?.locks?.query())?.held ?? [];
  return held.some((lock) => lock.name === lockName(seat.id)) ? null : seat;
}

/** Игрок вышел сам: возвращаться некуда. onlyTab: место занял другой, помнить его здесь не нужно. */
export function dropSeat(id, onlyTab = false) {
  erase('sessionStorage', id);
  if (!onlyTab) erase('localStorage', id);
}

// ---------- один игрок, одна вкладка ----------

let claimed = null;
let release = () => {};
const lockName = (id) => `guezus-${id}`;

/** Закрепляет id игрока за вкладкой. false: он уже занят другой вкладкой, например эта открыта копированием. */
export async function claim(id) {
  if (id === claimed) return true;
  const { locks } = navigator;
  const attempt = () => new Promise((resolve) => {
    locks.request(lockName(id), { ifAvailable: true }, (lock) => {
      if (!lock) {
        resolve(false);
        return null;
      }
      release();
      claimed = id;
      resolve(true);
      return new Promise((done) => (release = done));
    }).catch(() => resolve(true));
  });
  if (!locks) return true;
  // При обновлении страницы прежняя отпускает место не мгновенно.
  for (let i = 0; i < 8; i++) {
    if (await attempt()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

// ---------- снимок комнаты ведущего ----------
// Общий пул бывает больше предела localStorage, поэтому IndexedDB. Ключ [id ведущего, 'room' | 'pool'].

let opening = null;
function store(mode) {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('guezus', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('games');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening.then((db) => db.transaction('games', mode).objectStore('games'));
}
const result = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const quiet = (promise) => promise.catch((e) => console.warn('save', e)); // без снимка игра работает, только вернуться нельзя

export const saveGame = (id, part, value) => quiet(store('readwrite').then((games) => result(games.put({ at: Date.now(), value }, [id, part]))));

export const dropGame = (id) => quiet(store('readwrite').then((games) => result(games.delete(IDBKeyRange.bound([id], [id, []])))));

export async function loadGame(id) {
  const [room, pool] = await quiet(store('readonly').then((games) => Promise.all(['room', 'pool'].map((part) => result(games.get([id, part])))))) ?? [];
  return room ? { room: room.value, pool: pool?.value ?? null } : null;
}

/** Снимки брошенных игр не копятся. */
export const cleanGames = () => quiet(store('readwrite').then((games) => {
  const request = games.openCursor();
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor) return;
    if (Date.now() - cursor.value.at > DAY_MS) cursor.delete();
    cursor.continue();
  };
}));
