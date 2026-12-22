import { CLIENT_ID } from './config.js';
import { guest, host } from './net.js';
import { SpotifyError, fetchLikes, finishLogin, login } from './spotify.js';

const app = document.getElementById('app');
const toastBox = document.getElementById('toast');
const MODES = {
  liked: ['Лайкнутые', 'Играют треки, которые вы лайкнули. Все лайки в общем пуле.'],
  similar: ['Похожие', 'Играют треки похожих артистов, которых никто из вас не лайкал.'],
};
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

const plural = (n, one, few, many) => {
  const d = n % 10;
  const h = n % 100;
  return `${n} ${d === 1 && h !== 11 ? one : d > 1 && d < 5 && (h < 12 || h > 14) ? few : many}`;
};

let toastTimer;
function toast(text) {
  toastBox.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastBox.textContent = ''), 4500);
}

const store = {
  get(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* приватный режим */ }
  },
};

function playerId() {
  let id = null;
  try { id = sessionStorage.getItem('player'); } catch { /* приватный режим */ }
  if (!id) {
    id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    try { sessionStorage.setItem('player', id); } catch { /* приватный режим */ }
  }
  return id;
}

// ---------- звук ----------

const audio = new Audio();
audio.preload = 'auto';
audio.volume = store.get('volume') ?? 0.7;
let loadedFor = 0;
let audioFailed = false;

/** Браузеры разрешают звук только после нажатия, поэтому «разогреваем» плеер на кнопке входа. */
function unlockAudio() {
  audio.src = SILENCE;
  audio.play().catch(() => {});
}

function loadAudio(n, url) {
  if (loadedFor === n) return;
  loadedFor = n;
  audioFailed = false;
  audio.pause();
  const ready = () => loadedFor === n && send({ type: 'ready', n });
  audio.oncanplaythrough = ready;
  audio.onerror = () => {
    if (loadedFor !== n) return;
    audioFailed = true;
    ready();
  };
  audio.src = url;
  audio.load();
}

function playAudio() {
  if (audioFailed) {
    toast('Отрывок не загрузился на этом устройстве.');
    return;
  }
  audio.play().then(() => soundButton(false), (e) => {
    if (e.name === 'NotAllowedError') soundButton(true);
  });
}

function soundButton(show) {
  const b = app.querySelector('[data-sound]');
  if (b) b.hidden = !show;
}

// ---------- связь ----------

let link = null; // {send, close}
let state = null;
let likes = store.get('likes'); // null: ещё не входил через Spotify

const send = (msg) => link?.send(msg);
const invitedTo = () => location.hash.slice(1).toUpperCase();
const setHash = (code) => history.replaceState(null, '', location.pathname + (code ? `#${code}` : ''));

function enter(code, name) {
  store.set('name', name);
  unlockAudio();
  intro(el('p.big', code ? 'Захожу в комнату' : 'Создаю комнату'));
  let first = true;
  const me = { id: playerId(), name, code };
  link = (code ? guest : host)(me, {
    state(next, again) {
      state = next;
      render();
      if (first || again) {
        first = false;
        setHash(next.code);
        navigator.wakeLock?.request('screen').catch(() => {}); // телефон ведущего не должен заснуть
        queueMicrotask(() => send({ type: 'likes', tracks: likes }));
      }
    },
    lost: () => toast('Связь пропала, подключаюсь снова...'),
    error: leave,
  });
}

function leave(text) {
  link?.close();
  link = null;
  state = null;
  loadedFor = 0;
  audio.pause();
  drawn = null;
  home();
  if (text) toast(text);
}

addEventListener('pagehide', () => link?.close());
addEventListener('pageshow', (e) => e.persisted && location.reload());
addEventListener('beforeunload', (e) => {
  // Игра живёт во вкладке ведущего: если он её закроет, она закончится для всех.
  if (state?.isHost && state.players.length > 1) e.preventDefault();
});
addEventListener('hashchange', () => !link && home());

// ---------- экраны ----------

let drawn = null;
let ticker;

