// Запасной путь, когда браузеры не могут соединиться напрямую: сообщения идут через публичные серверы MQTT.
// Всё зашифровано ключом из кода комнаты. Соединение повторяет часть DataConnection из PeerJS: on, send, close, open.

const BROKERS = globalThis.RELAY_URLS ?? ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const PART = 16_000; // знаков в одном пакете
const ALIVE_S = 120;
const HELLO_MS = 1500;
const REOPEN_MS = 3000;
const text = new TextEncoder();
const plain = new TextDecoder();
const randomId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');

class Emitter {
  handlers = {};
  on(event, fn) { (this.handlers[event] ??= []).push(fn); }
  emit(event, value) { this.handlers[event]?.forEach((fn) => fn(value)); }
}

const field = (bytes) => [bytes.length >> 8, bytes.length & 255, ...bytes];
function packet(head, ...parts) {
  let length = parts.reduce((sum, p) => sum + p.length, 0);
  const start = [head];
  do {
    const rest = length >> 7;
    start.push((length & 127) | (rest ? 128 : 0));
    length = rest;
  } while (length);
  const out = new Uint8Array(start.length + parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of [start, ...parts]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** MQTT 3.1.1 без подтверждений: одна подписка и отправка. on: {ready, message(bytes), close}. */
function mqtt(url, topic, on) {
  const socket = new WebSocket(url, 'mqtt');
  socket.binaryType = 'arraybuffer';
  let buffer = new Uint8Array(0);
  let closed = false;
  const ping = setInterval(() => socket.readyState === 1 && socket.send(packet(0xc0)), ALIVE_S * 300);
  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(ping);
    socket.close();
    on.close();
  };
  socket.onopen = () => socket.send(packet(0x10, field(text.encode('MQTT')), [4, 2, ALIVE_S >> 8, ALIVE_S & 255], field(text.encode(`gz${randomId()}`))));
  socket.onclose = close;
  socket.onerror = close;
  socket.onmessage = ({ data }) => {
    const joined = new Uint8Array(buffer.length + data.byteLength);
    joined.set(buffer);
    joined.set(new Uint8Array(data), buffer.length);
    buffer = joined;
    while (!closed && buffer.length > 1) {
      let length = 0;
      let at = 1;
      let byte;
      do {
        if (at >= buffer.length) return;
        byte = buffer[at];
        length += (byte & 127) * 128 ** (at - 1);
        at++;
      } while (byte & 128 && at < 5);
      if (buffer.length < at + length) return;
      const type = buffer[0] >> 4;
      const body = buffer.slice(at, at + length);
      buffer = buffer.slice(at + length);
      if (type === 2) {
        if (body[1]) close();
        else socket.send(packet(0x82, [0, 1], field(text.encode(topic)), [0]));
      } else if (type === 9) on.ready();
      else if (type === 3) on.message(body.slice(2 + body[0] * 256 + body[1]));
    }
  };
  return {
    publish: (to, bytes) => socket.readyState === 1 && socket.send(packet(0x30, field(text.encode(to)), bytes)),
    close,
  };
}

const rooms = new Map();
/** Адрес и ключ комнаты. Код в открытом виде на сервер не уходит. */
function secrets(code) {
  if (!rooms.has(code)) {
    rooms.set(code, (async () => {
      const base = await crypto.subtle.importKey('raw', text.encode(code), 'PBKDF2', false, ['deriveBits']);
      const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode('guezus'), iterations: 200_000 }, base, 384));
      return {
        path: `guezus/${[...bits.slice(32)].map((b) => b.toString(16).padStart(2, '0')).join('')}`,
        key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']),
      };
    })());
  }
  return rooms.get(code);
}

