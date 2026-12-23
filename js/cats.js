// Котята для гостей. Рисуются из общих деталей, поэтому картинки качать не нужно.

const INK = '#2a2119';

const EYES = {
  round: (c) => `<g fill="${c}"><circle cx="23.500" cy="36" r="5"/><circle cx="40.500" cy="36" r="5"/></g><g fill="${INK}"><ellipse cx="23.700" cy="36" rx="2.700" ry="3.900"/><ellipse cx="40.300" cy="36" rx="2.700" ry="3.900"/></g><g fill="#fff"><circle cx="25" cy="34.200" r="1.400"/><circle cx="41.600" cy="34.200" r="1.400"/></g>`,
  happy: () => `<g fill="none" stroke="${INK}" stroke-width="2.200" stroke-linecap="round"><path d="M19 37.500q4.500-5.500 9 0M36 37.500q4.500-5.500 9 0"/></g>`,
  sleepy: () => `<g fill="none" stroke="${INK}" stroke-width="2.200" stroke-linecap="round"><path d="M19 35.500q4.500 4.500 9 0M36 35.500q4.500 4.500 9 0"/></g>`,
  wink: (c) => `<circle cx="23.500" cy="36" r="5" fill="${c}"/><ellipse cx="23.700" cy="36" rx="2.700" ry="3.900" fill="${INK}"/><circle cx="25" cy="34.200" r="1.400" fill="#fff"/><path d="M36 37.500q4.500-5.500 9 0" fill="none" stroke="${INK}" stroke-width="2.200" stroke-linecap="round"/>`,
};

const COAT = {
  tabby: (c) => `<g fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round"><path d="M32 17v7M25.500 18.500l1 5M38.500 18.500l-1 5M9.500 36l5 1M10 43l5-1M54.500 36l-5 1M54 43l-5-1"/></g>`,
  mask: (c) => `<ellipse cx="32" cy="42" rx="15" ry="13" fill="${c}"/>`,
  blaze: (c) => `<path d="M32 17c2.500 8 3 13 7 18 6 7 3 18-7 18s-13-11-7-18c4-5 4.500-10 7-18z" fill="${c}"/>`,
  patch: (c) => `<path d="M37 16.500c9 1 17 9 17.500 19-6 5-16 5-19.500-1-2.500-6 .5-12 2-18z" fill="${c}"/>`,
  calico: (c) => `<path d="M37 16.500c9 1 17 9 17.500 19-6 5-16 5-19.500-1-2.500-6 .5-12 2-18z" fill="${c}"/><path d="M10 33c2-8 7-14 14-16 3 5 2 12-2 16-3 3-8 3-12 0z" fill="#4a3b30"/>`,
};

const EXTRA = {
  phones: `<path d="M10 34C10 8 54 8 54 34" fill="none" stroke="#22301d" stroke-width="4"/><g fill="#c4472f" stroke="#22301d" stroke-width="1.500"><rect x="5" y="30" width="9" height="15" rx="4.500"/><rect x="50" y="30" width="9" height="15" rx="4.500"/></g>`,
  bow: `<g fill="#b03a4c" stroke="#6d2b38"><path d="M46 17l-10-5v11zM46 17l10-5v11z"/><circle cx="46" cy="17" r="3"/></g>`,
  glasses: `<g fill="#ffffff33" stroke="#22301d" stroke-width="2"><circle cx="23.500" cy="36" r="8"/><circle cx="40.500" cy="36" r="8"/><path d="M31.500 35q.500-1 1 0" fill="none"/></g>`,
  beret: `<path d="M14 21C15 9 45 4 51 17c1 4-6 5-17 5s-18 3-20-1z" fill="#6d2b38"/><path d="M33 9l1-5" stroke="#6d2b38" stroke-width="2.500" stroke-linecap="round"/>`,
  leaf: `<path d="M33 18C31 9 38 4 46 5c0 8-5 13-13 13z" fill="#7aa845"/><path d="M33 18q5-7 9-9" fill="none" stroke="#3c5530" stroke-width="1.300"/>`,
  scarf: `<path d="M14 53q18 11 36 0l2 7q-20 10-40 0z" fill="#c4472f"/><path d="M41 57l8 1 1 9h-8z" fill="#a83822"/>`,
  // костюм собаки: капюшон закрывает кошачьи ушки, сама мордочка видна в вырезе
  dog: `<path fill-rule="evenodd" d="M32 3C51 3 60 17 60 35S50 66 32 66 4 53 4 35 13 3 32 3zM32 23.500c-13 0-20 7.500-20 17S20 57 32 57s20-7 20-16.500-7-17-20-17z" fill="#c98a48"/>
    <path d="M32 23.500c-13 0-20 7.500-20 17S20 57 32 57s20-7 20-16.500-7-17-20-17z" fill="none" stroke="#f3dfba" stroke-width="2.500"/>
    <path d="M17 6C7 7 1 19 2 33c.5 8 8 10 10.500 3C15 28 15 17 21 9c1-2-1-3.500-4-3zM47 6c10 1 16 13 15 27-.5 8-8 10-10.500 3C49 28 49 17 43 9c-1-2 1-3.500 4-3z" fill="#6b4124"/>
    <ellipse cx="32" cy="17" rx="8" ry="5.500" fill="#f3dfba"/><ellipse cx="32" cy="14.500" rx="3.600" ry="2.500" fill="${INK}"/><path d="M32 17v2.500" stroke="${INK}" stroke-width="1.300" stroke-linecap="round"/>
    <g fill="${INK}"><circle cx="24" cy="11" r="1.900"/><circle cx="40" cy="11" r="1.900"/></g>
    <g fill="none" stroke="#747f85" stroke-width="2.600" stroke-linecap="round"><path d="M32 26.500v4M27 27.500l.7 3M37 27.500l-.7 3"/></g>
    <g stroke="${INK}" stroke-opacity=".75" stroke-width="1.100" stroke-linecap="round"><path d="M18 45.500L6 43.500M18 48L7 50M46 45.500l12-2M46 48l11 2"/></g>`,
};

