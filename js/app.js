import { BRANDS } from './brands.js';
import { CAT_COUNT, catSvg } from './cats.js';
import { CLIENT_ID, GOOGLE_CLIENT_ID } from './config.js';
import { buzz, initFeel, tick, volumeKnob } from './feel.js';
import { FIGHT_START, castleSvg, createField, pointSvg, scissorsSvg } from './field.js';
import { LANGS, compact, getLang, number, setLang, t } from './i18n.js';
import { WORD, letterG, mark, wordmark } from './logo.js';
import { createMusic } from './music.js';
import { guest, host, isUsable, solo } from './net.js';
import { reverseClip } from './reverse.js';
import { ProfileError, forgetProfile, isFree, loadProfile, newCode, open as openData, pack, readCode, saveProfile, showCode } from './profile.js';
import { claim, dropSeat, freeSeat, loadGame, saveSeat, tabSeat } from './save.js';
import { boardOf, createRecords, tableOf, TABLES, withBonus, withOldTyped } from './records.js';
import { prepareSearch, searchTracks } from './search.js';
import { checkSongs, isReady, parseSongs, playable, readText } from './songlist.js';
import { SpotifyError, fetchExtras, fetchLikes, fetchPhoto, finishLogin, forgetSession, hasSession, login, refetchLikes, saveTrack } from './spotify.js';
import * as youtube from './youtube.js';

const app = document.getElementById('app');
const toastBox = document.getElementById('toast');
const MODES = ['liked', 'similar', 'backwards', 'notes', 'artists', 'cover', 'popular', 'voice', 'whose', 'conquest'];
const NO_DUEL = ['whose', 'conquest']; // владелец лайка там не угадывает, а у «Захвата» свои замки
const NO_TYPED = ['cover', 'popular', 'voice', 'whose', 'conquest']; // там нет строки ввода: одна обложка бывает у многих песен
const SOLO_MODES = MODES.filter((id) => !['whose', 'conquest'].includes(id));
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

// ---------- мелочи ----------

/** el('p.muted', {onclick}, 'текст', узел). Текст всегда вставляется как текст, не как HTML. */
function el(spec, ...rest) {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag);
  if (classes.length) node.className = classes.join(' ');
  for (const item of rest.flat()) {
    if (item === null || item === undefined || item === false) continue;
    if (item instanceof Node || typeof item !== 'object') node.append(item);
    else {
      for (const [k, v] of Object.entries(item)) {
        if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
        else if (typeof v === 'boolean' && k in node) node[k] = v;
        else node.setAttribute(k, v);
      }
    }
  }
  return node;
}

/** Узел с готовой SVG-картинкой из нашего кода. */
function drawing(spec, svg, label) {
  const node = el(spec, label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' });
  node.innerHTML = svg;
  return node;
}

/** Логотип: на любом экране ведёт на главную. */
function logoButton(spec, svg) {
  const node = el(spec, { type: 'button', 'aria-label': `Guezus, ${t('toHome').toLowerCase()}`, onclick: goHome });
  node.innerHTML = svg;
  return node;
}

let toastTimer;
function toast(text, stay = false, ms = 4500) {
  toastBox.textContent = text;
  clearTimeout(toastTimer);
  if (!stay) toastTimer = setTimeout(() => (toastBox.textContent = ''), ms);
}

const store = {
  get(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* приватный режим */ }
  },
};

let me = null; // id игрока в этой вкладке
function usePlayer(id) {
  me = id;
  try { sessionStorage.setItem('player', id); } catch { /* приватный режим */ }
}
function playerId() {
  try { me ??= sessionStorage.getItem('player'); } catch { /* приватный режим */ }
  if (!me) usePlayer([...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''));
  return me;
}
/** У копии вкладки тот же sessionStorage. Она становится новым игроком, а не отбирает место у первой. */
async function settlePlayer() {
  if (await claim(playerId())) return;
  dropSeat(me, true);
  me = null;
  try { sessionStorage.removeItem('player'); } catch { /* приватный режим */ }
  await claim(playerId());
}

// ---------- размер ----------

/** Если что-то шире экрана, телефон отдаляет страницу, и innerHeight растёт. Возвращаем настоящий размер. */
function measure() {
  const w = matchMedia('(pointer: coarse)').matches ? document.documentElement.clientWidth : innerWidth;
  const h = (innerHeight * w) / innerWidth;
  // iPhone сообщает установленному приложению высоту без строки состояния, пока оно не выросло (см. style.css).
  const whole = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  return { w, h: whole ? Math.max(h, document.documentElement.offsetHeight) : h };
}
let view = measure();
let fittedFor = ''; // экран, под который подобран масштаб
let scale = 1;

function setScale(value) {
  scale = value;
  document.documentElement.style.setProperty('--fit', value.toFixed(3));
}

/** На большом экране интерфейс растёт вместе с окном, телефоны не трогаем. */
function idealScale({ w, h }) {
  const within = (min, max, value) => Math.min(max, Math.max(min, value));
  if (w <= 760 || h <= 500) return 1;
  return w > 1180 ? within(0.88, 5, Math.min(w / 1360, h / 740)) : within(0.9, 1.25, Math.min(w / 900, h / 1000));
}

/** Если экран всё же выше окна, уменьшает его, чтобы не прокручивать. Пальцу совсем мельчить кнопки нельзя. */
function shrink() {
  const smallest = matchMedia('(pointer: coarse)').matches ? 0.72 : 0.55;
  for (let i = 0; i < 6 && scale > smallest; i++) {
    const extra = document.documentElement.scrollHeight / view.h;
    if (extra <= 1.001) return;
    setScale(Math.max(smallest, scale * Math.max(0.8, Math.min(0.99, 1 / extra))));
  }
}

/** Масштаб экрана name. Пока экран тот же, он только уменьшается: иначе интерфейс прыгал бы посреди игры. */
function fit(name) {
  if (name !== fittedFor) {
    fittedFor = name;
    setScale(idealScale(view));
  }
  shrink();
}
function refit() {
  const name = fittedFor;
  fittedFor = '';
  fit(name);
}
new ResizeObserver(shrink).observe(app); // вырос список
document.fonts.addEventListener('loadingdone', refit); // запасной шрифт шире, по нему размер вышел бы мельче
addEventListener('resize', () => {
  // Экранная клавиатура меняет только высоту, от неё интерфейс прыгать не должен.
  if (measure().w === view.w && matchMedia('(pointer: coarse)').matches && document.activeElement?.matches('input')) return;
  view = measure();
  refit();
});

// ---------- вкладки ----------

/** На телефоне экран делится на вкладки, на большом экране всё видно сразу. Части помечены data-page. */
const opened = {};
function pager(group, names) {
  opened[group] ??= Object.keys(names)[0];
  return el('div.seg.tabs', { role: 'group', 'data-group': group }, Object.entries(names).map(([id, text]) =>
    el('button', { type: 'button', 'data-tab': id, onclick: () => {
      opened[group] = id;
      showPage();
    } }, text)));
}
function showPage() {
  const tabs = app.querySelector('.tabs');
  if (!tabs) return;
  const current = opened[tabs.dataset.group];
  for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.tab === current));
  for (const part of app.querySelectorAll('[data-page]')) part.classList.toggle('tucked', part.dataset.page !== current);
  shrink();
}

// ---------- звук ----------

const audio = new Audio();
audio.preload = 'auto';
audio.volume = 0.5;
const canSetVolume = audio.volume === 0.5; // на iPhone громкость меняют только кнопки телефона
audio.volume = store.get('volume') ?? 0.7;
initFeel(() => (canSetVolume ? audio.volume : 0.7));
let loadedFor = 0;
let snippets = []; // таймеры коротких отрывков в режиме «С трёх нот»
let audioFailed = false;
const RATES = { fast: 1.6, slow: 0.65 }; // высота звука меняется вместе со скоростью, как у пластинки
let turning = false; // отрывок ещё разворачивается
let turned = null; // адрес развёрнутого отрывка
let nextClips = []; // остальные треки «Что популярнее», загружаются заранее

/** Браузеры разрешают звук только после нажатия, поэтому «разогреваем» плеер на кнопке входа. */
function unlockAudio() {
  audio.src = SILENCE;
  audio.play().catch(() => {});
}

/** Скорость отрывка. Смена адреса возвращает плеер к defaultPlaybackRate, поэтому задаём обе. */
function setRate(rate) {
  audio.preservesPitch = false;
  audio.webkitPreservesPitch = false;
  audio.defaultPlaybackRate = rate;
  audio.playbackRate = rate;
  audio.loop = rate > 1; // ускоренный отрывок короче раунда
}

function loadAudio(n, { audio: answer, kind, clips, picture, photos }) {
  const url = clips?.[0] ?? answer;
  if (loadedFor === n) return;
  loadedFor = n;
  for (const photo of photos ?? []) new Image().src = photo;
  audioFailed = false;
  turning = false;
  if (turned) URL.revokeObjectURL(turned);
  turned = null;
  const { twist } = state.settings;
  const reversed = kind === 'backwards' && twist === 'reverse';
  setRate(kind === 'backwards' ? RATES[twist] ?? 1 : 1);
  stopSnippets();
  audio.pause();
  const ready = () => loadedFor === n && send({ type: 'ready', n });
  setTimeout(ready, reversed ? 5500 : 2500); // iPhone может не загружать звук заранее, не держим из-за него остальных
  audio.oncanplaythrough = null;
  audio.onerror = null;
  if (kind === 'cover') { // звук только после ответа, ждём картинку
    const image = new Image();
    image.onload = ready;
    image.onerror = ready;
    image.src = picture;
    audio.src = url;
    return;
  }
  nextClips = (clips ?? []).slice(1).map((clip) => new Audio(clip));
  audio.oncanplaythrough = ready;
  audio.onerror = () => {
    if (loadedFor !== n) return;
    audioFailed = true;
    ready();
  };
  if (reversed) {
    turning = true;
    reverseClip(url).then((clip) => {
      if (loadedFor !== n || !turning) {
        URL.revokeObjectURL(clip);
        return;
      }
      turning = false;
      turned = clip;
      audio.src = clip;
      audio.load();
      if (state?.phase === 'play') playAudio();
    }, (e) => {
      console.warn(e);
      if (loadedFor !== n || !turning) return;
      turning = false;
      audioFailed = true;
      ready();
      if (state?.phase === 'play') playAudio();
    });
    return;
  }
  audio.src = url;
  audio.load();
}

/** Меняет отрывок посреди раунда. */
function switchAudio(url) {
  turning = false;
  audioFailed = false;
  audio.pause();
  audio.src = url;
  playAudio();
}

function playAudio() {
  if (turning) return; // заиграет, когда развернётся
  if (audioFailed) {
    toast(t('clipFailed'));
    return;
  }
  audio.play().then(() => soundButton(false), (e) => {
    if (e.name === 'NotAllowedError') soundButton(true);
  });
}

function stopSnippets() {
  snippets.forEach(clearTimeout);
  snippets = [];
}

/** Четыре подхода с начала трека: 1, 2, 4 и 8 секунд, но не дольше своей четверти раунда. */
function playSnippets(leftMs) {
  stopSnippets();
  const slot = (state.settings.seconds * 1000) / 4;
  const passed = state.settings.seconds * 1000 - leftMs;
  [1000, 2000, 4000, 8000].forEach((length, i) => {
    const start = i * slot - passed;
    if (start < -slot) return;
    snippets.push(setTimeout(() => {
      audio.currentTime = 0;
      playAudio();
    }, Math.max(0, start)));
    snippets.push(setTimeout(() => audio.pause(), Math.max(0, start + Math.min(length, slot - 500))));
  });
}

/** «Что популярнее»: половину раунда звучит первый вариант, половину второй. Звучащий отмечен. */
/** Пластинка, поделённая на части по числу треков. Нажатие на часть включает её трек. Первая часть слева от верха, дальше по часовой. */
function sectors(clips) {
  const step = 360 / clips.length;
  const at = (angle, r) => [50 + r * Math.sin(angle * Math.PI / 180), 50 - r * Math.cos(angle * Math.PI / 180)].map((v) => v.toFixed(2));
  const starts = clips.map((_, i) => (i - 1) * step);
  const art = el('div.cutart', { 'aria-hidden': 'true' });
  art.innerHTML = `<svg viewBox="0 0 100 100">${starts.map((a) => `<path d="M${at(a, 45)}A45 45 0 0 1 ${at(a + step, 45)}L${at(a + step, 21.5)}A21.5 21.5 0 0 0 ${at(a, 21.5)}z"/>`).join('')}</svg>`;
  return el('div.cuts', {
    onclick: (e) => {
      const box = e.currentTarget.getBoundingClientRect();
      const angle = Math.atan2(e.clientX - box.x - box.width / 2, box.y + box.height / 2 - e.clientY) * 180 / Math.PI;
      const i = e.target.closest('button')?.dataset.cut ?? (Math.floor(((angle + 360) % 360) / step) + 1) % clips.length;
      buzz(8);
      stopSnippets(); // дальше треки выбирает сам игрок
      soundOut(clips, Number(i));
    },
  }, art, starts.map((a, i) => {
    const [left, top] = at(a + step / 2, 33.5);
    return el('button', { type: 'button', 'data-cut': i, style: `left:${left}%;top:${top}%`, 'aria-label': t('listenTo', { n: i + 1 }) }, String(i + 1));
  }));
}

/** Включает трек i и отмечает его на пластинке и среди вариантов. */
function soundOut(clips, i) {
  for (const all of ['.answer', '.cuts path', '.cuts button']) app.querySelectorAll(all).forEach((b, k) => b.classList.toggle('sounding', k === i));
  if (audio.src === clips[i]) playAudio();
  else switchAudio(clips[i]);
}

/** «Что популярнее»: треки звучат по очереди, пока игрок не выберет сам. */
function playInTurn(leftMs, clips) {
  stopSnippets();
  const total = state.settings.seconds * 1000;
  const share = total / clips.length;
  const passed = total - leftMs;
  const now = Math.min(clips.length - 1, Math.max(0, Math.floor(passed / share)));
  soundOut(clips, now);
  for (let i = now + 1; i < clips.length; i++) snippets.push(setTimeout(soundOut, i * share - passed, clips, i));
}

// Пластинка крутится, только пока звучит музыка.
for (const type of ['play', 'pause', 'ended']) {
  audio.addEventListener(type, () => app.querySelector('.stage')?.classList.toggle('playing', !audio.paused));
}

function soundButton(show) {
  const b = app.querySelector('[data-sound]');
  if (b) b.hidden = !show;
}

// ---------- связь ----------

let link = null; // {send, close, drop}
let seat = null; // место в прошлой игре, куда можно вернуться
let state = null;
let catalog = []; // режим «По памяти»: треки для подсказок
let likes = hasSession() ? store.get('likes') : null; // null: не вошёл через Spotify
let extra = likes ? store.get('extra') : null; // {heard, albums, playlists} из Spotify, null: вход был до их появления
let tube = youtube.savedMusic(); // {likes, playlists} из YouTube Music, null: не вошёл через Google
const member = () => Boolean(likes || tube);
let visitor = member() ? null : store.get('guest'); // гость без входа: {artists: [{id, name, picture}], tracks, list: {total, wait, songs}}
let photo = likes ? store.get('photo') : null; // фото профиля Spotify

const myCat = () => store.get('cat');
const myAvatar = () => photo ?? myCat();
const FEW_LIKES = 100; // если лайков меньше, частые треки включены сразу

const KINDS = ['likes', 'heard', 'albums', 'playlists'];
/** Музыка игрока по сервисам и видам. */
const library = () => ({ youtube: tube ?? {}, spotify: likes ? { likes, ...extra } : {} });
/** Включён ли вид музыки у сервиса. */
function isUsed(service, kind) {
  const chosen = store.get('sources');
  const { youtube: y, spotify: s } = library();
  return chosen?.[service]?.[kind] ?? (kind !== 'heard' || (y.likes?.length ?? 0) + (s.likes?.length ?? 0) < FEW_LIKES);
}
/** При повторе в игре остаётся последний трек: лайк важнее, а у Spotify есть точный код записи. */
const myTracks = () => {
  const music = library();
  return KINDS.toReversed().flatMap((kind) => ['youtube', 'spotify'].flatMap((service) => {
    const list = (isUsed(service, kind) && music[service][kind]) || [];
    return kind === 'likes' ? list : list.map((track) => ({ ...track, saved: true }));
  }));
};

