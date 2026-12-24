// Поиск отрывков и похожих треков. Ключи не нужны: публичные API Deezer и iTunes.

const TRANSLIT = Object.fromEntries(
  Object.entries({
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', к: 'k', л: 'l', м: 'm',
    н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh',
    щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', є: 'ye', ґ: 'g',
  }),
);

const VERSION = /remaster|demo|live|version|edit|mix|feat|mono|stereo|deluxe|bonus|acoustic|anniversary|from |ремастер|версия/i;

/** «Song (feat. X) - Remastered 2011» → «Song» */
export function cleanTitle(title) {
  let t = title.replace(/\s*[([](?:feat|ft|with|prod)\b[^)\]]*[)\]]/gi, '')
    .replace(/\s+[([][^)\]]*[)\]]/g, (m) => (VERSION.test(m) ? '' : m));
  const parts = t.split(' - ');
  while (parts.length > 1 && VERSION.test(parts.at(-1))) parts.pop();
  t = parts.join(' - ');
  return t.trim() || title.trim();
}

export function norm(s) {
  const flat = s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
  return [...flat].map((c) => TRANSLIT[c] ?? c).join('').replace(/[^\p{L}\p{N}]/gu, '');
}

/** Все исполнители трека одной строкой. Имя main пишем как name, чтобы у вариантов одного артиста оно совпадало. */
const allArtists = (t, main = t.artist, name = main.name) => [...new Set([name, ...(t.contributors ?? []).map((c) => (c.id === main.id ? name : c.name))])].join(', ');

export const trackKey = (t) => `${norm(t.artist)}|${norm(cleanTitle(t.title))}`;

function sameArtist(a, b) {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  return Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x));
}

const sameTitle = (a, b) => {
  const x = norm(cleanTitle(a));
  return x !== '' && x === norm(cleanTitle(b));
};

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`${new URL(url).host}: ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(`${new URL(url).host}: ${body.error.message ?? 'error'}`);
  return body;
}

/** Deezer не разрешает обычные запросы со страниц (нет CORS), зато отдаёт JSONP. */
let calls = 0;
function jsonp(url) {
  return new Promise((resolve, reject) => {
    const name = `deezer_${++calls}`;
    const script = document.createElement('script');
    const done = (settle, value) => {
      clearTimeout(timer);
      script.remove();
      globalThis[name] = () => {}; // опоздавший ответ не должен падать с ошибкой
      settle(value);
    };
    const timer = setTimeout(() => done(reject, new Error('Deezer: нет ответа')), 6000);
    globalThis[name] = (body) => (body?.error ? done(reject, new Error(`Deezer: ${body.error.message}`)) : done(resolve, body));
    script.onerror = () => done(reject, new Error('Deezer: ошибка сети'));
    script.src = `${url}${url.includes('?') ? '&' : '?'}output=jsonp&callback=${name}`;
    document.head.append(script);
  });
}

const deezer = (path) => (typeof document === 'undefined' ? getJson : jsonp)(`https://api.deezer.com${path}`);

/** У артиста без фото в адресе картинки нет её номера. */
const hasPhoto = (artist) => /\/images\/artist\/[0-9a-f]{32}\//.test(artist?.picture_big ?? '');
// Тот же голос под другим именем: рядом их ставить нельзя, а из данных Deezer это не видно.
const SAME_VOICE = [['Miyagi', 'Эндшпиль', 'Andy Panda', 'Miyagi & Эндшпиль', 'Miyagi & Andy Panda'], ['Кино', 'Виктор Цой'], ['Гражданская Оборона', 'Егор Летов'], ['Баста', 'Ноггано', 'Нинтендо'], ['Eminem', 'D12', 'Bad Meets Evil'], ['Queen', 'Freddie Mercury'],
  ['Наутилус Помпилиус', 'Вячеслав Бутусов', 'Ю-Питер'], ['Nirvana', 'Foo Fighters'], ['The Beatles', 'Paul McCartney', 'John Lennon', 'George Harrison', 'Wings'], ['Genesis', 'Phil Collins', 'Peter Gabriel'],
  ['The Police', 'Sting'], ['Oasis', "Noel Gallagher's High Flying Birds", 'Liam Gallagher', 'Beady Eye'], ['Soundgarden', 'Audioslave', 'Chris Cornell'], ['Slipknot', 'Stone Sour', 'Corey Taylor'],
  ['Linkin Park', 'Fort Minor', 'Mike Shinoda'], ['Black Sabbath', 'Ozzy Osbourne'], ['Radiohead', 'Thom Yorke'], ['Агата Кристи', 'Глеб Самойлов', 'Вадим Самойлов'], ['Сплин', 'Александр Васильев']].map((list) => list.map(norm));
