import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LANGS, setLang, t as tr, texts } from '../js/i18n.js';
import { cleanTitle, trackKey } from '../js/music.js';
import { newCode, open, pack, readCode, showCode } from '../js/profile.js';
import { CAT_COUNT } from '../js/cats.js';
import { checkSongs, parseSongs, playable, readText } from '../js/songlist.js';
import { Room, sanitizeArtists, sanitizeAvatar, sanitizeLikes } from '../js/game.js';
import { boardOf, boardsOf, createRecords, onePerPerson, tableOf, unsent, withOldTyped } from '../js/records.js';
import { prepareSearch, searchTracks } from '../js/search.js';
import { backwards, toWav } from '../js/reverse.js';
import { toTracks } from '../js/spotify.js';
import { isReturn, toTracks as fromYoutube } from '../js/youtube.js';

const tracks = (prefix, n) => Array.from({ length: n }, (_, i) => ({ title: `${prefix} song ${i}`, artist: `${prefix} artist ${i}` }));

const fakeMusic = {
  preview: async (t) => ({ audio: `https://x/${encodeURIComponent(t.title)}.mp3`, cover: null }),
  similar: async (t) => tracks(`like-${t.artist}`, 6).map((s, i) => ({ ...s, id: `${t.artist}-${i}` })),
  sameArtist: async (t) => [t.title, `${t.title} / medley`, 'Alpha', 'Beta', 'Gamma', 'Delta'].map((title) => ({ title, artist: t.artist })),
  previewById: async (id) => ({ audio: `https://x/${id}.mp3`, cover: null }),
};

