// Вход через Google и лайки YouTube Music. Всё происходит в браузере игрока: токен живёт около часа,
// Google не выдаёт страницам без сервера ключ для продления, поэтому «Обновить» снова открывает вход.

import { t } from './i18n.js';
import { norm } from './music.js';

const API = 'https://www.googleapis.com/youtube/v3';
const SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
const MAX_PAGES = 20; // до 1000 треков, как у Spotify
const KEEP = 30 * 24 * 3600 * 1000; // правила YouTube разрешают хранить данные игрока не дольше 30 дней
const PENDING = 'youtube-login';
const SESSION = 'youtube-session';
const LIKES = 'youtube';

export class YoutubeError extends Error {}

const read = (key) => {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
};

/** Уводит на страницу входа Google. returnTo: код комнаты, в которую игрока позвали. */
export function login(clientId, returnTo) {
  const state = crypto.randomUUID();
  localStorage.setItem(PENDING, JSON.stringify({ state, returnTo }));
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: clientId,
    response_type: 'token',
    redirect_uri: location.origin + location.pathname,
    scope: SCOPE,
    state,
  })}`);
}

/** Google возвращает ответ после решётки. Код комнаты там же, но в нём нет знака «=». */
export const isReturn = (hash) => /[#&]state=/.test(hash) && /[#&](access_token|error)=/.test(hash);

/** Возвращает {returnTo, token} или {returnTo, error}. */
export function finishLogin(hash) {
  const answer = new URLSearchParams(hash.slice(1));
  const pending = read(PENDING);
  localStorage.removeItem(PENDING);
  const returnTo = /^[A-Z0-9]{5}$/.test(pending?.returnTo) ? pending.returnTo : '';
  if (!pending || answer.get('state') !== pending.state) return { returnTo, error: t('loginUnfinished') };
  const token = answer.get('access_token');
  // Google позволяет войти, но снять галочку с доступа к YouTube.
  if (!token || !(answer.get('scope') ?? '').split(' ').includes(SCOPE)) return { returnTo, error: t('loginDenied') };
  localStorage.setItem(SESSION, JSON.stringify(token));
  return { returnTo, token };
}

/** Сохранённые лайки или null. Просроченные удаляются. */
export function savedLikes() {
  const saved = read(LIKES);
  if (saved?.tracks && Date.now() - saved.at < KEEP) return saved.tracks;
  localStorage.removeItem(LIKES);
  return null;
}
export const saveLikes = (tracks) => localStorage.setItem(LIKES, JSON.stringify({ tracks, at: Date.now() }));

/** Удаляет лайки из браузера и отзывает доступ, пока токен ещё действует. */
export function forget() {
  const token = read(SESSION);
  for (const key of [LIKES, SESSION]) localStorage.removeItem(key);
  if (!token) return;
  fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', mode: 'no-cors', body: new URLSearchParams({ token }) }).catch(() => {});
}

async function api(token, path, params) {
  const res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
  const body = await res?.json().catch(() => null);
  if (res?.ok && body) return body;
  const reason = body?.error?.errors?.[0]?.reason ?? '';
  if (/quota|rateLimit/i.test(reason)) throw new YoutubeError(t('youtubeQuota'));
  const error = new YoutubeError(t('youtubeDown'));
  error.status = res?.status;
  throw error;
}

async function pages(token, path, params, onPage) {
  let pageToken;
  for (let n = 0; n < MAX_PAGES; n++) {
    const body = await api(token, path, { part: 'snippet', maxResults: 50, ...params, ...(pageToken && { pageToken }) });
    onPage(body.items ?? []);
    pageToken = body.nextPageToken;
    if (!pageToken) return;
  }
}

/** Лайки YouTube Music. Плейлист LM в документации не описан, поэтому запасной путь: все лайки YouTube из раздела «Музыка». */
export async function fetchLikes(token, onProgress = () => {}) {
  let tracks = [];
  const add = (items) => {
    tracks.push(...toTracks(items));
    onProgress(tracks.length);
  };
  try {
    await pages(token, 'playlistItems', { playlistId: 'LM' }, add);
  } catch (e) {
    if (![400, 403, 404].includes(e.status)) throw e;
  }
  if (!tracks.length) {
    tracks = [];
    await pages(token, 'videos', { myRating: 'like' }, (items) => add(items.filter((i) => i.snippet?.categoryId === '10')));
  }
  return tracks;
}

const JUNK = /\s*[([](?=[^)\]]*(?:official|video|audio|lyric|visuali[sz]er|\bm\/?v\b|\bh[dq]\b|\b4k\b|клип|кліп|премьера|прем'єра|відео|видео|аудио|аудіо|текст))[^)\]]*[)\]]/gi;
const FEAT = /\s+[([]?(?:feat|ft)\.?\s+([^)\]]+)[)\]]?.*$/i;

/** «TaylorSwiftVEVO» → «Taylor Swift» */
const channelArtist = (channel) => channel.replace(/ - Topic$/, '')
  .replace(/^(\S+)VEVO$/, (_, name) => name.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2'))
  .replace(/\s+(official|channel)$/i, '').trim();

/** Название видео разбирается на артиста и песню: своих полей для них у YouTube нет. */
export function toTracks(items) {
  return (items ?? []).flatMap(({ kind, snippet }) => {
    // В плейлисте channelTitle это хозяин плейлиста. У удалённых видео автора нет.
    const channel = kind === 'youtube#playlistItem' ? snippet?.videoOwnerChannelTitle : snippet?.channelTitle;
    if (!snippet?.title || !channel) return [];

    // Треки от лейблов: «Provided to YouTube by …», затем строка «Песня · Артист · Артист».
    const lines = (snippet.description ?? '').split('\n').filter((l) => l.trim());
    const names = /^Provided to YouTube/.test(lines[0] ?? '') ? lines[1]?.split(' · ').slice(1).map((s) => s.trim()).filter(Boolean) : [];
    if (names?.length) return [{ title: snippet.title, artist: names[0], artists: names.join(', ') }];
    const owner = channelArtist(channel);
    if (channel.endsWith(' - Topic')) return [{ title: snippet.title, artist: owner, artists: owner }];

    const name = snippet.title.replace(JUNK, '').split(' | ')[0].trim();
    const [, left, right] = name.match(/^(.+?)\s+[-–—]\s+(.+)$/) ?? [];
    let artists = left ?? owner;
    let title = right ?? name;
    if (left && norm(right) === norm(owner)) [artists, title] = [right, left];
    const invited = title.match(FEAT)?.[1];
    title = title.replace(FEAT, '').replace(/^["«“](.+)["»”]$/, '$1').trim();
    const artist = left ? artists.split(/,\s|\s(?:feat|ft)\.?\s|\s[&x×]\s/i)[0].trim() : artists;
    if (!title || !artist) return [];
    return [{ title, artist, artists: [artists.replace(/\s(?:feat|ft)\.?\s/i, ', '), invited].filter(Boolean).join(', ') }];
  });
}