function intro(...content) {
  clearInterval(ticker);
  app.replaceChildren(el('section.home',
    el('div', el('h1', 'Чей лайк?'), el('p.lead', 'Музыкальная викторина по вашим лайкам из Spotify. Кто быстрее узнал трек, тот и забрал очки.')),
    content));
}

function startLogin() {
  login(CLIENT_ID, invitedTo()).catch(() => toast('Не получилось открыть вход. Нужен адрес https или 127.0.0.1.'));
}

function loginScreen(error) {
  if (!CLIENT_ID) {
    intro(el('p.notice', 'Игра ещё не подключена к Spotify. Владельцу нужно указать Client ID, шаги есть в README.md.'));
    return;
  }
  intro(el('div.form',
    error && el('p.notice', { role: 'alert' }, error),
    el('button.btn', { type: 'button', onclick: startLogin }, 'Войти через Spotify'),
    el('p', 'Игра увидит только список твоих лайков и ничего не изменит в аккаунте.')));
}

async function callback() {
  const { returnTo, token, error } = await finishLogin(CLIENT_ID, new URLSearchParams(location.search));
  setHash(returnTo); // код входа не остаётся в адресе и истории
  if (error) {
    loginScreen(error);
    return;
  }
  const progress = el('p.big', 'Загружаю лайки');
  intro(progress);
  try {
    likes = await fetchLikes(token, (n) => (progress.textContent = `Загружаю лайки: ${n}`));
    store.set('likes', likes);
    home();
  } catch (e) {
    loginScreen(e instanceof SpotifyError ? e.message : 'Не получилось загрузить лайки. Попробуй ещё раз.');
  }
}

function home() {
  if (!likes) {
    loginScreen();
    return;
  }
  const invited = invitedTo();
  const name = el('input', { value: store.get('name') ?? '', maxlength: 20, autocomplete: 'nickname', required: true });
  const code = el('input', { value: invited, maxlength: 5, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
  const go = (create) => {
    if (!name.value.trim()) {
      name.focus();
      toast('Сначала напиши имя.');
      return;
    }
    if (!create && code.value.trim().length !== 5) {
      code.focus();
      toast('В коде комнаты 5 знаков.');
      return;
    }
    enter(create ? '' : code.value.trim().toUpperCase(), name.value.trim());
  };
  const join = el('button.btn', { type: invited ? 'submit' : 'button', onclick: (e) => { e.preventDefault(); go(false); } }, 'Войти');
  if (!invited) join.classList.add('quiet');
  const create = el(invited ? 'button.link' : 'button.btn', { type: invited ? 'button' : 'submit', onclick: (e) => { e.preventDefault(); go(true); } }, 'Создать комнату');
  const joinRow = el('div.row', el('label.field', 'Код комнаты', code), join);
  const logout = () => {
    likes = null;
    try { localStorage.removeItem('likes'); } catch { /* приватный режим */ }
    loginScreen();
  };
  intro(
    el('form.form', el('label.field', 'Как тебя зовут', name), invited ? [joinRow, create] : [create, joinRow]),
    el('div.row',
      el('span', likes.length ? `Из Spotify: ${plural(likes.length, 'трек', 'трека', 'треков')}.` : 'В Spotify нет лайков, но угадывать можно.'),
      el('button.link', { type: 'button', onclick: startLogin }, 'Обновить лайки'),
      el('button.link', { type: 'button', onclick: logout }, 'Выйти')));
}

function bar() {
  const volume = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: audio.volume, oninput: () => {
    audio.volume = Number(volume.value);
    store.set('volume', audio.volume);
  } });
  return el('header.bar',
    el('span.code', state.phase === 'lobby' || state.phase === 'final' ? 'Чей лайк?' : `${Math.max(1, state.n)} / ${state.settings.rounds}`),
    el('label', 'Звук', volume));
}

