// Вход через Spotify (Authorization Code + PKCE) и чтение лайков. Всё происходит в браузере игрока:
// токен живёт только до конца загрузки, никому не передаётся.

const PAGE = 50;
const MAX_PAGES = 20; // до 1000 треков на игрока, чтобы не выбрать квоту Spotify
const PARALLEL = 3;
const PENDING = 'spotify-login';

export class SpotifyError extends Error {}

const random = (bytes) => base64url(crypto.getRandomValues(new Uint8Array(bytes)));

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

const redirectUri = () => location.origin + location.pathname;

/** Уводит на страницу входа Spotify. returnTo: код комнаты, в которую игрока позвали. */
export async function login(clientId, returnTo) {
  const verifier = random(48);
  const state = random(16);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  // localStorage, а не sessionStorage: на телефоне вход иногда возвращается в новую вкладку.
  localStorage.setItem(PENDING, JSON.stringify({ verifier, state, returnTo }));
  location.assign(`https://accounts.spotify.com/authorize?${new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri(),
    scope: 'user-library-read',
    state,
    code_challenge_method: 'S256',
    code_challenge: base64url(new Uint8Array(digest)),
  })}`);
}

/** Завершает вход, когда Spotify вернул игрока с ?code=… Возвращает {returnTo, token} или {returnTo, error}. */
export async function finishLogin(clientId, query) {
  let pending = null;
  try { pending = JSON.parse(localStorage.getItem(PENDING)); } catch { /* повреждено */ }
  localStorage.removeItem(PENDING);
  const returnTo = /^[A-Z0-9]{5}$/.test(pending?.returnTo) ? pending.returnTo : '';
  if (!pending || query.get('state') !== pending.state) return { returnTo, error: 'Вход не завершился. Попробуй ещё раз.' };
  if (query.get('error')) return { returnTo, error: 'Без доступа к лайкам играть не получится. Войди ещё раз и разреши его.' };
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      grant_type: 'authorization_code',
      code: query.get('code') ?? '',
      redirect_uri: redirectUri(),
      code_verifier: pending.verifier,
    }),
  }).catch(() => null);
  const body = await res?.json().catch(() => null);
  if (!res?.ok || !body?.access_token) return { returnTo, error: 'Spotify не подтвердил вход. Попробуй ещё раз.' };
  return { returnTo, token: body.access_token };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(token, path) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://api.spotify.com/v1${path}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
    if (res?.ok) return res.json();
    if (res?.status === 403) {
      throw new SpotifyError('Spotify тебя не пустил. Попроси владельца игры добавить твою почту Spotify в User Management. Если владелец ты, проверь, что у тебя активен Premium.');
    }
    if (res?.status === 429) {
      const body = await res.json().catch(() => null);
      if (JSON.stringify(body ?? '').includes('QUOTA_EXCEEDED')) throw new SpotifyError('Лимит запросов к Spotify исчерпан. Попробуй позже.');
    }
    const pause = res?.status === 429 ? Number(res.headers.get('Retry-After') ?? 2) : 1;
    if (attempt >= 2 || pause > 15 || res?.status === 401) throw new SpotifyError('Spotify сейчас не отвечает. Попробуй войти ещё раз чуть позже.');
    await wait(pause * 1000);
  }
}

export function toTracks(items) {
  return (items ?? []).flatMap(({ track: t }) => {
    const artist = t?.artists?.[0]?.name;
    if (!t?.name || !artist || t.is_local) return [];
    return [{ title: t.name, artist, isrc: t.external_ids?.isrc }];
  });
}

/** Лайки игрока. Если их больше тысячи, берёт случайные страницы со всей медиатеки. */
export async function fetchLikes(token, onProgress = () => {}) {
  const page = (n) => api(token, `/me/tracks?limit=${PAGE}&offset=${n * PAGE}`);
  const first = await page(0);
  const rest = Array.from({ length: Math.max(0, Math.ceil(first.total / PAGE) - 1) }, (_, i) => i + 1);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const queue = rest.slice(0, MAX_PAGES - 1);
  const tracks = toTracks(first.items);
  onProgress(tracks.length);
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (queue.length) {
      tracks.push(...toTracks((await page(queue.pop())).items));
      onProgress(tracks.length);
    }
  }));
  return tracks;
}
