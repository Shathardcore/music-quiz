// Наряды снеговиков по росту: шапка на верхнем коме, куртка на втором сверху, рукава и варежки.
// Часть новогоднего оформления, зовётся из js/newyear-drifts.js. Размеры в радиусах кома.

const OUTFITS = {
  3: { coat: '#8a5a3c', trim: '#c8352f', mitten: '#c8352f', hat: 'beanie', cloth: '#3d57a8', brim: '#d23a36', pom: '#d23a36' },
  4: { coat: '#e8742a', trim: '#1f6b3a', mitten: '#5fc234', hat: 'ushanka', cloth: '#5fc234', fur: '#2c8f35', pockets: true },
  5: { coat: '#d02c3f', trim: '#a81f31', mitten: '#f7d330', hat: 'beanie', cloth: '#2fb3bd', brim: '#f7d330', pom: '#f7d330' },
  6: { coat: '#ee7a22', trim: '#c25a12', mitten: '#6b4327', hat: 'hood', cloth: '#ee7a22', fur: '#6b4327' },
  7: { coat: '#4358a8', trim: '#33458c', mitten: '#2b3a78', hat: 'chullo', cloth: '#4a62b8', pom: '#f7d330' },
};
const TALLEST = 7;

/** Наряд по числу комьев: до трёх нет, выше семи как у семи. */
export const outfit = (count) => OUTFITS[Math.min(TALLEST, count)];

const COLLAR = new Path2D('M-.86 .5C-.5 1.02 .5 1.02 .86 .5L.98 .74C.55 1.34-.55 1.34-.98 .74Z');
const DOME = new Path2D('M-1-.4C-1.06-1.1-.62-1.5 0-1.5C.62-1.5 1.06-1.1 1-.4C.5-.62-.5-.62-1-.4Z');
const BRIM = new Path2D('M-1.05-.56C-.5-.8 .5-.8 1.05-.56C1.13-.5 1.13-.3 1.05-.24C.5-.47-.5-.47-1.05-.24C-1.13-.3-1.13-.5-1.05-.56Z');
const RIBS = new Path2D([-0.78, -0.52, -0.26, 0, 0.26, 0.52, 0.78].map((x) => `M${x} ${-0.71 + x * x * 0.14}L${x * 0.98} ${-0.45 + x * x * 0.14}`).join(''));
const CROWN = new Path2D('M-.9-.5C-.94-.9-.9-1.2-.8-1.42C-.4-1.56 .4-1.56 .8-1.42C.9-1.2 .94-.9 .9-.5Z');
const VISOR = new Path2D('M-.84-.42C-.92-.7-.9-.98-.78-1.12C-.4-1.2 .4-1.2 .78-1.12C.9-.98 .92-.7 .84-.42C.4-.52-.4-.52-.84-.42Z');
const EARS = new Path2D('M-.84-.78C-1.12-.8-1.26-.5-1.26-.1C-1.26 .26-1.14 .46-.96 .44C-.82 .4-.86 0-.76-.4ZM.84-.78C1.12-.8 1.26-.5 1.26-.1C1.26 .26 1.14 .46 .96 .44C.82 .4 .86 0 .76-.4Z');
const HOOD = new Path2D('M0-1.36C.78-1.36 1.28-.78 1.28-.04C1.28 .7 .8 1.16 0 1.16C-.8 1.16-1.28 .7-1.28-.04C-1.28-.78-.78-1.36 0-1.36ZM0-.74C-.5-.74-.8-.42-.8 .02C-.8 .48-.48 .76 0 .76C.48 .76 .8 .48 .8 .02C.8-.42 .5-.74 0-.74Z');
const RIM = new Path2D('M0-.8C.54-.8 .86-.46 .86 .02C.86 .52 .52 .82 0 .82C-.52 .82-.86 .52-.86 .02C-.86-.46-.54-.8 0-.8Z');
const CHULLO = new Path2D('M-.86 .74C-1.02 .8-1.1 .66-1.12 .4C-1.24-.6-1.02-1.46 0-1.46C1.02-1.46 1.24-.6 1.12 .4C1.1 .66 1.02 .8 .86 .74C.82 .3 .94 .1 .82-.18C.5-.6-.5-.6-.82-.18C-.94 .1-.82 .3-.86 .74Z');
const TUFT = new Path2D('M-.42-1.36C-.56-1.5-.42-1.62-.28-1.56C-.24-1.74-.02-1.74 .02-1.6C.14-1.74 .36-1.68 .32-1.54C.48-1.56 .54-1.42 .4-1.34C.2-1.26-.2-1.26-.42-1.36Z');
const POM = new Path2D(Array.from({ length: 11 }, (_, i) => { const a = (i / 11) * Math.PI * 2; return `M${Math.cos(a) * 0.2 + 0.1} ${Math.sin(a) * 0.2 - 1.56}a.1 .1 0 1 1-.2 0a.1 .1 0 1 1 .2 0`; }).join('') + 'M.22-1.56a.22 .22 0 1 1-.44 0a.22 .22 0 1 1 .44 0');

