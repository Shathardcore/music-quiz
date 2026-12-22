// Подсказки для режима «По памяти»: поиск по названию и исполнителям среди музыки всех игроков.
import { norm } from './music.js';

const words = (s) => s.split(/\s+/).map(norm).filter(Boolean);

/** Готовит список один раз за игру, чтобы каждая буква искалась мгновенно. */
export function prepareSearch(tracks) {
  return tracks.map((track, index) => ({
    track,
    index,
    title: norm(track.title),
    words: words(track.title),
    all: norm(`${track.title} ${track.artist} ${track.artists ?? ''}`),
  }));
}

/** Лучшие совпадения: сначала те, что начинаются с набранного, потом слово внутри названия, потом исполнитель. */
export function searchTracks(entries, query, limit = 6) {
  const parts = words(query);
  const whole = parts.join('');
  if (!whole) return [];
  const rank = (e) => (e.title.startsWith(whole) ? 0 : e.words.some((w) => w.startsWith(parts[0])) ? 1 : e.title.includes(whole) ? 2 : 3);
  return entries.filter((e) => parts.every((p) => e.all.includes(p)))
    .map((e) => ({ e, rank: rank(e) }))
    .sort((a, b) => a.rank - b.rank || a.e.title.length - b.e.title.length)
    .slice(0, limit)
    .map(({ e }) => ({ index: e.index, ...e.track }));
}