const introduce = () => send({
  type: 'likes',
  tracks: member() ? myTracks() : [...visitor.tracks.map((track) => ({ ...track, fan: true })), ...(visitor.list ? playable(visitor.list) : [])],
  guest: !member(),
  artists: member() ? [] : visitor.artists.map((a) => a.name),
  avatar: myAvatar(),
});

/** Ссылка на фото со временем устаревает, поэтому берём свежую при каждом запуске. Без фото остаётся котёнок. */
async function refreshPhoto() {
  if (!likes) return;
  const fresh = await fetchPhoto(CLIENT_ID).catch(() => photo);
  if (fresh === photo || !likes) return;
  photo = fresh;
  store.set('photo', photo);
  syncRecords().catch((e) => console.warn(e)); // адрес фото в таблице не должен устареть
  if (link) introduce();
  else {
    app.querySelector('[data-me]')?.replaceWith(meButton());
    app.querySelector('.cats')?.toggleAttribute('hidden', true);
  }
}

// Песни из списка гостя ищутся в фоне, игру можно начинать раньше. Во время раундов поиск уступает запросы самой игре.
const ENOUGH = 8; // с этим числом найденных песен уже можно играть, остальные проверятся по ходу
let hunt = null;
let shared = 0; // сколько песен уже отправлено в комнату
let sharing;
function follow(list) {
  if (hunt?.list === list) return;
  hunt?.stop();
  hunt = null;
  shared = list ? playable(list).length : 0;
  if (!list?.wait.length) return;
  const music = createMusic();
  hunt = checkSongs(list, { find: music.findSong, gap: () => (link && state?.phase !== 'lobby' ? 500 : 140), changed: () => {
    for (const node of app.querySelectorAll('[data-songs]')) node.textContent = songsText(list);
    if (visitor?.list !== list) return; // список ещё не выбран кнопкой «Готово»
    if (list.wait.length % 20 === 0) store.set('guest', visitor);
    if (!list.wait.length) keepProfile();
    shareSongs();
  } });
}
const songsText = (list) => t(!list.wait.length ? 'songsFound' : isReady(list, ENOUGH) ? 'songsChecking' : 'songsFinding', { n: list.total, m: list.wait.length ? list.total - list.wait.length : list.songs.length });
/** Комната получает весь список сразу, а после проверки ещё раз, уже без ненайденных. Только между играми. */
function shareSongs() {
  const list = visitor?.list;
  if (sharing || !link || state?.phase !== 'lobby' || !list || playable(list).length === shared) return;
  const known = playable(list).length > list.songs.length;
  if (list.wait.length && known && shared > list.songs.length) return; // весь список уже там, осталось убрать ненайденные
  sharing = setTimeout(() => {
    sharing = null;
    if (!link || state?.phase !== 'lobby' || visitor?.list !== list) return;
    shared = playable(list).length;
    introduce();
  }, 1000);
}

// ---------- профиль гостя ----------

// profile в хранилище: {code, at: время последней копии на сервере, dirty: есть неотправленные изменения}
let keeping;
/** Отправляет музыку, имя и котёнка в профиль, если он есть. Частые изменения уходят одним запросом. */
function keepProfile() {
  const profile = store.get('profile');
  if (!profile || !visitor) return;
  store.set('profile', { ...profile, dirty: true });
  clearTimeout(keeping);
  keeping = setTimeout(() => sendProfile().catch((e) => { // не ушло сейчас, уйдёт при следующем запуске
    if (e.status === 409) toast(t('nameTaken'));
    else console.warn(e);
  }), 2000);
}
async function sendProfile(code = store.get('profile').code) {
  const { at } = await saveProfile(code, pack({ name: store.get('name') ?? '', cat: myCat(), visitor }));
  store.set('profile', { code, at });
}
function applyProfile(code, { data, at }) {
  const saved = openData(data);
  if (!saved) throw new ProfileError(404);
  visitor = saved.visitor;
  store.set('guest', visitor);
  if (saved.name) {
    store.set('name', saved.name);
    const field = app.querySelector('[autocomplete=nickname]');
    if (field) field.value = saved.name;
  }
  if (saved.cat !== null) store.set('cat', saved.cat);
  store.set('profile', { code, at });
}
/** При запуске берём из профиля то, что изменилось на другом устройстве. */
async function syncProfile() {
  const profile = store.get('profile');
  if (!profile || member()) return;
  try {
    const fresh = await loadProfile(profile.code);
    if (store.get('profile')?.code !== profile.code || member()) return;
    if (store.get('profile').dirty) await sendProfile();
    else if (fresh.at > profile.at && !link) {
      applyProfile(profile.code, fresh);
      if (redraw === home) home();
    }
  } catch (e) {
    if (e.status === 404) store.set('profile', null); // удалён на другом устройстве, музыка здесь остаётся
    else console.warn(e);
  }
}

/** Ники гостей не повторяются: занятый ник принадлежит тому, у кого есть код от его профиля. */
const nicks = new Map();
function nickFree(name) {
  if (member()) return Promise.resolve(true); // имена вошедших через Spotify и YouTube не проверяем
  if (!nicks.has(name)) {
    nicks.set(name, isFree(name, store.get('profile')?.code));
    setTimeout(() => nicks.delete(name), 60_000);
  }
  return nicks.get(name);
}

/** taken: ник, который уже занят чужим профилем. */
function profileDialog({ taken } = {}) {
  const typed = app.querySelector('[autocomplete=nickname]')?.value.trim();
  if (typed && !taken) store.set('name', typed);
  const profile = store.get('profile');
  const wrong = el('p.wrong', { role: 'alert', hidden: true }); // всплывающее сообщение осталось бы под окном
  const failed = (e) => {
    wrong.textContent = t(e instanceof ProfileError && { 404: 'noProfile', 409: 'nameTaken', 429: 'tooOften' }[e.status] || 'profileFailed');
    wrong.hidden = false;
  };
  /** Кнопка не нажимается второй раз, пока сервер отвечает. */
  const action = (kind, text, work) => {
    const b = el(`button.btn${kind}`, { type: 'button', onclick: async () => {
      b.disabled = true;
      wrong.hidden = true;
      await work(b).catch(failed);
      b.disabled = false;
    } }, text);
    return b;
  };
  const again = () => {
    box.close();
    box.remove();
    home();
  };
  const input = el('input', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: 14, placeholder: 'ABCDE-FGH23', onkeydown: (e) => e.key === 'Enter' && enterKey.click() });
  const enterKey = action('.light', t('join'), async () => {
    const code = readCode(input.value);
    if (!code) throw new ProfileError(404);
    applyProfile(code, await loadProfile(code));
    nicks.clear();
    again();
  });
  const copy = profile && action('', t('copyCode'), async () => {
    await navigator.clipboard.writeText(showCode(profile.code)).then(() => (copy.textContent = t('codeCopied')), () => prompt(t('copyCode'), showCode(profile.code)));
  });
  const body = profile ? [
    el('p', t('profileCode')),
    el('p.big.code', showCode(profile.code)),
    copy,
    el('div.row',
      action('.quiet.small', t('logout'), async () => {
        store.set('profile', null);
        nicks.clear();
        again();
      }),
      action('.quiet.small', t('deleteProfile'), async (b) => {
        if (!b.dataset.sure) {
          b.dataset.sure = '1';
          b.textContent = t('reallyDelete');
          return;
        }
        clearTimeout(keeping);
        await forgetProfile(profile.code);
        store.set('profile', null);
        again();
      }))] : [
    taken && el('p', t('isItYou', { name: taken })),
    visitor && !taken && el('p', t('profileOffer')),
    visitor && !taken && action('', t('createProfile'), async () => {
      if (!store.get('name')) {
        wrong.textContent = t('needName');
        wrong.hidden = false;
        return;
      }
      await sendProfile(newCode());
      nicks.clear();
      again();
      profileDialog();
    }),
    el('label.field', t('haveCode'), input),
    visitor && el('p.toprule', t('profileReplaces')),
    enterKey];
  const box = el('dialog.panel.profile', { 'aria-labelledby': 'profiletitle', onclose: () => box.remove() },
    el('div.tophead', el('h2', { id: 'profiletitle' }, t('profile')), el('button.btn.small.quiet', { type: 'button', onclick: () => box.close() }, t('close'))), body.filter(Boolean), wrong);
  document.body.append(box);
  box.showModal();
}

/** Раньше у треков сохранялся только первый исполнитель. Такой список один раз собираем заново. */
async function addArtists() {
  const old = (list) => list?.length > 0 && !list.some((t) => t.artists);
  try {
    if (old(likes)) {
      const fresh = await refetchLikes(CLIENT_ID);
      if (!likes || !fresh.length) return;
      likes = fresh;
      store.set('likes', likes);
    } else if (!member() && old(visitor?.tracks)) {
      const before = visitor;
      const music = createMusic();
      const lists = await Promise.all(before.artists.map((a) => music.artistTracks(a)));
      if (visitor !== before || !lists.flat().length) return;
      visitor = { ...before, tracks: lists.flat() };
      store.set('guest', visitor);
    } else return;
    if (link) introduce();
  } catch (e) {
    console.warn('artists', e); // останется прежний список, попробуем при следующем запуске
  }
}

const send = (msg) => link?.send(msg);
const invitedTo = () => location.hash.slice(1).toUpperCase();
const setHash = (code) => history.replaceState(null, '', location.pathname + (code ? `#${code}` : ''));

const ROLES = { host, guest, solo };

/** Возвращает на место из прошлой игры. Комната ведущего и игра одному продолжаются из снимка. */
async function comeBack(old) {
  unlockAudio(); // до ожиданий, пока браузер помнит нажатие
  const saved = old.role === 'guest' ? null : await loadGame(old.id);
  if ((old.role !== 'guest' && !isUsable(saved)) || !await claim(old.id)) {
    dropSeat(old.id);
    seat = null;
    home();
    toast(t('gameLost'));
    return;
  }
  if (link) return; // двойное нажатие
  usePlayer(old.id);
  enter(ROLES[old.role], old.name, old.code, { saved, back: true });
}

/** connect: host, guest или solo из net.js. */
function enter(connect, name, code = '', past = {}) {
  if (name && name !== store.get('name')) {
    store.set('name', name);
    keepProfile();
  }
  unlockAudio();
  redraw = () => intro([el('p.big', t(connect === guest ? 'entering' : 'creating')), el('button.btn.quiet', { type: 'button', onclick: () => leave() }, t('back'))]);
  redraw();
  let first = true;
  let seated = 0;
  const id = playerId();
  link = connect({ id, name: name || t('player'), code, ...past }, {
    state(next, again) {
      state = next;
      if (again && !first) { // номер раунда мог остаться прежним, а трек смениться
        loadedFor = 0;
        drawn = null;
        toastBox.textContent = '';
      }
      render();
      shareSongs(); // найденное за время прошлой игры
      if (Date.now() - seated > 10_000) {
        seated = Date.now();
        saveSeat({ role: Object.keys(ROLES).find((role) => ROLES[role] === connect), id, code: next.code, name });
      }
      if (first || again) {
        first = false;
        setHash(next.code);
        keepAwake();
        queueMicrotask(() => {
          introduce();
          if (connect !== guest && !again) send({ type: 'settings', artists: savedArtists() });
        });
      }
    },
    catalog: (tracks, from) => (catalog = [...catalog.slice(0, from), ...prepareSearch(tracks).map((e) => ({ ...e, index: e.index + from }))]),
    lost: () => toast(t('reconnecting'), true),
    error: leave,
  });
}

/** Телефон ведущего не должен заснуть. Браузер снимает запрет, когда вкладку прячут, поэтому просим его снова. */
function keepAwake() {
  if (link && document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {});
}
document.addEventListener('visibilitychange', keepAwake);

/** why: 'left' игрок вышел сам, 'closed' ведущий закрыл комнату, 'replaced' место заняла другая вкладка, 'lost' связь не вернулась. */
function leave(text, why = 'left') {
  document.querySelector('dialog')?.remove();
  if (state?.duel && !state.solo && self()?.stats.total && state.phase !== 'lobby' && !self()?.hearts) { // выбывший уходит, не дожидаясь конца: его счёт больше не изменится
    saveRecord();
    syncRecords().catch((e) => console.warn(e));
  }
  link?.close();
  if (why !== 'lost') dropSeat(playerId(), why === 'replaced');
  toastBox.textContent = '';
  link = null;
  state = null;
  loadedFor = 0;
  stopSnippets();
  audio.pause();
  drawn = null;
  seat = why === 'lost' ? tabSeat() : null;
  home();
  if (text) toast(text);
}

/** Из комнаты с друзьями случайный клик не выводит: у ведущего она закрылась бы для всех. */
function goHome() {
  if (!state || state.solo) {
    if (link) leave();
    else home();
    return;
  }
  const box = el('dialog.panel', { 'aria-labelledby': 'ask', onclose: () => box.remove() },
    el('h2', { id: 'ask' }, t('leaveRoom')),
    state.isHost && el('p', t('leaveHost')),
    el('div.row',
      el('button.btn', { type: 'button', autofocus: true, onclick: () => box.close() }, t('stay')),
      el('button.btn.quiet', { type: 'button', onclick: () => {
        if (state?.isHost) setHash(''); // закрытая комната не должна остаться в поле кода
        leave();
      } }, t('exit'))));
  document.body.append(box);
  box.showModal();
}

addEventListener('pagehide', () => link?.drop());
addEventListener('pageshow', (e) => e.persisted && location.reload());
addEventListener('beforeunload', (e) => {
  // Игра живёт во вкладке ведущего: если он её закроет, она закончится для всех.
  if (state?.isHost && state.players.length > 1) e.preventDefault();
});
addEventListener('hashchange', () => !link && home());

// ---------- экраны ----------

let drawn = null;
let ticker;

let redraw = () => home(); // экран, который нужно нарисовать заново после смены языка

/** Переключатель языка: три клавиши, нажатая остаётся утопленной. */
function langSwitch() {
  return el('div.seg.langs', { role: 'group', 'aria-label': t('language') }, Object.entries(LANGS).map(([id, name]) =>
    el('button', { type: 'button', lang: id, 'aria-pressed': String(id === getLang()), onclick: () => {
      if (id === getLang()) return;
      setLang(id);
      document.documentElement.lang = id;
      drawn = null;
      fittedFor = ''; // слова другой длины, размер подбираем заново
      if (state) render();
      else redraw();
      app.querySelector(`.langs [lang=${id}]`)?.focus({ preventScroll: true });
    } }, name)));
}

/** Пасхалка: пять быстрых нажатий по пластинке на главной открывают соседнюю игру. */
function secretDisc() {
  const node = disc(drawing('span.big', letterG()));
  let taps = 0;
  let timer;
  node.addEventListener('click', () => {
    if (link) return; // идёт вход в комнату
    clearTimeout(timer);
    timer = setTimeout(() => (taps = 0), 1500);
    taps++;
    tick({ pitch: 1500 + taps * 400, body: 120 + taps * 40 });
    buzz(8);
    node.animate([{ transform: 'none' }, { transform: `scale(${1 - taps * 0.012}) rotate(${taps * 3}deg)` }, { transform: 'none' }], 220);
    if (taps === 5) location.href = 'https://shathardcore.github.io/gamezus/';
  });
  return node;
}