/** Комната с игроками без сети. Сообщения копируются, как при настоящей передаче. */
async function setup(t, music = fakeMusic, options = {}) {
  const room = new Room('TESTS', music, { loadMs: 300, revealMs: 30, graceMs: 0, ...options });
  t.after(() => room.close());
  const client = async (id, code, onState = () => {}) => {
    const c = { all: [], waiters: new Set() };
    const wire = (m) => setImmediate(() => {
      c.last = m;
      c.all.push(m);
      if (m.phase === 'loading' && m.round) c.send({ type: 'ready', n: m.n });
      onState(m, c);
      c.waiters.forEach((w) => w());
    });
    const send = (m) => wire(structuredClone(m));
    c.joined = room.join({ id, name: id, send });
    c.send = (m) => room.handle(id, structuredClone(m));
    c.leave = () => room.leave(id, send);
    c.until = (check) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout, last: ${JSON.stringify(c.last)}`)), 4000);
      const w = () => {
        if (!c.last || !check(c.last)) return;
        clearTimeout(timer);
        c.waiters.delete(w);
        resolve(c.last);
      };
      c.waiters.add(w);
      w();
    });
    if (c.joined) await c.until((m) => m.type);
    return c;
  };
  return { client };
}

const answerWith = (choice) => (m, c) => {
  if (m.phase === 'play' && m.round.mine === null) c.send({ type: 'answer', n: m.n, choice });
};

for (const mode of ['liked', 'similar', 'notes']) {
  test(`игра целиком, режим ${mode}`, async (t) => {
    const { client } = await setup(t);
    const a = await client('anna', '', answerWith(0));
    const b = await client('boris', a.last.code, answerWith(1));
    a.send({ type: 'likes', tracks: tracks('A', 50) });
    b.send({ type: 'likes', tracks: tracks('B', 3) });
    a.send({ type: 'settings', mode, rounds: 5 });
    b.send({ type: 'settings', mode: 'liked', typed: true, rounds: 20 }); // не ведущий, не должно сработать
    await a.until((m) => m.players.every((p) => p.likes) && m.settings.rounds === 5);
    a.send({ type: 'start' });
    const end = await a.until((m) => m.phase === 'final');

    const reveals = a.all.filter((m) => m.phase === 'reveal');
    assert.deepEqual(reveals.map((m) => m.n), [1, 2, 3, 4, 5]);
    for (const m of reveals) {
      const { options, correct, answer, origin } = m.round;
      assert.equal(new Set(options.map((o) => o.title)).size, 4);
      assert.equal(options[correct[0]].title, answer.title);
      assert.equal(m.settings.typed, false);
      assert.equal(new Set(options.map((o) => o.artist)).size, 1);
      assert.ok(!options.some((o) => o.title.includes('medley')));
      assert.equal(origin.names.length, 1);
      assert.equal(/^[AB] song/.test(answer.title), mode !== 'similar');
    }
    assert.equal(new Set(reveals.map((m) => m.round.answer.title)).size, 5);
    // Оба владельца попадают в игру, хотя лайков у них 50 и 3.
    assert.equal(new Set(reveals.flatMap((m) => m.round.origin.names)).size, 2);
    const anna = reveals.filter((m) => m.round.correct[0] === 0).length;
    const score = end.players.find((p) => p.name === 'anna').score;
    const best = reveals.reduce((sum, m) => sum + m.players.find((p) => p.name === 'anna').gained, 0);
    assert.equal(score, best);
    assert.ok(anna ? score > 90 * anna && score <= 300 * anna : score === 0);
  });
}

test('до конца раунда ответ не отправляется игрокам', async (t) => {
  const { client } = await setup(t);
  const a = await client('anna');
  const b = await client('boris', a.last.code);
  a.send({ type: 'likes', tracks: tracks('A', 10) });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'play');
  a.send({ type: 'answer', n: 1, choice: 2 });
  a.send({ type: 'answer', n: 1, choice: 3 }); // передумать нельзя
  const m = await a.until((s) => s.round?.mine !== null);
  assert.equal(m.round.mine, 2);
  for (const k of ['correct', 'answer', 'origin']) assert.equal(m.round[k], null);
  b.leave(); // ушедший не держит раунд
  const r = await a.until((s) => s.phase === 'reveal');
  assert.equal(r.round.mine, 2);
});

test('переподключение сохраняет счёт, ведущий передаётся', async (t) => {
  const { client } = await setup(t);
  const a = await client('anna');
  const b = await client('boris', a.last.code);
  a.send({ type: 'likes', tracks: tracks('A', 10) });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'play');
  a.leave();
  await b.until((m) => m.isHost);
  const again = await client('anna', b.last.code);
  assert.equal(again.last.phase, 'play');
  assert.equal(again.last.players.length, 2);
  assert.equal(again.last.isHost, false);
});

test('мало треков, нет отрывков', async (t) => {
  const { client } = await setup(t, { ...fakeMusic, preview: async () => null });
  const a = await client('anna');
  a.send({ type: 'start' });
  await a.until((m) => m.notice?.key === 'needTracks');
  a.send({ type: 'likes', tracks: tracks('A', 20) });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'lobby' && m.notice?.key === 'noClips');
});

test('названия', () => {
  assert.equal(cleanTitle('Bohemian Rhapsody - Remastered 2011'), 'Bohemian Rhapsody');
  assert.equal(cleanTitle('Get Lucky (feat. Pharrell Williams) - Radio Edit'), 'Get Lucky');
  assert.equal(cleanTitle('Get Lucky (Radio Edit - feat. Pharrell Williams)'), 'Get Lucky');
  assert.equal(cleanTitle('Судно (Борис Рыжий)'), 'Судно (Борис Рыжий)');
  assert.equal(trackKey({ artist: 'Кино', title: 'Перемен' }), trackKey({ artist: 'KINO', title: 'Peremen' }));
});

test('лайки из ответа Spotify', () => {
  const item = (name, artist, extra = {}) => ({ track: { name, artists: [{ name: artist }], ...extra } });
  const got = toTracks([item('Перемен', 'Кино', { external_ids: { isrc: 'GBDUW0000053' } }), item('mp3', 'Я', { is_local: true }), { track: null }]);
  assert.deepEqual(got, [{ title: 'Перемен', artist: 'Кино', artists: 'Кино', isrc: 'GBDUW0000053', id: undefined }]);
  const [duet] = toTracks([{ track: { name: 'a', artists: [{ name: 'b' }, { name: 'c' }] } }]);
  assert.deepEqual([duet.artist, duet.artists], ['b', 'b, c']);
  const [clean] = sanitizeLikes([{ title: 'a', artist: 'b', isrc: '../search?q=1' }]).values();
  assert.equal(clean.isrc, null);
});

test('лайки из ответа YouTube', () => {
  const song = (title, channel, description = '') => ({ kind: 'youtube#playlistItem', snippet: { title, channelTitle: 'Хозяин плейлиста', videoOwnerChannelTitle: channel, description } });
  const read = (...args) => fromYoutube([song(...args)]).map((t) => [t.title, t.artist, t.artists].join(' / '))[0];
  assert.equal(read('One Kiss', 'Calvin Harris - Topic', 'Provided to YouTube by Columbia\n\nOne Kiss · Calvin Harris · Dua Lipa\n\nOne Kiss'), 'One Kiss / Calvin Harris / Calvin Harris, Dua Lipa');
  assert.equal(read('Кукушка', 'Кино - Topic'), 'Кукушка / Кино / Кино');
  assert.equal(read('Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)', 'Rick Astley'), 'Never Gonna Give You Up / Rick Astley / Rick Astley');
  assert.equal(read('Eminem - Love The Way You Lie ft. Rihanna', 'EminemVEVO'), 'Love The Way You Lie / Eminem / Eminem, Rihanna');
  assert.equal(read('Blank Space', 'TaylorSwiftVEVO'), 'Blank Space / Taylor Swift / Taylor Swift');
  assert.equal(read('Song (feat. B) [Official Audio]', 'A'), 'Song / A / A, B');
  assert.equal(read('Billie Jean (Live)', 'Michael Jackson'), 'Billie Jean (Live) / Michael Jackson / Michael Jackson');
  assert.equal(read('Океан Ельзи - Обійми [official video]', 'Okean Elzy Official'), 'Обійми / Океан Ельзи / Океан Ельзи');
  assert.equal(read('Deleted video', undefined), undefined);
  assert.deepEqual(['#ABC12', '', '#access_token=x&state=y', '#error=access_denied&state=y'].map(isReturn), [false, false, true, true]);
});

test('в комнату помещается восемь человек', async (t) => {
  const { client } = await setup(t);
  const a = await client('p0');
  for (let i = 1; i < 8; i++) await client(`p${i}`, a.last.code);
  const extra = await client('p8', a.last.code);
  assert.equal(extra.joined, null);
});

test('музыка без лайка: лайк важнее, подпись и вопрос другие', async (t) => {
  const [one] = tracks('a', 1);
  const flags = (...list) => [...sanitizeLikes(list).values()].map((x) => x.saved ?? false);
  assert.deepEqual([flags({ ...one, saved: true }), flags({ ...one, saved: true }, one), flags(one, { ...one, saved: true })], [[true], [false], [false]]);
  const { client } = await setup(t);
  const [a, b, c] = await Promise.all(['anna', 'boris', 'vera'].map((id) => client(id, '', answerWith(0))));
  a.send({ type: 'likes', tracks: tracks('anna', 6).map((x) => ({ ...x, saved: true })) });
  b.send({ type: 'likes', tracks: tracks('boris', 6) });
  c.send({ type: 'likes', tracks: tracks('vera', 6) });
  a.send({ type: 'settings', mode: 'whose', rounds: 10 });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'final');
  const rounds = a.all.filter((m) => m.phase === 'reveal').map((m) => m.round);
  assert.ok(rounds.some((r) => r.origin.savers.length) && rounds.some((r) => r.origin.names.length));
  for (const r of rounds) {
    const mine = r.answer.title.startsWith('anna');
    assert.deepEqual([r.origin.savers, r.saver, r.answer.liked], [mine ? ['anna'] : [], mine, false]);
  }
  assert.deepEqual(a.last.players.map((p) => p.saved), [true, false, false]);
});

test('режим «Чей лайк»: варианты, блеф, таблица и кто что выбрал', async (t) => {
  const { client } = await setup(t);
  const seen = [];
  // anna всегда выбирает первого, boris и vera второго
  const a = await client('anna', '', answerWith(0));
  const b = await client('boris', '', answerWith(1));
  a.send({ type: 'likes', tracks: tracks('anna', 9) });
  b.send({ type: 'likes', tracks: tracks('boris', 9) });
  a.send({ type: 'settings', mode: 'whose', rounds: 5 });
  a.send({ type: 'start' });
  await a.until((m) => m.notice?.key === 'needOwners');
  const v = await client('vera', '', (m, c) => {
    if (m.phase === 'play') seen.push(m.round);
    answerWith(1)(m, c);
  });
  v.send({ type: 'likes', tracks: tracks('vera', 9) });
  a.send({ type: 'start' });
  const end = await a.until((m) => m.phase === 'final');
  for (const m of a.all.filter((s) => s.phase === 'reveal')) {
    const owner = m.round.answer.title.split(' ')[0];
    const { correct, options, picks } = m.round;
    assert.deepEqual(options.map((o) => o.title), ['anna', 'boris', 'vera']);
    assert.deepEqual(correct.map((i) => options[i].title), [owner]);
    const id = Object.fromEntries(m.players.map((p) => [p.name, p.id]));
    assert.deepEqual([picks[0], picks[1].toSorted(), picks[2]], [[id.anna], [id.boris, id.vera].toSorted(), []]);
    const gained = Object.fromEntries(m.players.map((p) => [p.name, p.gained]));
    if (owner === 'anna') assert.deepEqual(gained, { anna: 100, boris: 0, vera: 0 });
    if (owner === 'vera') assert.deepEqual(gained, { anna: 0, boris: 0, vera: 100 });
    if (owner === 'boris') assert.ok(gained.boris === 50 && gained.anna === 0 && gained.vera > 90);
    assert.equal(m.players.find((p) => p.name === owner).stats.marks.at(-1), 'own');
  }
  // Блеф виден только владельцу, правильный ответ до конца раунда не виден никому.
  assert.ok(seen.every((r) => r.correct === null && r.picks === null && r.bluff === r.about.title.startsWith('vera')));
  assert.equal(end.history.length, 5);
  assert.ok(end.history.every((h) => h.liked === h.title.startsWith('anna')));
  for (const p of end.players) assert.equal(p.stats.marks.length, 5);
});

test('таблица: серии, время и точность', async (t) => {
  const { client } = await setup(t);
  const a = await client('anna', '', (m, c) => {
    if (m.phase !== 'play' || m.round.mine !== null) return;
    const right = m.round.options.findIndex((o) => decodeURIComponent(m.round.audio).includes(`${o.title}.mp3`));
    c.send({ type: 'answer', n: m.n, choice: m.n === 3 ? (right + 1) % 4 : right });
  });
  a.send({ type: 'likes', tracks: tracks('A', 12) });
  a.send({ type: 'settings', rounds: 10 });
  a.send({ type: 'start' });
  const { stats } = (await a.until((m) => m.phase === 'final')).players[0];
  const turns = a.all.filter((m) => m.phase === 'reveal').map((m) => m.players[0]);
  assert.deepEqual(turns.map((p) => p.multiplier), [1, 1.3, 1, 1, 1.3, 1.6, 2, 2, 2, 2]);
  assert.deepEqual(turns.map((p) => p.next), [1.3, 1.6, 1, 1.3, 1.6, 2, 2, 2, 2, 2]);
  for (const p of turns) assert.ok(p.base >= 0 && p.base <= 100 && p.gained === Math.round(p.base * p.multiplier));
  assert.deepEqual(stats.marks, ['right', 'right', 'wrong', ...Array(7).fill('right')]);
  assert.deepEqual([stats.right, stats.total, stats.streak, stats.best], [9, 10, 7, 7]);
  assert.ok(stats.avgMs >= 0 && stats.avgMs < 500);
});

test('игра одному: без «Чей лайк», следующий раунд по кнопке', async (t) => {
  const { client } = await setup(t, fakeMusic, { solo: true, revealMs: 60_000 });
  const a = await client('anna', '', (m, c) => {
    answerWith(0)(m, c);
    if (m.phase === 'reveal') {
      c.send({ type: 'next', n: m.n });
      c.send({ type: 'next', n: m.n }); // двойное нажатие не пропускает раунд
    }
  });
  a.send({ type: 'likes', tracks: tracks('A', 20) });
  a.send({ type: 'settings', mode: 'whose', rounds: 5 });
  await a.until((m) => m.settings.rounds === 5);
  assert.equal(a.last.settings.mode, 'liked');
  a.send({ type: 'start' });
  const end = await a.until((m) => m.phase === 'final');
  assert.equal(end.solo, true);
  assert.equal(end.players[0].stats.marks.length, 5);
  assert.equal(end.history.length, 5);
});

test('в комнате с друзьями раунд нельзя пропустить', async (t) => {
  const { client } = await setup(t, fakeMusic, { revealMs: 60_000 });
  const a = await client('anna', '', answerWith(0));
  a.send({ type: 'likes', tracks: tracks('A', 20) });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'reveal');
  a.send({ type: 'next', n: 1 });
  assert.equal(a.last.phase, 'reveal');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(a.last.phase, 'reveal');
});

test('гость с любимыми артистами', async (t) => {
  const { client } = await setup(t);
  const a = await client('anna', '', answerWith(0));
  const b = await client('boris', '', answerWith(0));
  const g = await client('gleb', '', answerWith(0));
  a.send({ type: 'likes', tracks: [...tracks('anna', 1), { title: 'Rare', artist: 'Queen' }] });
  b.send({ type: 'likes', tracks: tracks('boris', 1) });
  g.send({ type: 'likes', guest: true, artists: ['queen'], avatar: 3, tracks: [{ title: 'Hit', artist: 'Queen', fan: true }] });
  a.send({ type: 'settings', mode: 'whose', rounds: 5 });
  a.send({ type: 'start' });
  const end = await a.until((m) => m.phase === 'final');
  const gleb = end.players.find((p) => p.name === 'gleb');
  assert.deepEqual([gleb.guest, gleb.artists, gleb.avatar], [true, 1, 3]);
  const round = (title) => a.all.find((m) => m.phase === 'reveal' && m.round.answer.title === title).round;
  assert.deepEqual([round('Hit').origin.names, round('Hit').origin.fans], [[], ['gleb']]);
  // Queen из лайков Анны это и музыка гостя, который назвал Queen любимой группой.
  assert.deepEqual(round('Rare').correct, [0, 2]);
  assert.deepEqual([round('Rare').origin.names, round('Rare').origin.fans], [['anna'], ['gleb']]);
});

test('аватарки только из списка или с серверов Spotify', () => {
  assert.equal(sanitizeAvatar(0), 0);
  assert.equal(sanitizeAvatar(CAT_COUNT - 1), CAT_COUNT - 1);
  assert.equal(sanitizeAvatar(CAT_COUNT), null);
  assert.equal(sanitizeAvatar('https://i.scdn.co/image/abc'), 'https://i.scdn.co/image/abc');
  for (const bad of ['http://i.scdn.co/a', 'https://evil.com/i.scdn.co/', 'https://evilscdn.co/a', 'https://scdn.co.evil.com/a', 'javascript:1', {}, null]) assert.equal(sanitizeAvatar(bad), null);
});

test('тексты: три языка с одинаковыми метками и формами числа', () => {
  const marks = (s) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();
  for (const [key, list] of Object.entries(texts)) {
    assert.equal(list.length, Object.keys(LANGS).length, key);
    for (const s of list) assert.deepEqual(marks(s), marks(list[0]), key);
    const forms = list.map((s) => s.split('|').length);
    assert.ok(forms.join() === '1,1,1' || forms.join() === '3,3,2', key);
  }
  const say = (lang, n) => (setLang(lang), tr('tracks', { n }));
  assert.deepEqual([1, 3, 5, 11, 21].map((n) => say('ru', n)), ['1 трек', '3 трека', '5 треков', '11 треков', '21 трек']);
  assert.deepEqual([1, 3, 5, 12].map((n) => say('uk', n)), ['1 трек', '3 треки', '5 треків', '12 треків']);
  assert.deepEqual([1, 3].map((n) => say('en', n)), ['1 track', '3 tracks']);
});

test('подсказки: начало названия, слово, исполнитель, латиница', () => {
  const list = prepareSearch([['Моя группа', 'Кто-то'], ['Группа крови', 'Кино'], ['Forever', 'Drake', 'Drake, Eminem'], ['Кукушка', 'Кино']]
    .map(([title, artist, artists = artist]) => ({ title, artist, artists })));
  const find = (q) => searchTracks(list, q).map((h) => h.index);
  assert.deepEqual(find('груп'), [1, 0]);
  assert.deepEqual(find('gruppa'), [1, 0]);
  assert.deepEqual(find('кино кук'), [3]);
  assert.deepEqual(find('eminem'), [2]);
  assert.deepEqual([find('  '), find('zzz')], [[], []]);
});

test('режим «По памяти»: ответ из списка, чужие ответы видны после раунда', async (t) => {
  const { client } = await setup(t);
  const lists = {};
  const play = (pick) => (m, c) => {
    if (m.type === 'catalog') lists[c.joined.id] = m.tracks;
    if (m.phase === 'play' && m.round.mine === null) c.send({ type: 'answer', n: m.n, choice: pick(m, lists[c.joined.id]) });
  };
  const right = (m, list) => list.findIndex((o) => decodeURIComponent(m.round.audio).includes(`${o.title}.mp3`));
  const a = await client('anna', '', play(right));
  const b = await client('boris', '', play((m, list) => (right(m, list) + 1 + m.round.misses.length) % list.length));
  const v = await client('vera', '', play(() => -1));
  a.send({ type: 'likes', tracks: tracks('A', 12) });
  a.send({ type: 'settings', typed: true, rounds: 5 });
  a.send({ type: 'start' });
  const end = await a.until((m) => m.phase === 'final');
  assert.equal(lists.vera.length, 12);
  const score = Object.fromEntries(end.players.map((p) => [p.name, p.stats.right]));
  assert.deepEqual(score, { anna: 5, boris: 0, vera: 0 });
  for (const m of a.all.filter((s) => s.phase === 'play')) assert.ok(m.round.correct === null && m.round.options.length <= 1);
  for (const c of [a, b, v]) {
    for (const { round, players } of c.all.filter((m) => m.phase === 'reveal')) {
      const id = (name) => players.find((p) => p.name === name).id;
      assert.deepEqual([round.options.length, round.options[0].title, round.correct], [2, round.answer.title, [0]]);
      assert.deepEqual(round.picks, [[id('anna')], [id('boris')]]);
      assert.equal(round.mine, { anna: 0, boris: 1, vera: -1 }[c.joined.id]);
    }
  }
  const late = await client('gleb');
  await late.until(() => late.all.some((m) => m.type === 'catalog'));
});

test('таблицы рекордов: одна на режим, прежние рекорды с простыми вариантами не в счёт', () => {
  const party = { mode: 'liked', typed: false, rounds: 10, seconds: 20 };
  assert.deepEqual([party, { ...party, typed: true }, { ...party, rounds: 'endless' }, { ...party, rounds: 5 }, { ...party, seconds: 30 }].map((p) => tableOf(boardOf(p))), ['liked', 'liked', 'endless', null, null]);
  assert.deepEqual(['liked:10:20', 'typed:10:20', 'cover:10:20', 'higher:endless:20'].map(tableOf), [null, 'liked', 'cover', 'higher']);
  assert.deepEqual(boardsOf('liked'), ['typed:10:20', 'liked-hard:10:20', 'liked-typed:10:20']);
  assert.deepEqual(withOldTyped({ 'typed:10:20': 100 }), { 'typed:10:20': 100, 'liked-typed:10:20': 120 });
  assert.equal(withOldTyped({ 'typed:10:20': 100, 'liked-typed:10:20': 120 }), null);
});

test('«По памяти» в «Похожих»: загаданный трек есть в подсказках, хотя его нет в лайках', async (t) => {
  const { client } = await setup(t);
  let list = [];
  const a = await client('anna', '', (m, c) => {
    if (m.type === 'catalog') list = [...list.slice(0, m.from), ...m.tracks];
    if (m.phase === 'play' && m.round.mine === null) c.send({ type: 'answer', n: m.n, choice: -1 });
  });
  a.send({ type: 'likes', tracks: tracks('A', 12) });
  a.send({ type: 'settings', mode: 'similar', typed: true, rounds: 5 });
  a.send({ type: 'start' });
  const m = await a.until((s) => s.phase === 'reveal');
  assert.ok(list.length > 12);
  assert.ok(list.some((o) => o.title === m.round.answer.title && o.artist === m.round.answer.artist));
  assert.equal(new Set(list.map((o) => `${o.title}|${o.artist}`)).size, list.length);
});

test('«Чей голос»: до ответа видны только фото, потом имена', async (t) => {
  const { client } = await setup(t, { ...fakeMusic, voice: async (track) => ({ media: { audio: 'https://x/v.mp3', cover: null }, singer: { title: track.artist, photo: 'me' }, rivals: ['r1', 'r2', 'r3', 'r4'].map((photo) => ({ title: `name ${photo}`, photo })), fits: () => true }), singer: async () => null });
  const a = await client('anna', '', answerWith(0));
  a.send({ type: 'likes', tracks: tracks('A', 12) });
  a.send({ type: 'settings', mode: 'voice', typed: true, rounds: 5 });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'final');
  for (const m of a.all.filter((s) => s.phase === 'play')) assert.ok(m.round.options.length === 4 && m.round.options.every((o) => Object.keys(o).join() === 'photo'));
  for (const { round } of a.all.filter((s) => s.phase === 'reveal')) assert.deepEqual([round.options[round.correct[0]].title, round.options[round.correct[0]].photo], [round.answer.artist, 'me']);
});

/** Дуэль, где каждый отвечает по плану: '+' верно, '-' мимо, '.' молчит. */
async function duel(t, plans, options) {
  const { client } = await setup(t, fakeMusic, options);
  const players = {};
  for (const [name, plan] of Object.entries(plans)) {
    players[name] = await client(name, '', (m, c) => {
      if (m.phase !== 'play' || m.round.mine !== null) return;
      const right = m.round.options.findIndex((o) => decodeURIComponent(m.round.audio).includes(`${o.title}.mp3`));
      const step = plan[Math.min(m.n, plan.length) - 1];
      if (step !== '.') c.send({ type: 'answer', n: m.n, choice: step === '+' ? right : (right + 1) % 4 });
    });
  }
  const [a] = Object.values(players);
  a.send({ type: 'likes', tracks: tracks('A', 60) });
  a.send({ type: 'settings', duel: true, rounds: 5 });
  a.send({ type: 'start' });
  return { ...players, client };
}
const heartsOf = (m) => Object.fromEntries(m.players.map((p) => [p.name, p.hearts]));

test('дуэль: выбывает тот, кто не угадал, побеждает последний', async (t) => {
  const { anna } = await duel(t, { anna: '+', boris: '-', vera: '+-+---' });
  const end = await anna.until((m) => m.phase === 'final');
  const reveals = anna.all.filter((m) => m.phase === 'reveal');
  assert.deepEqual(reveals.map((m) => heartsOf(m).boris), [2, 1, 0, 0, 0]);
  assert.deepEqual(reveals.map((m) => heartsOf(m).vera), [3, 2, 2, 1, 0]);
  assert.deepEqual(end.players.map((p) => [p.name, p.hearts, p.place]), [['anna', 3, 1], ['boris', 0, 3], ['vera', 0, 2]]);
  assert.deepEqual(end.players[1].stats.marks, ['wrong', 'wrong', 'wrong', 'out', 'out']);
  assert.equal(end.players[1].stats.total, 3);
});

test('дуэль: общая ошибка на последнем сердечке прощается', async (t) => {
  const { anna } = await duel(t, { anna: '---+', boris: '----' });
  const end = await anna.until((m) => m.phase === 'final');
  const reveals = anna.all.filter((m) => m.phase === 'reveal');
  assert.deepEqual(reveals.map((m) => [heartsOf(m).anna, heartsOf(m).boris, m.spared]), [[2, 2, false], [1, 1, false], [1, 1, true], [1, 0, false]]);
  assert.equal(end.players[0].place, 1);
});

test('дуэль: число сердечек выбирает ведущий', async (t) => {
  const { client } = await setup(t);
  const a = await client('anna', '', answerWith(0));
  await client('boris');
  a.send({ type: 'likes', tracks: tracks('A', 20) });
  a.send({ type: 'settings', duel: true, hearts: 5 });
  a.send({ type: 'settings', hearts: 50 });
  a.send({ type: 'start' });
  const m = await a.until((s) => s.phase === 'play');
  assert.deepEqual(m.players.map((p) => p.hearts), [5, 5]);
});

test('дуэль: одному нельзя, предел 30 раундов, вошедший позже смотрит', async (t) => {
  const { anna } = await duel(t, { anna: '+' });
  assert.equal((await anna.until((m) => m.notice)).notice.key, 'needRival');

  const game = await duel(t, { anna: '+', boris: '-++' }, { revealMs: 5 });
  await game.anna.until((m) => m.phase === 'play' && m.n >= 2);
  const late = await game.client('gleb', '', answerWith(0));
  const end = await game.anna.until((m) => m.phase === 'final');
  assert.equal(end.n, 30);
  assert.deepEqual(end.players.map((p) => [p.name, p.hearts, p.place]), [['anna', 3, 1], ['boris', 2, 2], ['gleb', 0, 3]]);
  assert.ok(late.last.players[2].stats.marks.every((m) => m === 'out'));
});

test('«По памяти»: три попытки, повтор не считается, время после промаха это «мимо»', async (t) => {
  const { client } = await setup(t);
  let list;
  const right = (m) => list.findIndex((o) => decodeURIComponent(m.round.audio).includes(`${o.title}.mp3`));
  const wrong = (m, k) => (right(m) + k) % list.length;
  const a = await client('anna');
  const b = await client('boris', '', (m, c) => { // промахивается трижды в каждом раунде
    if (m.type === 'catalog') list = m.tracks;
    if (m.phase === 'play' && m.round.mine === null) c.send({ type: 'answer', n: m.n, choice: wrong(m, m.round.misses.length + 1) });
  });
  a.send({ type: 'likes', tracks: tracks('A', 12) });
  a.send({ type: 'settings', typed: true, rounds: 5 });
  a.send({ type: 'start' });
  const start = await a.until((m) => m.phase === 'play');
  assert.deepEqual([start.round.misses, start.round.triesLeft], [[], 3]);
  for (let i = 0; i < 4; i++) a.send({ type: 'answer', n: 1, choice: wrong(start, 1) });
  const miss = await a.until((m) => m.round?.misses.length === 1);
  assert.deepEqual([miss.round.triesLeft, miss.round.mine, miss.round.misses[0].title], [2, null, list[wrong(start, 1)].title]);
  a.send({ type: 'answer', n: 1, choice: right(start) });
  const first = await a.until((m) => m.phase === 'reveal');
  assert.deepEqual(first.players.map((p) => p.stats.marks), [['right'], ['wrong']]);
  assert.deepEqual([first.round.options.length, first.round.options[1].title], [2, list[wrong(start, 3)].title]);
  assert.ok(b.all.filter((m) => m.phase === 'play').every((m) => m.round.correct === null));

  const second = await a.until((m) => m.phase === 'play' && m.n === 2);
  a.send({ type: 'answer', n: 2, choice: wrong(second, 1) });
  a.send({ type: 'answer', n: 2, choice: -1 });
  const after = await a.until((m) => m.phase === 'reveal' && m.n === 2);
  assert.equal(after.round.options[after.round.mine].title, list[wrong(second, 1)].title);
});

test('«По памяти»: после промаха видно, какие исполнители совпали', async (t) => {
  const { client } = await setup(t);
  let list;
  const a = await client('anna', '', (m) => { if (m.type === 'catalog') list = m.tracks; });
  const songs = [['One', 'Eminem', 'Eminem, Dido'], ['Two', 'Drake', 'Drake, EMINEM'], ['Three', 'Queen', null], ['Four', 'Dido', 'Dido']];
  a.send({ type: 'likes', tracks: songs.map(([title, artist, artists]) => ({ title, artist, artists })) });
  a.send({ type: 'settings', typed: true, rounds: 5 });
  a.send({ type: 'start' });
  const m = await a.until((s) => s.phase === 'play');
  const answer = list.find((o) => decodeURIComponent(m.round.audio).includes(`${o.title}.mp3`)).title;
  const guess = { One: 'Two', Two: 'One', Three: 'Four', Four: 'One' }[answer];
  a.send({ type: 'answer', n: 1, choice: list.findIndex((o) => o.title === guess) });
  const { round } = await a.until((s) => s.round?.misses.length === 1);
  assert.deepEqual(round.misses[0].common, { One: ['EMINEM'], Two: ['Eminem'], Three: [], Four: ['Dido'] }[answer]);
});

test('бесконечная игра одному: идёт дольше обычной и кончается на третьем промахе', async (t) => {
  const plan = `${'+'.repeat(33)}-+.-`; // треков 10, поэтому пул начинается заново
  const { client } = await setup(t, fakeMusic, { solo: true, revealMs: 1 });
  const a = await client('anna', '', (m, c) => {
    if (m.phase !== 'play' || m.round.mine !== null) return;
    const right = m.round.options.findIndex((o) => decodeURIComponent(m.round.audio).includes(`${o.title}.mp3`));
    c.send({ type: 'answer', n: m.n, choice: plan[m.n - 1] === '+' ? right : (right + 1) % 4 });
  });
  a.send({ type: 'likes', tracks: tracks('A', 10) });
  a.send({ type: 'settings', duel: true, rounds: 5 });
  a.send({ type: 'start' });
  const end = await a.until((m) => m.phase === 'final');
  assert.equal(end.n, plan.length);
  assert.deepEqual([end.players[0].hearts, end.players[0].stats.right], [0, 34]);
  assert.ok(!a.all.some((m) => m.spared));
});

test('комната ведущего продолжается из снимка: счёт на месте, прерванный раунд заново', async (t) => {
  const saved = {};
  const save = (part, value) => (saved[part] = structuredClone(value));
  const { client } = await setup(t, fakeMusic, { save, revealMs: 300 });
  const a = await client('anna', '', answerWith(0));
  const b = await client('boris', '', answerWith(1));
  a.send({ type: 'likes', tracks: tracks('A', 20) });
  a.send({ type: 'settings', duel: true, hearts: 7 });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'reveal' && m.n === 2);
  const before = a.last.players;
  await a.until((m) => m.phase === 'loading');
  const copy = structuredClone(saved);

  const room = new Room('TESTS', fakeMusic, { loadMs: 50, revealMs: 30, backMs: 5000 });
  t.after(() => room.close());
  let host;
  let guest;
  room.restore(copy.room, copy.pool, { id: 'anna', name: 'anna', send: (m) => (host = m) });
  assert.equal(host.phase, 'loading');
  assert.deepEqual(host.waiting, ['boris']);
  assert.equal(host.isHost, true);
  room.join({ id: 'boris', name: 'boris', send: (m) => (guest = m) });
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(guest.phase, 'play');
  assert.equal(guest.waiting, null);
  assert.equal(guest.n, 3);
  const pick = (list) => list.map((p) => [p.name, p.score, p.hearts, p.stats.marks]);
  assert.deepEqual(pick(guest.players), pick(before));
});

test('ведущий не ждёт пропавших бесконечно, а из лобби возвращается без старых игроков', async (t) => {
  const saved = {};
  const { client } = await setup(t, fakeMusic, { save: (part, value) => (saved[part] = structuredClone(value)) });
  const a = await client('anna');
  await client('boris');
  const lobby = structuredClone(saved.room);
  a.send({ type: 'likes', tracks: tracks('A', 10) });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'play');
  const restored = (room, pool, backMs) => {
    const next = new Room('TESTS', fakeMusic, { loadMs: 20, backMs });
    t.after(() => next.close());
    const got = {};
    next.restore(structuredClone(room), pool, { id: 'anna', name: 'anna', send: (m) => (got.last = m) });
    return got;
  };
  const game = restored(saved.room, saved.pool, 50);
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(game.last.phase, 'play');
  assert.equal(game.last.n, 1);
  assert.equal(restored(lobby, null).last.players.length, 1);
  assert.equal(restored(saved.room, null).last.phase, 'lobby');
});

test('дуэль: без связи прощаются три раунда, потом сердечки уходят', async (t) => {
  const right = (m, c) => {
    if (m.phase === 'play' && m.round.mine === null) c.send({ type: 'answer', n: m.n, choice: 0 });
  };
  const { client } = await setup(t);
  const a = await client('anna', '', right);
  const b = await client('boris');
  a.send({ type: 'likes', tracks: tracks('A', 40) });
  a.send({ type: 'settings', duel: true, hearts: 7 });
  a.send({ type: 'start' });
  await b.until((m) => m.phase === 'loading' && m.round);
  b.leave();
  const lives = (n) => a.until((m) => m.phase === 'reveal' && m.n === n).then((m) => m.players.find((p) => p.name === 'boris').hearts);
  assert.equal(await lives(3), 7);
  assert.equal(await lives(4), 6);
});

test('раунд ждёт игрока, который обновляет страницу, но недолго', async (t) => {
  const { client } = await setup(t, fakeMusic, { graceMs: 200, revealMs: 5000 });
  const a = await client('anna');
  const b = await client('boris');
  a.send({ type: 'likes', tracks: tracks('A', 10) });
  a.send({ type: 'start' });
  await b.until((m) => m.phase === 'play');
  b.leave();
  a.send({ type: 'answer', n: 1, choice: 0 });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(a.last.phase, 'play');
  await a.until((m) => m.phase === 'reveal');
});

test('после выхода ведущего уход гостей не возвращает его в игру', async (t) => {
  const saved = [];
  const room = new Room('TESTS', fakeMusic, { save: (part) => saved.push(part) });
  t.after(() => room.close());
  const got = [];
  const bye = () => {};
  room.join({ id: 'anna', name: 'anna', send: (m) => got.push(m) });
  room.join({ id: 'boris', name: 'boris', send: bye });
  room.close();
  const before = [got.length, saved.length];
  room.leave('boris', bye);
  assert.deepEqual([got.length, saved.length], before);
});

test('в общую таблицу уходят только новые рекорды, а после смены имени все', () => {
  const best = { 'liked-hard:10:20': 500, 'liked:10:20': 900, 'typed-hard:10:20': 9, 'similar-typed:endless:20': 700, 'liked-hard:5:10': 40, 'liked-hard:10:30': 90 };
  const sent = { name: 'Аня', avatar: 1, best: { 'liked-hard:10:20': 500 } };
  assert.deepEqual(unsent(best, sent, { name: 'Аня', avatar: 1, photo: null }), [['similar-typed:endless:20', 700]]);
  assert.equal(unsent(best, sent, { name: 'Оля', avatar: 1 }).length, 2);
  assert.equal(unsent(best, null, { name: 'Аня', avatar: 1, photo: null }).length, 2);
  assert.equal(unsent(best, sent, { name: 'Аня', avatar: 1, photo: 'https://i.scdn.co/image/ab' }).length, 2);
  assert.deepEqual(unsent(null, null, { name: 'Аня', avatar: 1, photo: null }), []);
});

test('рекорды уходят только после предупреждения, убравший себя не участвует', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    calls.push([url.split('/').at(-1), JSON.parse(body)]);
    return { ok: true, json: async () => ({ ok: true }) };
  });
  const data = { records2: { 'liked-hard:10:20': 500, 'liked-hard:endless:20': 900 }, recordRounds: { 'liked-hard:endless:20': 12 } };
  const online = createRecords({ get: (k) => data[k] ?? null, set: (k, v) => (data[k] = v) });
  await online.sync({ name: 'Аня', avatar: 1, photo: null });
  assert.equal(calls.length, 0);
  assert.equal(online.joined(), true);
  online.seen();
  await online.sync({ name: 'Аня', avatar: 1, photo: null });
  await online.sync({ name: 'Аня', avatar: 1, photo: null });
  assert.equal(calls.length, 1);
  const [, body] = calls[0];
  assert.match(body.key, /^[0-9a-f]{32}$/);
  assert.deepEqual(body.records, [{ board: 'liked-hard:10:20', score: 500 }, { board: 'liked-hard:endless:20', score: 900, rounds: 12 }]);
  await online.forget();
  assert.equal(online.joined(), false);
  await online.sync({ name: 'Аня', avatar: 1, photo: null });
  assert.equal(calls.length, 2);
  await online.join({ name: 'Аня', avatar: 1, photo: null });
  assert.equal(calls.length, 3);
  assert.notEqual(calls[2][1].key, body.key);
});

test('режим «Артисты» играет только треки выбранных', async (t) => {
  const music = { ...fakeMusic, artistTracks: async ({ name }) => Array.from({ length: 20 }, (_, i) => ({ title: `${name} song ${i}`, artist: name, artists: name, deezer: i + 1 })) };
  const { client } = await setup(t, music);
  const a = await client('anna');
  const b = await client('boris');
  a.send({ type: 'likes', tracks: tracks('A', 40) });
  b.send({ type: 'settings', artists: [{ id: 9, name: 'Чужой' }] }); // выбирает только ведущий
  a.send({ type: 'settings', mode: 'artists' });
  a.send({ type: 'start' });
  assert.equal((await a.until((m) => m.notice)).notice.key, 'needArtists');
  a.send({ type: 'settings', artists: [{ id: 1, name: 'Кино' }, { id: 2, name: 'ABBA' }] });
  a.send({ type: 'start' });
  const names = [];
  for (let n = 1; n <= 4; n++) {
    await b.until((x) => x.phase === 'play' && x.n === n);
    for (const p of [a, b]) p.send({ type: 'answer', n, choice: 0 });
    const m = await a.until((x) => x.phase === 'reveal' && x.n === n);
    assert.equal(m.round.options.length, 4);
    names.push(m.round.answer.artist);
  }
  assert.ok(names.every((name) => ['ABBA', 'Кино'].includes(name)));
});

test('треки артистов не нашлись: возврат в комнату, а отмена загрузки ничего не ломает', async (t) => {
  let fail = true;
  const music = { ...fakeMusic, artistTracks: async () => { if (fail) throw new Error('нет сети'); await new Promise((r) => setTimeout(r, 30)); return tracks('X', 9); } };
  const { client } = await setup(t, music);
  const a = await client('anna');
  a.send({ type: 'settings', mode: 'artists', artists: [{ id: 1, name: 'X' }] });
  a.send({ type: 'start' });
  assert.equal((await a.until((m) => m.notice)).notice.key, 'noClips');
  fail = false;
  a.send({ type: 'start' });
  a.send({ type: 'lobby' });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(a.last.phase, 'lobby');
});

test('список артистов ограничен пятью, чужие адреса картинок не проходят', () => {
  const raw = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, name: ` a${i} `, picture: i ? 'https://evil.example/x.png' : 'https://cdn-images.dzcdn.net/images/a.jpg' }));
  const list = sanitizeArtists([...raw, null, { id: 'x', name: 'b' }]);
  assert.equal(list.length, 5);
  assert.deepEqual(list[0], { id: 1, name: 'a0', picture: 'https://cdn-images.dzcdn.net/images/a.jpg' });
  assert.equal(list[1].picture, null);
});

/** Игра одному до ответа на раунд n. */
async function untilReveal(p, n) {
  await p.until((m) => m.phase === 'play' && m.n === n);
  const { round } = p.last;
  p.send({ type: 'answer', n, choice: 0 });
  return [round, (await p.until((m) => m.phase === 'reveal' && m.n === n)).round];
}

test('«Обложка»: все варианты от разных артистов, картинка есть с начала раунда', async (t) => {
  const music = { ...fakeMusic, preview: async (x) => ({ audio: `https://x/${x.title}.mp3`, cover: `https://x/${x.title}.jpg` }) };
  const { client } = await setup(t, music);
  const a = await client('anna');
  // Из шести треков только два артиста, остальных двоих нужно взять из похожих.
  a.send({ type: 'likes', tracks: [...tracks('A', 1), ...Array.from({ length: 5 }, (_, i) => ({ title: `B ${i}`, artist: 'B' }))] });
  a.send({ type: 'settings', mode: 'cover' });
  a.send({ type: 'start' });
  const [play, open] = await untilReveal(a, 1);
  assert.equal(play.picture, `https://x/${open.answer.title}.jpg`);
  assert.equal(new Set(play.options.map((o) => o.artist)).size, 4);
});

