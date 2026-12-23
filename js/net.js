// Комнаты без своего сервера: игра идёт во вкладке ведущего, остальные подключаются к ней напрямую (WebRTC).
// Публичный сервер PeerJS только знакомит браузеры друг с другом. Если напрямую не вышло, помогает relay.js.
import { Room } from './game.js';
import { t } from './i18n.js';
import { createMusic } from './music.js';
import { dial, listen } from './relay.js';
import { cleanGames, dropGame, saveGame } from './save.js';

const PREFIX = 'chey-layk-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PING_MS = 3000;
const SILENT_MS = 15_000;
const JOIN_MS = 15_000; // сколько ждать ведущего
const NOT_FOUND_MS = 4000; // сервер знакомств комнату не знает: столько ещё ждём ответа по запасному пути
const GIVE_UP_MS = 180_000; // сколько пытаться вернуться после обрыва
const GOODBYE_MS = 500; // чтобы прощальное сообщение успело уйти
const RELAY_AFTER_MS = 3000; // сколько есть у прямого соединения, прежде чем включится запасной путь
const VERSION = new URL(import.meta.url).searchParams.get('v') ?? '';
// Серверы TURN из настроек PeerJS больше не существуют, поэтому свой список.
const PEER_OPTIONS = { config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] } };

const newPeer = (id) => new globalThis.Peer(id, globalThis.PEER_OPTIONS ?? PEER_OPTIONS);
const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');

/** Следит, что собеседник жив: закрытая вкладка не всегда рвёт соединение сразу. */
function keepAlive(conn, onSilent) {
  let heard = Date.now();
  conn.on('data', (msg) => {
    heard = Date.now();
    // Ответ нужен скрытой вкладке: таймеры в ней почти стоят, а сообщения приходят вовремя.
    if (msg?.type === 'ping') conn.send({ type: 'pong' });
  });
  const timer = setInterval(() => {
    if (Date.now() - heard > SILENT_MS) {
      clearInterval(timer);
      onSilent();
    } else if (conn.open) conn.send({ type: 'ping' });
  }, PING_MS);
  conn.on('close', () => clearInterval(timer));
  return () => clearInterval(timer);
}

function accept(room, conn, hostId) {
  let id = null;
  let gone = false;
  const send = (msg) => conn.open && conn.send(msg);
  const bye = () => {
    if (gone) return;
    gone = true;
    if (id) room.leave(id, send);
    conn.close();
  };
  keepAlive(conn, bye);
  conn.on('close', bye);
  conn.on('error', bye);
  conn.on('data', (msg) => {
    if (gone || !msg || typeof msg !== 'object') return;
    if (msg.type === 'bye') bye();
    else if (id) room.handle(id, msg);
    else if (msg.type === 'join' && typeof msg.id === 'string' && /^[\w-]{16,64}$/.test(msg.id)) {
      if (msg.v !== VERSION) {
        send({ type: 'error', key: 'oldVersion' });
        return;
      }
      send({ type: 'hello', v: VERSION });
      const name = typeof msg.name === 'string' ? msg.name.replace(/\s+/g, ' ').trim().slice(0, 20) : '';
      // Копия вкладки ведущего приходит с его же id. Это ещё один игрок, а не замена ведущему.
      const own = msg.id === hostId ? `${msg.id.slice(0, 60)}-2` : msg.id;
      if (room.join({ id: own, name, send })) id = own;
      else send({ type: 'error', key: 'roomFull' });
    }
  });
}

/** Ведущий и одиночная игра получают сообщения комнаты без сети. */
const deliver = (on) => (msg) => (msg.type === 'catalog' ? on.catalog(msg.tracks, msg.from) : on.state(msg));

/** Снимки игры ведущего уходят в хранилище браузера. */
const saver = (id, code) => (part, value) => saveGame(id, part, part === 'room' ? { ...value, code, v: VERSION } : value);
/** Снимок старой версии игры может не подойти к новому коду. */
export const isUsable = (saved) => saved?.room.v === VERSION;

/** Создаёт комнату или продолжает её из снимка saved. on: {state, catalog, error}. close: ведущий вышел сам, drop: страница закрывается. */
export function host({ id, name, saved = null }, on) {
  let peer;
  let relay;
  let relayReady = false;
  let room = null;
  let closed = false;
  let timer;
  const open = () => {
    const code = saved?.room.code ?? newCode();
    const start = () => {
      if (room || closed) return;
      clearTimeout(timer);
      room = new Room(code, createMusic(), { save: saver(id, code) });
      const me = { id, name, send: deliver(on) };
      if (saved) room.restore(saved.room, saved.pool, me);
      else room.join(me);
    };
    const connection = (conn) => room && accept(room, conn, id);
    const noPeer = () => {
      if (room || closed) return;
      if (relayReady) start();
      else on.error(t('roomFailed'));
    };
    relay = listen(code, { ready: () => (relayReady = true), connection });
    timer = setTimeout(noPeer, JOIN_MS);
    meet(code, start, connection);
    if (saved) start();
  };
  const meet = (code, start, connection) => {
    if (closed) return;
    try {
      peer = newPeer(PREFIX + code);
    } catch (e) {
      console.warn('peer', e);
      return;
    }
    peer.on('open', start);
    peer.on('connection', connection);
    // Сервер знакомств отвалился: сама игра продолжается, но без него не войдут новые игроки.
    peer.on('disconnected', () => setTimeout(() => !closed && !peer.destroyed && peer.reconnect(), 2000));
    peer.on('error', (e) => {
      if (closed || e.type !== 'unavailable-id') return;
      if (saved) { // сервер знакомств ещё помнит прежнюю вкладку, код менять нельзя
        peer.destroy();
        setTimeout(meet, 2000, code, start, connection);
        return;
      }
      if (room) return;
      clearTimeout(timer);
      relay.close();
      relayReady = false;
      peer.destroy();
      open();
    });
  };
  if (!saved) cleanGames();
  open();
  const drop = () => {
    closed = true;
    clearTimeout(timer);
    room?.close();
    relay.close();
    peer?.destroy();
  };
  return {
    send: (msg) => room?.handle(id, msg),
    drop,
    close() {
      closed = true;
      room?.dismiss();
      room?.close();
      dropGame(id);
      setTimeout(drop, GOODBYE_MS);
    },
  };
}

