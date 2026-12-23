// Профиль гостя на сервере игры: музыка, имя и котёнок по секретному коду. Почты и пароля нет, код и есть вход.

const URL = 'https://gamezus.shathardcore.workers.dev/profiles/';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 знака без похожих друг на друга I, O, 0 и 1

export const newCode = () => [...crypto.getRandomValues(new Uint8Array(10))].map((b) => LETTERS[b % 32]).join('');
/** Код можно ввести с пробелами, дефисом и маленькими буквами. Неверный даёт null. */
export function readCode(text) {
  const code = String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-HJ-NP-Z2-9]{10}$/.test(code) ? code : null;
}
export const showCode = (code) => `${code.slice(0, 5)}-${code.slice(5)}`;

/** status: 404 профиля нет, 409 ник занят, 429 слишком часто, 0 нет сети. */
export class ProfileError extends Error {
  constructor(status) {
    super(`profile: ${status}`);
    this.status = status;
  }
}

async function call(path, body, wait = 15_000) {
  // Без content-type браузер не делает лишний предварительный запрос
  const res = await fetch(URL + path, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(wait) }).catch(() => null);
  if (!res?.ok) throw new ProfileError(res?.status ?? 0);
  return res.json();
}
export const saveProfile = (code, data) => call('save', { code, data });
export const loadProfile = (code) => call('load', { code });
/** Свободен ли ник среди профилей. Если сервер молчит, играть это не мешает. */
export const isFree = (name, code) => call('name', { name, code }, 2500).then((r) => r.free !== false, () => true);
export const forgetProfile = (code) => call('forget', { code });

// ---------- содержимое ----------

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const picture = (v) => (typeof v === 'string' && v.length < 300 && /^https:\/\/([\w-]+\.)*(dzcdn\.net|deezer\.com)\//.test(v) ? v : null);
const id = (v) => (Number.isSafeInteger(v) && v > 0 ? v : 0);

/** Песня массивом, чтобы тысяча песен занимала мало места: [исполнитель, название, все исполнители, номер в Deezer]. */
const packTrack = (x) => [x.artist, x.title, x.artists && x.artists !== x.artist ? x.artists : 0, x.deezer ?? 0];
function openTrack(x) {
  const [artist, title] = list(x, 2).map((s) => text(s, 200));
  return artist && title ? { title, artist, artists: text(x[2], 300) || artist, ...(id(x[3]) && { deezer: x[3] }) } : null;
}

export const pack = ({ name, cat, visitor }) => ({
  v: 1, name, cat, artists: visitor.artists, tracks: visitor.tracks.map(packTrack),
  songs: visitor.list ? { total: visitor.list.total, found: visitor.list.songs.map(packTrack), wait: visitor.list.wait, votes: visitor.list.votes } : null,
});

/** Содержимое с сервера: {name, cat, visitor}. Берём только то, что понимаем, без музыки null. */
export function open(data) {
  const artists = list(data?.artists, 5).filter((a) => id(a?.id) && text(a.name, 200)).map((a) => ({ id: a.id, name: text(a.name, 200), picture: picture(a.picture) }));
  const tracks = (raw, max) => list(raw, max).map(openTrack).filter(Boolean);
  const songs = tracks(data?.songs?.found, 1000);
  const wait = list(data?.songs?.wait, 1000)
    .map((pairs) => list(pairs, 3).map((pair) => list(pair, 2).map((s) => text(s, 200))).filter(([x, y]) => x && y)).filter((pairs) => pairs.length);
  const votes = [0, 1].map((i) => id(data?.songs?.votes?.[i]));
  const total = Math.max(id(data?.songs?.total), songs.length + wait.length);
  if (!artists.length && !songs.length && !wait.length) return null;
  return {
    name: text(data.name, 20),
    cat: Number.isInteger(data.cat) && data.cat >= 0 ? data.cat : null,
    visitor: { artists, tracks: artists.length ? tracks(data.tracks, 300) : [], ...(songs.length + wait.length > 0 && { list: { total, wait, songs, votes } }) },
  };
}