test('«Что популярнее»: верный вариант самый популярный из 2, 3 или 4, числа видны только после ответа', async (t) => {
  // Последние два трека почти одинаково популярны, вместе лидерами они быть не могут.
  const rank = (x) => 100_000 * Math.min(6.9, Number(x.title.at(-1)));
  const music = { ...fakeMusic, popularity: async (x) => ({ audio: `https://x/${x.title}.mp3`, cover: null, rank: rank(x) }) };
  for (const among of [2, 3, 4]) {
    const { client } = await setup(t, music);
    const a = await client('anna');
    a.send({ type: 'likes', tracks: tracks('A', 8) });
    a.send({ type: 'settings', mode: 'popular', among });
    a.send({ type: 'start' });
    const [play, open] = await untilReveal(a, 1);
    assert.equal(play.options.length, among);
    assert.ok(play.options.every((o) => !('rank' in o)));
    assert.deepEqual(play.clips, play.options.map((o) => `https://x/${o.title}.mp3`));
    assert.equal(play.audio, play.clips[0]);
    const ranks = open.options.map((o) => o.rank).sort((x, y) => y - x);
    assert.equal(open.options[open.correct[0]].rank, ranks[0]);
    assert.ok(ranks[0] - ranks[1] >= 60_000);
  }
});