/** music: панели сервисов. На большом экране они справа под пластинкой, на телефоне на своей вкладке. */
function intro(content, music) {
  clearInterval(ticker);
  app.replaceChildren(el('header.bar.top', installHint(), langSwitch()), el('section.home',
    el('div.stack',
      el('div.title', el('h1', logoButton('button.logo', wordmark(true))), el('p.lead', t('lead'))),
      music && pager('home', { game: t('game'), music: t('music') }),
      el('div.body', { 'data-page': 'game' }, content)),
    el('div.side',
      el('div.still', { 'aria-hidden': 'true' }, el('div.pile', secretDisc(), cassette())),
      music && el('div.shelf', { 'data-page': 'music' }, music))));
  showPage();
  fit(music ? 'home' : 'entry'); // высокая форма гостя не должна уменьшать главную
}

function startLogin() {
  login(CLIENT_ID, invitedTo()).catch(() => toast(t('loginNotOpened')));
}

function startYoutube() {
  try {
    youtube.login(GOOGLE_CLIENT_ID, invitedTo());
  } catch {
    toast(t('loginNotOpened'));
  }
}

/** Правила YouTube: музыку видит только сам игрок, если он явно не разрешил показать их другим. */
function youtubeConsent() {
  redraw = youtubeConsent;
  const link = (href, text) => el('a.btn.quiet.small', { href, target: '_blank', rel: 'noopener' }, text);
  intro(el('div.form.consent',
    el('p.notice', t('youtubeConsent')),
    el('button.btn', { type: 'button', onclick: startYoutube }, t('youtubeAgree')),
    el('button.btn.light', { type: 'button', onclick: () => home() }, t('back')),
    el('div.row',
      link('https://www.youtube.com/t/terms', t('youtubeTerms')),
      link('https://policies.google.com/privacy', t('googlePrivacy')),
      link(`privacy.html#${getLang()}`, t('gamePrivacy')))));
}

function loginScreen(error) {
  redraw = () => loginScreen(error);
  if (!CLIENT_ID) {
    intro(el('p.notice', t('noClientId')));
    return;
  }
  intro(el('div.form',
    error && el('p.notice', { role: 'alert' }, error),
    el('button.btn', { type: 'button', onclick: startLogin }, t('spotifyLogin')),
    GOOGLE_CLIENT_ID && el('button.btn', { type: 'button', onclick: youtubeConsent }, t('youtubeLogin')),
    el('button.btn.light', { type: 'button', onclick: () => guestScreen() }, t('otherServices')),
    el('button.btn.quiet', { type: 'button', onclick: () => profileDialog() }, t('byCode')), installHint()));
}

/** Поиск и выбор до пяти артистов. changed(список) зовётся после каждого выбора. */
function artistPicker(before, changed) {
  const music = createMusic();
  let chosen = [...before];
  let asked = 0;
  let timer;
  const input = el('input', { type: 'search', 'aria-label': t('searchArtist'), placeholder: t('searchArtist'), autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', oninput: () => {
    clearTimeout(timer);
    timer = setTimeout(search, 300);
  } });
  const found = el('div.found', { 'aria-live': 'polite' });
  const chips = el('div.chips');
  const portrait = (a) => el('img', { src: a.picture ?? 'icon.svg', alt: '', width: 40, height: 40 });

  function draw() {
    chips.replaceChildren(...chosen.map((a) => el('button.chip', { type: 'button', 'aria-label': t('remove', { name: a.name }), onclick: () => {
      chosen = chosen.filter((c) => c !== a);
      draw();
    } }, portrait(a), a.name, el('span', { 'aria-hidden': 'true' }, '×'))));
    input.disabled = chosen.length >= 5;
    changed(chosen);
  }
  async function search() {
    const n = ++asked;
    const query = input.value.trim();
    const list = query ? await music.findArtists(query).catch(() => null) : [];
    if (n !== asked) return; // ответ на уже исправленный запрос
    const fresh = list?.filter((a) => !chosen.some((c) => c.id === a.id));
    found.replaceChildren(...(!fresh ? [el('p', t('searchFailed'))]
      : query && !fresh.length ? [el('p', t('nobodyFound'))]
        : fresh.map((a) => el('button', { type: 'button', onclick: () => {
          chosen.push(a);
          input.value = '';
          asked++;
          found.replaceChildren();
          draw();
          input.focus();
        } }, portrait(a), a.name))));
  }
  return { input, found, chips, draw };
}

// Сайты, которые отдают список плейлиста текстом по ссылке. Проверено: бесплатно, вход, пароль и ключ от аккаунта не нужны.
const chosic = () => 'https://www.chosic.com/spotify-playlist-exporter/';
const tunemymusic = () => `https://www.tunemymusic.com/${getLang() === 'en' ? '' : 'ru/'}transfer`; // украинского там нет
const LIST_SITES = [
  { name: 'spotify', icons: ['spotify'],
    open: { url: chosic, steps: ['stepSpotifyShare', 'stepSpotifyPaste', 'stepSpotifySave', 'stepFile'] },
    login: { url: chosic, steps: ['stepSpotifyLogin', 'stepSpotifyLikes', 'stepSpotifySave', 'stepFile'] } },
  { name: 'yandexZvuk', icons: ['yandex', 'zvuk'], text: true,
    open: { url: () => `https://ymusicexport.com/${getLang() === 'en' ? 'en' : 'ru'}`, steps: ['stepYandexShare', 'stepYandexPaste', 'stepYandexCopy', 'stepCopy'] },
    login: { url: () => 'https://ymusicexport.com/login', steps: ['stepYandexLogin', 'stepYandexConnect', 'stepYandexLikes', 'stepCopy'], note: 'noteZvuk' } },
  { name: 'appleMusic', icons: ['appleMusic'],
    open: { url: tunemymusic, steps: ['stepAppleShare', 'stepApplePaste', 'stepAppleSave', 'stepFile'] },
    login: { url: tunemymusic, steps: ['stepAppleLogin', 'stepAppleLikes', 'stepAppleSave', 'stepFile'], note: 'noteApple' } },
];

const guestDraft = () => ({ artists: visitor?.artists ?? [], list: visitor?.list ?? null, tab: 'songs', text: '' });

/** Как получить список песен из сервиса. paste(текст) зовётся с пустой строкой, если браузер не дал прочитать буфер. */
function siteDialog(site, { file, paste }) {
  const host = (way) => new URL(site[way].url()).hostname.replace('www.', '');
  // Оба способа лежат в одной ячейке, поэтому окно не меняет высоту при переключении.
  const pages = ['login', 'open'].map((way) => el('div.page', { 'data-page-way': way },
    el('ol', site[way].steps.map((step) => el('li', t(step, { site: host(way) })))), site[way].note && el('p.toprule', t(site[way].note))));
  const link = el('a.btn', { target: '_blank', rel: 'noopener' });
  const ways = el('div.seg', { role: 'group' }, ['login', 'open'].map((way) => el('button', { type: 'button', 'data-way': way, onclick: () => choose(way) }, t(`${way}Way`))));
  function choose(way) {
    for (const b of ways.children) b.setAttribute('aria-pressed', String(b.dataset.way === way));
    for (const page of pages) page.classList.toggle('gone', page.dataset.pageWay !== way);
    link.href = site[way].url();
    link.textContent = t('openSite', { site: host(way) });
  }
  const back = el('button.btn.light', { type: 'button', onclick: async () => {
    const text = site.text && await navigator.clipboard?.readText().catch(() => '');
    box.close();
    if (site.text) paste(text);
    else file.click();
  } }, t(site.text ? 'pasteList' : 'pickFile'));
  const box = el('dialog.panel.profile.steps', { 'aria-labelledby': 'stepstitle', onclose: () => box.remove() },
    el('div.tophead', el('h2', { id: 'stepstitle' }, t(site.name)), el('button.btn.small.quiet', { type: 'button', onclick: () => box.close() }, t('close'))),
    ways, el('div.pages', pages), el('div.row', link, back));
  choose('login');
  document.body.append(box);
  box.showModal();
}

/** Гость называет до пяти артистов, вставляет список своих песен или делает и то и другое. */
function guestScreen(draft = guestDraft()) {
  redraw = () => guestScreen(draft);
  const label = el('span');
  const done = el('button.btn', { type: 'button', onclick: finish }, t('done'));
  const ready = () => (done.disabled = !draft.artists.length && !draft.list);
  const { input, found, chips, draw } = artistPicker(draft.artists, (list) => {
    draft.artists = list;
    label.textContent = t('favourites', { n: list.length });
    ready();
  });

  const count = el('span', { 'data-songs': '', 'aria-live': 'polite' });
  const swap = el('button.btn.quiet.small', { type: 'button', onclick: () => {
    if (!draft.list) return file.click();
    area.value = draft.text = '';
    take(null);
  } });
  let timer;
  const area = el('textarea', { rows: 3, 'aria-label': t('mySongs'), spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', placeholder: t('songsExample'), oninput: () => {
    clearTimeout(timer);
    timer = setTimeout(read, 400);
  } });
  area.value = draft.text;
  const file = el('input', { type: 'file', accept: '.txt,.csv,.tsv,text/plain,text/csv', hidden: true, onchange: async () => {
    const [chosen] = file.files;
    file.value = '';
    if (!chosen) return;
    area.value = readText(await chosen.slice(0, 2_000_000).arrayBuffer());
    read();
  } });
  function read() {
    draft.text = area.value;
    const songs = parseSongs(draft.text);
    if (songs.length) take({ total: songs.length, wait: songs, songs: [] });
    else if (draft.text.trim()) {
      take(null);
      count.textContent = t('songsNone');
    }
  }
  function take(list) {
    draft.list = list;
    follow(list);
    show();
  }
  function show() {
    count.textContent = draft.list ? songsText(draft.list) : '';
    swap.textContent = t(draft.list ? 'removeList' : 'fromFile');
    ready();
  }

  const sites = el('div.seg.brands', { role: 'group', 'aria-label': t('takeFrom') }, LIST_SITES.map((site) => {
    const button = el('button', { type: 'button', 'data-site': site.name, title: t(site.name), 'aria-label': t(site.name), onclick: () => siteDialog(site, { file, paste: (text) => {
      if (text) {
        area.value = text;
        read();
      } else area.focus();
    } }) });
    button.innerHTML = site.icons.map((icon) => BRANDS[icon]).join('');
    return button;
  }));

  const pages = {
    songs: el('div.page', el('div.listhead', el('b', t('mySongs')), swap), area, count,
      el('div.takefrom', el('b', t('takeFrom')), sites), file),
    artists: el('div.page', el('label.field', label, input), found, chips),
  };
  const tabs = el('div.seg.kinds', { role: 'group' }, Object.keys(pages).map((id) => el('button', { type: 'button', 'data-kind': id, onclick: () => open(id) }, t(`${id}Tab`))));
  function open(id) {
    draft.tab = id;
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.kind === id));
    for (const [name, page] of Object.entries(pages)) page.classList.toggle('gone', name !== id);
  }

  async function finish() {
    clearTimeout(timer);
    if (area.value !== draft.text) read();
    const { artists, list } = draft;
    done.disabled = true;
    done.textContent = t('collecting');
    const fail = (text) => {
      if (!done.isConnected) return;
      done.textContent = t('done');
      done.disabled = false;
      toast(t(text));
    };
    const music = createMusic();
    const lists = await Promise.all(artists.map((a) => music.artistTracks(a).catch(() => null)));
    if (lists.includes(null) || (artists.length && !lists.flat().length)) {
      fail('tracksFailed');
      return;
    }
    while (!artists.length && !isReady(list, ENOUGH) && done.isConnected) await new Promise((r) => setTimeout(r, 200));
    if (!done.isConnected) return; // нажали «Назад»
    if (!artists.length && !list.songs.length) {
      fail('songsNotFound');
      return;
    }
    visitor = { artists, tracks: lists.flat(), ...(list && { list }) };
    store.set('guest', visitor);
    keepProfile();
    home();
  }
  draw();
  follow(draft.list);
  show();
  open(draft.tab);
  intro(el('div.form.guest', tabs, el('div.pages', Object.values(pages)),
    el('div.row', done, el('button.btn.quiet', { type: 'button', onclick: () => home() }, t('back')))));
}

/** Режим «Артисты»: ведущий выбирает, чьи треки будут звучать. Выбор запоминается до следующей игры. */
const savedArtists = () => store.get('artists') ?? visitor?.artists ?? [];
function artistsDialog() {
  const title = el('h2', { id: 'artiststitle' });
  const done = el('button.btn.small', { type: 'button', onclick: () => box.close() }, t('done'));
  const { input, found, chips, draw } = artistPicker(state.settings.artists, (list) => {
    title.textContent = t('artistsChosen', { n: list.length });
    store.set('artists', list);
    send({ type: 'settings', artists: list });
  });
  const box = el('dialog.panel.picker', { 'aria-labelledby': 'artiststitle', onclose: () => box.remove() }, el('div.tophead', title, done), el('label.field', input), found, chips);
  draw();
  document.body.append(box);
  box.showModal();
}

/** Своя аватарка у поля имени. Без фото из Spotify по ней открывается выбор котёнка. */
function meButton() {
  if (myCat() === null) store.set('cat', Math.floor(Math.random() * CAT_COUNT));
  const face = avatar({ name: '', color: 0, avatar: myAvatar() });
  if (photo) return el('span.face', { 'data-me': '' }, face);
  return el('button.face', { type: 'button', 'data-me': '', 'aria-label': t('pickCat'), 'aria-expanded': 'false', onclick: (e) => {
    const box = app.querySelector('.cats');
    box.hidden = !box.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!box.hidden));
  } }, face);
}

function catPicker(open) {
  return el('div.cats', { hidden: !open, role: 'group', 'aria-label': t('pickCat') }, Array.from({ length: CAT_COUNT }, (_, i) => el('button', { type: 'button', 'aria-label': t('kitten', { n: i + 1 }), 'aria-pressed': String(myCat() === i), onclick: (e) => {
    store.set('cat', i);
    keepProfile();
    for (const b of app.querySelectorAll('.cats button')) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    app.querySelector('[data-me] .ava').replaceWith(avatar({ name: '', color: 0, avatar: i }));
  } }, avatar({ name: '', color: i % 8, avatar: i }))));
}

// Установка приложением: Chrome и Edge присылают событие, на iPhone это делают через меню «Поделиться».
let installEvent = window.installEvent ?? null; // могло прийти до загрузки, его ловит index.html
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  renewInstall();
});
addEventListener('appinstalled', () => {
  installEvent = null;
  renewInstall();
});

function installHint() {
  return el('button.btn.quiet.small', { type: 'button', 'data-install': '', hidden: installed || (!installEvent && !isApple), onclick: async () => {
    if (!installEvent) {
      toast(t('installSteps'), false, 12_000);
      return;
    }
    installEvent.prompt();
    await installEvent.userChoice;
    installEvent = null; // одно событие работает один раз
    renewInstall();
  } }, el('span', t('install')));
}
/** Кнопок две: круглая в углу окна и обычная на телефоне. Видна одна из них. */
function renewInstall() {
  for (const old of app.querySelectorAll('[data-install]')) old.replaceWith(installHint());
}

async function callback(fromGoogle) {
  const { returnTo, token, error } = fromGoogle ? youtube.finishLogin(location.hash) : await finishLogin(CLIENT_ID, new URLSearchParams(location.search));
  setHash(returnTo); // код входа не остаётся в адресе и истории
  const failed = (text) => {
    if (!member() && !visitor) {
      loginScreen(text);
      return;
    }
    home(); // второй сервис не подключился, прежняя музыка остаётся
    toast(text);
  };
  if (error) {
    failed(error);
    return;
  }
  const progress = el('p.big', t('loadingLikes', { n: 0 }));
  const count = (n) => (progress.textContent = t('loadingLikes', { n }));
  intro(progress);
  try {
    if (fromGoogle) {
      const music = await youtube.fetchMusic(token, count);
      if (!music.likes.length && !music.playlists.length) {
        youtube.forget();
        tube = null;
        failed(t('youtubeEmpty'));
        return;
      }
      tube = music;
      youtube.saveMusic(music);
    } else {
      const liked = await fetchLikes(token, count);
      extra = await fetchExtras(token);
      likes = liked;
      store.set('likes', likes);
      store.set('extra', extra);
    }
    visitor = null;
    home();
    refreshPhoto();
  } catch (e) {
    failed(e instanceof SpotifyError || e instanceof youtube.YoutubeError ? e.message : t('likesFailed'));
  }
}

