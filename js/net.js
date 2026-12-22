// Комнаты без своего сервера: игра идёт во вкладке ведущего, остальные подключаются к ней напрямую (WebRTC).
// Публичный сервер PeerJS только знакомит браузеры друг с другом.
import { Room } from './game.js';
import { createMusic } from './music.js';

const PREFIX = 'chey-layk-';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PING_MS = 3000;
const SILENT_MS = 15_000;

const newPeer = (id) => new globalThis.Peer(id, globalThis.PEER_OPTIONS);
const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');

/** Следит, что собеседник жив: закрытая вкладка не всегда рвёт соединение сразу. */
function keepAlive(conn, onSilent) {
  let heard = Date.now();
  conn.on('data', () => (heard = Date.now()));
  const timer = setInterval(() => {
    if (Date.now() - heard > SILENT_MS) {
      clearInterval(timer);
      onSilent();
    } else if (conn.open) conn.send({ type: 'ping' });
  }, PING_MS);
  conn.on('close', () => clearInterval(timer));
  return () => clearInterval(timer);
}

function accept(room, conn) {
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
      const name = typeof msg.name === 'string' ? msg.name.replace(/\s+/g, ' ').trim().slice(0, 20) : '';
      if (room.join({ id: msg.id, name, send })) id = msg.id;
      else send({ type: 'error', text: 'Комната заполнена.' });
    }
  });
}

/** Создаёт комнату. on: {state, error}. Возвращает {send, close}. */
export function host({ id, name }, on) {
  let peer;
  let room = null;
  let closed = false;
  const open = () => {
    const code = newCode();
    peer = newPeer(PREFIX + code);
    peer.on('open', () => {
      if (room || closed) return;
      room = new Room(code, createMusic());
      room.join({ id, name, send: on.state });
    });
    peer.on('connection', (conn) => room && accept(room, conn));
    // Сервер знакомств отвалился: сама игра продолжается, но без него не войдут новые игроки.
    peer.on('disconnected', () => setTimeout(() => !closed && !peer.destroyed && peer.reconnect(), 2000));
    peer.on('error', (e) => {
      if (room || closed) return;
      peer.destroy();
      if (e.type === 'unavailable-id') open();
      else on.error('Не получилось создать комнату. Проверь интернет и попробуй ещё раз.');
    });
  };
  open();
  return {
    send: (msg) => room?.handle(id, msg),
    close() {
      closed = true;
      room?.close();
      peer.destroy();
    },
  };
}

/** Игра одному: та же комната, но без сети и приглашений. */
export function solo({ id, name }, on) {
  const room = new Room('', createMusic(), { solo: true });
  room.join({ id, name, send: on.state });
  return { send: (msg) => room.handle(id, msg), close: () => room.close() };
}

/** Входит в чужую комнату и переподключается, если связь прервалась. */
export function guest({ id, name, code }, on) {
  let peer = null;
  let conn = null;
  let closed = false;
  let joined = false;
  let attempt = 0;
  let timer;
  let stopPing = () => {};

  const stop = () => {
    clearTimeout(timer);
    stopPing();
    const old = peer;
    peer = null; // чтобы события закрытия старого соединения не запускали новый повтор
    old?.destroy();
  };
  const retry = (reason, limit = joined ? 6 : 2) => {
    if (closed) return;
    stop();
    if (attempt >= limit) {
      closed = true;
      on.error(reason);
      return;
    }
    if (joined && attempt === 0) on.lost();
    timer = setTimeout(open, Math.min(8000, 1000 * 2 ** attempt++));
  };
  function open() {
    const current = newPeer();
    peer = current;
    const fail = (reason, limit) => peer === current && retry(reason, limit);
    timer = setTimeout(() => fail('Не получилось соединиться с ведущим. Попробуй другую сеть, например мобильный интернет.'), 15_000);
    current.on('error', (e) => (e.type === 'peer-unavailable'
      ? fail('Комната не найдена. Проверь код: возможно, ведущий закрыл игру.', joined ? 2 : 0)
      : fail('Связь прервалась. Проверь интернет и попробуй ещё раз.')));
    current.on('open', () => {
      if (conn && conn.provider === current) return;
      conn = current.connect(PREFIX + code, { reliable: true });
      stopPing = keepAlive(conn, () => fail('Ведущий вышел из игры.'));
      conn.on('open', () => conn.send({ type: 'join', id, name }));
      conn.on('close', () => fail('Ведущий вышел из игры.'));
      conn.on('data', (msg) => {
        if (closed || peer !== current) return;
        if (msg.type === 'error' || msg.type === 'replaced') {
          closed = true;
          on.error(msg.type === 'error' ? msg.text : 'Игра открыта в другой вкладке.');
          stop();
        } else if (msg.type === 'state') {
          clearTimeout(timer);
          const again = attempt > 0 || !joined;
          joined = true;
          attempt = 0;
          on.state(msg, again);
        }
      });
    });
  }
  open();
  const send = (msg) => conn?.open && conn.send(msg);
  return {
    send,
    close() {
      send({ type: 'bye' });
      closed = true;
      stop();
    },
  };
}