const manyFans = { ...fakeMusic, fans: async (x) => ({ artist: x.artist, fans: 1000 * 2 ** Number(x.artist.slice(1)), picture: null }), similar: async () => [] };
const manyArtists = Array.from({ length: 12 }, (_, i) => ({ title: `Song ${i}`, artist: `A${i}` }));

test('«Выше или ниже» одному: новый артист становится прошлым, ошибка заканчивает серию', async (t) => {
  const { client } = await setup(t, manyFans, { solo: true });
  const a = await client('anna');
  a.send({ type: 'likes', tracks: manyArtists });
  a.send({ type: 'settings', mode: 'popular', higher: true });
  a.send({ type: 'start' });
  let before = null;
  for (let n = 1; n <= 4; n++) {
    const { round, players } = await a.until((m) => m.phase === 'play' && m.n === n);
    assert.equal(round.kind, 'higher');
    assert.equal(players[0].hearts, 1);
    assert.equal(round.versus.next.fans, null); // ответ заранее не приходит
    if (before) assert.deepEqual(round.versus.prev, before);
    const up = 2 ** Number(round.versus.next.artist.slice(1)) * 1000 > round.versus.prev.fans;
    const right = up ? 0 : 1;
    a.send({ type: 'answer', n, choice: n < 4 ? right : 1 - right });
    const open = (await a.until((m) => m.phase === 'reveal' && m.n === n)).round;
    assert.deepEqual(open.correct, [right]);
    before = open.versus.next;
    a.send({ type: 'next', n });
  }
  const end = await a.until((m) => m.phase === 'final');
  assert.equal(end.players[0].stats.right, 3);
});