/** Какую музыку сервиса игрок берёт в игру. Пустых видов не показываем. */
function sourceSwitches(service) {
  const music = library()[service];
  const kinds = KINDS.filter((kind) => music[kind]?.length);
  return kinds.length > 0 && el('div.sources', kinds.map((kind) => el('button.source', { type: 'button', role: 'switch', 'data-source': kind, 'aria-checked': String(isUsed(service, kind)), onclick: (e) => {
    const on = !isUsed(service, kind);
    const chosen = store.get('sources');
    store.set('sources', { ...chosen, [service]: { ...chosen?.[service], [kind]: on } });
    e.currentTarget.setAttribute('aria-checked', String(on));
  } }, el('span', t(`${kind}Source`)), el('span.num', music[kind].length))));
}

function home() {
  if (!member() && !visitor) {
    loginScreen();
    return;
  }
  redraw = home;
  follow(visitor?.list);
  const typed = app.querySelector('[autocomplete=nickname]')?.value; // смена языка и логотип не стирают имя
  if (typed) store.set('name', typed);
  const invited = invitedTo();
  const calm = invited || seat; // главная кнопка уже есть, остальные зелёные
  const cats = app.querySelector('.cats');
  const newcomer = cats ? !cats.hidden : !likes && myCat() === null; // открытый выбор остаётся открытым
  const name = el('input', { value: store.get('name') ?? '', maxlength: 20, autocomplete: 'nickname', required: true, onchange: () => name.value.trim() && nickFree(name.value.trim()) }); // ответ придёт раньше, чем нажмут кнопку
  const code = el('input', { value: invited, maxlength: 5, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
  let asking = false; // второе нажатие, пока сервер отвечает, не должно войти дважды
  const allowed = async () => {
    const nick = name.value.trim();
    if (asking) return false;
    asking = true;
    const free = !nick || await nickFree(nick);
    asking = false;
    if (free) return name.isConnected;
    if (store.get('profile')) toast(t('nameTaken'));
    else profileDialog({ taken: nick });
    name.focus();
    return false;
  };
  const go = async (create) => {
    if (!name.value.trim()) {
      name.focus();
      toast(t('needName'));
      return;
    }
    if (!create && code.value.trim().length !== 5) {
      code.focus();
      toast(t('needCode'));
      return;
    }
    if (!await allowed()) return;
    if (create) enter(host, name.value.trim());
    else if (seat && seat.code === code.value.trim().toUpperCase()) comeBack({ ...seat, name: name.value.trim() });
    else enter(guest, name.value.trim(), code.value.trim().toUpperCase());
  };
  // Без приглашения главная кнопка формы создаёт комнату, поэтому Enter у введённого кода обрабатываем сами.
  for (const input of [name, code]) {
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing || (input === name && !code.value.trim())) return;
      e.preventDefault();
      if (!e.repeat) go(false);
    });
  }
  const join = el('button.btn', { type: invited ? 'submit' : 'button', onclick: (e) => { e.preventDefault(); go(false); } }, t('join'));
  if (!invited || seat) join.classList.add('quiet');
  const create = el(calm ? 'button.btn.quiet' : 'button.btn', { type: invited ? 'button' : 'submit', onclick: (e) => { e.preventDefault(); go(true); } }, t('createRoom'));
  const alone = el(calm ? 'button.btn.quiet' : 'button.btn.light', { type: 'button', onclick: async () => await allowed() && enter(solo, name.value.trim()) }, t('playSolo'));
  const joinRow = el('div.row', el('label.field', t('roomCode'), code), join);
  const leaveSpotify = () => {
    likes = null;
    extra = null;
    photo = null;
    try {
      for (const key of ['likes', 'extra', 'guest', 'photo']) localStorage.removeItem(key);
      forgetSession();
    } catch { /* приватный режим */ }
    syncRecords().catch((e) => console.warn(e)); // вместо фото в таблице снова котёнок
    home();
  };
  const leaveYoutube = () => {
    tube = null;
    youtube.forget();
    home();
  };
  const key = (text, onclick) => el('button.btn.quiet.small', { type: 'button', onclick }, text);
  const service = (id, title, about, keys, ...more) => el(`section.service.${id}`, { 'aria-label': title }, el('div.head', el('span', el('b', title), about && el('small', about)), el('div.keys', keys)), more);
  const amount = (...lists) => t('tracks', { n: lists.flat().length });
  intro([
    seat && el('button.btn.back', { type: 'button', onclick: () => comeBack(seat) }, t(seat.role === 'solo' ? 'backToGame' : 'backToRoom', seat)),
    el('form.form', el('div.whoami', meButton(), el('label.field', t('yourName'), name)), catPicker(Boolean(newcomer)), invited ? [joinRow, el('div.row.pair', create, alone)] : [el('div.row.pair', create, alone), joinRow], topButton())], [
    el('div.musicbox',
      visitor && service('artists', t('myMusic'), [visitor.artists.length > 0 && el('span.line', visitor.artists.map((a) => a.name).join(', ')), visitor.list && el('span.line', { 'data-songs': '' }, songsText(visitor.list))],
        key(t('edit'), () => guestScreen({ ...guestDraft(), tab: visitor.list ? 'songs' : 'artists' }))),
      visitor && service('artists', t('profile'), t(store.get('profile') ? 'profileOn' : 'profileOff'), key(t(store.get('profile') ? 'showCode' : 'save'), () => profileDialog())),
      likes ? service('spotify', 'Spotify', amount(likes, ...Object.values(extra ?? {})), [key(t('refresh'), startLogin), key(t('logout'), leaveSpotify)],
        !extra && key(t('moreMusic'), startLogin), sourceSwitches('spotify'))
        : service('spotify', 'Spotify', null, key(t('connect'), startLogin)),
      tube ? service('youtube', 'YouTube Music', amount(tube.likes, tube.playlists), [key(t('refresh'), youtubeConsent), key(t('logout'), leaveYoutube)], sourceSwitches('youtube'))
        : GOOGLE_CLIENT_ID && service('youtube', 'YouTube Music', null, key(t('connect'), youtubeConsent))),
    installHint()]);
}

/** Механический счётчик, как на кассетной деке. */
function counter(n, total) { // без total в дуэли, где число раундов неизвестно
  const digits = [...String(n).padStart(2, '0')].map((d) => el('i', d));
  return el('span.counter', el('span.sr', total ? t('roundOf', { n, total }) : t('round', { n })), el('span.digits', { 'aria-hidden': 'true' }, digits), total && el('span', { 'aria-hidden': 'true' }, t('ofTotal', { total })));
}

function cassette() {
  const box = el('div.cassette');
  box.innerHTML = `<svg viewBox="0 0 400 252">
    <defs><linearGradient id="shell" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a6340"/><stop offset="1" stop-color="#26351f"/></linearGradient>
    <linearGradient id="label" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3d596"/><stop offset="1" stop-color="#c7b45f"/></linearGradient></defs>
    <rect x="2" y="2" width="396" height="248" rx="16" fill="url(#shell)"/><rect x="3" y="3" width="394" height="246" rx="15" fill="none" stroke="#a9bf8a" stroke-opacity=".5"/>
    <rect x="26" y="22" width="348" height="164" rx="8" fill="url(#label)"/>
    <g stroke="#6d6430" stroke-opacity=".6"><path d="M66 58H352M66 82H352"/></g>
    <text x="38" y="60" class="side">A</text><path transform="translate(74 54) scale(.4)" d="${WORD}" fill="#26351f"/><text x="76" y="79" class="hand">${t('forFriends')}</text>
    <rect x="26" y="150" width="348" height="16" fill="#5c7a4b"/>
    <rect x="92" y="94" width="216" height="62" rx="31" fill="#1c2717"/><rect x="164" y="106" width="72" height="38" rx="4" fill="#3a2f20"/>
    <g class="reel" style="transform-origin:128px 125px"><circle cx="128" cy="125" r="21" fill="#e8dfb8"/><path d="M128 110v7M128 133v7M115 117.500l6 3.500M135 129l6 3.500M115 132.500l6-3.500M135 121l6-3.500" stroke="#1c2717" stroke-width="5"/><circle cx="128" cy="125" r="21" fill="none" stroke="#1c2717" stroke-width="3"/></g>
    <g class="reel" style="transform-origin:272px 125px"><circle cx="272" cy="125" r="21" fill="#e8dfb8"/><path d="M272 110v7M272 133v7M259 117.500l6 3.500M279 129l6 3.500M259 132.500l6-3.500M279 121l6-3.500" stroke="#1c2717" stroke-width="5"/><circle cx="272" cy="125" r="21" fill="none" stroke="#1c2717" stroke-width="3"/></g>
    <path d="M88 250l12-46h200l12 46z" fill="#22301c" stroke="#a9bf8a" stroke-opacity=".35"/><g fill="#0f160c"><circle cx="126" cy="230" r="7"/><circle cx="274" cy="230" r="7"/><rect x="166" y="224" width="12" height="12" rx="2"/><rect x="222" y="224" width="12" height="12" rx="2"/></g>
    <g fill="#8d9c78"><circle cx="16" cy="16" r="4"/><circle cx="384" cy="16" r="4"/><circle cx="16" cy="236" r="4"/><circle cx="384" cy="236" r="4"/></g></svg>`;
  return box;
}

const self = () => state.players.find((p) => p.id === state.me);
const isWatching = (p) => (state.field ? !state.field.seats.includes(p.id) || (state.round && state.field.extra > 0 && !tied().some((f) => [f.by, f.owner].includes(p.id))) : state.duel && !p.hearts && !p.lost); // выбыл в прошлых раундах или вошёл посреди дуэли

/** Сердечки дуэли. Только что потерянное отрывается и падает. В таблице больше трёх не помещается, там одно и число. */
function hearts({ hearts: left, lost }, short = false) {
  const total = isSeries() ? 1 : state.settings.hearts;
  const brief = short && total > 3;
  return el('span.hearts', { role: 'img', 'aria-label': t('livesLeft', { n: left }) }, brief && el('b', String(left)), Array.from({ length: brief ? 1 : total }, (_, i) => {
    if (brief) i += Math.max(0, left - 1);
    const heart = el(i < left ? 'i' : i === left && lost ? 'i.lost' : 'i.gone');
    heart.innerHTML = '<svg viewBox="0 0 20 18"><path d="M10 17C4 12.500 1 9.500 1 5.800 1 3 3 1 5.500 1 7.300 1 9 2 10 3.800 11 2 12.700 1 14.500 1 17 1 19 3 19 5.800 19 9.500 16 12.500 10 17z"/></svg>';
    return heart;
  }));
}

/** Полоска раундов. */
const steps = (n) => el('span.steps', { 'aria-hidden': 'true' }, Array.from({ length: state.settings.rounds }, (_, i) => el(i < n - 1 ? 'i.past' : i === n - 1 ? 'i.now' : 'i')));

const STAR = '<svg viewBox="-30 -30 60 60"><path d="M0-26L8-9 26-7 12 5 16 23 0 14-16 23-12 5-26-7-8-9z" fill="#e9c85c"/></svg>';

/** Тайное задание игрока: видно всю партию, а другим не показывается. Пока идут бои, на нём прежнее число. */
function goalChip() {
  const { goal } = (fighting() && settled?.field) || state.field;
  if (!goal) return null;
  const done = goal.done >= goal.need;
  const icon = el('span.star', { 'aria-hidden': 'true' });
  icon.innerHTML = STAR;
  return el(`span.goal${done ? '.done' : ''}`, { title: t('goalAbout') }, icon,
    el('span.words', done ? t('goalDone') : t(`goal_${goal.kind}`)), el('b', done ? '+8' : `${goal.done}/${goal.need}`));
}

/** «Захват»: из чего состоит ход и что идёт сейчас. */
function turnSteps() {
  const { track, sharing, extra } = state.field;
  const { phase } = state;
  const at = { aim: 0, share: 2, fight: 2 }[phase] ?? 1;
  const step = (name, i, ...more) => el(`span.step${i === at ? '.now' : i < at ? '.past' : ''}`, t(name), more);
  return el('span.turnsteps', { 'aria-hidden': 'true' }, !sharing && step('stepAim', 0),
    extra ? step('stepExtra', 1, el('b', String(extra))) : step('stepTracks', 1, at === 1 && el('b', `${track.n}/${track.of}`)), step(sharing ? 'stepShare' : 'stepFight', 2));
}

function turnCounter() {
  const { sharing, turn } = state.field;
  if (state.phase === 'intro') return el('span.counter');
  return sharing ? el('span.counter', t('sharing')) : el('span.counter', el('span', t('war')), counter(turn.n, turn.of));
}

function bar() {
  const inGame = !['lobby', 'final'].includes(state.phase);
  const n = Math.max(1, state.n);
  return el('header.bar',
    inGame ? (state.field ? turnCounter() : counter(n, !state.duel && state.settings.rounds)) : logoButton('button.brand', mark() + wordmark()),
    inGame && state.duel && hearts(self()),
    inGame && !state.duel && (state.field ? state.phase !== 'intro' && turnSteps() : steps(n)),
    inGame && (state.field ? goalChip() : el(state.duel ? 'span.modename.wide' : 'span.modename', modeName())),
    state.phase === 'lobby' && langSwitch(),
    canSetVolume && el('div.volume', volumeKnob(audio.volume, t('volume'), (v) => {
      audio.volume = v;
      store.set('volume', v);
    })));
}

function render() {
  const key = state.phase === 'lobby' ? 'lobby' : `${state.phase}:${state.n}:${Boolean(state.round)}:${state.field?.turn.n}:${state.field?.share?.claimed.length}:${state.field?.share?.picker}`;
  const fresh = key !== drawn;
  drawn = key;
  if (fresh) {
    clearInterval(ticker);
    if (state.phase !== 'play') stopSnippets();
    if (state.phase === 'loading') toastBox.textContent = '';
    if (!['play', 'reveal'].includes(state.phase)) scrollTo(0, 0); // после таблицы внизу снова показываем вопрос
  }
  ({ lobby, loading, play: round, reveal: round, intro: fieldStep, aim: fieldStep, share: fieldStep, fight: fieldStep, final })[state.phase](fresh);
  fit(['lobby', 'final'].includes(state.phase) ? state.phase : 'game');
}

async function copyInvite() {
  const url = `${location.origin}${location.pathname}#${state.code}`;
  if (matchMedia('(pointer: coarse)').matches && navigator.share) {
    navigator.share({ title: 'Guezus', text: t('inviteText'), url }).catch(() => {}); // игрок закрыл меню
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    toast(t('linkCopied'));
  } catch {
    prompt(t('copyLink'), url);
  }
}

function segment(name, values, label = String) {
  return el('div.seg', { role: 'group' }, values.map((v) => el('button', { type: 'button', 'data-set': name, 'data-value': v, onclick: () => send({ type: 'settings', [name]: v }) }, label(v))));
}

const isTyped = (mode = state.settings.mode) => state.settings.typed && !NO_TYPED.includes(mode);
const duelName = () => (state.solo ? 'endless' : 'duel'); // в игре одному те же сердечки, но раунды без конца
const isHigher = (mode = state.settings.mode) => mode === 'popular' && state.settings.higher;
const isSeries = (mode) => Boolean(state.solo) && isHigher(mode); // до первой ошибки
const isDuel = (mode = state.settings.mode) => isSeries(mode) || Boolean(state.settings.duel && !NO_DUEL.includes(mode));
const modeName = () => [t(isHigher() ? 'higher' : state.settings.mode), isTyped() && t('typed').toLowerCase(), state.duel && !isSeries() && t(duelName()).toLowerCase()].filter(Boolean).join(', ');

