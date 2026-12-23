// Список песен текстом: разбор любых выгрузок и неспешная проверка в Deezer.

export const MAX_SONGS = 1000;

const TITLE = /^(track ?name|name|title|song( ?name| ?title)?|track( ?title)?|название( трека| песни)?|трек|песня|композиция|назва( треку| пісні)?|пісня)$/i;
const ARTIST = /^(artist ?name(\(s\)|s)?|artist(\(s\)|s)?|performer|исполнител[ьи]|артист[ы]?|виконав(ець|ці))$/i;
const TIME = /^[([]?\d{1,2}:\d{2}(:\d{2})?[)\]]?$/;
const JUNK = /^(|[\d.,:/\\ -]+|https?:\/\/\S+|\d{4}-\d\d-\d\d.*|[A-Z]{2}[A-Z0-9]{3}\d{7}|\w+:\w+:\w+)$/; // номер, длительность, дата, ссылка, ISRC
const DASH = /\s+[-‐‑‒–—―−|]+\s+/;
const LOOSE = /\s+[-‐‑‒–—―−]+(?=\S)|(?<=\S)[-‐‑‒–—―−]+\s+|\s*[—―]\s*/; // тире с пробелом только с одной стороны

const tidy = (s) => s.replace(/[\u200B-\u200F\u2060\uFEFF]/g, '').replace(/[\p{Extended_Pictographic}🅴🄴]\uFE0F?/gu, '').replace(/\s+/g, ' ').trim();
const isJunk = (s) => JUNK.test(s);

/** Таблица с кавычками: внутри них разделитель и перенос строки обычные знаки. */
function cells(text, mark) {
  const rows = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = '';
    } else if (c === mark || c === '\n') {
      rows.at(-1).push(tidy(cell));
      cell = '';
      if (c === '\n') rows.push([]);
    } else cell += c;
  }
  rows.at(-1).push(tidy(cell));
  return rows.filter((row) => row.some(Boolean));
}

/** Таблица с названиями колонок. */
function fromTable(text) {
  for (const mark of ['\t', ';', ',']) {
    const rows = cells(text, mark);
    const head = rows.slice(0, 5).findIndex((row) => row.some((c) => TITLE.test(c)) && row.some((c) => ARTIST.test(c)));
    if (head < 0) continue;
    const title = rows[head].findIndex((c) => TITLE.test(c));
    const artist = rows[head].findIndex((c) => ARTIST.test(c));
    return rows.slice(head + 1).map((row) => [[row[artist], row[title]]]);
  }
  return null;
}

/** Таблица без названий колонок: берём две первые колонки с текстом. */
function fromCells(text, mark) {
  return cells(text, mark).map((row) => row.filter((c) => !isJunk(c)).slice(0, 2)).map((pair) => [pair]);
}