const person = (a, name = a.name) => ({ title: name, photo: a.picture_big });
const KNOWN = 1000; // у артистов с меньшим числом фанатов вместо фото часто обложка

export function createMusic() {
  const similarCache = new Map(); // id артиста → [{id, title, artist}]

  async function findOnDeezer({ title, artist, isrc, deezer: id }) {
    if (id) { // песня из списка гостя уже найдена раньше, отрывок по номеру всегда свежий
      const known = await deezer(`/track/${id}`).catch(() => null);
      if (known?.preview) return known;
    }
    if (isrc) {
      const exact = await deezer(`/track/isrc:${isrc}`).catch(() => null);
      if (exact?.preview) return exact;
    }
    const t = cleanTitle(title);
    const queries = [`artist:"${artist.replaceAll('"', '')}" track:"${t.replaceAll('"', '')}"`, `${artist} ${t}`];
    for (const q of queries) {
      const { data = [] } = await deezer(`/search?limit=15&q=${encodeURIComponent(q)}`);
      const hit = data.find((d) => sameArtist(d.artist.name, artist) && sameTitle(d.title, t));
      if (hit) return hit;
    }
    return null;
  }

  async function findOnItunes({ title, artist }) {
    const term = encodeURIComponent(`${artist} ${cleanTitle(title)}`);
    const { results = [] } = await getJson(`https://itunes.apple.com/search?media=music&entity=song&limit=15&term=${term}`);
    return results.find((r) => r.previewUrl && sameArtist(r.artistName, artist) && sameTitle(r.trackName, title));
  }

  /** Отрывок для трека: {audio, cover} или null. Ссылки Deezer живут минуты, не кешировать. */
  async function preview(track) {
    const d = await findOnDeezer(track).catch(() => null);
    if (d?.preview) return { audio: d.preview, cover: d.album?.cover_big ?? null };
    const i = await findOnItunes(track).catch(() => null);
    if (i) return { audio: i.previewUrl, cover: i.artworkUrl100?.replace('100x100', '500x500') ?? null };
    return null;
  }

  /** Отрывок и популярность трека в Deezer. У одной песни бывает много изданий, берём самое популярное. */
  async function popularity({ title, artist }) {
    const t = cleanTitle(title);
    const { data = [] } = await deezer(`/search?limit=25&q=${encodeURIComponent(`${artist} ${t}`)}`);
    const [best] = data.filter((d) => d.preview && sameArtist(d.artist.name, artist) && sameTitle(d.title, t)).sort((a, b) => b.rank - a.rank);
    return best ? { audio: best.preview, cover: best.album?.cover_big ?? null, rank: best.rank } : null;
  }

  /** Отрывок, который можно скачать кодом страницы. Если Deezer этого не разрешает, берём iTunes, там разрешено. */
  let deezerOpen = true;
  async function reversible(track) {
    const open = (media) => fetch(media.audio, { signal: AbortSignal.timeout(6000) }).then((r) => r.ok, () => false);
    if (deezerOpen) {
      const d = await findOnDeezer(track).catch(() => null);
      const media = d?.preview && { audio: d.preview, cover: d.album?.cover_big ?? null };
      if (media && await open(media)) return media;
      if (media) deezerOpen = false;
    }
    const i = await findOnItunes(track).catch(() => null);
    return i ? { audio: i.previewUrl, cover: i.artworkUrl100?.replace('100x100', '500x500') ?? null } : null;
  }

  async function artistOf(track) {
    const found = (await findOnDeezer(track))?.artist;
    if (found) return found;
    const { data = [] } = await deezer(`/search/artist?limit=5&q=${encodeURIComponent(track.artist)}`);
    return data.find((a) => sameArtist(a.name, track.artist));
  }

  /** Сколько у артиста фанатов в Deezer. */
  async function fans(track) {
    const artist = await artistOf(track);
    const { nb_fan: count, picture_medium: picture } = artist ? await deezer(`/artist/${artist.id}`) : {};
    return count ? { artist: track.artist, fans: count, picture: picture ?? null } : null;
  }

  /**
   * «Чей голос»: отрывок, исполнитель с фото и похожие на него артисты с фото. Участников фита среди похожих нет:
   * они тоже звучат на записи.
   */
  async function voice(track) {
    const found = await findOnDeezer(track);
    if (!found?.preview || !hasPhoto(found.artist) || found.artist.picture_big.includes(found.album?.md5_image || '-')) return null;
    const { id } = found.artist;
    const [{ data: related = [] }, full, { data: hits = [] }] = await Promise.all([deezer(`/artist/${id}/related?limit=25`), deezer(`/track/${found.id}`), deezer(`/artist/${id}/top?limit=50`)]);
    // С кем артист пел хоть в одном известном треке, тот может звучать и здесь.
    const partners = [full, ...hits].flatMap((t) => (t.contributors ?? []).map((c) => c.name));
    const twins = SAME_VOICE.filter((list) => list.includes(norm(track.artist)) || list.includes(norm(found.artist.name))).flat();
    const names = [track.artist, ...(track.artists ?? '').split(', '), ...partners, ...twins].filter(Boolean);
    const fits = (name) => !names.some((x) => sameArtist(x, name)) && !twins.includes(norm(name));
    const rivals = related.filter((a) => hasPhoto(a) && a.nb_fan >= KNOWN && fits(a.name));
    return { media: { audio: found.preview, cover: found.album?.cover_big ?? null }, singer: person(found.artist, track.artist), rivals: rivals.map((a) => person(a)), fits };
  }

  /** Артист трека с фото, если оно настоящее. */
  async function singer(track) {
    const found = await findOnDeezer(track);
    const artist = found?.artist;
    return hasPhoto(artist) && !artist.picture_big.includes(found.album?.md5_image || '-') ? person(artist, track.artist) : null;
  }

  /** Другие популярные треки того же артиста. */
  async function sameArtistTracks(track) {
    const artist = await artistOf(track);
    if (!artist) return [];
    const { data = [] } = await deezer(`/artist/${artist.id}/top?limit=50`);
    return data.map((t) => ({ title: cleanTitle(t.title), artist: track.artist, artists: allArtists(t, artist, track.artist) }));
  }

  /** Популярные треки артистов, похожих на автора лайкнутого трека. */
  async function similar(track) {
    const artist = await artistOf(track);
    if (!artist) return [];
    if (similarCache.has(artist.id)) return similarCache.get(artist.id);
    const { data: related = [] } = await deezer(`/artist/${artist.id}/related?limit=8`);
    const tops = await Promise.all(
      related.map((a) => deezer(`/artist/${a.id}/top?limit=8`).then((r) => r.data ?? [], () => [])),
    );
    const list = tops.flat().filter((t) => t.preview)
      .map((t) => ({ id: t.id, title: cleanTitle(t.title), artist: t.artist.name, artists: allArtists(t) }));
    if (list.length) similarCache.set(artist.id, list);
    return list;
  }

  async function previewById(id) {
    const t = await deezer(`/track/${id}`).catch(() => null);
    return t?.preview ? { audio: t.preview, cover: t.album?.cover_big ?? null, isrc: t.isrc } : null;
  }

  /** Песня из списка гостя. pairs: варианты [часть, часть], исполнитель может стоять с любой стороны. */
  async function findSong(pairs) {
    pairs = pairs.map((pair) => pair.map((s) => s.replace(/,(?=[^\s\d])/g, ', '))); // «The Weeknd,Daft Punk»
    const lead = (s) => s.split(/\s*(?:,|;|&|\bfeat\b|\bft\b|\/)/i)[0].trim() || s;
    const tries = pairs.map((pair) => pair.map(cleanTitle));
    const queries = new Set([tries[0].join(' '), tries[0].map(lead).join(' ')]);
    for (const q of queries) {
      const { data = [] } = await deezer(`/search?limit=25&q=${encodeURIComponent(q)}`);
      for (const [x, y] of tries) {
        for (const [artist, title, turned] of [[x, y, false], [y, x, true]]) {
          const hits = data.filter((d) => sameArtist(d.artist.name, artist) && sameTitle(d.title, title));
          const hit = hits.find((d) => d.preview) ?? hits[0];
          if (hit) return { turned, deezer: hit.id, title: cleanTitle(hit.title), artist: hit.artist.name, artists: /[,;&]/.test(artist) && norm(artist) !== norm(hit.artist.name) ? artist.replace(/\s*[;&]\s*/g, ', ') : hit.artist.name };
        }
      }
    }
    return null;
  }

  /** Поиск артистов для гостя. */
  async function findArtists(query) {
    const { data = [] } = await deezer(`/search/artist?limit=6&q=${encodeURIComponent(query)}`);
    return data.map((a) => ({ id: a.id, name: a.name, picture: a.picture_medium }));
  }

  /** Самые популярные треки артиста по его id в Deezer. */
  async function artistTracks({ id, name }) {
    const { data = [] } = await deezer(`/artist/${id}/top?limit=50`);
    return data.filter((t) => t.preview).map((t) => ({ title: cleanTitle(t.title), artist: name, artists: allArtists(t, { id }, name), deezer: t.id }));
  }

  return { voice, singer, findSong, findArtists, artistTracks, fans, popularity, preview, reversible, similar, sameArtist: sameArtistTracks, previewById };
}