function lever() {
  const box = el('span.lever', { 'aria-hidden': 'true' });
  box.innerHTML = '<svg viewBox="0 0 104 60"><rect class="base" x="1" y="37" width="102" height="22" rx="5"/><circle class="lamp" cx="52" cy="50" r="4"/><path class="brass" d="M12 48V30h10v18zM76 48V31h3v9h6v-9h3v17z"/><g class="blade"><path class="brass" d="M15 31h68v6H15z"/><rect class="grip" x="78" y="27" width="24" height="14" rx="6"/></g><circle class="pivot" cx="17" cy="34" r="3.500"/></svg>';
  return box;
}

/** Рубильник typed или duel: рычаг опущен на контакт, значит включено. */
function powerSwitch(name, label = name, about = `${label}About`) {
  return el('button.switch', { type: 'button', role: 'switch', 'data-switch': name, onclick: () => send({ type: 'settings', [name]: !state.settings[name] }) }, el('span', el('b', t(label)), t(about)), lever());
}

/** Пояснение к режиму, а у «Артистов» сразу видно, кого выбрали. */
function aboutMode(id) {
  const picked = id === 'artists' && state.settings.artists.map((a) => a.name).join(', ');
  return picked || t(state.solo && id === 'liked' ? 'likedSolo' : `${{ backwards: state.settings.twist, popular: isHigher(id) ? 'higher' : id }[id] ?? id}About`, { n: state.settings.among });
}

function lobby(fresh) {
  if (fresh) {
    arena = null;
    audio.pause();
    loadedFor = 0;
    app.replaceChildren(
      bar(),
      el('p.notice', { 'data-notice': '' }),
      state.solo ? el('section.invite.alone', el('p.big.solo', t('solo')), el('button.btn.quiet', { type: 'button', onclick: () => leave() }, t('toHome'))) : el('section.invite', el('div', el('p', t('roomCode')), el('p.big', state.code)), el('button.btn.light', { type: 'button', onclick: copyInvite }, t('invite'))),
      pager('lobby', { mode: t('mode'), setup: t('settings'), people: t(state.solo ? 'records' : 'players') }),
      el('div.lobby',
        el('section.panel', { 'data-page': 'mode' },
            el('h2', t('mode')),
            el('div.modes', (state.solo ? SOLO_MODES : MODES).map((id) =>
              el('button.mode', { type: 'button', 'data-set': 'mode', 'data-value': id, onclick: () => {
                send({ type: 'settings', mode: id });
                if (id === 'artists') artistsDialog();
              } }, el('b', t(id)), el('span', aboutMode(id))))), el('p.modeabout', { 'data-about': '' })),
        el('section.panel', { 'data-page': 'setup' },
            el('h2', t('settings')),
            el('div.switches', powerSwitch('typed', 'typed', state.solo ? 'typedSolo' : 'typedAbout'), el('div.choice', { 'data-higher': '' }, segment('higher', [false, true], (v) => t(v ? 'higher' : 'mostPopular'))), powerSwitch('duel', duelName())),
            el('div.pick', { 'data-rounds': '' }, t('rounds'), segment('rounds', [5, 10, 15, 20])),
            el('div.pick', { 'data-hearts': '' }, t('lives'), segment('hearts', [3, 5, 7])),
            el('div.pick', t('secondsToAnswer'), segment('seconds', [10, 20, 30])),
            el('div.extra',
              el('div.pick', { 'data-artists': '' }, t('artists'), el('button.btn.quiet.small', { type: 'button', onclick: artistsDialog }, t('edit'))),
              el('div.pick', { 'data-twist': '' }, segment('twist', ['reverse', 'fast', 'slow'], t)),
              el('div.pick', { 'data-among': '' }, t('tracksAmong'), segment('among', [2, 3, 4])),
              el('div.pick', { 'data-teams': '' }, t('teams'), segment('teams', [0, 2, 3, 4], (n) => (n ? String(n) : t('noTeams')))))),
        el('section.panel', { 'data-page': 'people' }, el('h2', t(state.solo ? 'records' : 'players')), el('ul.people', { 'data-people': '' }),
            state.solo && topButton()),
        el('div.launch',
            el('button.btn', { type: 'button', 'data-start': '', onclick: () => {
              if (state.settings.mode === 'artists' && !state.settings.artists.length) artistsDialog();
              else send({ type: 'start' });
            } }, t('start')),
            !state.solo && el('p', { 'data-wait': '' }),
            el('p.gauge', { 'data-gauge': '', 'aria-live': 'polite' }))));
  }
  const $ = (s) => app.querySelector(s);
  $('[data-notice]').hidden = !state.notice;
  $('[data-notice]').textContent = state.notice ? t(state.notice.key, state.notice) : '';
  for (const b of app.querySelectorAll('[data-set]')) {
    b.setAttribute('aria-pressed', String(state.settings[b.dataset.set]) === b.dataset.value);
    b.disabled = !state.isHost;
  }
  for (const [name, on, banned] of [['typed', isTyped(), NO_TYPED], ['duel', isDuel(), NO_DUEL]]) {
    const b = $(`[data-switch=${name}]`);
    if (!b) continue;
    const off = banned.includes(state.settings.mode) || (name === 'duel' && isSeries());
    b.setAttribute('aria-checked', String(on));
    b.classList.toggle('off', off);
    b.disabled = !state.isHost || off;
  }
  for (const id of ['artists', 'backwards', 'popular']) $(`[data-value=${id}] span`).textContent = aboutMode(id);
  // В «Что популярнее» вписывать нечего, на месте рубильника выбор вопроса.
  $('[data-switch=typed]').hidden = state.settings.mode === 'popular';
  $('[data-higher]').hidden = state.settings.mode !== 'popular';
  $('[data-switch=duel] span').lastChild.textContent = t(isSeries() ? 'oneMiss' : `${duelName()}About`);
  $('[data-among]').hidden = state.settings.mode !== 'popular' || isHigher();
  $('[data-teams]').hidden = state.settings.mode !== 'conquest';
  $('[data-twist]').hidden = state.settings.mode !== 'backwards';
  $('[data-about]').textContent = aboutMode(state.settings.mode);
  $('[data-artists]').hidden = state.settings.mode !== 'artists' || !state.isHost;
  // Дуэль идёт, пока не останется один. Без конца и в «Захвате» раунды просто гаснут: строка остаётся, чтобы высота не менялась.
  const noRounds = isDuel() || state.settings.mode === 'conquest';
  $('[data-rounds]').hidden = isDuel() && !state.solo;
  $('[data-rounds]').classList.toggle('off', noRounds);
  if (noRounds) for (const b of app.querySelectorAll('[data-rounds] button')) b.disabled = true;
  $('[data-hearts]').hidden = !isDuel() || state.solo;
  $('[data-start]').hidden = !state.isHost;
  if (!state.solo) {
    $('[data-wait]').hidden = state.isHost;
    $('[data-wait]').textContent = t('waitStart', { name: state.players.find((p) => p.host)?.name });
  }
  drawGauge();
  if (fresh) showPage(); // он подбирает размер, поэтому лишние настройки уже должны быть скрыты
  if (state.solo) {
    const table = tableNow();
    const mine = TABLES.filter(bestIn);
    $('[data-people]').replaceChildren(...mine.length
      ? mine.map((id) => el(id === table ? 'li.now' : 'li', el('span.who', el('span', t(id)), bestIn(id).typed && typedMark()), el('b.points', String(bestIn(id).score))))
      : [el('li.empty', t('noRecords'))]);
    return;
  }
  const focused = document.activeElement?.dataset.team;
  $('[data-people]').replaceChildren(
    ...byTeam(state.players).map((p) => el('li', avatar(p), el('span.who', nameLines(p, p.host && t('host'), p.guest && t('guest'), guestMusic(p))), teamButton(p))),
    state.players.length < 8 ? el('li.empty', el('span.ava'), t('seats', { n: 8 - state.players.length })) : '');
  if (focused) $(`[data-team="${focused}"]`)?.focus();
}

/** Что принёс игрок: число треков, у гостя число артистов и песен из списка. */
const guestMusic = (p) => [p.guest && p.artists && t('nArtists', { n: p.artists }), (!p.guest || p.likes > p.fan) && t('tracks', { n: p.guest ? p.likes - p.fan : p.likes })].filter(Boolean).join(', ');

const byTeam = (players) => [...players].sort((a, b) => (a.team ?? 0) - (b.team ?? 0));

/** Команда игрока в комнате. Нажатие переводит в следующую: себя может каждый, других только ведущий. */
function teamButton(p) {
  if (p.team === null) return null;
  const name = t(`team${p.team}`);
  if (!state.isHost && p.id !== state.me) return el(`span.team.c${p.team}`, name);
  return el(`button.team.c${p.team}`, { type: 'button', 'data-team': p.id, 'aria-label': `${name}. ${t('changeTeam', { name: p.name })}`, onclick: () => send({ type: 'team', id: p.id }) }, name);
}

// Рекорды игры одному и в комнате. Какие партии идут в зачёт, решает tableOf в records.js.
// Хранятся в records2: прежние, с множителем до ×3, с нынешними несравнимы.
const recordKey = (mode) => boardOf({ mode: isHigher(mode) ? 'higher' : mode, typed: isTyped(mode), rounds: isDuel(mode) || isHigher(mode) ? 'endless' : state.settings.rounds, seconds: state.settings.seconds });
/** Чего не хватает партии для рекорда: подпись и настройки, которые это исправят. */
function missing() {
  const { mode, duel } = state.settings;
  if (!SOLO_MODES.includes(mode)) return ['noTable']; // там другие очки
  const long = duel || isHigher(); // раундов без счёта
  const usual = long ? { seconds: 20 } : { rounds: 10, seconds: 20 };
  if (isOther()) return mode === 'popular' ? ['needTwo', { among: 2, ...usual }] : ['needReverse', { twist: 'reverse', ...usual }];
  return [long ? 'needSeconds' : 'needRounds', usual];
}

/** Настройки комнаты меняет только ведущий. */
const canFix = () => state.isHost && Boolean(missing()[1]);

/**
 * Рычаг общей таблицы. Включён, когда игрок участвует и партия идёт в зачёт. Неподходящие настройки сами его выключают,
 * но прежние рекорды остаются в таблице: убирает их только сам игрок. Включение делает настройки зачётными.
 */
function drawGauge() {
  const gauge = app.querySelector('[data-gauge]');
  if (!gauge) return; // уже другой экран
  const joined = online.joined();
  const table = tableNow();
  if (table && joined) online.seen();
  const change = () => {
    const joined = online.joined();
    if (!tableNow()) {
      if (!canFix()) return;
      send({ type: 'settings', ...missing()[1] });
      if (joined) return;
    }
    (joined ? online.forget() : online.join(myCard())).catch((e) => {
      console.warn(e);
      if (joined) toast(t('leaveLater'));
    }).finally(drawGauge);
    drawGauge();
  };
  const on = Boolean(table && joined);
  gauge.classList.toggle('lit', on);
  if (!gauge.firstChild) { // дальше рычаг остаётся тем же, чтобы его движение было видно
    gauge.append(el('button', { type: 'button', role: 'switch', 'data-share': '', onclick: change }, el('i', { 'aria-hidden': 'true' }), el('span', el('b', t('shared')), el('small')), lever()));
  }
  const button = gauge.firstChild;
  button.disabled = !table && !canFix();
  button.setAttribute('aria-checked', on);
  button.querySelector('small').textContent = t(!table ? missing()[0] : joined ? 'seenByAll' : 'seenByYou');
}

/** Счёт для рекорда: «По памяти» труднее, поэтому ×1,2. */
const recordScore = (score) => (isTyped() ? withBonus(score) : score);
const isTypedBoard = (board) => board.includes('typed');
const typedMark = () => el('small.typedmark', t('typed'));

/** Другие варианты режима труднее или легче, в одну таблицу с обычным их не поставить. */
const isOther = () => {
  const { mode, twist, among } = state.settings;
  return (mode === 'backwards' && twist !== 'reverse') || (mode === 'popular' && !isHigher() && among !== 2);
};
/** Таблица, в которую пойдёт партия с нынешними настройками, или null. */
const tableNow = () => {
  return isOther() ? null : tableOf(recordKey(state.settings.mode));
};
/** Лучший результат игрока в таблице: {score, typed} или undefined. */
const bestIn = (table) => Object.entries(store.get('records2') ?? {}).filter(([board]) => tableOf(board) === table)
  .map(([board, score]) => ({ score, typed: isTypedBoard(board) })).sort((a, b) => b.score - a.score)[0];
const bestNow = () => (tableNow() && bestIn(tableNow())?.score) ?? 0;

/** Запоминает счёт, если партия в зачёт и он лучше прежнего. */
function saveRecord() {
  if (!tableNow()) return;
  const board = recordKey(state.settings.mode);
  const score = recordScore(state.record.score);
  store.set('lastBoard', board); // с неё откроется таблица на главной
  if (score <= (store.get('records2')?.[board] ?? 0)) return;
  store.set('records2', { ...store.get('records2'), [board]: score });
  store.set('recordRounds', { ...store.get('recordRounds'), [board]: state.record.rounds });
}

// ---------- общая таблица рекордов ----------

if (store.get('recordsOut') === null && localStorage.getItem('recordsKey') === 'null') store.set('recordsOut', true); // убрал себя до того, как участие стало обычным
const online = createRecords(store);
const oldTyped = withOldTyped(store.get('records2'));
if (oldTyped) store.set('records2', oldTyped);
const myName = () => store.get('name') || t('player');
/** Фото из Spotify видно всем, только если игрок сам выбрал его для таблицы. */
const canShowPhoto = () => /^https:\/\/i\.scdn\.co\/image\/[0-9a-f]{20,80}$/.test(photo ?? '');
const myCard = () => ({ name: myName(), avatar: myCat() ?? 0, photo: store.get('recordsFace') === 'photo' && canShowPhoto() ? photo : null });
const syncRecords = () => online.sync(myCard());
const modeOf = (board) => board.split(/[-:]/)[0];
const topButton = () => el('button.btn.quiet.small', { type: 'button', 'data-top': '', onclick: topDialog }, t('topTable'));

