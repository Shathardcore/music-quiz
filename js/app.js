import { CLIENT_ID } from './config.js';
import { buzz, initFeel, tick, volumeKnob } from './feel.js';
import { guest, host, solo } from './net.js';
import { SpotifyError, fetchLikes, finishLogin, forgetSession, hasSession, login, saveTrack } from './spotify.js';

const app = document.getElementById('app');
const toastBox = document.getElementById('toast');
const MODES = {
  liked: ['Лайкнутые', 'Угадай трек. Играют ваши лайки из общего пула.'],
  hard: ['Лайкнутые hard', 'Играют ваши лайки, а варианты ответа почти все того же артиста.'],
  similar: ['Похожие', 'Угадай трек. Играют похожие артисты, которых никто из вас не лайкал.'],
  notes: ['С трёх нот', 'Сначала звучит одна секунда, потом две, четыре и восемь.'],
  whose: ['Чей лайк', 'Трек виден сразу. Угадай, кто из вас его лайкнул. Нужны трое.'],
};
const SOLO_ABOUT = {
  liked: 'Угадай трек из своих лайков.',
  hard: 'Играют твои лайки, а варианты ответа почти все того же артиста.',
  similar: 'Играют похожие артисты, которых нет в твоих лайках.',
  notes: MODES.notes[1],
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
audio.volume = 0.5;
const canSetVolume = audio.volume === 0.5; // на iPhone громкость меняют только кнопки телефона
audio.volume = store.get('volume') ?? 0.7;
initFeel(() => (canSetVolume ? audio.volume : 0.7));
let loadedFor = 0;
let snippets = []; // таймеры коротких отрывков в режиме «С трёх нот»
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
  stopSnippets();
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

// Пластинка крутится, только пока звучит музыка.
for (const type of ['play', 'pause', 'ended']) {
  audio.addEventListener(type, () => app.querySelector('.stage')?.classList.toggle('playing', !audio.paused));
}

function soundButton(show) {
  const b = app.querySelector('[data-sound]');
  if (b) b.hidden = !show;
}

// ---------- связь ----------

let link = null; // {send, close}
let state = null;
let likes = hasSession() ? store.get('likes') : null; // null: нужно войти через Spotify

const send = (msg) => link?.send(msg);
const invitedTo = () => location.hash.slice(1).toUpperCase();
const setHash = (code) => history.replaceState(null, '', location.pathname + (code ? `#${code}` : ''));

/** connect: host, guest или solo из net.js. */
function enter(connect, name, code = '') {
  if (name) store.set('name', name);
  unlockAudio();
  intro(el('p.big', connect === guest ? 'Захожу в комнату' : 'Создаю комнату'));
  let first = true;
  link = connect({ id: playerId(), name, code }, {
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
  stopSnippets();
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
    el('div.stack',
      el('div', el('h1', 'Чей лайк?'), el('p.lead', 'Музыкальная викторина по вашим лайкам из Spotify. Кто быстрее узнал трек, тот и забрал очки.')),
      content),
    el('div.still', { 'aria-hidden': 'true' }, disc(el('span.big', '33')), cassette())));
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
    el('p', 'Игра прочитает список твоих лайков. Добавит в него трек, только если ты сам нажмёшь «Лайкнуть».')));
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
    if (create) enter(host, name.value.trim());
    else enter(guest, name.value.trim(), code.value.trim().toUpperCase());
  };
  const join = el('button.btn', { type: invited ? 'submit' : 'button', onclick: (e) => { e.preventDefault(); go(false); } }, 'Войти');
  if (!invited) join.classList.add('quiet');
  const create = el(invited ? 'button.link' : 'button.btn', { type: invited ? 'button' : 'submit', onclick: (e) => { e.preventDefault(); go(true); } }, 'Создать комнату');
  const alone = el(invited ? 'button.link' : 'button.btn.light', { type: 'button', onclick: () => enter(solo, name.value.trim()) }, 'Играть одному');
  const joinRow = el('div.row', el('label.field', 'Код комнаты', code), join);
  const logout = () => {
    likes = null;
    try {
      localStorage.removeItem('likes');
      forgetSession();
    } catch { /* приватный режим */ }
    loginScreen();
  };
  intro(
    el('form.form', el('label.field', 'Как тебя зовут', name), invited ? [joinRow, el('div.row', create, alone)] : [el('div.row.pair', create, alone), joinRow]),
    el('div.row',
      el('span', likes.length ? `Из Spotify: ${plural(likes.length, 'трек', 'трека', 'треков')}.` : 'В Spotify нет лайков, но угадывать можно.'),
      el('button.link', { type: 'button', onclick: startLogin }, 'Обновить лайки'),
      el('button.link', { type: 'button', onclick: logout }, 'Выйти')));
}

