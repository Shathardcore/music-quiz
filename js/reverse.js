// Отрывок задом наперёд: скачиваем, разворачиваем и отдаём плееру как обычный файл WAV.

const RATE = 44_100;

/** Звук одной дорожкой в формате WAV, 16 бит. */
export function toWav(samples, rate = RATE) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const word = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  word(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // без сжатия
  view.setUint16(22, 1, true); // одна дорожка
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return view.buffer;
}

/** Дорожки складываются в одну и идут с конца. */
export function backwards(channels) {
  const { length } = channels[0];
  const out = new Float32Array(length);
  for (const channel of channels) for (let i = 0; i < length; i++) out[length - 1 - i] += channel[i] / channels.length;
  return out;
}

/** Адрес развёрнутого отрывка. Когда он больше не нужен, его освобождает URL.revokeObjectURL. */
export async function reverseClip(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`отрывок: ${res.status}`);
  // OfflineAudioContext не играет сам, поэтому ему не нужно нажатие игрока.
  const clip = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await res.arrayBuffer());
  const channels = Array.from({ length: clip.numberOfChannels }, (_, i) => clip.getChannelData(i));
  return URL.createObjectURL(new Blob([toWav(backwards(channels), clip.sampleRate)], { type: 'audio/wav' }));
}