/** Одна таблица на режим, «Без конца» общая. Клавиши всех таблиц видны всегда, пустые бледнее. «По памяти» отмечено у результата. */
function topDialog() {
  let table = (state ? tableNow() : tableOf(store.get('lastBoard') ?? '')) ?? 'liked';
  let looking = true; // пока игрок сам не выбрал, пустую таблицу меняем на самую заполненную
  let asked = 0;
  const keys = el('div.seg', { role: 'group' });
  const list = el('div.toplist', { 'aria-live': 'polite' });
  const own = el('ol.people.own');
  const foot = el('div.topfoot');
  const box = el('dialog.panel.top10', { 'aria-labelledby': 'toptitle', onclose: () => {
    box.remove();
    if (!online.joined()) return;
    online.seen(); // строка внизу окна прочитана, теперь можно отправлять
    syncRecords().catch((e) => console.warn(e));
  } },
    el('div.tophead', el('h2', { id: 'toptitle' }, t('topTable')), el('button.btn.quiet.small', { type: 'button', autofocus: true, onclick: () => box.close() }, t('close'))),
    keys, el('p.toprule'), list, own, foot);
  const row = (r) => {
    const about = table === 'endless' && t(modeOf(r.board) === 'typed' ? 'liked' : modeOf(r.board));
    return el(r.me ? 'li.mine' : 'li', el('span.place', String(r.place)), avatar({ name: r.name, color: r.place % 8, avatar: r.photo ?? r.avatar, spare: r.avatar }),
      el('span.who', el('span.nick', { title: r.name }, r.name), about && el('small', about), isTypedBoard(r.board) && typedMark()), el('b.points', String(r.score)));
  };

  /** filled: таблицы, где уже есть результаты, пока не загрузились, неизвестно. */
  function drawKeys(filled) {
    keys.replaceChildren(...TABLES.map((id) => el(!filled || filled.has(id) ? 'button' : 'button.blank', { type: 'button', 'data-top-id': id, 'aria-pressed': String(id === table), onclick: () => {
      looking = false;
      table = id;
      drawKeys(filled);
      load();
    } }, t(id))));
    box.querySelector('.toprule').textContent = t(table === 'higher' ? 'ruleHigher' : table === 'endless' ? 'ruleEndless' : 'rule');
  }
  async function load(before) {
    const n = ++asked;
    list.replaceChildren(el('p', t('loadingTop')));
    own.replaceChildren();
    try {
      await (before ? before() : syncRecords());
      const { rows, me: mine, boards } = await online.top(table);
      if (n !== asked) return; // уже выбрали другую таблицу
      const filled = new Map();
      for (const [board, players] of boards) if (tableOf(board)) filled.set(tableOf(board), (filled.get(tableOf(board)) ?? 0) + players);
      if (looking && !rows.length && filled.size) {
        looking = false;
        [table] = [...filled].reduce((a, b) => (b[1] > a[1] ? b : a));
        load();
        return;
      }
      looking = false;
      drawKeys(filled);
      list.replaceChildren(rows.length ? el('ol.people', rows.map(row)) : el('p', t('topEmpty')));
      if (mine && !rows.some((r) => r.me)) own.replaceChildren(row({ ...mine, me: true }));
      list.querySelector('.mine')?.scrollIntoView({ block: 'nearest' });
    } catch (e) {
      console.warn(e);
      if (n !== asked) return;
      list.replaceChildren(el('p', t('topFailed')), el('button.btn.quiet.small', { type: 'button', onclick: () => load(before) }, t('retry')));
    }
    drawFoot();
  }

  /** Фото или котёнок. До участия это только выбор, после него сразу меняет строки в таблице. */
  function faces() {
    const pick = (face, picture) => el('button', { type: 'button', 'aria-label': t(face === 'photo' ? 'showPhoto' : 'showCat'), 'aria-pressed': String((store.get('recordsFace') === 'photo') === (face === 'photo')), onclick: () => {
      store.set('recordsFace', face);
      if (online.joined()) load();
      else drawFoot();
    } }, avatar({ name: '', color: 0, avatar: picture }));
    return el('div.faces', { role: 'group' }, pick('photo', photo), pick('cat', myCat() ?? 0));
  }
  function drawFoot() {
    const joined = online.joined();
    const withPhoto = Boolean(myCard().photo);
    foot.replaceChildren(
      el('p', t(withPhoto ? 'topConsentPhoto' : 'topConsent')),
      el('div.topacts', joined
        ? el('button.btn.quiet.small', { type: 'button', onclick: () => load(() => online.forget()) }, t('leaveTop'))
        : el('button.btn.small', { type: 'button', onclick: () => load(() => online.join(myCard())) }, t('joinTop')),
      canShowPhoto() && faces()));
  }
  drawKeys();
  drawFoot();
  document.body.append(box);
  box.showModal();
  load();
}

/** После игры: место игрока рядом с кнопкой таблицы. */
function topLine() {
  const place = el('span');
  const table = tableNow();
  if (table && online.joined()) {
    syncRecords().then(() => online.top(table)).then(({ me: mine, total }) => {
      if (mine) place.textContent = t('topPlace', { place: mine.place, total });
    }).catch((e) => console.warn(e)); // рекорд уйдёт в следующий раз
  }
  return el('div.topline', topButton(), place);
}

/** Имя в одну строку (длинное обрезается многоточием), под ним подробности через запятую. */
function nameLines(p, ...details) {
  const about = [p.id === state.me && t('you'), ...details].filter(Boolean).join(', ');
  return [el('span.nick', { title: p.name }, p.name), about && el('small', about)];
}

function avatar(p) {
  const face = el(`span.ava.c${p.color}`, { 'aria-hidden': 'true' });
  const cat = (n) => (face.innerHTML = catSvg(n));
  const letter = () => face.replaceChildren([...p.name][0]?.toUpperCase() ?? '?');
  if (typeof p.avatar === 'number') cat(p.avatar);
  else if (p.avatar) face.append(el('img', { src: p.avatar, alt: '', referrerpolicy: 'no-referrer', onerror: () => (typeof p.spare === 'number' ? cat(p.spare) : letter()) }));
  else letter();
  return face;
}
const seconds = (ms, digits = 1) => t('seconds', { n: number(ms / 1000, digits) });

function disc(inner, ring) {
  const arm = el('div.arm', { 'aria-hidden': 'true' });
  arm.innerHTML = '<svg viewBox="0 0 40 100"><circle cx="30" cy="10" r="8"/><path d="M30 10 L30 62 L14 86"/><rect x="7" y="82" width="11" height="15" rx="2" transform="rotate(34 12 89)"/></svg>';
  return el('div.disc', ring, el('div.vinyl'), el('div.label', inner), el('i.pin'), arm);
}

const BLUR = [[0, 15], [0.5, 6], [0.85, 1.6], [1, 0]]; // доля раунда и размытие, то же в @keyframes clear
const BLUR_DETAIL = 1.5; // точек на ширину размытия, меньше заметно ступеньками

/** Сколько точек по ширине показывать в эту долю раунда. */
function detailAt(passed) {
  const next = Math.max(1, BLUR.findIndex(([at]) => at >= passed));
  const [[from, wide], [to, narrow]] = [BLUR[next - 1], BLUR[next]];
  const blur = wide + ((narrow - wide) * (passed - from)) / (to - from);
  return blur > 0 ? Math.ceil((100 * BLUR_DETAIL) / blur) : Infinity;
}

/** Уменьшает вдвое за раз: за один шаг браузеры берут лишь отдельные точки, и картинка мерцает. */
function smaller(image, size) {
  let from = image;
  for (let side = Math.min(image.naturalWidth, image.naturalHeight); ; ) {
    const next = Math.max(size, Math.ceil(side / 2));
    const small = el('canvas', { width: next, height: next });
    const [w, h] = [from.naturalWidth ?? from.width, from.naturalHeight ?? from.height];
    small.getContext('2d').drawImage(from, (w - side) / 2, (h - side) / 2, side, side, 0, 0, next, next);
    if (next <= size) return small;
    from = small;
    side = next;
  }
}

/**
 * Обложка, которая проясняется к концу раунда. До ответа на странице только холст, где точек не больше, чем видно сквозь размытие:
 * чёткую картинку нельзя перетащить, сохранить или открыть долгим нажатием.
 */
function sleeve({ picture, leftMs }, count) {
  if (!count) return el('div.disc.sleeve.open', el('div.art', el('img', { src: picture, alt: '' })));
  const total = state.settings.seconds * 1000;
  const canvas = el('canvas');
  canvas.style.animationDuration = `${total}ms`;
  canvas.style.animationDelay = `${leftMs - total}ms`;
  const end = performance.now() + leftMs;
  const image = new Image();
  let shown = 0;
  const draw = () => {
    const full = Math.min(image.naturalWidth, image.naturalHeight);
    const passed = 1 - (end - performance.now()) / total;
    const size = Math.min(full, detailAt(Math.min(1, Math.max(0, passed))));
    if (size > shown) {
      const small = smaller(image, size);
      canvas.width = canvas.height = shown = size;
      canvas.getContext('2d').drawImage(small, 0, 0);
    }
    if (size < full) requestAnimationFrame(() => canvas.isConnected && draw());
  };
  image.onload = draw;
  image.src = picture;
  return el('div.disc.sleeve', el('div.art', canvas), count);
}

function countdownRing(leftMs, total = state.settings.seconds * 1000) {
  const box = el('div');
  box.innerHTML = '<svg class="ring" viewBox="0 0 36 36" aria-hidden="true"><circle class="track" cx="18" cy="18" r="16.5"/><circle class="left" cx="18" cy="18" r="16.5" pathLength="100"/></svg>';
  const left = box.querySelector('.left');
  left.style.animationDuration = `${total}ms`;
  left.style.animationDelay = `${leftMs - total}ms`;
  return box.firstChild;
}

const markText = (mark) => t({ right: 'markRight', wrong: 'markWrong', none: 'markNone', own: 'markOwn', out: 'markOut' }[mark]);

function playerNote(p) {
  if (!p.online) return t('offline');
  if (isWatching(p)) return t('markOut');
  if (state.phase === 'play') return t(p.answered ? 'answered' : 'thinking');
  if (state.phase !== 'reveal') return '';
  const mark = p.stats.marks.at(-1);
  if (!mark) return '';
  return p.ms !== null && mark !== 'own' ? `${markText(mark)}, ${seconds(p.ms)}` : markText(mark);
}

function moveMark(move) {
  if (!move) return null;
  return el(move > 0 ? 'small.up' : 'small.down', { 'aria-label': t(move > 0 ? 'up' : 'down', { n: Math.abs(move) }) }, `${move > 0 ? '▲' : '▼'}${Math.abs(move)}`);
}

/** Для телефона, где столбцы с серией и временем не помещаются. */
const summary = (s) => (s.avgMs === null ? t('streak', { n: s.best }) : t('summary', { n: s.best, time: seconds(s.avgMs) }));

/** Отметки по раундам. В бесконечной игре помещаются только последние 30. */
function markRow(marks) {
  const skipped = Math.max(0, marks.length - 30);
  return el('div.marks', marks.slice(skipped).map((m, i) => {
    const label = t('roundMark', { n: skipped + i + 1, mark: markText(m) });
    return el(`i.${m}`, { title: label, role: 'img', 'aria-label': label });
  }));
}

/** Вместо таблицы в игре одному: счёт, множитель и рекорд, к которому идёшь. */
function scoreCard() {
  const [me] = state.players;
  const best = bestNow();
  return el('div.scorecard',
    el('div', el('span', t('points')), el('b.big', String(me.score)), me.gained ? el('small.up', `+${me.gained}`) : null),
    state.duel && hearts(me),
    el('dl',
      el('div', el('dt', t('multiplier')), el('dd', el('span.times', { 'data-x': me.next }, times(me.next)))),
      el('div', el('dt', t('guessed')), el('dd', `${me.stats.right}/${me.stats.total}`)),
      tableNow() && el('div', el('dt', t('record')), el('dd', !best ? t('none') : recordScore(me.score) > best ? t('beaten') : String(best)))),
    markRow(me.stats.marks),
    el('button.btn.quiet.small', { type: 'button', onclick: () => {
      if (state.duel) { // бесконечную игру можно закончить самому, счёт не пропадает
        saveRecord();
        syncRecords().catch((e) => console.warn(e));
      }
      send({ type: 'lobby' });
    } }, t('endGame')));
}

const standings = () => (state.field ? chips() : state.solo ? scoreCard() : board(false));

/** «Захват»: чей это помощник. */
function helping(p) {
  const lord = state.players.find((q) => q.id === state.field?.lords[p.id]);
  if (lord && state.field.seats.length === 2) return t('castleLost'); // вдвоём партия на этом кончается
  return lord && (p.team === null || lord.team !== p.team) && t('helps', { name: lord.name }); // за свою команду воюют и так
}

/** Таблица игроков. В итогах добавляются среднее время, лучшая серия и отметки по раундам. */
function board(full) {
  const list = [...state.players].sort((a, b) => a.place - b.place);
  const { duel } = state;
  const head = ['place', 'player', duel && !full ? 'lives' : 'guessed', full ? (duel ? 'lives' : 'bestStreak') : 'multiplier', full && 'avgTime', full && 'byRound', 'points'];
  return el(`table.board${full ? '.full' : ''}${duel ? '.duel' : ''}`,
    el('thead', el('tr', head.filter(Boolean).map((h) => el(h === 'byRound' ? 'th.rounds' : 'th', { scope: 'col' }, h === 'place' ? el('span.sr', t(h)) : t(h))))),
    el('tbody', list.map((p) => {
      const { stats } = p;
      const row = el('tr',
        el('td.place', String(p.place), moveMark(stats.move)),
        el('th.name', { scope: 'row' }, el('div', avatar(p), el('span', full ? nameLines(p, p.team !== null && t(`team${p.team}`), helping(p)) : [el('span.nick', { title: p.name }, p.name), el('small', playerNote(p))], full && el('small.narrow', summary(stats))))),
        el('td', duel && !full ? hearts(p, true) : `${stats.right}/${stats.total}`),
        el('td', full ? (duel ? hearts(p, true) : String(stats.best)) : el('span.times', { 'data-x': p.next }, times(p.next))),
        full && el('td', stats.avgMs === null ? t('none') : seconds(stats.avgMs)),
        full && el('td.rounds', markRow(stats.marks)),
        el('td.score', String(p.score), p.gained ? el('small', { 'data-gain': `+${p.gained}` }, p.multiplier > 1 ? `${p.base} ${times(p.multiplier)}` : `+${p.gained}`) : null));
      if (p.id === state.me) row.classList.add('me');
      if (full && p.place === 1 && p.score) row.classList.add('first');
      if (!p.online || (!full && isWatching(p))) row.classList.add('off');
      if (state.phase === 'play' && p.answered) row.classList.add('done');
      return row;
    })));
}

const credits = (track) => track.artists ?? track.artist;
const times = (x) => `×${number(x, x % 1 ? 1 : 0)}`;

const likedNow = new Set(); // что лайкнуто из игры, пока открыта страница

function likeButton(track) {
  const key = `${track.artist}|${track.title}`;
  const b = el('button.like', { type: 'button' });
  const show = (text, on, busy = false) => {
    b.replaceChildren(el('span', { 'aria-hidden': 'true' }, on ? '♥' : '♡'), el('span.words', ` ${text}`));
    b.disabled = on || busy;
    b.classList.toggle('on', on);
  };
  const done = track.liked || likedNow.has(key);
  show(t(done ? 'inYourLikes' : 'like'), done);
  b.addEventListener('click', async () => {
    show(t('saving'), false, true);
    try {
      const id = await saveTrack(CLIENT_ID, track);
      likedNow.add(key);
      likes.push({ title: track.title, artist: track.artist, artists: credits(track), isrc: track.isrc, id });
      store.set('likes', likes);
      introduce();
      show(t('inYourLikes'), true);
    } catch (e) {
      show(t('like'), false);
      toast(e instanceof SpotifyError ? e.message : t('likeFailed'));
    }
  });
  return b;
}

const trackLines = (t) => el('div.track', el('b', t.title), el('span', credits(t)));

function gameScreen(discNode, under, main) {
  if (state.field) {
    const screen = el('section.campaign', (arena ??= createField()).node, el('div.deck', discNode, under), el('div.main', main), el('div.seats', { 'data-board': '' }, chips()));
    screen.classList.toggle('playing', !audio.paused);
    screen.classList.toggle('revealed', state.phase === 'reveal');
    app.replaceChildren(bar(), screen);
    showField();
    return;
  }
  const stage = el('section.stage', el('div.deck', discNode, el('div.under', under)), el('div.main', main), el('div.boardbox', { 'data-board': '' }, standings()));
  // По этим классам style.css занимает место под всё, что появится после ответа.
  stage.classList.toggle('alone', state.solo);
  stage.classList.toggle('canlike', Boolean(likes));
  stage.classList.toggle('sliced', state.settings.mode === 'popular' && !isHigher());
  stage.classList.toggle('typed', isTyped());
  stage.classList.toggle('playing', !audio.paused);
  stage.classList.toggle('revealed', state.phase === 'reveal');
  app.replaceChildren(bar(), stage);
}

function loading(fresh) {
  if (state.round) loadAudio(state.n, state.round);
  if (fresh && state.round === null) tick({ pitch: 700, body: 90, level: 1.4 }); // пластинка легла на диск
  const four = !state.field && state.settings.mode !== 'whose' && !isHigher();
  if (fresh) gameScreen(disc(drawing('span.big', letterG())), null, [
    el('div.verdict', el('p.big', t('loadingRound')), el('p', { 'data-waiting': '' })),
    four && el('div.hold'), // место под четыре варианта, чтобы с их приходом экран не менял размер
  ]);
  app.querySelector('[data-waiting]').textContent = state.waiting?.length ? t('waitingFor', { names: state.waiting.join(', ') }) : '';
}

// ---------- «Захват» ----------