function render() {
  const key = state.phase === 'lobby' ? 'lobby' : `${state.phase}:${state.n}:${Boolean(state.round)}`;
  const fresh = key !== drawn;
  drawn = key;
  if (fresh) {
    clearInterval(ticker);
    if (state.phase === 'loading') toastBox.textContent = '';
  }
  ({ lobby, loading, play: round, reveal: round, final })[state.phase](fresh);
}

async function copyInvite() {
  const url = `${location.origin}${location.pathname}#${state.code}`;
  try {
    await navigator.clipboard.writeText(url);
    toast('Ссылка скопирована.');
  } catch {
    prompt('Скопируй ссылку:', url);
  }
}

function segment(name, values) {
  return el('div.seg', values.map((v) => el('button', { type: 'button', 'data-set': name, 'data-value': v, onclick: () => send({ type: 'settings', [name]: v }) }, String(v))));
}

function lobby(fresh) {
  if (fresh) {
    audio.pause();
    loadedFor = 0;
    app.replaceChildren(
      bar(),
      el('p.notice', { 'data-notice': '' }),
      el('section.invite', el('div', el('p', 'Код комнаты'), el('p.big', state.code)), el('button.btn', { type: 'button', onclick: copyInvite }, 'Скопировать приглашение')),
      el('div.lobby',
        el('section.panel',
            el('h2', 'Что играем'),
            el('div.modes', Object.entries(MODES).map(([id, [title, about]]) =>
              el('button.mode', { type: 'button', 'data-set': 'mode', 'data-value': id, onclick: () => send({ type: 'settings', mode: id }) }, el('b', title), about))),
            el('div.pick', 'Раундов', segment('rounds', [5, 10, 15, 20])),
            el('div.pick', 'Секунд на ответ', segment('seconds', [10, 20, 30])),
            el('button.btn', { type: 'button', 'data-start': '', onclick: () => send({ type: 'start' }) }, 'Начать игру'),
            el('p.muted', { 'data-wait': '' })),
        el('section.panel', el('h2', 'Игроки'), el('ul.people', { 'data-people': '' }))));
  }
  const $ = (s) => app.querySelector(s);
  $('[data-notice]').hidden = !state.notice;
  $('[data-notice]').textContent = state.notice ?? '';
  for (const b of app.querySelectorAll('[data-set]')) {
    b.setAttribute('aria-pressed', String(state.settings[b.dataset.set]) === b.dataset.value);
    b.disabled = !state.isHost;
  }
  $('[data-start]').hidden = !state.isHost;
  $('[data-wait]').hidden = state.isHost;
  $('[data-wait]').textContent = `Игру начнёт ${state.players.find((p) => p.host)?.name ?? 'ведущий'}.`;
  $('[data-people]').replaceChildren(...state.players.map((p) =>
    el('li', el('span.who', p.name + (p.id === state.me ? ' (ты)' : '')), el('span.num', p.likes ? plural(p.likes, 'трек', 'трека', 'треков') : 'без лайков'))));
}

function disc(inner, ring) {
  return el('div.disc', ring, el('div.vinyl'), el('div.label', inner));
}

function countdownRing(leftMs) {
  const total = state.settings.seconds * 1000;
  const box = el('div');
  box.innerHTML = '<svg class="ring" viewBox="0 0 36 36" aria-hidden="true"><circle class="track" cx="18" cy="18" r="16.5"/><circle class="left" cx="18" cy="18" r="16.5" pathLength="100"/></svg>';
  const left = box.querySelector('.left');
  left.style.animationDuration = `${total}ms`;
  left.style.animationDelay = `${leftMs - total}ms`;
  return box.firstChild;
}

function scores() {
  const list = [...state.players].sort((a, b) => b.score - a.score);
  return list.map((p) => {
    const li = el('li', el('b', p.name), el('span.num', String(p.score)), p.gained ? el('span.plus.num', `+${p.gained}`) : null);
    if (state.phase === 'play' && p.answered) li.classList.add('done');
    if (!p.online) li.classList.add('off');
    return li;
  });
}

function loading(fresh) {
  if (state.round) loadAudio(state.n, state.round.audio);
  if (!fresh) return;
  app.replaceChildren(bar(), el('section.stage', disc(el('span.big', '♪')), el('div.verdict', el('p.big', 'Ставлю пластинку'))));
}