/** Ткань: цвет, свет слева сверху, тень по краю и тонкий тёмный контур, чтобы шапка не терялась на фоне. */
function cloth(pen, shape, color, rule = 'nonzero') {
  pen.lineWidth = 0.09; // контур первым: видна только наружная половина
  pen.strokeStyle = '#1512104d';
  pen.stroke(shape);
  pen.fillStyle = color;
  pen.fill(shape, rule);
  const light = pen.createRadialGradient(-0.45, -1.05, 0.05, 0, -0.35, 1.7);
  light.addColorStop(0, '#ffffff59');
  light.addColorStop(0.35, '#ffffff12');
  light.addColorStop(0.6, '#00000012');
  light.addColorStop(1, '#00000070');
  pen.fillStyle = light;
  pen.fill(shape, rule);
}

const HATS = {
  beanie(pen, look) {
    cloth(pen, POM, look.pom);
    cloth(pen, DOME, look.cloth);
    cloth(pen, BRIM, look.brim);
    pen.lineWidth = 0.05;
    pen.strokeStyle = '#00000026';
    pen.stroke(RIBS);
  },
  ushanka(pen, look) {
    cloth(pen, EARS, look.fur);
    cloth(pen, CROWN, look.cloth);
    cloth(pen, VISOR, look.fur);
  },
  hood(pen, look) {
    cloth(pen, HOOD, look.cloth, 'evenodd');
    pen.lineWidth = 0.2;
    pen.strokeStyle = look.fur;
    pen.stroke(RIM);
    pen.lineWidth = 0.1; // мех торчит короткими штрихами
    pen.setLineDash([0.05, 0.12]);
    pen.strokeStyle = '#94643f';
    pen.stroke(RIM);
    pen.setLineDash([]);
  },
  chullo(pen, look) {
    cloth(pen, CHULLO, look.cloth);
    cloth(pen, TUFT, look.pom);
  },
};

/** Капюшон рисуется до лица, чтобы морковка торчала наружу, остальные шапки после. */
export const early = (look) => look.hat === 'hood';

export function hat(pen, head, look) {
  pen.save();
  pen.translate(head.x, head.y);
  pen.rotate((head.look?.x ?? 0) * 0.07);
  pen.scale(head.r, head.r);
  pen.lineCap = pen.lineJoin = 'round';
  HATS[look.hat](pen, look);
  pen.restore();
}

/** Рукав от плеча до варежки. */
export function sleeve(pen, from, way, b, look) {
  pen.lineCap = 'round';
  for (const [color, width] of [['#1512104d', 0.44], [look.coat, 0.36]]) {
    pen.strokeStyle = color;
    pen.lineWidth = b * width;
    pen.beginPath();
    pen.moveTo(from.x - way.x * 0.15, from.y - way.y * 0.15);
    pen.lineTo(from.x + way.x * 0.72, from.y + way.y * 0.72);
    pen.stroke();
  }
  const x = from.x + way.x * 0.92;
  const y = from.y + way.y * 0.92;
  const long = Math.hypot(way.x, way.y) || 1;
  pen.fillStyle = look.mitten;
  pen.strokeStyle = '#1512104d';
  pen.lineWidth = Math.max(0.6, b * 0.04);
  pen.beginPath();
  pen.arc(x, y, b * 0.24, 0, 7);
  pen.fill();
  pen.stroke();
  pen.beginPath(); // большой палец смотрит вверх
  pen.arc(x - (way.x / long) * b * 0.1, y - b * 0.22, b * 0.1, 0, 7);
  pen.fill();
}

/** Куртка по форме кома. Воротник ложится под голову, её рисуют после. */
export function coat(pen, body, head, look) {
  pen.save();
  pen.translate(body.x, body.y);
  pen.scale(body.r, body.r);
  const shape = new Path2D('M-1.03-.02a1.03 1.03 0 1 1 2.06 0a1.03 1.03 0 1 1-2.06 0Z');
  cloth(pen, shape, look.coat);
  pen.clip(shape);
  pen.lineWidth = 0.05;
  pen.strokeStyle = '#00000059';
  pen.beginPath();
  pen.moveTo(0, -1);
  pen.lineTo(0, 1.1);
  if (look.pockets) for (const side of [-1, 1]) pen.rect(side * 0.5 - 0.2, 0.22, 0.4, 0.34);
  pen.stroke();
  pen.fillStyle = '#1d1a18';
  for (const y of [0.05, 0.4, 0.73]) {
    pen.beginPath();
    pen.arc(0.12, y, 0.055, 0, 7);
    pen.fill();
  }
  pen.fillStyle = look.trim; // пояс по нижнему краю
  pen.beginPath();
  pen.moveTo(-1.1, 0.72);
  pen.quadraticCurveTo(0, 1.02, 1.1, 0.72);
  pen.lineTo(1.1, 1.2);
  pen.lineTo(-1.1, 1.2);
  pen.fill();
  pen.restore();
  pen.save();
  pen.translate(head.x, head.y);
  pen.scale(head.r, head.r);
  cloth(pen, COLLAR, look.trim);
  pen.restore();
}