/** Карточки игроков: земля и сумма нынешнего мини-раунда. */
function chips() {
  const { seats, sums } = state.field;
  if (!fighting()) settled = state; // пока идут бои, счёт и места прежние
  const { players, field: { lords } } = settled?.field ? settled : state;
  const { rival, raiders } = clash();
  const queue = state.field.share?.queue; // на разделе карточки стоят в порядке ходов
  const turn = (p) => (queue ? queue.findIndex((q) => q.id === p.id) : p.place);
  return players.map((p) => ({ ...p, online: state.players.find((q) => q.id === p.id)?.online, answered: state.players.find((q) => q.id === p.id)?.answered })).filter((p) => seats.includes(p.id)).sort((a, b) => turn(a) - turn(b)).map((p) => {
    const lord = seats.length > 2 && state.players.find((q) => q.id === lords[p.id]);
    const share = queue?.[turn(p)];
    const node = el('div.seat', el('span.faces2', avatar(p), lord && avatar(lord)),
      state.phase !== 'fight' && (p.id === rival ? swords('foe') : raiders.includes(p.id) && swords('raider')),
      el('span.who', el('span.nick', { title: p.name }, p.name), el('small', lord ? t('helps', { name: lord.name }) : p.online ? t(share ? 'placeSum' : 'nSum', { n: sums[p.id], place: turn(p) + 1 }) : t('offline'))),
      share ? shareMark(share) : el('b.points', { title: t('points') }, String(p.score)));
    node.classList.toggle('turn', Boolean(share) && p.id === state.field.share.picker);
    node.dataset.sum = sums[p.id];
    node.classList.toggle('me', p.id === state.me);
    node.classList.toggle('done', state.phase === 'play' ? p.answered : state.phase === 'aim' ? state.field.raids.some((x) => x.by === p.id) : state.field.ready.includes(p.id));
    node.classList.toggle('off', !p.online);
    return node;
  });
}

/** Сколько клеток игроку осталось взять. */
function shareMark({ left }) {
  const node = el('b.points.take', { 'aria-label': t('takeLand', { n: left }) });
  node.innerHTML = `<svg viewBox="0 0 24 26" aria-hidden="true"><path d="M12 2l9.500 5.500v11L12 24l-9.500-5.500v-11z"/></svg>`;
  node.append(left ? String(left) : '✓');
  return node;
}

let arena = null; // поле одно на всю партию: экраны вокруг него меняются, а оно остаётся
let settled = null; // состояние до боёв
let fightsEnd = 0;
const fighting = () => state.phase === 'fight' && performance.now() < fightsEnd;

/** С кем сейчас решается спор: на кого напал игрок и кто напал на него. */
function clash() {
  const { raids, fights, cells } = state.field;
  const list = raids.length ? raids : fights;
  const owner = (r) => r.owner ?? cells.find((c) => c.key === r.to)?.owner;
  const mine = list.find((r) => r.by === state.me);
  return { rival: mine ? owner(mine) : null, raiders: list.filter((r) => owner(r) === state.me).map((r) => r.by) };
}
const nameOf = (id) => state.players.find((p) => p.id === id)?.name ?? '';

/** Мечи: зелёные у того, на кого напал ты, красные у того, кто напал на тебя. */
function swords(kind) {
  const node = el(`span.swords.${kind}`, { role: 'img', 'aria-label': t(kind === 'foe' ? 'isTarget' : 'isRaider') });
  node.innerHTML = '<svg viewBox="0 0 24 24"><g fill="none" stroke-linecap="round"><path class="edge" d="M5 4l12 12M19 4L7 16"/><path class="hilt" d="M13.500 19.500l6-6M10.500 19.500l-6-6M17.500 17.500l3 3M6.500 17.500l-3 3"/></g></svg>';
  return node;
}

function showField() {
  if (!arena?.node.isConnected) return;
  const { field, phase } = state;
  const focused = document.activeElement?.closest?.('[data-cell]')?.dataset.cell;
  arena.draw(field, state.players, { can: field.picking, mine: state.me, faint: phase === 'aim', chosen: phase === 'fight' ? null : field.raids.find((x) => x.by === state.me)?.to ?? null, label: (c) => {
    const owner = state.players.find((p) => p.id === c.owner);
    return owner ? t(c.castle ? 'castleOf' : 'landOf', { name: owner.name }) : t('freeLand');
  } });
  if (focused) arena.node.querySelector(`[data-cell="${focused}"]`)?.focus();
}

function tapCell(e) {
  if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
  const cell = e.target.closest?.('.tile.can');
  if (!cell) return;
  e.preventDefault();
  tick();
  buzz(12);
  send({ type: 'tap', key: cell.dataset.cell });
}
app.addEventListener('click', tapCell);
app.addEventListener('keydown', tapCell);

/** Что делать игроку сейчас или чем кончились его бои. */
function fieldText() {
  const { field, phase, me } = state;
  if (phase === 'intro') return [t('howTo'), ''];
  if (phase === 'fight') {
    const lines = [];
    const fell = field.fights.filter((f) => f.fell);
    if (field.seats.length > 2) for (const f of fell) lines.push(f.owner === me ? t('nowHelp', { name: nameOf(field.lords[me]) }) : t('castleFell', { name: nameOf(f.owner), lord: nameOf(field.lords[f.owner]) }));
    const mine = field.fights.find((f) => f.by === me);
    const lost = field.fights.filter((f) => f.owner === me && f.won && !f.fell && !f.castle).length;
    const held = field.fights.filter((f) => f.owner === me && !f.won).length;
    const home = fell.some((f) => f.owner === me);
    const towersOf = (key) => field.cells.find((c) => c.key === key)?.towers;
    const hit = field.fights.find((f) => f.owner === me && f.won && f.castle);
    if (mine?.won && mine.castle && towersOf(mine.to)) lines.push(t('towersLeft', { n: towersOf(mine.to) }));
    if (hit && !home) lines.push(t('yourTowersLeft', { n: towersOf(hit.to) }));
    if (lost) lines.push(t('landLost', { n: lost }));
    const cutBy = (f) => field.cuts.filter(f).reduce((n, c) => n + c.keys.length, 0);
    const [gained, cutOff] = [cutBy((c) => c.by === me), cutBy((c) => c.owner === me)];
    if (gained) lines.push(t('youCut', { n: gained }));
    if (cutOff) lines.push(t('youWereCut', { n: cutOff }));
    if (held) lines.push(t('raidHeld', { n: held }));
    return [home ? t('yourCastleFell') : mine ? t(mine.won ? (mine.castle ? (mine.fell ? 'castleTaken' : 'towerDown') : 'landTaken') : 'raidFailed') : t('fightOver'), lines.join('. ')];
  }
  if (isWatching(self())) return [t('watching'), ''];
  if (phase === 'aim') {
    const { rival } = clash();
    const slice = field.slices[field.raids.find((x) => x.by === me)?.to];
    if (rival) return [t('yourTarget', { name: nameOf(rival) }), slice ? t('willCut', { n: slice.length }) : t('canChange')];
    return field.picking.length ? [t('chooseTarget'), t('aimHint')] : [t('noTarget'), ''];
  }
  const { queue, picker } = field.share;
  const mine = queue.findIndex((q) => q.id === me);
  if (picker !== me) return [t('picks', { name: nameOf(picker) }), queue[mine].left ? t('yourShare', { n: queue[mine].left }) : t('shareDone')];
  const { left } = queue[mine];
  return [t(field.picking.length ? 'takeOne' : 'landTaken'), left ? t('yourShare', { n: left }) : t('shareDone')];
}

function showStep() {
  if (!['intro', 'aim', 'share', 'fight'].includes(state?.phase) || !state.field) return;
  const box = app.querySelector('.campaign .verdict');
  if (!box) return;
  const now = fighting() && currentFight();
  if (now) {
    const mine = [now.by, now.owner].includes(state.me);
    box.replaceChildren(el('p.big.versusline', el('span', nameOf(now.by)), swords('foe'), el('span', nameOf(now.owner))), el('p', mine ? t('yourFight') : ''));
  } else {
    const [big, small] = fieldText();
    box.replaceChildren(el('p.big', big), el('p', small));
  }
  showField();
}

/** Бой, который сейчас показан на поле. */
function currentFight() {
  const { fights, step } = state.field;
  const passed = performance.now() - (fightsEnd - fights.length * step);
  return fights[Math.min(fights.length - 1, Math.max(0, Math.floor(passed / step)))];
}

/** Правила перед партией. */
function howTo() {
  const row = (art, title, about) => {
    const pic = el('span.art3', { 'aria-hidden': 'true' });
    pic.innerHTML = art;
    return el('li', pic, el('span', el('b', t(title)), t(about)));
  };
  const note = '<svg viewBox="0 0 40 40"><path d="M15 30V9l17-4v21" fill="none" stroke="#a8cf62" stroke-width="3.500" stroke-linejoin="round"/><ellipse cx="11" cy="30" rx="5.500" ry="4.500" fill="#a8cf62"/><ellipse cx="28" cy="26" rx="5.500" ry="4.500" fill="#a8cf62"/></svg>';
  return el('ul.howto', row(note, 'howSum', 'howSumAbout'), row(swords('foe').innerHTML, 'howRaid', 'howRaidAbout'), row(castleSvg(1), 'howCastle', 'howCastleAbout'), row(scissorsSvg, 'howCut', 'howCutAbout'),
    el('li', el('button.btn', { type: 'button', 'data-ready': '', onclick: () => send({ type: 'tap', key: 'ready' }) }, t('understood'))));
}

/** Что дают особые клетки этого поля. */
function bonuses() {
  const { cells } = state.field;
  const row = (art, ...text) => {
    const pic = el('span.art3', { 'aria-hidden': 'true' });
    pic.innerHTML = art;
    return el('li', pic, el('span', ...text));
  };
  return el('ul.bonuses', ['record', 'amp', 'shop'].filter((kind) => cells.some((c) => c.point === kind)).map((kind) => row(pointSvg(kind), t(`point_${kind}`))));
}

/** Бои, которые решают на этом дополнительном треке. */
const tied = () => state.field.duels.filter((f) => (state.phase === 'reveal' ? f.fresh : f.won === null));

/** Бои хода по порядку: у кого больше верных, тот и победил. Строка открывается вместе с боем на поле. */
function duels(fights = state.field.fights) {
  const { step } = state.field;
  const side = (id, won, n) => {
    const p = state.players.find((q) => q.id === id);
    return el(`span.side${won ? '.won' : ''}`, avatar(p), el('span.nick', p.name), el('b', String(n)));
  };
  const left = state.phase === 'fight' ? performance.now() - (fightsEnd - fights.length * step) : Infinity;
  return el(`ul.duels${fights.length > 4 ? '.many' : ''}`, fights.map((x, i) => {
    const row = el('li', side(x.by, x.won, x.score[0]), swords(x.won ? 'foe' : 'raider'), side(x.owner, x.won === false, x.score[1]));
    row.classList.toggle('mine', [x.by, x.owner].includes(state.me));
    row.style.animationDelay = `${Math.max(-1000, i * step - left)}ms`;
    return row;
  }));
}

/** Шаг без музыки: правила, выбор цели, раздел земли или бои. */
function fieldStep(fresh) {
  const { field, phase } = state;
  if (fresh) {
    audio.pause();
    clearTimeout(fightTimer);
    if (phase === 'fight') {
      const passed = field.fullMs - field.leftMs; // вернувшийся посреди боёв видит их конец
      const length = FIGHT_START + field.fights.length * field.step;
      fightsEnd = passed < 1000 && length < field.fullMs ? performance.now() + length : 0;
      fightTimer = setTimeout(() => {
        if (state?.phase !== 'fight') return;
        showStep();
        app.querySelector('[data-board]').replaceChildren(...chips());
        app.querySelector('.goal')?.replaceWith(goalChip());
        if (state.field.fights.some((x) => x.won)) buzz([20, 40, 20]);
      }, Math.max(0, fightsEnd - performance.now()) + 20);
    }
    const count = el('span.big', { 'aria-hidden': 'true' });
    gameScreen(disc(phase === 'fight' ? drawing('span.big', letterG()) : count, phase === 'fight' ? null : countdownRing(field.leftMs, field.fullMs)), null,
      [el('div.verdict', { 'aria-live': 'polite' }), phase === 'fight' ? duels() : phase === 'intro' ? howTo() : bonuses()]);
    if (phase !== 'fight') {
      const end = performance.now() + field.leftMs;
      const update = () => {
        count.textContent = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      };
      update();
      ticker = setInterval(update, 200);
    } else {
      let shown = null;
      ticker = setInterval(() => {
        const now = fighting() && currentFight();
        if (now && now !== shown) showStep();
        shown = now;
      }, 100);
    }
  }
  showStep();
  const ready = app.querySelector('[data-ready]');
  if (ready && (field.ready.includes(state.me) || isWatching(self()))) {
    ready.disabled = true;
    ready.textContent = t('waitOthers');
  }
  app.querySelector('[data-board]').replaceChildren(...chips());
}
let fightTimer;

/** Зачем сейчас угадывать: против кого бой или сколько будет земли. */
function whyGuess() {
  if (state.field.sharing) return t('sumForLand');
  if (state.field.extra) return t('tieWith', { names: [...new Set(tied().filter((f) => [f.by, f.owner].includes(state.me)).map((f) => nameOf(f.by === state.me ? f.owner : f.by)))].join(', ') });
  const { rival, raiders } = clash();
  return [rival && t('yourTarget', { name: nameOf(rival) }), raiders.length && t('underAttack', { n: raiders.length, names: raiders.map(nameOf).join(', ') })].filter(Boolean).join('. ');
}

function verdict() {
  const r = state.round;
  const { gained = 0, base, multiplier } = state.players.find((p) => p.id === state.me) ?? {};
  if (state.field?.extra) return extraVerdict();
  if (isWatching(self())) return t('watching');
  if (r.bluff) return gained ? t('bluffWorked', { n: gained }) : t('bluffFailed');
  if (r.mine === null) return t('timeUp');
  return r.correct.includes(r.mine) ? (multiplier > 1 ? `${t('right')} ${base} ${times(multiplier)} = ${gained}` : `${t('right')} +${gained}`) : t('miss');
}

/** Чем дополнительный трек кончился для ничьих игрока, а для зрителя для всех. */
function extraVerdict() {
  const mine = tied().filter((f) => isWatching(self()) || [f.by, f.owner].includes(state.me));
  if (mine.some((f) => f.won === null)) return t('stillTie');
  if (isWatching(self())) return t('tieOver');
  const results = new Set(mine.map((f) => f.won === (f.by === state.me)));
  return t(results.size > 1 ? 'tieOver' : results.has(true) ? 'tieWon' : 'tieLost');
}

/** Чем раунд кончился для дуэли, если случилось важное. */
function duelText() {
  if (!state.duel || state.solo) return '';
  if (state.spared) return t('spared');
  const gone = state.players.filter((p) => p.lost && !p.hearts).map((p) => p.name);
  return gone.length ? t('knockedOut', { n: gone.length, names: gone.join(', ') }) : '';
}

function originText({ kind, names, savers, fans, artist }) {
  if (state.solo) return kind === 'similar' ? t('similarTo', { artist }) : '';
  if (kind === 'similar') return t('similarFrom', { artist, names: [...names, ...savers, ...fans].join(', ') });
  return [names.length && t('inLikes', { names: names.join(', ') }), savers.length && t('heardBy', { n: savers.length, names: savers.join(', ') }), fans.length && t('fanOf', { n: fans.length, names: fans.join(', ') })].filter(Boolean).join('. ');
}

function question(r) {
  if (state.field?.extra && isWatching(self())) return [el('p.big', t('tie')), el('p', t('tieAbout'))];
  if (isWatching(self())) return [el('p.big', t('watching'))];
  if (r.bluff) return [el('p.big', t(r.saver ? 'yourMusic' : member() ? 'yourLike' : 'yourArtist')), el('p', t('bluffHint'))];
  if (r.kind === 'whose') return [el('p.big', t(state.players.some((p) => p.guest || p.saved) ? 'whoseMusic' : 'whoLiked'))];
  return [el('p.big', t({ cover: 'whoseCover', voice: 'whoSings', popular: 'whichPopular', higher: 'higherAsk' }[r.kind] ?? 'whatPlays')), state.field && el('p', whyGuess())];
}

