// Тактильность: тихие щелчки кнопок, отдача на телефоне и ручка громкости.

let context = null;
let loudness = () => 0;

/** Щелчок собирается из короткого шума и глухого удара, поэтому звуковые файлы не нужны. */
export function tick({ pitch = 1900, body = 150, level = 1 } = {}) {
  const volume = loudness() * 0.22 * level;
  if (!volume) return;
  context ??= new AudioContext();
  if (context.state === 'suspended') context.resume();
  const now = context.currentTime;
  const out = context.createGain();
  out.gain.value = volume;
  out.connect(context.destination);

  const noise = context.createBufferSource();
  const buffer = context.createBuffer(1, context.sampleRate * 0.02, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 6;
  noise.buffer = buffer;
  const filter = context.createBiquadFilter();
  Object.assign(filter, { type: 'bandpass' });
  filter.frequency.value = pitch;
  noise.connect(filter).connect(out);
  noise.start(now);

  const thump = context.createOscillator();
  const envelope = context.createGain();
  thump.frequency.value = body;
  envelope.gain.setValueAtTime(0.5, now);
  envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
  thump.connect(envelope).connect(out);
  thump.start(now);
  thump.stop(now + 0.06);
}

export const buzz = (pattern) => navigator.vibrate?.(pattern);

/** Клавиша щёлкает дважды: глухо при нажатии и звонче при отпускании. */
export function initFeel(getVolume) {
  loudness = getVolume;
  let held = false;
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest?.('button:not(:disabled)')) return;
    held = true;
    tick();
    buzz(8);
  });
  const release = () => {
    if (held) tick({ pitch: 2900, body: 260, level: 0.45 });
    held = false;
  };
  document.addEventListener('pointerup', release);
  document.addEventListener('pointercancel', () => (held = false));
}

const SWEEP = 270; // от -135° до 135°
const STEP = 0.05;

/** Ручка громкости: крутить мышью или пальцем, колесом, стрелками. */
export function volumeKnob(value, label, onChange) {
  const knob = document.createElement('div');
  knob.className = 'knob';
  for (const [k, v] of Object.entries({ role: 'slider', tabindex: 0, 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100 })) knob.setAttribute(k, v);
  const marks = Array.from({ length: 11 }, (_, i) => {
    const mark = document.createElement('i');
    mark.style.setProperty('--at', `${-135 + i * 27}deg`);
    return mark;
  });
  const dial = document.createElement('span');
  dial.className = 'dial';
  knob.append(...marks, dial);

  let exact = value;
  const set = (next, quiet = false) => {
    exact = Math.min(1, Math.max(0, next));
    const stepped = Math.round(exact / STEP) * STEP;
    if (!quiet && Math.abs(stepped - value) < STEP / 2) return;
    value = stepped;
    dial.style.transform = `rotate(${-135 + value * SWEEP}deg)`;
    marks.forEach((m, i) => m.classList.toggle('lit', value > 0 && i / 10 <= value + 0.001));
    knob.setAttribute('aria-valuenow', Math.round(value * 100));
    knob.setAttribute('aria-valuetext', `${Math.round(value * 100)}%`);
    if (quiet) return;
    onChange(value);
    tick({ pitch: 3200, body: 320, level: 0.35 });
    buzz(4);
  };
  set(value, true);

  const angle = (e) => {
    const box = knob.getBoundingClientRect();
    return (Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2) * 180) / Math.PI;
  };
  let last = null;
  knob.addEventListener('pointerdown', (e) => {
    knob.setPointerCapture(e.pointerId);
    last = { angle: angle(e), x: e.clientX, y: e.clientY };
  });
  knob.addEventListener('pointermove', (e) => {
    if (!last) return;
    // Работают оба привычных жеста: вращение по кругу и движение вверх-вниз.
    const box = knob.getBoundingClientRect();
    const far = Math.hypot(e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2) > box.width * 0.75;
    const turned = ((angle(e) - last.angle + 540) % 360) - 180;
    set(exact + (far ? (last.y - e.clientY + e.clientX - last.x) / 160 : turned / SWEEP));
    last = { angle: angle(e), x: e.clientX, y: e.clientY };
  });
  for (const type of ['pointerup', 'pointercancel']) knob.addEventListener(type, () => (last = null));
  knob.addEventListener('wheel', (e) => {
    e.preventDefault();
    set(value - Math.sign(e.deltaY) * STEP);
  }, { passive: false });
  knob.addEventListener('keydown', (e) => {
    const next = { ArrowUp: value + STEP, ArrowRight: value + STEP, ArrowDown: value - STEP, ArrowLeft: value - STEP, Home: 0, End: 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    set(next);
  });
  return knob;
}