function verdictText() {
  const r = state.round;
  if (r.mine === null) return 'Время вышло';
  if (r.mine !== r.correct) return 'Мимо';
  return `Точно! +${state.players.find((p) => p.id === state.me)?.gained ?? 0}`;
}

function originText({ kind, names, artist }) {
  const who = names.filter(Boolean).join(', ');
  if (kind === 'liked') return who ? `В лайках: ${who}` : '';
  return who ? `Похоже на ${artist} из лайков: ${who}` : `Похоже на ${artist}`;
}

function round(fresh) {
  const r = state.round;
  const playing = state.phase === 'play';
  if (fresh) {
    const label = playing ? el('span.big', { 'aria-hidden': 'true' }) : r.answer.cover ? el('img', { src: r.answer.cover, alt: '' }) : el('span.big', '♪');
    const stage = el('section.stage',
      disc(label, playing ? countdownRing(r.leftMs) : null),
      el('div.stack',
        el('div.verdict', { 'aria-live': 'polite' },
          playing ? el('p.big', 'Что играет?') : [el('p.big', verdictText()), el('p', originText(r.origin))],
          el('button.btn', { type: 'button', 'data-sound': '', hidden: true, onclick: playAudio }, 'Включить звук')),
        el('div.answers', r.options.map((o, i) =>
          el('button.answer', { type: 'button', onclick: () => send({ type: 'answer', n: state.n, choice: i }) }, el('b', o.title), el('span', o.artist))))));
    stage.classList.add('playing');
    app.replaceChildren(bar(), stage, el('ul.scores'));
    if (playing) {
      const end = performance.now() + r.leftMs;
      const tick = () => (label.textContent = Math.max(0, Math.ceil((end - performance.now()) / 1000)));
      tick();
      ticker = setInterval(tick, 200);
      if (loadedFor !== state.n) loadAudio(state.n, r.audio);
      playAudio();
    }
  }
  app.querySelectorAll('.answer').forEach((b, i) => {
    b.disabled = !playing || r.mine !== null;
    b.classList.toggle('mine', r.mine === i && r.correct !== i);
    b.classList.toggle('right', r.correct === i);
    b.classList.toggle('faded', !playing && r.correct !== i && r.mine !== i);
  });
  app.querySelector('.scores').replaceChildren(...scores());
}

function final(fresh) {
  if (fresh) audio.pause();
  loadedFor = 0;
  const list = [...state.players].sort((a, b) => b.score - a.score);
  const top = list[0]?.score ?? 0;
  const winners = list.filter((p) => p.score === top).map((p) => p.name);
  const title = top === 0 ? 'Никто не угадал' : winners.length > 1 ? `Ничья: ${winners.join(', ')}` : `Первое место: ${winners[0]}`;
  app.replaceChildren(bar(), el('section.final',
    el('h1', title),
    state.notice && el('p.notice', state.notice),
    el('ol.table', list.map((p) => {
      const li = el('li', el('span.num', String(1 + list.filter((q) => q.score > p.score).length)), el('span', p.name), el('span.num', String(p.score)));
      if (top && p.score === top) li.classList.add('first');
      return li;
    })),
    state.isHost
      ? el('div.row', el('button.btn', { type: 'button', onclick: () => send({ type: 'start' }) }, 'Ещё раз'), el('button.btn.quiet', { type: 'button', onclick: () => send({ type: 'lobby' }) }, 'Сменить режим'))
      : el('p', 'Ждём, когда ведущий запустит ещё одну игру.')));
}

// Цифры 1–4 отвечают с клавиатуры.
addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || state?.phase !== 'play') return;
  if (/^[1-4]$/.test(e.key)) app.querySelectorAll('.answer')[Number(e.key) - 1]?.click();
});

async function boot() {
  const query = new URLSearchParams(location.search);
  if (query.has('code') || query.has('error')) await callback();
  else home();
}

boot();