/** Механический счётчик, как на кассетной деке. */
function counter(n, total) {
  const digits = [...String(n).padStart(2, '0')].map((d) => el('i', d));
  return el('span.counter', el('span.sr', `Раунд ${n} из ${total}`), el('span.digits', { 'aria-hidden': 'true' }, digits), el('span', { 'aria-hidden': 'true' }, `из ${total}`));
}

function cassette() {
  const box = el('div.cassette');
  box.innerHTML = `<svg viewBox="0 0 400 252">
    <defs><linearGradient id="shell" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a6340"/><stop offset="1" stop-color="#26351f"/></linearGradient>
    <linearGradient id="label" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3d596"/><stop offset="1" stop-color="#c7b45f"/></linearGradient></defs>
    <rect x="2" y="2" width="396" height="248" rx="16" fill="url(#shell)"/><rect x="3" y="3" width="394" height="246" rx="15" fill="none" stroke="#a9bf8a" stroke-opacity=".5"/>
    <rect x="26" y="22" width="348" height="164" rx="8" fill="url(#label)"/>
    <g stroke="#6d6430" stroke-opacity=".6"><path d="M66 58H352M66 82H352"/></g>
    <text x="38" y="60" class="side">A</text><text x="76" y="54" class="hand">Чей лайк?</text><text x="76" y="79" class="hand small">для своих</text>
    <rect x="26" y="150" width="348" height="16" fill="#5c7a4b"/>
    <rect x="92" y="94" width="216" height="62" rx="31" fill="#1c2717"/><rect x="164" y="106" width="72" height="38" rx="4" fill="#3a2f20"/>
    <g class="reel" style="transform-origin:128px 125px"><circle cx="128" cy="125" r="21" fill="#e8dfb8"/><path d="M128 110v7M128 133v7M115 117.500l6 3.500M135 129l6 3.500M115 132.500l6-3.500M135 121l6-3.500" stroke="#1c2717" stroke-width="5"/><circle cx="128" cy="125" r="21" fill="none" stroke="#1c2717" stroke-width="3"/></g>
    <g class="reel" style="transform-origin:272px 125px"><circle cx="272" cy="125" r="21" fill="#e8dfb8"/><path d="M272 110v7M272 133v7M259 117.500l6 3.500M279 129l6 3.500M259 132.500l6-3.500M279 121l6-3.500" stroke="#1c2717" stroke-width="5"/><circle cx="272" cy="125" r="21" fill="none" stroke="#1c2717" stroke-width="3"/></g>
    <path d="M88 250l12-46h200l12 46z" fill="#22301c" stroke="#a9bf8a" stroke-opacity=".35"/><g fill="#0f160c"><circle cx="126" cy="230" r="7"/><circle cx="274" cy="230" r="7"/><rect x="166" y="224" width="12" height="12" rx="2"/><rect x="222" y="224" width="12" height="12" rx="2"/></g>
    <g fill="#8d9c78"><circle cx="16" cy="16" r="4"/><circle cx="384" cy="16" r="4"/><circle cx="16" cy="236" r="4"/><circle cx="384" cy="236" r="4"/></g></svg>`;
  return box;
}

function bar() {
  const inGame = !['lobby', 'final'].includes(state.phase);
  const n = Math.max(1, state.n);
  return el('header.bar',
    inGame ? counter(n, state.settings.rounds) : el('span.brand', 'Чей лайк?'),
    inGame && el('span.steps', { 'aria-hidden': 'true' }, Array.from({ length: state.settings.rounds }, (_, i) => el(i < n - 1 ? 'i.past' : i === n - 1 ? 'i.now' : 'i'))),
    inGame && el('span.modename', MODES[state.settings.mode][0]),
    canSetVolume && el('div.volume', el('span', { 'aria-hidden': 'true' }, 'Громкость'), volumeKnob(audio.volume, (v) => {
      audio.volume = v;
      store.set('volume', v);
    })));
}