test('«Выше или ниже» в комнате: раунды по настройке, ошибка игру не заканчивает', async (t) => {
  const { client } = await setup(t, manyFans);
  const a = await client('anna');
  a.send({ type: 'likes', tracks: manyArtists });
  a.send({ type: 'settings', mode: 'popular', higher: true });
  a.send({ type: 'start' });
  const [, open] = await untilReveal(a, 1);
  assert.equal(open.options.length, 2);
  const next = await a.until((m) => m.phase === 'play' && m.n === 2);
  assert.equal(next.duel, false);
});

test('«Задом наперёд» берёт отрывок, который можно развернуть', async (t) => {
  const { client } = await setup(t, { ...fakeMusic, reversible: async () => ({ audio: 'https://x/open.mp3', cover: null }) });
  const a = await client('anna');
  a.send({ type: 'likes', tracks: tracks('A', 8) });
  a.send({ type: 'settings', mode: 'backwards' });
  a.send({ type: 'start' });
  const [play] = await untilReveal(a, 1);
  assert.equal(play.audio, 'https://x/open.mp3');
  a.send({ type: 'lobby' });
  a.send({ type: 'settings', twist: 'slow' });
  a.send({ type: 'start' });
  const [slow] = await untilReveal(a, 1);
  assert.notEqual(slow.audio, 'https://x/open.mp3'); // ускоренному и замедленному подходит любой
});