/** «Выше или ниже»: прошлый артист с числом фанатов и новый, у него число видно после ответа. */
function versus({ prev, next }) {
  const card = ({ artist, picture, fans }) => el('div.rival', el('img', { src: picture ?? 'icon.svg', alt: '' }), el('b', artist), el('span', fans ? t('fans', { n: compact(fans) }) : '?'));
  return el('div.versus', card(prev), card(next));
}

function answerButton(o, i) {
  if (o.way) {
    return el('button.answer.way', { type: 'button', onclick: () => send({ type: 'answer', n: state.n, choice: i }) },
      el('span.key', { 'aria-hidden': 'true' }, String(i + 1)), el('span.text', el('b', `${o.way === 'up' ? `▲ ${t('wayUp')}` : `▼ ${t('wayDown')}`}`)), el('span.picks'));
  }
  if (o.photo) {
    return el('button.answer.photo', { type: 'button', 'aria-label': o.title ?? t('photoN', { n: i + 1 }), onclick: () => send({ type: 'answer', n: state.n, choice: i }) },
      el('img', { src: o.photo, alt: '' }), el('span.key', { 'aria-hidden': 'true' }, String(i + 1)), o.title && el('b', o.title), el('span.picks'));
  }
  const player = o.player && state.players.find((p) => p.id === o.player);
  return el(player ? 'button.answer.person' : 'button.answer', { type: 'button', onclick: () => send({ type: 'answer', n: state.n, choice: i }) },
    player ? avatar(player) : el('span.key', { 'aria-hidden': 'true' }, String(i + 1)),
    el('span.text', el('b', o.title), o.artist && el('span', credits(o)), (o.rank || state.round.clips) && el('span.rank', o.rank ? t('popularity', { n: Math.round(o.rank / 10_000) }) : '\u00a0')),
    el('span.picks'));
}

/** Промах: название зачёркнуто, верные исполнители отмечены. */
function missLine(m) {
  const names = credits(m).split(', ');
  const hit = (name) => m.common.includes(name);
  return el('p', el('s', m.title), ' ',
    names.map((name, i) => [i > 0 && ', ', hit(name) ? el('b', `${name} ✓`) : name]).flat(),
    !m.common.length && ' ✗',
    el('span.sr', `, ${t(m.common.length ? 'artistRight' : 'artistWrong')}`));
}

/** Строка ввода с подсказками. Ответ: выбранный из них трек, стрелки и Enter работают как мышь. */
function typingBox() {
  const answer = (choice) => send({ type: 'answer', n: state.n, choice });
  const list = el('div.found', { id: 'hints', role: 'listbox' });
  const tries = el('div.tries', { 'aria-live': 'polite' });
  let hits = [];
  let active = 0;
  let missed = null;
  const mark = () => {
    list.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-selected', String(i === active)));
    if (hits.length) input.setAttribute('aria-activedescendant', `hint${active}`);
    else input.removeAttribute('aria-activedescendant');
  };
  const input = el('input', { type: 'text', placeholder: t('typeTrack'), 'aria-label': t('typeTrack'), role: 'combobox', 'aria-controls': 'hints', 'aria-expanded': 'false', 'aria-autocomplete': 'list', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done',
    oninput: () => {
      hits = searchTracks(catalog.filter((e) => !state.round.misses.some((m) => m.index === e.index)), input.value);
      active = 0;
      list.replaceChildren(...hits.map((h, i) => el('button', { type: 'button', role: 'option', id: `hint${i}`, tabindex: -1, onmousedown: (e) => e.preventDefault(), onclick: () => answer(h.index) }, el('span.text', el('b', h.title), el('span', credits(h))))));
      if (!hits.length && input.value.trim()) list.append(el('p.none', t('nothingFound')));
      input.setAttribute('aria-expanded', String(hits.length > 0));
      mark();
    },
    onkeydown: (e) => {
      if (!hits.length || e.isComposing) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
        mark();
        list.children[active].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && !e.repeat) {
        e.stopPropagation(); // иначе в игре одному этот же Enter сразу пропустит ответ
        tick();
        answer(hits[active].index);
      }
    },
    onfocus: () => matchMedia('(pointer: coarse)').matches && input.scrollIntoView({ block: 'start' }), // место под клавиатуру
  });
  const box = el('div.typing', input, el('button.btn.quiet', { type: 'button', onclick: () => answer(-1) }, t('dontKnow')), list, tries);
  /** После промаха строка очищается, а неверный трек остаётся зачёркнутым. */
  box.update = ({ misses, triesLeft }) => {
    if (missed === misses.length) return;
    if (missed !== null) buzz(30);
    missed = misses.length;
    tries.replaceChildren(el('span', t('triesLeft', { n: triesLeft })), ...misses.map(missLine));
    input.value = '';
    input.dispatchEvent(new Event('input'));
  };
  return box;
}

const nextRound = () => send({ type: 'next', n: state.n });
const NO_SPACE_SIGN = 'yule4ka'; // этому игроку значок пробела на «Дальше» мешает
let shownAt = 0; // когда открылся ответ

function round(fresh) {
  const r = state.round;
  const playing = state.phase === 'play';
  if (fresh) {
    if (!playing) shownAt = performance.now();
    const track = r.answer ?? r.about;
    const count = el('span.big', { 'aria-hidden': 'true' });
    const label = playing ? count : track.cover ? el('img', { src: track.cover, alt: '' }) : el('span.big', '♪');
    gameScreen(
      r.kind === 'cover' ? sleeve(r, playing && count) : disc(label, playing ? countdownRing(r.leftMs) : null),
      track && [trackLines(track), !playing && likes && likeButton(track)],
      [
        el('div.verdict', { 'aria-live': 'polite' },
          playing ? question(r) : [el('p.big', verdict()), el('p', duelText() || originText(r.origin))],
          el('button.btn', { type: 'button', 'data-sound': '', hidden: true, onclick: playAudio }, t('soundOn'))),
        r.versus && versus(r.versus),
        state.field?.extra && isWatching(self()) ? duels(tied()) : playing && r.typed && r.mine === null && !isWatching(self()) ? typingBox() : el(r.kind === 'voice' ? 'div.answers.photos' : r.options.length > 4 ? 'div.answers.many' : 'div.answers', r.options.map(answerButton)),
        state.solo && !(playing && r.typed) && el(playing ? 'button.btn.later' : 'button.btn', { type: 'button', disabled: playing, 'aria-keyshortcuts': 'Space Enter', onclick: nextRound }, t((state.duel ? self().hearts : state.n < state.settings.rounds) ? 'next' : 'toResults'), self().name.toLowerCase() !== NO_SPACE_SIGN && el('kbd', { 'aria-hidden': 'true' })),
      ]);
    if (playing) {
      const end = performance.now() + r.leftMs;
      const update = () => {
        const left = Math.max(0, Math.ceil((end - performance.now()) / 1000));
        count.textContent = left;
        count.closest('.disc')?.classList.toggle('hurry', left <= 5);
      };
      update();
      ticker = setInterval(update, 200);
      if (loadedFor !== state.n) loadAudio(state.n, r);
      if (r.kind === 'notes') playSnippets(r.leftMs);
      else if (r.kind !== 'popular' && r.kind !== 'cover') playAudio();
    } else {
      buzz(r.mine !== null && r.correct.includes(r.mine) ? [14, 40, 22] : 30);
    }
    if (!playing && r.typed) scrollTo(0, 0); // при вводе экран телефона был прокручен к строке
    if (playing && r.kind === 'popular') {
      app.querySelector('.stage .disc').append(sectors(r.clips));
      playInTurn(r.leftMs, r.clips);
    }
    if (!playing && r.kind === 'popular' && r.clips) { // на пластинке самый популярный, он и играет
      const best = r.clips[r.correct[0]];
      if (audio.src === best) playAudio();
      else switchAudio(best);
    }
    if (!playing && r.kind === 'notes') {
      audio.currentTime = 0;
      playAudio();
    }
    if (!playing && r.kind === 'backwards') { // теперь как в жизни
      setRate(1);
      if (audio.src === r.audio) playAudio();
      else switchAudio(r.audio);
    }
    if (!playing && r.kind === 'cover') {
      if (audio.src === r.audio) playAudio();
      else switchAudio(r.audio);
    }
  }
  const typing = app.querySelector('.typing');
  if (typing && r.mine !== null) typing.replaceWith(el('div.answers', r.options.length ? r.options.map(answerButton) : el('p', t('dontKnow'))));
  else typing?.update(r);
  if (typing?.isConnected && fresh && matchMedia('(pointer: fine)').matches) typing.querySelector('input').focus({ preventScroll: true });
  app.querySelectorAll('.answer').forEach((b, i) => {
    const right = r.correct?.includes(i) ?? false;
    const muted = r.muted.includes(i);
    if (muted && !b.querySelector('.amp')) {
      const icon = el('span.amp', { title: t('ampWorks') });
      icon.innerHTML = pointSvg('amp');
      b.querySelector('.picks').before(icon);
    }
    b.disabled = !playing || r.mine !== null || muted || isWatching(self());
    b.classList.toggle('muted', muted);
    b.classList.toggle('mine', r.mine === i && !right);
    b.classList.toggle('right', right);
    b.classList.toggle('faded', !playing && !right && r.mine !== i);
    const picks = (state.solo ? [] : r.picks?.[i] ?? []).map((id) => state.players.find((p) => p.id === id)).filter(Boolean);
    b.querySelector('.picks').classList.toggle('crowd', picks.length > 2);
    b.querySelector('.picks').replaceChildren(...picks.map((p) => el('span.pick-chip', avatar(p), el('span', p.name))));
  });
  app.querySelector('[data-board]').replaceChildren(...[standings()].flat());
}

function final(fresh) {
  if (!fresh) return;
  arena = null;
  audio.pause();
  loadedFor = 0;
  if (state.solo) {
    soloFinal();
    return;
  }
  const winners = state.players.filter((p) => p.place === 1).map((p) => p.name);
  const team = state.players.find((p) => p.place === 1)?.team ?? null;
  const title = team !== null ? t('teamWins', { names: t(`team${team}`) }) : !state.duel && !state.players.some((p) => p.score) ? t('nobodyScored') : winners.length > 1 ? t('draw', { names: winners.join(', ') }) : t('winner', { name: winners[0] });
  app.replaceChildren(bar(), el('section.final',
    el('h1', title),
    state.notice && el('p.notice', t(state.notice.key, state.notice)),
    finalTabs(),
    el('div.boardbox', { 'data-page': 'board' }, board(true), roomRecord()),
    state.isHost
      ? el('div.row.acts', el('button.btn', { type: 'button', onclick: () => send({ type: 'start' }) }, t('again')), el('button.btn.quiet', { type: 'button', onclick: () => send({ type: 'lobby' }) }, t('changeMode')))
      : el('p.acts', t('waitHost')),
    playedList()));
  showPage();
}

/** Рекорд игрока после партии в комнате. Он бывает меньше счёта: сердечек там может быть больше трёх. */
function roomRecord() {
  if (!tableNow()) return null;
  const best = bestNow();
  const score = recordScore(state.record.score);
  saveRecord();
  const cut = state.record.score < self().score ? `, ${t(isHigher() ? 'untilFirst' : 'untilThird')}` : '';
  const line = topLine();
  const [button, place] = line.children;
  line.replaceChildren(el('div', (score || best) > 0 && el('b', score > best ? `${t('roomRecord', { n: score })}${cut}` : t('roomBest', { n: best })), place), button);
  return line;
}

function finalTabs() {
  opened.final = 'board';
  return state.history?.length > 0 && pager('final', { board: t('points'), played: t('music') });
}

const playedList = () => state.history?.length > 0 && el('div.tracks', { 'data-page': 'played' }, el('h2', t('played')), el('ol.played', state.history.map((t) =>
  el('li', t.cover ? el('img', { src: t.cover, alt: '', loading: 'lazy' }) : el('span.nocover', '♪'), trackLines(t), likes && likeButton(t)))));

function soloFinal() {
  const [{ score: points, stats }] = state.players;
  const score = tableNow() ? recordScore(points) : points;
  const best = bestNow();
  saveRecord();
  const note = !tableNow() ? null : score > best ? (best ? t('newRecord', { n: best }) : t('firstRecord'))
    : score && score === best ? t('sameRecord') : best ? t('toRecord', { n: best - score }) : null;
  const fact = (name, value) => el('div', el('dt', name), el('dd', value));
  app.replaceChildren(bar(), el('section.final',
    el('div.title', el('h1', t('nPoints', { n: score })), note && el('p.lead', score !== points ? `${note}. ${points} ${times(1.2)} = ${score}` : note)),
    state.notice && el('p.notice', t(state.notice.key, state.notice)),
    finalTabs(),
    el('div.boardbox', { 'data-page': 'board' }, el('div.scorecard.wide',
      el('dl',
        fact(t('mode'), modeName()),
        fact(t('guessed'), `${stats.right}/${stats.total}`),
        fact(t('bestStreak'), String(stats.best)),
        fact(t('avgTime'), stats.avgMs === null ? t('none') : seconds(stats.avgMs))),
      markRow(stats.marks),
      topLine())),
    el('div.row.acts',
      el('button.btn', { type: 'button', onclick: () => send({ type: 'start' }) }, t('again')),
      el('button.btn.quiet', { type: 'button', onclick: () => send({ type: 'lobby' }) }, t('changeMode'))),
    playedList()));
  showPage();
}

// Кнопку, на которую перешли клавишей Tab, пробел и Enter нажимают как обычно. После мыши фокус случайный.
// Рамка вокруг выбранной кнопки видна тоже только после Tab.
let tabbed = false;
const setTabbed = (on) => document.documentElement.classList.toggle('tabbing', (tabbed = on));
addEventListener('pointerdown', () => setTabbed(false), true);
addEventListener('keydown', (e) => e.key === 'Tab' && !e.altKey && !e.ctrlKey && setTabbed(true), true);
let taken = false; // пробел уже сработал, и браузер не должен нажать им кнопку в фокусе
addEventListener('keyup', (e) => {
  if (taken && e.key === ' ') e.preventDefault();
  taken = false;
}, true);

// Цифры 1–8 отвечают с клавиатуры, пробел и Enter в игре одному переходят к следующему раунду.
addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && !e.ctrlKey && !e.metaKey && !e.altKey && state?.solo && state.phase === 'reveal' && !document.querySelector('dialog[open]')) {
    if (tabbed && e.target.closest?.('button, a') && !e.target.matches('[aria-keyshortcuts]')) return;
    e.preventDefault();
    taken = true;
    if (e.repeat || e.timeStamp < shownAt) return; // этим же нажатием выбрали ответ
    setTabbed(false);
    tick();
    nextRound();
    return;
  }
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || state?.phase !== 'play') return;
  if (/^[1-8]$/.test(e.key)) {
    const b = app.querySelectorAll('.answer')[Number(e.key) - 1];
    if (b && !b.disabled) tick();
    setTabbed(false);
    b?.click();
  }
});

async function boot() {
  await settlePlayer();
  const mine = tabSeat();
  seat = mine ?? await freeSeat();
  const query = new URLSearchParams(location.search);
  if (youtube.isReturn(location.hash)) await callback(true);
  else if (query.has('code') || query.has('error')) await callback(false);
  else {
    // Приглашение в другую комнату важнее. Игре одному для звука нужно нажатие, поэтому она ждёт на главной.
    if (mine && mine.role !== 'solo' && (!invitedTo() || invitedTo() === mine.code) && (member() || visitor)) await comeBack(mine);
    else home();
    await refreshPhoto(); // по очереди, чтобы не обновлять ключ Spotify дважды сразу
    addArtists();
    syncProfile();
  }
}

document.documentElement.lang = getLang();
boot();
(online.joined() ? syncRecords() : online.forget()).catch((e) => console.warn(e)); // что не ушло или не удалилось в прошлый раз
