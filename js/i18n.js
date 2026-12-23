// Тексты на трёх языках. Порядок в строках таблицы: русский, украинский, английский.
// Формы числа разделены «|»: один, несколько, много (в английском две формы).

export const LANGS = { ru: 'RU', uk: 'UA', en: 'EN' };
const ORDER = Object.keys(LANGS);

const TEXT = {
  // главная
  lead: ['Угадай трек раньше друзей', 'Вгадай трек раніше за друзів', 'Name that track before your friends do'],
  forFriends: ['для своих', 'для своїх', 'for friends'],
  language: ['Язык', 'Мова', 'Language'],
  spotifyLogin: ['Войти через Spotify', 'Увійти через Spotify', 'Log in with Spotify'],
  youtubeLogin: ['Войти через YouTube Music', 'Увійти через YouTube Music', 'Log in with YouTube Music'],
  playAsGuest: ['Играть гостем', 'Грати гостем', 'Play as guest'],
  yourName: ['Имя', 'Імʼя', 'Name'],
  player: ['Игрок', 'Гравець', 'Player'],
  pickCat: ['Выбрать котёнка', 'Обрати котика', 'Choose a kitten'],
  kitten: ['Котёнок {n}', 'Котик {n}', 'Kitten {n}'],
  createRoom: ['Создать комнату', 'Створити кімнату', 'Create room'],
  playSolo: ['Играть одному', 'Грати одному', 'Play solo'],
  roomCode: ['Код комнаты', 'Код кімнати', 'Room code'],
  join: ['Войти', 'Увійти', 'Join'],
  moreMusic: ['Добавить альбомы и плейлисты', 'Додати альбоми й плейлисти', 'Add albums and playlists'],
  likesSource: ['Лайки', 'Лайки', 'Likes'],
  heardSource: ['Часто слушаю', 'Часто слухаю', 'Most played'],
  albumsSource: ['Альбомы', 'Альбоми', 'Albums'],
  playlistsSource: ['Плейлисты', 'Плейлисти', 'Playlists'],
  connect: ['Подключить', 'Підключити', 'Connect'],
  favouriteArtists: ['Любимые артисты', 'Улюблені артисти', 'Favourite artists'],
  refresh: ['Обновить', 'Оновити', 'Refresh'],
  logout: ['Выйти', 'Вийти', 'Log out'],
  edit: ['Изменить', 'Змінити', 'Edit'],
  install: ['Установить приложение', 'Встановити застосунок', 'Install app'],
  installSteps: ['Нажми «Поделиться», затем «На экран „Домой“»', 'Натисни «Поширити», потім «На початковий екран»', 'Tap Share, then Add to Home Screen'],
  // гость
  favourites: ['Любимые артисты: {n} из 5', 'Улюблені артисти: {n} з 5', 'Favourite artists: {n} of 5'],
  searchArtist: ['Найти артиста', 'Знайти артиста', 'Find an artist'],
  remove: ['Убрать: {name}', 'Прибрати: {name}', 'Remove: {name}'],
  nobodyFound: ['Никого не нашлось', 'Нікого не знайдено', 'No artists found'],
  searchFailed: ['Поиск не отвечает. Проверь интернет.', 'Пошук не відповідає. Перевір інтернет.', 'Search is not responding. Check your connection.'],
  done: ['Готово', 'Готово', 'Done'],
  collecting: ['Собираю треки', 'Збираю треки', 'Getting tracks'],
  back: ['Назад', 'Назад', 'Back'],
  tracksFailed: ['Треки не загрузились. Попробуй ещё раз.', 'Треки не завантажились. Спробуй ще раз.', 'Tracks did not load. Try again.'],
  // вход
  loadingLikes: ['Загружаю музыку: {n}', 'Завантажую музику: {n}', 'Loading music: {n}'],
  likesFailed: ['Лайки не загрузились. Попробуй ещё раз.', 'Лайки не завантажились. Спробуй ще раз.', 'Likes did not load. Try again.'],
  loginNotOpened: ['Вход не открылся. Нужен адрес https.', 'Вхід не відкрився. Потрібна адреса https.', 'Login did not open. An https address is required.'],
  noClientId: ['Игра не подключена к Spotify. Шаги есть в README.', 'Гру не підключено до Spotify. Кроки є в README.', 'The game is not connected to Spotify. See the README.'],
  loginUnfinished: ['Вход не завершился. Попробуй ещё раз.', 'Вхід не завершився. Спробуй ще раз.', 'Login did not finish. Try again.'],
  loginDenied: ['Нужен доступ к музыке. Войди ещё раз и разреши его.', 'Потрібен доступ до музики. Увійди ще раз і дозволь його.', 'Access to your music is needed. Log in again and allow it.'],
  loginExpired: ['Вход в Spotify устарел. Войди заново.', 'Вхід у Spotify застарів. Увійди знову.', 'Your Spotify login has expired. Log in again.'],
  notInvited: ['Spotify не пустил. Владелец игры должен добавить твою почту в User Management и иметь Premium.', 'Spotify не пустив. Власник гри має додати твою пошту в User Management і мати Premium.', 'Spotify refused access. The game owner must add your email in User Management and have Premium.'],
  quota: ['Лимит Spotify исчерпан. Попробуй позже.', 'Ліміт Spotify вичерпано. Спробуй пізніше.', 'Spotify limit reached. Try again later.'],
  spotifyDown: ['Spotify не отвечает. Попробуй чуть позже.', 'Spotify не відповідає. Спробуй трохи пізніше.', 'Spotify is not responding. Try again later.'],
  notOnSpotify: ['Этого трека нет в Spotify', 'Цього треку немає в Spotify', 'This track is not on Spotify'],
  youtubeConsent: ['Твои лайки и плейлисты из YouTube Music попадут в общий пул. Игроки комнаты увидят эти треки и то, что они твои.', 'Твої лайки й плейлисти з YouTube Music потраплять у спільний пул. Гравці кімнати побачать ці треки і те, що вони твої.', 'Your YouTube Music likes and playlists will join the shared pool. Players in the room will see those tracks and that they are yours.'],
  youtubeAgree: ['Разрешить и войти через Google', 'Дозволити й увійти через Google', 'Allow and log in with Google'],
  youtubeTerms: ['Условия YouTube', 'Умови YouTube', 'YouTube Terms'],
  googlePrivacy: ['Политика Google', 'Політика Google', 'Google Privacy Policy'],
  gamePrivacy: ['Данные в игре', 'Дані в грі', 'Your data in the game'],
  youtubeEmpty: ['Музыки в YouTube Music не нашлось', 'Музики в YouTube Music не знайдено', 'No music found in YouTube Music'],
  youtubeQuota: ['Лимит YouTube исчерпан. Попробуй завтра.', 'Ліміт YouTube вичерпано. Спробуй завтра.', 'YouTube limit reached. Try again tomorrow.'],
  youtubeDown: ['YouTube не отвечает. Попробуй чуть позже.', 'YouTube не відповідає. Спробуй трохи пізніше.', 'YouTube is not responding. Try again later.'],
  // связь
  entering: ['Захожу в комнату', 'Заходжу в кімнату', 'Joining the room'],
  creating: ['Создаю комнату', 'Створюю кімнату', 'Creating a room'],
  needName: ['Напиши имя', 'Напиши імʼя', 'Enter your name'],
  needCode: ['В коде 5 знаков', 'У коді 5 знаків', 'The code has 5 characters'],
  reconnecting: ['Связь пропала, подключаюсь снова', 'Звʼязок зник, підключаюся знову', 'Connection lost, reconnecting'],
  backToRoom: ['Вернуться в комнату {code}', 'Повернутися в кімнату {code}', 'Back to room {code}'],
  backToGame: ['Продолжить игру', 'Продовжити гру', 'Continue the game'],
  waitingFor: ['Ждём игроков: {names}', 'Чекаємо на гравців: {names}', 'Waiting for: {names}'],
  gameLost: ['Прошлую игру восстановить не удалось', 'Минулу гру відновити не вдалося', 'The previous game could not be restored'],
  roomFull: ['Комната заполнена', 'Кімната заповнена', 'The room is full'],
  roomFailed: ['Комната не создалась. Проверь интернет.', 'Кімната не створилась. Перевір інтернет.', 'Could not create a room. Check your connection.'],
  hostUnreachable: ['Не получилось соединиться. Попробуй другую сеть.', 'Не вдалося зʼєднатися. Спробуй іншу мережу.', 'Could not connect. Try another network.'],
  oldVersion: ['Версии игры разные. Обновите страницу.', 'Версії гри різні. Оновіть сторінку.', 'Game versions differ. Reload the page.'],
  roomNotFound: ['Комната не найдена. Проверь код.', 'Кімнату не знайдено. Перевір код.', 'Room not found. Check the code.'],
  hostLeft: ['Ведущий вышел из игры', 'Ведучий вийшов із гри', 'The host left the game'],
  otherTab: ['Игра открыта в другой вкладке', 'Гру відкрито в іншій вкладці', 'The game is open in another tab'],
  // комната
  invite: ['Пригласить', 'Запросити', 'Invite'],
  inviteText: ['Заходи играть в Guezus', 'Заходь грати в Guezus', 'Join me in Guezus'],
  linkCopied: ['Ссылка скопирована', 'Посилання скопійовано', 'Link copied'],
  copyLink: ['Скопируй ссылку:', 'Скопіюй посилання:', 'Copy the link:'],
  solo: ['Игра одному', 'Гра наодинці', 'Solo game'],
  leaveRoom: ['Выйти из комнаты?', 'Вийти з кімнати?', 'Leave the room?'],
  leaveHost: ['Она закроется для всех.', 'Вона закриється для всіх.', 'It will close for everyone.'],
  stay: ['Остаться', 'Залишитися', 'Stay'],
  exit: ['Выйти', 'Вийти', 'Leave'],
  toHome: ['На главную', 'На головну', 'Home'],
  settings: ['Настройки', 'Налаштування', 'Settings'],
  game: ['Игра', 'Гра', 'Game'],
  music: ['Музыка', 'Музика', 'Music'],
  mode: ['Режим', 'Режим', 'Mode'],
  liked: ['Лайкнутые', 'Вподобані', 'Liked'],
  likedAbout: ['Музыка всех игроков', 'Музика всіх гравців', 'Music from every player'],
  likedSolo: ['Твоя музыка', 'Твоя музика', 'Your own music'],
  hard: ['Хард', 'Хард', 'Hard'],
  hardAbout: ['Варианты одного артиста', 'Варіанти одного артиста', 'All options by one artist'],
  duel: ['Дуэль', 'Дуель', 'Duel'],
  duelAbout: ['На вылет: ошибка отнимает сердечко', 'На виліт: помилка забирає сердечко', 'Knockout: a miss costs a heart'],
  endless: ['Без конца', 'Без кінця', 'Endless'],
  endlessAbout: ['Пока не кончатся три сердечка', 'Поки не скінчаться три сердечка', 'Until three hearts run out'],
  needRival: ['Для дуэли нужны двое', 'Для дуелі потрібні двоє', 'A duel needs two players'],
  lives: ['Сердечки', 'Сердечка', 'Hearts'],
  livesLeft: ['Сердечек: {n}', 'Сердечок: {n}', 'Hearts: {n}'],
  watching: ['Ты смотришь', 'Ти дивишся', 'You are watching'],
  spared: ['Ошиблись все, никто не выбывает', 'Помилилися всі, ніхто не вибуває', 'Everyone missed, nobody is out'],
  knockedOut: ['Выбывает: {names}', 'Вибуває: {names}', 'Knocked out: {names}'],
  similar: ['Похожие', 'Схожі', 'Similar'],
  similarAbout: ['Новые треки похожих артистов', 'Нові треки схожих артистів', 'New tracks by similar artists'],
  notes: ['С трёх нот', 'З трьох нот', 'Three notes'],
  notesAbout: ['Отрывки 1, 2, 4 и 8 секунд', 'Уривки 1, 2, 4 і 8 секунд', 'Clips of 1, 2, 4 and 8 seconds'],
  typed: ['По памяти', 'По памʼяті', 'From memory'],
  typedAbout: ['Вписать название трека', 'Вписати назву треку', 'Type the track title'],
  typeTrack: ['Трек или артист', 'Трек або артист', 'Track or artist'],
  nothingFound: ['Ничего не найдено', 'Нічого не знайдено', 'Nothing found'],
  triesLeft: ['Попыток: {n}', 'Спроб: {n}', 'Tries left: {n}'],
  artistRight: ['исполнитель верный', 'виконавець правильний', 'right artist'],
  artistWrong: ['исполнитель не тот', 'виконавець не той', 'wrong artist'],
  dontKnow: ['Не знаю', 'Не знаю', "Don't know"],
  whose: ['Чей лайк', 'Чий лайк', 'Whose like'],
  whoseAbout: ['Угадай, чей трек. От 3 игроков', 'Вгадай, чий трек. Від 3 гравців', 'Guess whose track it is. 3+ players'],
  rounds: ['Раунды', 'Раунди', 'Rounds'],
  secondsToAnswer: ['Секунды', 'Секунди', 'Seconds'],
  start: ['Начать игру', 'Почати гру', 'Start game'],
  waitStart: ['Игру начнёт {name}', 'Гру почне {name}', '{name} will start the game'],
  players: ['Игроки', 'Гравці', 'Players'],
  records: ['Мои рекорды', 'Мої рекорди', 'My records'],
  notYet: ['ещё нет', 'ще немає', 'none yet'],
  you: ['ты', 'ти', 'you'],
  host: ['ведущий', 'ведучий', 'host'],
  guest: ['гость', 'гість', 'guest'],
  tracks: ['{n} трек|{n} трека|{n} треков', '{n} трек|{n} треки|{n} треків', '{n} track|{n} tracks'],
  artists: ['{n} артист|{n} артиста|{n} артистов', '{n} артист|{n} артисти|{n} артистів', '{n} artist|{n} artists'],
  seats: ['Ещё {n} место|Ещё {n} места|Ещё {n} мест', 'Ще {n} місце|Ще {n} місця|Ще {n} місць', '{n} more seat|{n} more seats'],
  needTracks: ['Мало музыки: нужно хотя бы {n} трека', 'Замало музики: потрібно хоча б {n} треки', 'Not enough music: at least {n} tracks are needed'],
  needOwners: ['Для «Чей лайк» нужны {n} игрока с музыкой', 'Для «Чий лайк» потрібні {n} гравці з музикою', 'Whose like needs {n} players with music'],
  noClips: ['Отрывки не нашлись. Проверь интернет.', 'Уривки не знайшлися. Перевір інтернет.', 'No clips found. Check your connection.'],
  shortGame: ['Отрывки закончились раньше раундов', 'Уривки закінчилися раніше за раунди', 'The clips ran out before the rounds did'],
  // раунд
  volume: ['Громкость', 'Гучність', 'Volume'],
  round: ['Раунд {n}', 'Раунд {n}', 'Round {n}'],
  roundOf: ['Раунд {n} из {total}', 'Раунд {n} з {total}', 'Round {n} of {total}'],
  ofTotal: ['из {total}', 'з {total}', 'of {total}'],
  loadingRound: ['Ставлю пластинку', 'Ставлю платівку', 'Dropping the needle'],
  whatPlays: ['Что играет?', 'Що грає?', 'What is playing?'],
  whoLiked: ['Кто это лайкнул?', 'Хто це лайкнув?', 'Who liked this?'],
  whoseMusic: ['Чья это музыка?', 'Чия це музика?', 'Whose music is this?'],
  yourLike: ['Это твой лайк', 'Це твій лайк', 'This is your like'],
  yourMusic: ['Это твоя музыка', 'Це твоя музика', 'This is your music'],
  yourArtist: ['Это твой артист', 'Це твій артист', 'This is your artist'],
  bluffHint: ['Нажми что угодно. Чужие ошибки дают тебе очки.', 'Натисни будь-що. Чужі помилки дають тобі очки.', 'Pick anything. You score when others get it wrong.'],
  soundOn: ['Включить звук', 'Увімкнути звук', 'Turn sound on'],
  clipFailed: ['Отрывок не загрузился', 'Уривок не завантажився', 'The clip did not load'],
  right: ['Точно!', 'Точно!', 'Correct!'],
  miss: ['Мимо', 'Мимо', 'Missed'],
  timeUp: ['Время вышло', 'Час вийшов', 'Time is up'],
  bluffWorked: ['Блеф удался! +{n}', 'Блеф вдався! +{n}', 'Bluff worked! +{n}'],
  bluffFailed: ['Блеф не удался', 'Блеф не вдався', 'Bluff failed'],
  inLikes: ['В лайках: {names}', 'У лайках: {names}', 'Liked by {names}'],
  heardBy: ['Слушает: {names}|Слушают: {names}|Слушают: {names}', 'Слухає: {names}|Слухають: {names}|Слухають: {names}', 'Listener: {names}|Listeners: {names}'],
  fanOf: ['Любимый артист: {names}', 'Улюблений артист: {names}', 'Favourite artist of {names}'],
  similarTo: ['Похоже на {artist}', 'Схоже на {artist}', 'Similar to {artist}'],
  similarFrom: ['Похоже на {artist} ({names})', 'Схоже на {artist} ({names})', 'Similar to {artist} ({names})'],
  like: ['Лайкнуть', 'Лайкнути', 'Like'],
  saving: ['Сохраняю', 'Зберігаю', 'Saving'],
  inYourLikes: ['В лайках', 'У лайках', 'Liked'],
  likeFailed: ['Лайк не сохранился', 'Лайк не зберігся', 'The like was not saved'],
  next: ['Дальше', 'Далі', 'Next'],
  toResults: ['К итогам', 'До підсумків', 'See results'],
  endGame: ['Закончить игру', 'Завершити гру', 'End game'],
  // таблица
  place: ['Место', 'Місце', 'Place'],
  guessed: ['Угадано', 'Вгадано', 'Correct'],
  multiplier: ['Множитель', 'Множник', 'Multiplier'],
  bestStreak: ['Лучшая серия', 'Найкраща серія', 'Best streak'],
  avgTime: ['Среднее время', 'Середній час', 'Average time'],
  byRound: ['По раундам', 'За раундами', 'By round'],
  points: ['Очки', 'Очки', 'Points'],
  record: ['Рекорд', 'Рекорд', 'Record'],
  beaten: ['побит!', 'побито!', 'beaten!'],
  none: ['нет', 'немає', 'none'],
  seconds: ['{n}\u00a0с', '{n}\u00a0с', '{n}\u00a0s'],
  offline: ['не в сети', 'не в мережі', 'offline'],
  answered: ['есть ответ', 'є відповідь', 'answered'],
  thinking: ['думает', 'думає', 'thinking'],
  markRight: ['верно', 'правильно', 'correct'],
  markWrong: ['мимо', 'мимо', 'wrong'],
  markNone: ['без ответа', 'без відповіді', 'no answer'],
  markOut: ['вне игры', 'поза грою', 'out'],
  markOwn: ['своя музыка', 'своя музика', 'own music'],
  roundMark: ['Раунд {n}: {mark}', 'Раунд {n}: {mark}', 'Round {n}: {mark}'],
  up: ['Выше на {n}', 'Вище на {n}', 'Up {n}'],
  down: ['Ниже на {n}', 'Нижче на {n}', 'Down {n}'],
  summary: ['серия {n}, {time}', 'серія {n}, {time}', 'streak {n}, {time}'],
  streak: ['серия {n}', 'серія {n}', 'streak {n}'],
  // итоги
  nobodyScored: ['Никто не угадал', 'Ніхто не вгадав', 'Nobody scored'],
  draw: ['Ничья: {names}', 'Нічия: {names}', 'Draw: {names}'],
  winner: ['Победа: {name}', 'Перемога: {name}', '{name} wins'],
  again: ['Ещё раз', 'Ще раз', 'Play again'],
  changeMode: ['Сменить режим', 'Змінити режим', 'Change mode'],
  waitHost: ['Ждём ведущего', 'Чекаємо на ведучого', 'Waiting for the host'],
  played: ['Что играло', 'Що грало', 'Tracks played'],
  nPoints: ['{n} очко|{n} очка|{n} очков', '{n} очко|{n} очки|{n} очок', '{n} point|{n} points'],
  newRecord: ['Новый рекорд! Прошлый: {n}', 'Новий рекорд! Минулий: {n}', 'New record! The last one was {n}'],
  firstRecord: ['Первый рекорд', 'Перший рекорд', 'First record'],
  sameRecord: ['Повторение рекорда', 'Повторення рекорду', 'Record matched'],
  toRecord: ['До рекорда: {n}', 'До рекорду: {n}', '{n} short of the record'],
};

function detect() {
  try {
    const saved = localStorage.getItem('lang');
    if (LANGS[saved]) return saved;
  } catch { /* приватный режим или тесты */ }
  for (const tag of globalThis.navigator?.languages ?? []) {
    const code = tag.slice(0, 2).toLowerCase();
    if (LANGS[code]) return code;
  }
  return 'en';
}

let lang = detect();
export const getLang = () => lang;
export function setLang(next) {
  lang = next;
  try { localStorage.setItem('lang', next); } catch { /* приватный режим */ }
}

/** Текст по ключу. {n} и другие метки заменяются значениями, по n выбирается форма числа. */
export function t(key, values = {}) {
  let text = TEXT[key][ORDER.indexOf(lang)];
  if (text.includes('|')) {
    const forms = text.split('|');
    const rule = new Intl.PluralRules(lang).select(values.n);
    text = forms[rule === 'one' ? 0 : rule === 'few' ? 1 : forms.length - 1];
  }
  return text.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
}

export const number = (value, digits = 0) => value.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });

export const texts = TEXT; // для тестов