// шерсть, ушки изнутри, глаза, узор, аксессуар
const CATS = [
  ['#e59a4c', '#f6c7a0', ['round', '#a9d164'], ['tabby', '#b9682a'], 'phones'],
  ['#93a0a6', '#d9b8b8', ['round', '#f2c94c'], ['tabby', '#66747b'], null],
  ['#f5efe2', '#f2b9b4', ['round', '#7fbfe0'], null, 'bow'],
  ['#3b3633', '#8b6a6a', ['round', '#cfe06a'], null, 'leaf'],
  ['#efdfc0', '#8a6a55', ['round', '#6fb4e0'], ['mask', '#8a6850'], null, '#6d5140'],
  ['#f7efe0', '#f2b9b4', ['round', '#9cc46a'], ['calico', '#e09347'], null],
  ['#3f3b3a', '#b98a8a', ['round', '#f0b93c'], ['blaze', '#f5efe2'], 'glasses'],
  ['#f3c79b', '#f6b8a4', ['happy'], ['tabby', '#dd9d66'], 'leaf'],
  ['#c3b5a5', '#eac3bb', ['sleepy'], ['blaze', '#f7f0e4'], 'scarf'],
  ['#a9835f', '#e3b69c', ['round', '#b6d86c'], ['tabby', '#6f5138'], 'beret'],
  ['#f5efe2', '#f2b9b4', ['wink', '#9cc46a'], ['patch', '#57504b'], null],
  ['#7d8a72', '#d8b6ad', ['happy'], ['tabby', '#56634d'], 'phones'],
  ['#a9b0b3', '#d9b8b8', ['round', '#a9d164'], null, 'dog'],
];

export const CAT_COUNT = CATS.length;

/** SVG-картинка котёнка. Номер вне списка даёт первого. */
export function catSvg(index) {
  const [fur, inner, [eyes, iris], coat, extra, ears = fur] = CATS[index] ?? CATS[0];
  const dark = ['#3b3633', '#3f3b3a'].includes(fur);
  const muzzle = coat?.[0] === 'mask' ? '#fff0' : '#ffffff';
  return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <path d="M16 64q0-12 16-12t16 12z" fill="${fur}"/>
    <path d="M11 32L12.500 9.500Q13 7 15.500 8.500L30 18zM53 32L51.500 9.500Q51 7 48.500 8.500L34 18z" fill="${ears}"/>
    <path d="M15 24l1-10.500 8 5.500zM49 24l-1-10.500-8 5.500z" fill="${inner}"/>
    <path d="M32 15.500c14 0 23.500 8.500 23.500 20.500S46 56 32 56 8.500 48 8.500 36 18 15.500 32 15.500z" fill="${fur}"/>
    ${coat ? COAT[coat[0]](coat[1]) : ''}
    <ellipse cx="32" cy="46" rx="9" ry="6.500" fill="${muzzle}" opacity="${dark && !coat ? 0.18 : 0.6}"/>
    <g fill="#f08a80" opacity=".45"><circle cx="15.500" cy="43.500" r="3.500"/><circle cx="48.500" cy="43.500" r="3.500"/></g>
    ${EYES[eyes](iris)}
    <path d="M29.300 42h5.400q.8 0 .3.800L32.700 45q-.7.700-1.400 0L29 42.800q-.5-.8.300-.8z" fill="#d9707a"/>
    <path d="M32 45.500v1.500q-2.500 3.500-5.500 1M32 47q2.500 3.500 5.500 1" fill="none" stroke="${dark && !coat ? '#c9b9ae' : INK}" stroke-width="1.500" stroke-linecap="round"/>
    <g stroke="${dark ? '#d8cbbd' : INK}" stroke-opacity=".55" stroke-width="1" stroke-linecap="round"><path d="M18 45.500L6 43.500M18 48L7 50M46 45.500l12-2M46 48l11 2"/></g>
    ${extra ? EXTRA[extra] : ''}</svg>`;
}