/** «22. », «22) », а «22 Песня» только если так пронумерован весь список. */
function unnumber(lines) {
  const first = lines.map((l) => Number(/^\d+(?=\s)/.exec(l)?.[0] ?? NaN));
  const inOrder = first.filter((n, i) => i && n === first[i - 1] + 1).length;
  const counted = lines.length > 2 && inOrder >= (lines.length - 1) * 0.8;
  return lines.map((l) => l.replace(/^\s*(?:#?\d{1,4}\s*[.)\]:]\s+|#\d{1,4}\s+|\d{1,4}\s+[-–—]\s+(?=.+\s[-–—]\s)|[•*·▪►-]\s+)/, '').replace(counted ? /^\d{1,4}\s+/ : /^$/, ''));
}

const splitLine = (line) => {
  const parts = line.split(DASH).map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) {
    const at = LOOSE.exec(line);
    const pair = at ? [line.slice(0, at.index).trim(), line.slice(at.index + at[0].length).trim()] : [];
    return pair[0] && pair[1] ? [pair] : [];
  }
  const pairs = [[parts[0], parts.slice(1).join(' - ')]];
  if (parts.length > 2) pairs.push([parts.slice(0, -1).join(' - '), parts.at(-1)], [parts[0], parts[1]]); // «Трек - Remastered - Артист», «Артист - Трек - Альбом»
  return pairs;
};

/** Скопировано прямо со страницы: название и исполнитель на разных строках, иногда с длительностью. */
function fromPage(lines) {
  if (!lines.some((l) => TIME.test(l))) {
    const words = lines.filter((l) => !isJunk(l));
    return Array.from({ length: Math.floor(words.length / 2) }, (_, i) => [[words[i * 2], words[i * 2 + 1]]]);
  }
  const groups = [[]];
  for (const line of lines) {
    if (TIME.test(line)) groups.push([]);
    else if (!isJunk(line)) groups.at(-1).push(line);
  }
  return groups.map((g) => (g.length > 1 ? [g.slice(-2)] : []));
}

/**
 * Песни из текста: [[[x, y], ...], ...]. У каждой песни один или несколько способов поделить её на две части.
 * Кто из них исполнитель, решает поиск: в одних списках он первый, в других второй.
 */
export function parseSongs(raw) {
  const text = String(raw ?? '').replace(/\r\n?|\u2028/g, '\n');
  let songs = fromTable(text);
  if (!songs) {
    const lines = unnumber(text.split('\n').map((l) => (l.includes('\t') ? l.trim() : tidy(l))).filter(Boolean));
    const share = (test) => lines.filter(test).length / Math.max(lines.length, 1);
    const plain = (l) => l.replace(/\s+[-–—(["]*\s*\d{1,2}:\d{2}(:\d{2})?[)\]]?$/, '').replace(/\s+https?:\/\/\S+$/, '');
    const dashed = lines.map((l) => splitLine(plain(l)));
    if (share((l) => l.split('\t').filter((c) => !isJunk(tidy(c))).length > 1) > 0.5) songs = fromCells(lines.join('\n'), '\t');
    else if (share((l) => /^"[^"]*(""[^"]*)*"\s*[,;]/.test(l)) > 0.5) songs = fromCells(lines.join('\n'), /^"[^"]*(""[^"]*)*"\s*;/.test(lines[0]) ? ';' : ',');
    else if (dashed.filter((p) => p.length).length / Math.max(lines.length, 1) > 0.3) songs = dashed;
    else if (share((l) => TIME.test(l)) > 0.2) songs = fromPage(lines);
    else if (share((l) => l.includes(';')) > 0.7) songs = fromCells(lines.join('\n'), ';');
    else if (share((l) => l.includes(',')) > 0.7) songs = fromCells(lines.join('\n'), ',');
    else songs = fromPage(lines);
  }
  const seen = new Set();
  return songs.map((pairs) => pairs.filter(([x, y]) => x && y).map((pair) => pair.map((s) => s.slice(0, 200)))).filter((pairs) => {
    const id = pairs[0]?.join('\n').toLowerCase();
    return id && !seen.has(id) && seen.add(id);
  }).slice(0, MAX_SONGS);
}

/** Файл из iTunes бывает в UTF-16, старые русские списки в Windows-1251. */
export function readText(buffer) {
  const [a, b] = new Uint8Array(buffer);
  if (a === 0xff && b === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  if (a === 0xfe && b === 0xff) return new TextDecoder('utf-16be').decode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1251').decode(buffer);
  }
}

/** Кто в этом списке стоит первым: 0 исполнитель, 1 название, null пока не ясно. votes считает checkSongs. */
function order({ votes: [a, b] = [0, 0] }) {
  if (Math.max(a, b) < 3 || Math.max(a, b) < (a + b) * 0.8) return null;
  return a > b ? 0 : 1;
}

/** Песни для игры: найденные и те, до которых проверка ещё не дошла. Непроверенные игра найдёт сама, когда до них дойдёт черёд. */
export function playable(list) {
  const turned = order(list);
  if (turned === null) return list.songs;
  return [...list.wait.map((pairs) => {
    const [x, y] = turned ? pairs[1] ?? pairs[0] : pairs[0];
    const [artist, title] = turned ? [y, x] : [x, y];
    return { title, artist: artist.split(/\s*(?:,|;|\bfeat\b|\bft\b)/i)[0].trim() || artist, artists: artist };
  }), ...list.songs];
}
export const isReady = (list, enough) => !list.wait.length || list.songs.length >= enough;

/**
 * Проверяет песни, до десяти сразу. Deezer разрешает 50 запросов за 5 секунд, и часть из них нужна самой игре: gap это пауза между песнями.
 * list: {total, wait: ещё не проверенные, songs: найденные, votes}. Список можно сохранить и продолжить с того же места.
 */
export function checkSongs(list, { find, changed, gap = () => 140, retry = 6000 }) {
  const busy = new Set();
  let stopped = false;
  let failures = 0;
  let last = 0;
  let timer;
  let finish;
  const done = new Promise((resolve) => (finish = resolve));
  list.votes ??= [0, 0];

  async function check(pairs) {
    busy.add(pairs);
    let song;
    try {
      song = await find(pairs);
      failures = 0;
    } catch { // нет сети или превышен лимит: та же песня позже
      busy.delete(pairs);
      if (Date.now() >= last) failures++;
      last = Date.now() + retry * Math.min(failures, 5);
      plan();
      return;
    }
    busy.delete(pairs);
    if (stopped) return;
    list.wait.splice(list.wait.indexOf(pairs), 1);
    if (song) {
      const { turned, ...track } = song;
      list.votes[turned ? 1 : 0]++;
      list.songs.push(track);
    }
    changed(list);
    pump();
  }
  /** В свёрнутой вкладке таймер срабатывает раз в секунду, поэтому за один раз начинаем всё, что накопилось. */
  function pump() {
    if (stopped || !list.wait.length) {
      finish();
      return;
    }
    const pace = gap();
    last = Math.max(last, Date.now() - pace * 8);
    for (const pairs of list.wait.filter((p) => !busy.has(p)).slice(0, 10 - busy.size)) {
      if (last + pace > Date.now()) break;
      last += pace;
      check(pairs);
    }
    plan();
  }
  function plan() {
    clearTimeout(timer);
    if (!stopped && list.wait.length) timer = setTimeout(pump, Math.max(last + gap() - Date.now(), 20));
  }
  pump();
  return {
    list,
    done,
    stop() {
      stopped = true;
      clearTimeout(timer);
      finish();
    },
  };
}