test('звук разворачивается и записывается в WAV', () => {
  const mono = backwards([Float32Array.of(0, 0.5, 1), Float32Array.of(0, 0.5, 0)]);
  assert.deepEqual([...mono], [0.5, 0.5, 0]);
  const wav = new DataView(toWav(mono, 8000));
  assert.equal(wav.byteLength, 50);
  assert.equal(wav.getUint32(24, true), 8000);
  assert.deepEqual([wav.getInt16(44, true), wav.getInt16(48, true)], [16383, 0]);
});

test('«Захват»: партия целиком, за ход звучит по треку каждого', async (t) => {
  const { client } = await setup(t, fakeMusic, { fieldTimes: { intro: 20, aim: 60, turn: 20, away: 5, pause: 2, fight: 5, eachFight: 0, gains: 5, cut: 5 } });
  const act = (choice) => (m, c) => {
    if (m.phase === 'play' && m.round.mine === null) c.send({ type: 'answer', n: m.n, choice });
    if (['aim', 'share'].includes(m.phase) && m.field.picking.length && !m.field.raids.some((r) => r.by === m.me)) c.send({ type: 'tap', key: m.field.picking[0] });
  };
  const a = await client('anna', '', act(0));
  const b = await client('boris', a.last.code, act(1));
  const c = await client('clara', a.last.code, act(2));
  a.send({ type: 'likes', tracks: tracks('A', 200) });
  b.send({ type: 'likes', tracks: tracks('B', 40) });
  c.send({ type: 'likes', tracks: tracks('C', 40) });
  a.send({ type: 'settings', mode: 'conquest' });
  await a.until((m) => m.settings.mode === 'conquest' && m.settings.seconds === 10 && m.players.every((p) => p.likes));
  a.send({ type: 'start' });
  const end = await a.until((m) => m.phase === 'final');

  const heard = [...new Map(a.all.filter((m) => m.phase === 'reveal').map((m) => [m.n, m])).values()];
  const reveals = heard.filter((m) => !m.field.extra);
  assert.equal(reveals.length % 3, 0);
  for (const m of a.all.filter((x) => x.phase === 'play' && x.field.extra)) {
    const tied = m.field.duels.filter((f) => f.won === null);
    assert.ok(tied.length, 'дополнительный трек звучит, только пока есть ничья');
    for (const f of tied) assert.equal(f.score[0], f.score[1]);
    for (const p of m.players.filter((x) => x.answered)) assert.ok(tied.some((f) => [f.by, f.owner].includes(p.id)));
  }
  assert.ok(heard.length > reveals.length);
  for (const m of a.all.filter((x) => x.phase === 'fight')) for (const f of m.field.fights) assert.equal(f.won, f.score[0] > f.score[1]);
  for (let i = 0; i < reveals.length; i += 3) {
    assert.deepEqual(reveals.slice(i, i + 3).map((m) => m.round.origin.names[0]).sort(), ['anna', 'boris', 'clara']);
  }
  // Раздел: по одной клетке по кругу, без клеток пропускают.
  const shares = a.all.filter((m) => m.phase === 'share' && m.field.share.claimed.length);
  const turns = [...new Map(shares.map((m) => [`${m.field.turn.n}:${m.field.share.claimed.length}`, m.field])).values()];
  for (const n of [1, 2]) {
    const list = turns.filter((f) => f.turn.n === n);
    const took = list.map((f) => f.cells.find((c) => c.key === f.share.claimed.at(-1)).owner);
    const left = Object.fromEntries(list[0].share.queue.map((q) => [q.id, q.all]));
    const wanted = [];
    while (Object.values(left).some(Boolean)) for (const { id } of list[0].share.queue) if (left[id]) wanted.push(id) && left[id]--;
    assert.deepEqual(took, wanted);
  }
  assert.ok(end.field.cells.every((cell) => cell.owner));
  assert.deepEqual(end.players.map((p) => p.place).sort(), [1, 2, 3]);
  assert.ok(a.all.some((m) => m.phase === 'fight' && m.field.fights.length));
  assert.ok(end.players.some((p) => p.score > 0));
  a.send({ type: 'lobby' });
  assert.equal((await a.until((m) => m.phase === 'lobby')).field, null);
  a.send({ type: 'settings', mode: 'liked' });
  await a.until((m) => m.settings.seconds === 20);
});