function render() {
  const key = state.phase === 'lobby' ? 'lobby' : `${state.phase}:${state.n}:${Boolean(state.round)}`;
  const fresh = key !== drawn;
  drawn = key;
  if (fresh) {
    clearInterval(ticker);
    if (state.phase !== 'play') stopSnippets();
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
  return el('div.seg', { role: 'group' }, values.map((v) => el('button', { type: 'button', 'data-set': name, 'data-value': v, onclick: () => send({ type: 'settings', [name]: v }) }, String(v))));
}

function lobby(fresh) {
  if (fresh) {
    audio.pause();
    loadedFor = 0;
    const modes = Object.entries(MODES).filter(([id]) => !state.solo || SOLO_ABOUT[id]);
    app.replaceChildren(
      bar(),
      el('p.notice', { 'data-notice': '' }),
      state.solo ? el('section.invite', el('p.big.solo', 'Игра одному'), el('button.btn.quiet', { type: 'button', onclick: () => leave() }, 'На главную')) : el('section.invite', el('div', el('p', 'Код комнаты'), el('p.big', state.code)), el('button.btn.light', { type: 'button', onclick: copyInvite }, 'Скопировать приглашение')),
      el('div.lobby',
        el('section.panel',
            el('h2', 'Что играем'),
            el('div.modes', modes.map(([id, [title, about]]) =>
              el('button.mode', { type: 'button', 'data-set': 'mode', 'data-value': id, onclick: () => send({ type: 'settings', mode: id }) }, el('b', title), state.solo ? SOLO_ABOUT[id] : about))),
            el('div.pick', 'Раундов', segment('rounds', [5, 10, 15, 20])),
            el('div.pick', 'Секунд на ответ', segment('seconds', [10, 20, 30])),
            el('button.btn', { type: 'button', 'data-start': '', onclick: () => send({ type: 'start' }) }, 'Начать игру'),
            el('p.muted', { 'data-wait': '' })),
        el('section.panel', el('h2', state.solo ? 'Мои рекорды' : 'Игроки'), el('ul.people', { 'data-people': '' }), state.solo && el('p.muted', { 'data-length': '' }))));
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
  if (state.solo) {
    const { rounds, seconds: limit } = state.settings;
    $('[data-length]').textContent = `Для игры на ${plural(rounds, 'раунд', 'раунда', 'раундов')} по ${plural(limit, 'секунде', 'секунды', 'секунд')}.`;
    $('[data-people]').replaceChildren(...Object.keys(SOLO_ABOUT).map((mode) => {
      const best = record(mode);
      return el(best ? 'li' : 'li.empty', el('span.who', MODES[mode][0]), el(best ? 'b.points' : 'span', best ? String(best) : 'ещё нет'));
    }));
    return;
  }
  $('[data-people]').replaceChildren(
    ...state.players.map((p) => el('li', avatar(p), el('span.who', nameOf(p), p.host && el('small', 'ведущий')), el('span.num', p.likes ? plural(p.likes, 'трек', 'трека', 'треков') : 'без лайков'))),
    ...Array.from({ length: Math.max(0, 6 - state.players.length) }, () => el('li.empty', el('span.ava'), 'Свободное место')));
}

// Рекорды одиночной игры: свои для каждого режима, числа раундов и секунд.
const recordKey = (mode) => `${mode}:${state.settings.rounds}:${state.settings.seconds}`;
const record = (mode) => store.get('records')?.[recordKey(mode)] ?? 0;

const nameOf = (p) => p.name + (p.id === state.me ? ' (ты)' : '');
const avatar = (p) => el(`span.ava.c${p.color}`, { 'aria-hidden': 'true' }, [...p.name][0]?.toUpperCase() ?? '?');
const seconds = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} с`;

function disc(inner, ring) {
  const arm = el('div.arm', { 'aria-hidden': 'true' });
  arm.innerHTML = '<svg viewBox="0 0 40 100"><circle cx="30" cy="10" r="8"/><path d="M30 10 L30 62 L14 86"/><rect x="7" y="82" width="11" height="15" rx="2" transform="rotate(34 12 89)"/></svg>';
  return el('div.disc', ring, el('div.vinyl'), el('div.label', inner), el('i.pin'), arm);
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

const MARKS = { right: 'угадано', wrong: 'мимо', none: 'без ответа', own: 'свой лайк' };

function playerNote(p) {
  if (!p.online) return 'не в сети';
  if (state.phase === 'play') return p.answered ? 'ответ принят' : 'думает';
  if (state.phase !== 'reveal') return '';
  const mark = p.stats.marks.at(-1);
  return p.ms !== null && mark !== 'own' ? `${MARKS[mark]} за ${seconds(p.ms)}` : MARKS[mark] ?? '';
}

function moveMark(move) {
  if (!move) return null;
  return el(move > 0 ? 'small.up' : 'small.down', { 'aria-label': move > 0 ? `поднялся на ${move}` : `опустился на ${-move}` }, `${move > 0 ? '▲' : '▼'}${Math.abs(move)}`);
}

/** Для телефона, где столбцы с серией и временем не помещаются. */
const summary = (s) => `серия ${s.best}${s.avgMs === null ? '' : `, в среднем ${seconds(s.avgMs)}`}`;

const markRow = (marks) => el('div.marks', marks.map((m, i) => el(`i.${m}`, { title: `Раунд ${i + 1}: ${MARKS[m]}`, role: 'img', 'aria-label': `Раунд ${i + 1}: ${MARKS[m]}` })));

/** Вместо таблицы в игре одному: счёт, множитель и рекорд, к которому идёшь. */
function scoreCard() {
  const [me] = state.players;
  const best = record(state.settings.mode);
  return el('div.scorecard',
    el('div', el('span', 'Очки'), el('b.big', String(me.score)), me.gained ? el('small.up', `+${me.gained}`) : null),
    el('dl',
      el('div', el('dt', 'Множитель'), el('dd', el('span.times', { 'data-x': me.next }, `×${me.next}`))),
      el('div', el('dt', 'Угадано'), el('dd', `${me.stats.right} из ${me.stats.total}`)),
      el('div', el('dt', 'Рекорд'), el('dd', !best ? 'ещё нет' : me.score > best ? 'побит!' : String(best)))),
    markRow(me.stats.marks),
    el('button.link', { type: 'button', onclick: () => send({ type: 'lobby' }) }, 'Закончить игру'));
}

const standings = () => (state.solo ? scoreCard() : board(false));

/** Таблица игроков. В итогах добавляются среднее время, лучшая серия и отметки по раундам. */
function board(full) {
  const list = [...state.players].sort((a, b) => a.place - b.place);
  const head = ['', 'Игрок', 'Угадано', full ? 'Лучшая серия' : 'Множитель', full && 'Среднее время', full && 'По раундам', 'Очки'];
  return el(full ? 'table.board.full' : 'table.board',
    el('thead', el('tr', head.filter((h) => h !== false).map((h) => el(h === 'По раундам' ? 'th.rounds' : 'th', { scope: 'col' }, h || el('span.sr', 'Место'))))),
    el('tbody', list.map((p) => {
      const { stats } = p;
      const note = full ? '' : playerNote(p);
      const row = el('tr',
        el('td.place', String(p.place), moveMark(stats.move)),
        el('th.name', { scope: 'row' }, el('div', avatar(p), el('span', nameOf(p), note && el('small', note), full && el('small.narrow', summary(stats))))),
        el('td', `${stats.right} из ${stats.total}`),
        el('td', full ? String(stats.best) : el('span.times', { 'data-x': p.next }, `×${p.next}`)),
        full && el('td', stats.avgMs === null ? 'нет' : seconds(stats.avgMs)),
        full && el('td.rounds', markRow(stats.marks)),
        el('td.score', String(p.score), p.gained ? el('small', p.multiplier > 1 ? `${p.base} × ${p.multiplier}` : `+${p.gained}`) : null));
      if (p.id === state.me) row.classList.add('me');
      if (full && p.place === 1 && p.score) row.classList.add('first');
      if (!p.online) row.classList.add('off');
      if (state.phase === 'play' && p.answered) row.classList.add('done');
      return row;
    })));
}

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
  show(done ? 'В твоих лайках' : 'Лайкнуть', done);
  b.addEventListener('click', async () => {
    show('Сохраняю', false, true);
    try {
      const id = await saveTrack(CLIENT_ID, track);
      likedNow.add(key);
      likes.push({ title: track.title, artist: track.artist, isrc: track.isrc, id });
      store.set('likes', likes);
      send({ type: 'likes', tracks: likes });
      show('В твоих лайках', true);
    } catch (e) {
      show('Лайкнуть', false);
      toast(e instanceof SpotifyError ? e.message : 'Не получилось сохранить лайк.');
    }
  });
  return b;
}

const trackLines = (t) => el('div.track', el('b', t.title), el('span', t.artist));

function gameScreen(discNode, under, main) {
  const stage = el('section.stage', el('div.deck', discNode, under), el('div.main', main), el('div.boardbox', { 'data-board': '' }, standings()));
  stage.classList.toggle('playing', !audio.paused);
  stage.classList.toggle('revealed', state.phase === 'reveal');
  app.replaceChildren(bar(), stage);
}

function loading(fresh) {
  if (state.round) loadAudio(state.n, state.round.audio);
  if (fresh && state.round === null) tick({ pitch: 700, body: 90, level: 1.4 }); // пластинка легла на диск
  if (fresh) gameScreen(disc(el('span.big', '♪')), null, el('div.verdict', el('p.big', 'Ставлю пластинку')));
}

function verdict() {
  const r = state.round;
  const { gained = 0, base, multiplier } = state.players.find((p) => p.id === state.me) ?? {};
  if (r.bluff) return gained ? `Блеф удался! +${gained}` : 'Обмануть никого не вышло';
  if (r.mine === null) return 'Время вышло';
  return r.correct.includes(r.mine) ? (multiplier > 1 ? `Точно! ${base} × ${multiplier} = ${gained}` : `Точно! +${gained}`) : 'Мимо';
}

function originText({ kind, names, artist }) {
  if (state.solo) return kind === 'similar' ? `Похоже на ${artist} из твоих лайков` : '';
  const who = names.filter(Boolean).join(', ');
  if (kind !== 'similar') return who ? `В лайках: ${who}` : '';
  return who ? `Похоже на ${artist} из лайков: ${who}` : `Похоже на ${artist}`;
}

function question(r) {
  if (r.bluff) return [el('p.big', 'Это твой лайк'), el('p', 'Не выдай себя: нажми любой вариант. Чем больше игроков ошибётся, тем больше очков, до 100.')];
  if (r.kind === 'whose') return [el('p.big', 'Кто это лайкнул?')];
  if (r.kind === 'notes') return [el('p.big', 'Что играет?'), el('p', 'Отрывок повторится четыре раза, каждый раз дольше.')];
  return [el('p.big', 'Что играет?')];
}

function answerButton(o, i) {
  const player = o.player && state.players.find((p) => p.id === o.player);
  return el('button.answer', { type: 'button', onclick: () => send({ type: 'answer', n: state.n, choice: i }) },
    player ? avatar(player) : el('span.key', { 'aria-hidden': 'true' }, String(i + 1)),
    el('span.text', el('b', o.title), o.artist && el('span', o.artist)),
    el('span.picks'));
}

const nextRound = () => send({ type: 'next', n: state.n });

function round(fresh) {
  const r = state.round;
  const playing = state.phase === 'play';
  if (fresh) {
    const track = r.answer ?? r.about;
    const count = el('span.big', { 'aria-hidden': 'true' });
    const label = playing ? count : track.cover ? el('img', { src: track.cover, alt: '' }) : el('span.big', '♪');
    gameScreen(
      disc(label, playing ? countdownRing(r.leftMs) : null),
      track && [trackLines(track), !playing && likeButton(track)],
      [
        el('div.verdict', { 'aria-live': 'polite' },
          playing ? question(r) : [el('p.big', verdict()), el('p', originText(r.origin))],
          el('button.btn', { type: 'button', 'data-sound': '', hidden: true, onclick: playAudio }, 'Включить звук')),
        el('div.answers', r.options.map(answerButton)),
        !playing && state.solo && el('button.btn', { type: 'button', onclick: nextRound }, state.n < state.settings.rounds ? 'Дальше' : 'К итогам'),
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
      if (loadedFor !== state.n) loadAudio(state.n, r.audio);
      if (r.kind === 'notes') playSnippets(r.leftMs);
      else playAudio();
    } else {
      buzz(r.mine !== null && r.correct.includes(r.mine) ? [14, 40, 22] : 30);
    }
    if (!playing && r.kind === 'notes') {
      audio.currentTime = 0;
      playAudio();
    }
  }
  app.querySelectorAll('.answer').forEach((b, i) => {
    const right = r.correct?.includes(i) ?? false;
    b.disabled = !playing || r.mine !== null;
    b.classList.toggle('mine', r.mine === i && !right);
    b.classList.toggle('right', right);
    b.classList.toggle('faded', !playing && !right && r.mine !== i);
    const picks = (state.solo ? [] : r.picks?.[i] ?? []).map((id) => state.players.find((p) => p.id === id)).filter(Boolean);
    b.querySelector('.picks').replaceChildren(...picks.map((p) => el('span.pick-chip', avatar(p), p.name)));
  });
  app.querySelector('[data-board]').replaceChildren(standings());
}

function final(fresh) {
  if (!fresh) return;
  audio.pause();
  loadedFor = 0;
  if (state.solo) {
    soloFinal();
    return;
  }
  const winners = state.players.filter((p) => p.place === 1).map((p) => p.name);
  const title = !state.players.some((p) => p.score) ? 'Никто не угадал' : winners.length > 1 ? `Ничья: ${winners.join(', ')}` : `Первое место: ${winners[0]}`;
  app.replaceChildren(bar(), el('section.final',
    el('h1', title),
    state.notice && el('p.notice', state.notice),
    el('div.boardbox', board(true)),
    state.isHost
      ? el('div.row', el('button.btn', { type: 'button', onclick: () => send({ type: 'start' }) }, 'Ещё раз'), el('button.btn.quiet', { type: 'button', onclick: () => send({ type: 'lobby' }) }, 'Сменить режим'))
      : el('p', 'Ждём, когда ведущий запустит ещё одну игру.'),
    playedList()));
}

const playedList = () => state.history?.length > 0 && el('div.stack', el('h2', 'Что играло'), el('ol.played', state.history.map((t) =>
  el('li', t.cover ? el('img', { src: t.cover, alt: '', loading: 'lazy' }) : el('span.nocover', '♪'), trackLines(t), likeButton(t)))));

function soloFinal() {
  const [{ score, stats }] = state.players;
  const { mode } = state.settings;
  const best = record(mode);
  if (score > best) store.set('records', { ...store.get('records'), [recordKey(mode)]: score });
  const note = score > best ? (best ? `Новый рекорд! Прошлый был ${best}.` : score && 'Первый рекорд в этом режиме.')
    : score && score === best ? 'Ровно как твой рекорд.' : best ? `До рекорда не хватило ${best - score}.` : 'В этот раз ничего не угадано.';
  const fact = (name, value) => el('div', el('dt', name), el('dd', value));
  app.replaceChildren(bar(), el('section.final',
    el('div', el('h1', plural(score, 'очко', 'очка', 'очков')), el('p.lead', note)),
    state.notice && el('p.notice', state.notice),
    el('div.boardbox', el('div.scorecard.wide',
      el('dl',
        fact('Режим', MODES[mode][0]),
        fact('Угадано', `${stats.right} из ${stats.total}`),
        fact('Лучшая серия', String(stats.best)),
        fact('Среднее время', stats.avgMs === null ? 'нет' : seconds(stats.avgMs))),
      markRow(stats.marks))),
    el('div.row',
      el('button.btn', { type: 'button', onclick: () => send({ type: 'start' }) }, 'Ещё раз'),
      el('button.btn.quiet', { type: 'button', onclick: () => send({ type: 'lobby' }) }, 'Сменить режим')),
    playedList()));
}

// Цифры 1–6 отвечают с клавиатуры, Enter в игре одному переходит к следующему раунду.
addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.repeat && state?.solo && state.phase === 'reveal' && !e.target.closest?.('button')) {
    tick();
    nextRound();
    return;
  }
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || state?.phase !== 'play') return;
  if (/^[1-6]$/.test(e.key)) {
    const b = app.querySelectorAll('.answer')[Number(e.key) - 1];
    if (b && !b.disabled) tick();
    b?.click();
  }
});

async function boot() {
  const query = new URLSearchParams(location.search);
  if (query.has('code') || query.has('error')) await callback();
  else home();
}

boot();