/** Подключение к серверу с шифрованием. Пакеты уходят и разбираются строго по очереди. */
async function channel(url, code, own, on) {
  const { path, key } = await secrets(code);
  let sending = Promise.resolve();
  let reading = Promise.resolve();
  const link = mqtt(url, `${path}/${own}`, {
    ready: on.ready,
    close: on.close,
    message: (bytes) => {
      reading = reading.then(async () => {
        const open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
        on.packet(JSON.parse(plain.decode(open)));
      }).catch((e) => console.warn('relay', e));
    },
  });
  return {
    send(to, data) {
      sending = sending.then(async () => {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, text.encode(JSON.stringify(data))));
        const bytes = new Uint8Array(12 + sealed.length);
        bytes.set(iv);
        bytes.set(sealed, 12);
        link.publish(`${path}/${to}`, bytes);
      });
    },
    close: () => sending.then(link.close),
  };
}

class RelayConnection extends Emitter {
  open = false;
  #parts = [];
  #post;

  constructor(post) {
    super();
    this.#post = post;
  }

  send(msg) {
    const json = JSON.stringify(msg);
    for (let at = 0; at < json.length; at += PART) this.#post({ kind: 'data', part: json.slice(at, at + PART), last: at + PART >= json.length });
  }

  take({ kind, part, last }) {
    if (kind === 'end') this.shut();
    if (kind !== 'data' || !this.open) return;
    this.#parts.push(part);
    if (!last) return;
    const json = this.#parts.join('');
    this.#parts = [];
    this.emit('data', JSON.parse(json));
  }

  start() {
    if (this.open) return;
    this.open = true;
    this.emit('open');
  }

  shut() {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }

  close() {
    if (this.open) this.#post({ kind: 'end' });
    this.shut();
  }
}

/** Ведущий ждёт игроков на всех серверах сразу. on: {ready, connection}. */
export function listen(code, on) {
  let closed = false;
  const links = new Map();
  const open = async (url) => {
    if (closed) return;
    const guests = new Map();
    const again = () => {
      links.delete(url);
      guests.forEach((conn) => conn.shut());
      if (!closed) setTimeout(open, REOPEN_MS, url);
    };
    try {
      const link = await channel(url, code, 'host', {
        ready: on.ready,
        close: again,
        packet(msg) {
          const { from } = msg;
          if (typeof from !== 'string' || !/^[0-9a-f]{16}$/.test(from)) return;
          if (msg.kind === 'hello') {
            if (!guests.has(from)) {
              const conn = new RelayConnection((data) => link.send(from, data));
              guests.set(from, conn);
              conn.on('close', () => guests.delete(from));
              conn.start();
              on.connection(conn);
            }
            link.send(from, { kind: 'welcome' });
          } else guests.get(from)?.take(msg);
        },
      });
      if (closed) link.close();
      else links.set(url, { link, guests });
    } catch (e) {
      console.warn('relay', e);
    }
  };
  BROKERS.forEach(open);
  return {
    close() {
      closed = true;
      links.forEach(({ link, guests }) => {
        [...guests.values()].forEach((conn) => conn.close());
        link.close();
      });
    },
  };
}

/** Игрок зовёт ведущего через все серверы. Событие open у соединения значит, что ведущий ответил. */
export function dial(code) {
  return BROKERS.map((url) => {
    const from = randomId();
    let link = null;
    let hello;
    let over = false;
    const conn = new RelayConnection((data) => link?.send('host', { ...data, from }));
    const finish = () => {
      over = true;
      clearInterval(hello);
      link?.close();
    };
    conn.on('open', () => clearInterval(hello));
    conn.on('close', finish);
    const close = conn.close.bind(conn);
    conn.close = () => {
      close();
      finish();
    };
    channel(url, code, from, {
      ready() {
        const call = () => link?.send('host', { kind: 'hello', from });
        call();
        hello = setInterval(call, HELLO_MS);
      },
      close: () => conn.shut(),
      packet: (msg) => (msg.kind === 'welcome' ? !over && conn.start() : conn.take(msg)),
    }).then((ready) => {
      link = ready;
      if (over) link.close();
    }).catch((e) => console.warn('relay', e));
    return conn;
  });
}