test('«Захват» продолжается после перезагрузки ведущего', async (t) => {
  const snaps = {};
  let pool;
  const save = (part, value) => {
    if (part === 'pool') pool = structuredClone(value);
    else snaps[value.phase] = structuredClone(value);
  };
  const times = { intro: 20, aim: 60, turn: 20, away: 5, pause: 2, fight: 5, eachFight: 0, gains: 5, cut: 5 };
  const { client } = await setup(t, fakeMusic, { save, fieldTimes: times });
  const a = await client('anna', '', answerWith(0));
  const b = await client('boris', '', answerWith(1));
  a.send({ type: 'likes', tracks: tracks('A', 40) });
  b.send({ type: 'likes', tracks: tracks('B', 40) });
  a.send({ type: 'settings', mode: 'conquest' });
  a.send({ type: 'start' });
  await a.until((m) => m.phase === 'final');
  for (const phase of ['share', 'reveal', 'aim', 'fight']) {
    const room = new Room('TESTS', fakeMusic, { loadMs: 30, revealMs: 10, backMs: 20, graceMs: 0, fieldTimes: times });
    t.after(() => room.close());
    let host;
    const done = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${phase}: ${host.phase} ${host.n}`)), 3500);
      room.restore(snaps[phase], pool, { id: 'anna', name: 'anna', send: (m) => {
        host = m;
        if (m.phase === 'play' && m.round.mine === null) setImmediate(() => room.handle('anna', { type: 'answer', n: m.n, choice: 0 }));
        if (m.phase === 'final') {
          clearTimeout(timer);
          resolve(m);
        }
      } });
    });
    assert.deepEqual(host.field.cells.length, 13);
    const end = await done;
    assert.ok(end.field.cells.every((c) => c.owner));
  }
});

test('«Захват» командами: раздача поровну, смена команды, общее место', async (t) => {
  const { client } = await setup(t, fakeMusic, { fieldTimes: { intro: 20, aim: 60, turn: 20, away: 5, pause: 2, fight: 5, eachFight: 0, gains: 5, cut: 5 } });
  const all = [await client('anna', '', answerWith(0))];
  for (const [i, name] of ['boris', 'clara', 'denis'].entries()) all.push(await client(name, all[0].last.code, answerWith(i)));
  const [a, b] = all;
  all.forEach((c, i) => c.send({ type: 'likes', tracks: tracks('ABCD'[i], 40) }));
  a.send({ type: 'settings', mode: 'conquest', teams: 2 });
  const lobby = await a.until((m) => m.settings.teams === 2 && m.players.every((p) => p.likes));
  assert.deepEqual(lobby.players.map((p) => p.team), [0, 1, 0, 1]);
  assert.deepEqual(lobby.players.map((p) => p.color), [0, 1, 0, 1]);

  b.send({ type: 'team', id: a.last.me }); // чужую команду меняет только ведущий
  b.send({ type: 'team', id: b.last.me });
  assert.deepEqual((await a.until((m) => m.players[1].team === 0)).players.map((p) => p.team), [0, 0, 0, 1]);
  a.send({ type: 'start' });
  await a.until((m) => m.notice?.key === 'unevenTeams');
  a.send({ type: 'team', id: a.last.players[2].id });
  await a.until((m) => m.players[2].team === 1 && !m.notice);
  a.send({ type: 'start' });
  const end = await a.until((m) => m.phase === 'final');
  const [p1, p2, p3, p4] = end.players;
  assert.deepEqual([p1.place, p3.place].sort(), [1, 3]);
  assert.ok(p1.place === p2.place && p3.place === p4.place && p1.score === p2.score);
  a.send({ type: 'lobby' });
  await a.until((m) => m.phase === 'lobby');
  a.send({ type: 'settings', teams: 3 });
  a.send({ type: 'start' });
  assert.equal((await a.until((m) => m.notice)).notice.n, 5);
});

test('список песен текстом: разные виды строк', async () => {
  const first = (text) => parseSongs(text).map((pairs) => pairs[0]);
  assert.deepEqual(first('1. Radiohead - Airbag\n2. Кино — Группа крови 4:45\n\n3) Jay-Z – 99 Problems\n4. Би-2- Варвара\n1. Radiohead - Airbag'),
    [['Radiohead', 'Airbag'], ['Кино', 'Группа крови'], ['Jay-Z', '99 Problems'], ['Би-2', 'Варвара']]);
  assert.deepEqual(first('01 Сплин - Выхода нет\n02 50 Cent - In Da Club\n03 Земфира - Искала'), [['Сплин', 'Выхода нет'], ['50 Cent', 'In Da Club'], ['Земфира', 'Искала']]);
  assert.deepEqual(first('50 Cent - In Da Club\nКино - Кукушка'), [['50 Cent', 'In Da Club'], ['Кино', 'Кукушка']]);
  assert.deepEqual(first('\uFEFF"Track URI","Track Name","Artist Name(s)"\r\n"x","Hello, Goodbye","The Beatles"\r\n"y","Say ""Hi""","B"'), [['The Beatles', 'Hello, Goodbye'], ['B', 'Say "Hi"']]);
  assert.deepEqual(first('Название;Исполнитель\nКукушка;Кино'), [['Кино', 'Кукушка']]);
  assert.deepEqual(first('Yellow\t4:26\tColdplay\tParachutes\nNumb\t3:07\tLinkin Park\tMeteora'), [['Yellow', 'Coldplay'], ['Numb', 'Linkin Park']]);
  assert.deepEqual(first('Yellow\nColdplay\n4:26\nNumb\nLinkin Park\n3:07'), [['Yellow', 'Coldplay'], ['Numb', 'Linkin Park']]);
  assert.deepEqual(first('Yellow\nColdplay\nNumb\nLinkin Park'), [['Yellow', 'Coldplay'], ['Numb', 'Linkin Park']]);
  assert.ok(parseSongs('Песня - Remastered 2011 - Queen')[0].some(([x, y]) => x === 'Песня - Remastered 2011' && y === 'Queen'));
  assert.deepEqual([parseSongs(''), parseSongs('привет'), parseSongs(null)], [[], [], []]);
  assert.equal(readText(new Uint8Array([0xff, 0xfe, 0x1a, 0x04]).buffer).replace('\uFEFF', ''), 'К');
  assert.equal(readText(new Uint8Array([0xca, 0xe8, 0xed, 0xee]).buffer), 'Кино');
});

test('проверка списка: пропускает ненайденное, повторяет после сбоя, можно продолжить', async () => {
  const list = { total: 3, wait: parseSongs('A - B\nC - D\nE - F'), songs: [] };
  let calls = 0;
  const find = async ([[artist, title]]) => {
    if (++calls === 2) throw new Error('Quota limit exceeded');
    return artist === 'C' ? null : { title, artist };
  };
  await checkSongs(list, { find, changed() {}, gap: () => 0, retry: 1 }).done;
  assert.deepEqual([list.wait.length, list.songs.map((s) => s.artist).sort(), calls], [0, ['A', 'E'], 4]);
});

test('играть можно всем списком сразу, как только понятно, кто в нём первый', () => {
  const wait = parseSongs('Кукушка - Кино\nExpectations - Olivia Rodrigo, Chappell Roan');
  assert.deepEqual(playable({ wait, songs: [], votes: [1, 1] }), []);
  assert.deepEqual(playable({ wait, songs: [{ title: 'x', artist: 'y' }], votes: [0, 5] }), [
    { title: 'Кукушка', artist: 'Кино', artists: 'Кино' }, { title: 'Expectations', artist: 'Olivia Rodrigo', artists: 'Olivia Rodrigo, Chappell Roan' }, { title: 'x', artist: 'y' }]);
});

test('песни из списка гостя считаются его лайками, а треки любимых артистов нет', async (t) => {
  const { client } = await setup(t);
  const a = await client('anna', '', answerWith(0));
  const b = await client('boris', '', answerWith(0));
  const g = await client('gleb', '', answerWith(0));
  a.send({ type: 'likes', tracks: tracks('anna', 1) });
  b.send({ type: 'likes', tracks: tracks('boris', 1) });
  g.send({ type: 'likes', guest: true, artists: ['queen'], tracks: [{ title: 'Hit', artist: 'Queen', fan: true }, { title: 'Own', artist: 'Muse' }, { title: 'Both', artist: 'Queen', fan: true }, { title: 'Both', artist: 'Queen' }] });
  a.send({ type: 'settings', mode: 'whose', rounds: 5 });
  a.send({ type: 'start' });
  const end = await a.until((m) => m.phase === 'final');
  const gleb = end.players.find((p) => p.name === 'gleb');
  assert.deepEqual([gleb.likes, gleb.fan], [3, 1]);
  const origin = (title) => a.all.find((m) => m.phase === 'reveal' && m.round.answer.title === title).round.origin;
  assert.deepEqual([origin('Hit').fans, origin('Own').names, origin('Both').names], [['gleb'], ['gleb'], ['gleb']]);
});

test('профиль гостя: код и содержимое туда и обратно', () => {
  const code = newCode();
  assert.equal(readCode(` ${showCode(code).toLowerCase()} `), code);
  assert.deepEqual(['', 'ABC', 'ABCDEFGHI0', null].map(readCode), [null, null, null, null]);
  const track = { title: 'Кукушка', artist: 'Кино', artists: 'Кино', deezer: 5 };
  const visitor = { artists: [{ id: 1, name: 'Muse', picture: 'https://cdn-images.dzcdn.net/a.jpg' }], tracks: [{ title: 'Uprising', artist: 'Muse', artists: 'Muse, X' }], list: { total: 3, wait: parseSongs('A - B'), songs: [track], votes: [4, 0] } };
  assert.deepEqual(open(JSON.parse(JSON.stringify(pack({ name: 'Я', cat: 2, visitor })))), { name: 'Я', cat: 2, visitor });
  for (const bad of [null, {}, [], { artists: 5, songs: { found: [[1, 2], 'x', null], wait: [[['a']], 7] } }]) assert.equal(open(bad), null);
  assert.equal(open({ artists: [{ id: 1, name: 'a', picture: 'https://evil.com/dzcdn.net/' }] }).visitor.artists[0].picture, null);
});

test('чей трек следующий, не угадать, но за партию всем достаётся примерно поровну', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const sequences = new Set();
  let repeats = 0;
  let newcomers = 0;
  const games = 400;
  for (let g = 0; g < games; g++) {
    const room = new Room('TESTS', fakeMusic);
    room.settings.mode = 'whose';
    room.contenders = ids;
    room.pool = new Map(ids.flatMap((id, i) => tracks(id, i === 0 ? 1000 : 20).map((x) => [`${id}${x.title}`, { ...x, key: `${id}${x.title}`, owners: [id] }])));
    const order = Array.from({ length: 20 }, () => room.draw().owner);
    for (const id of ids) assert.ok(order.filter((x) => x === id).length >= 2);
    const shares = ids.map((id) => order.filter((x) => x === id).length);
    assert.ok(Math.max(...shares) - Math.min(...shares) <= 7);
    sequences.add(order.slice(0, 8).join(''));
    repeats += order.filter((x, i) => i && x === order[i - 1]).length;
    newcomers += new Set(order.slice(0, 3)).size === 3 && !order.slice(0, 3).includes(order[3]); // по кругу было бы всегда
  }
  assert.ok(sequences.size > games * 0.8);
  assert.ok(repeats > games * 1.5);
  assert.ok(newcomers < games * 0.4);
});

test('после конца треков очередь пустая, а игрок без треков не мешает', () => {
  const room = new Room('TESTS', fakeMusic);
  room.contenders = ['a', 'b'];
  room.pool = new Map([...tracks('a', 3), ...tracks('b', 1)].map((x) => [x.title, { ...x, key: x.title, owners: [x.title[0]] }]));
  assert.equal(new Set(Array.from({ length: 4 }, () => room.draw().track.key)).size, 4);
  assert.equal(room.draw(), null);
});

/** Комната без игроков: каждому раунду достаётся свой набор вариантов. */
function bare(mode, likes, music, settings = {}) {
  const room = new Room('TESTS', music);
  Object.assign(room.settings, { mode, ...settings });
  room.contenders = Object.keys(likes);
  room.names = new Map(room.contenders.map((id) => [id, id]));
  room.pool = new Map(Object.entries(likes).flatMap(([id, list]) => list.map((x) => [trackKey(x), { ...x, key: trackKey(x), owners: [id], savers: new Set(), fans: new Set() }])));
  return room;
}
const songsOf = (artist, n, from = 0) => Array.from({ length: n }, (_, i) => ({ title: `hit${String.fromCharCode(97 + ((i + from) % 26), 97 + Math.floor((i + from) / 26))}`, artist, artists: artist }));

test('лайкнутую песню нельзя узнать по тому, что остальных в лайках нет', async () => {
  const room = bare('liked', { a: songsOf('Q', 8, 20) }, { ...fakeMusic, sameArtist: async () => songsOf('Q', 50) });
  for (let i = 0; i < 4; i++) {
    const { options } = await room.prepare();
    assert.ok(options.every((o) => room.pool.has(trackKey(o))));
  }
});

test('в «Похожих» неверные варианты такие же известные, как верный, и не из лайков', async () => {
  const music = { ...fakeMusic, similar: async () => songsOf('Z', 8).map((x, i) => ({ ...x, id: i + 1 })), sameArtist: async () => songsOf('Z', 50) };
  const top = new Set(songsOf('Z', 8).map((x) => x.title));
  for (let i = 0; i < 20; i++) {
    const { options } = await bare('similar', { a: songsOf('Q', 8) }, music).prepare();
    assert.ok(options.every((o) => top.has(o.title)));
  }
});

test('в «Обложке» короткий список игрока ответа не выдаёт', async () => {
  const music = { ...fakeMusic, preview: async () => ({ audio: 'x', cover: 'c' }) };
  let small = 0;
  let all = 0;
  for (let i = 0; i < 200; i++) {
    const { options } = await bare('cover', { a: tracks('A', 300), b: tracks('B', 20) }, music).prepare();
    small += options.filter((o) => o.title.startsWith('B')).length;
    all += options.length;
  }
  assert.ok(Math.abs(small / all - 0.5) < 0.1);
});

test('в «Чей голос» знакомых артистов хотя бы трое, и двойников среди них нет', async () => {
  const music = { ...fakeMusic,
    voice: async (track) => ({ media: { audio: 'x', cover: null }, singer: { title: track.artist, photo: 'me' }, rivals: ['r1', 'r2', 'r3'].map((title) => ({ title, photo: title })), fits: (name) => name !== 'A artist 1' }),
    singer: async (track) => ({ title: track.artist, photo: 'p' }) };
  for (let i = 0; i < 30; i++) {
    const { options, answer } = await bare('voice', { a: tracks('A', 12) }, music).prepare();
    const known = options.filter((o) => o.title.startsWith('A artist'));
    assert.equal(known.length, 3);
    assert.equal(new Set(options.map((o) => o.title)).size, 4);
    if (answer.artist !== 'A artist 1') assert.ok(!known.some((o) => o.title === 'A artist 1'));
  }
});

test('«Выше или ниже»: ответ не чередуется сам собой, а когда треки кончились, последний сразу не повторяется', async () => {
  let turns = 0;
  let all = 0;
  for (let g = 0; g < 300; g++) {
    const fans = new Map();
    const music = { ...fakeMusic, similar: async () => tracks(`n${Math.random()}`, 8).map((x, i) => ({ ...x, id: i + 1 })), fans: async (x) => ({ artist: x.artist, fans: fans.get(x.artist) ?? fans.set(x.artist, Math.exp(7 + Math.random() * 9)).get(x.artist), picture: null }) };
    const room = bare('popular', { a: tracks('A', 40) }, music, { higher: true });
    let last = null;
    for (let i = 0; i < 8; i++) {
      const { correct: [now] } = await room.prepare();
      if (last !== null) turns += now !== last;
      if (last !== null) all++;
      last = now;
    }
  }
  assert.ok(turns / all < 0.635, String(turns / all)); // у случайных артистов было бы 0,67
  const room = bare('voice', { a: tracks('A', 6) }, { ...fakeMusic, voice: async (x) => ({ media: { audio: 'x' }, singer: { title: x.artist }, rivals: ['r1', 'r2', 'r3'].map((title) => ({ title })), fits: () => true }), singer: async () => null });
  const heard = [];
  for (let i = 0; i < 30; i++) heard.push((await room.prepare()).answer.key);
  assert.ok(heard.every((key, i) => !heard.slice(Math.max(0, i - 3), i).includes(key)));
});

test('таблица: одно фото Spotify это один человек, одинаковые ники остаются разными', () => {
  const row = (place, name, photo, score, me = false) => ({ place, name, photo, score, me });
  const merged = onePerPerson({ total: 60, me: { place: 3, score: 451, photo: 'a' }, rows: [row(1, 'jez', 'a', 523), row(2, 'jez', null, 500), row(3, 'jez', 'a', 451, true), row(4, 'jez', null, 90)] });
  assert.deepEqual(merged.rows, [row(1, 'jez', 'a', 523, true), row(2, 'jez', null, 500), row(3, 'jez', null, 90)]);
  assert.equal(merged.me.score, 523);
  assert.equal(merged.total, 59);
  assert.equal(onePerPerson({ total: 60, me: { place: 55, photo: null }, rows: [row(1, 'jez', 'a', 9), row(2, 'jez', 'a', 8)] }).me.place, 54);
});

test('рекорд из комнаты: «На вылет» до третьей ошибки, без сердечек вся партия, у каждого свой', async (t) => {
  const { client } = await setup(t);
  const plans = { anna: '+-+--++++-', boris: '++++++++++' };
  const seat = {};
  for (const [name, plan] of Object.entries(plans)) seat[name] = await client(name, '', (m, c) => {
    if (m.phase !== 'play' || m.round.mine !== null) return;
    const right = m.round.options.findIndex((o) => decodeURIComponent(m.round.audio).includes(`${o.title}.mp3`));
    c.send({ type: 'answer', n: m.n, choice: plan[m.n - 1] === '-' ? (right + 1) % 4 : right });
  });
  const { anna, boris } = seat;
  const scoreOf = (m) => m.players.find((p) => p.id === m.me).score;
  anna.send({ type: 'likes', tracks: tracks('A', 60) });
  anna.send({ type: 'settings', duel: true, hearts: 5 });
  anna.send({ type: 'start' });
  const end = await anna.until((m) => m.phase === 'final' || m.n >= 9);
  const third = anna.all.find((m) => m.phase === 'reveal' && m.n === 5);
  assert.deepEqual(end.record, { score: scoreOf(third), rounds: 5 });
  assert.ok(scoreOf(end) > end.record.score);
  assert.equal(boris.last.record.score, scoreOf(boris.last));
  anna.send({ type: 'lobby' });
  await anna.until((m) => m.phase === 'lobby');
  anna.send({ type: 'settings', duel: false, rounds: 5 });
  anna.send({ type: 'start' });
  const whole = await anna.until((m) => m.phase === 'final');
  assert.deepEqual(whole.record, { score: scoreOf(whole), rounds: 5 });
});