/** Игра одному: та же комната, но без сети и приглашений. */
export function solo({ id, name, saved = null }, on) {
  const room = new Room('', createMusic(), { solo: true, save: saver(id, '') });
  const me = { id, name, send: deliver(on) };
  if (saved) room.restore(saved.room, saved.pool, me);
  else {
    cleanGames();
    room.join(me);
  }
  const drop = () => room.close();
  return {
    send: (msg) => room.handle(id, msg),
    drop,
    close() {
      drop();
      dropGame(id);
    },
  };
}

/** Входит в чужую комнату и переподключается, если связь прервалась. back: игрок уже был в ней. on: {state, catalog, lost, error(текст, why)}. */
export function guest({ id, name, code, back = false }, on) {
  let conn = null; // выигравшее соединение
  let closed = false;
  let joined = back;
  let lostAt = back ? Date.now() : 0; // 0: связь есть
  let attempt = 0;
  let timer;
  let drop = () => {}; // закрывает всё, что открыла текущая попытка

  const stop = () => {
    clearTimeout(timer);
    drop();
    drop = () => {};
    conn = null;
  };
  const finish = (reason, why = 'lost') => {
    end();
    stop();
    on.error(reason, why);
  };
  const retry = (reason) => {
    if (closed) return;
    stop();
    if (!joined || (lostAt && Date.now() - lostAt > GIVE_UP_MS)) {
      finish(reason);
      return;
    }
    if (!lostAt) {
      lostAt = Date.now();
      on.lost();
    }
    timer = setTimeout(open, Math.min(5000, 1000 * 2 ** attempt++));
  };
  /** Сеть вернулась или игрок снова открыл вкладку: пробуем сразу и отсчитываем время заново. */
  const hurry = () => {
    if (!lostAt || document.visibilityState !== 'visible') return;
    lostAt = Date.now();
    attempt = 0;
    stop();
    open();
  };
  const end = () => {
    closed = true;
    removeEventListener('online', hurry);
    document.removeEventListener('visibilitychange', hurry);
  };
  addEventListener('online', hurry);
  document.addEventListener('visibilitychange', hurry);

  /** Одна попытка: прямой путь, а чуть позже и запасной. Остаётся тот, который открылся первым. */
  function open() {
    let over = false;
    let relays = null;
    let peer = null;
    let relayTimer;
    let stopPing = () => {};
    const fail = (reason) => !over && retry(reason);
    drop = () => {
      over = true;
      clearTimeout(relayTimer);
      stopPing();
      relays?.forEach((c) => c.close());
      peer?.destroy();
    };
    const use = (candidate) => {
      let greeted = false;
      candidate.on('open', () => {
        if (over || conn) return;
        conn = candidate;
        clearTimeout(relayTimer);
        relays?.forEach((c) => c !== conn && c.close());
        stopPing = keepAlive(conn, () => fail(t('hostLeft')));
        conn.send({ type: 'join', id, name, v: VERSION });
      });
      candidate.on('close', () => conn === candidate && fail(t('hostLeft')));
      candidate.on('data', (msg) => {
        if (over || conn !== candidate) return;
        if (msg.type === 'hello') greeted = msg.v === VERSION;
        else if (msg.type === 'error') finish(t(msg.key === 'oldVersion' ? 'oldVersion' : 'roomFull'));
        else if (msg.type === 'replaced') finish(t('otherTab'), 'replaced');
        else if (msg.type === 'closed') finish(t('hostLeft'), 'closed');
        else if (msg.type === 'catalog') on.catalog(msg.tracks, msg.from);
        else if (msg.type === 'state' && !greeted) finish(t('oldVersion')); // у ведущего открыта старая страница
        else if (msg.type === 'state') {
          clearTimeout(timer);
          const again = lostAt > 0 || !joined;
          joined = true;
          lostAt = 0;
          attempt = 0;
          on.state(msg, again);
        }
      });
    };
    const useRelays = () => {
      if (over || conn || relays) return;
      relays = dial(code);
      relays.forEach(use);
    };
    timer = setTimeout(() => fail(t('hostUnreachable')), JOIN_MS);
    relayTimer = setTimeout(useRelays, RELAY_AFTER_MS);
    try {
      peer = newPeer();
    } catch (e) {
      console.warn('peer', e);
      useRelays();
      return;
    }
    let called = false;
    peer.on('open', () => {
      if (called || over) return;
      called = true;
      use(peer.connect(PREFIX + code, { reliable: true }));
    });
    peer.on('error', (e) => {
      if (over || conn) return;
      useRelays();
      if (e.type !== 'peer-unavailable') return;
      clearTimeout(timer);
      timer = setTimeout(() => fail(t('roomNotFound')), NOT_FOUND_MS);
    });
  }
  open();
  const send = (msg) => conn?.open && conn.send(msg);
  const close = () => {
    send({ type: 'bye' });
    end();
    stop();
  };
  return { send, close, drop: close };
}
