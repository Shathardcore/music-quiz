// Снежок, который снеговик бросает «в экран»: летит на зрителя, разбивается о стекло и стекает.
// Часть новогоднего оформления, рисует на холсте из js/newyear-drifts.js.

import { DOWN, SIDE, glass, splatter } from './newyear-glass.js';

const FLIGHT = 0.6; // секунд в полёте

const random = (from, to) => from + Math.random() * (to - from);
const clamp = (n) => Math.min(1, Math.max(0, n));

export function tossing() {
  let screen; // рисовальщик снега на стекле, готовится к первому замаху
  let ball; // снежок в полёте
  let splat; // пятно на стекле

  return {
    /** Можно ли бросать: одного пятна на экране достаточно. */
    free: () => !ball && !splat && screen !== null,
    /** Куда прилетит. Снеговик заранее поднимает руку с этой стороны. */
    target(sharp) {
      if (screen === undefined) screen = glass();
      if (!screen) return undefined;
      const r = Math.min(140, Math.max(60, Math.min(innerWidth, innerHeight) * 0.15));
      screen.resize(r, Math.min(2, sharp));
      screen.paint([], 0, r, sharp); // подготовка заранее, чтобы удар не дёрнулся
      return { r, x: innerWidth * random(0.3, 0.7), y: innerHeight * random(0.24, 0.45) };
    },
    launch(from, target) {
      ball = { ...from, from, target, age: 0 };
    },
    stop() {
      ball = splat = undefined;
    },
    /** Возвращает, есть ли что показывать. hit зовётся в миг удара. */
    step(passed, sharp, hit) {
      if (ball) {
        ball.age += passed;
        const { from, target } = ball;
        const part = clamp(ball.age / FLIGHT);
        const near = part ** 2.4; // издалека растёт медленно, у самого стекла быстро
        ball.x = from.x + (target.x - from.x) * part ** 1.5;
        ball.y = from.y + (target.y - from.y) * part ** 1.5 - Math.sin(part * Math.PI) * innerHeight * 0.1;
        ball.r = from.r + (target.r * 0.8 - from.r) * near;
        ball.turn += passed * 9;
        if (part === 1) {
          splat = { ...target, snow: splatter() };
          ball = undefined;
          hit(target);
        }
      } else if (splat) {
        splat.snow.step(passed);
        if (splat.snow.over()) splat = undefined;
      }
      return Boolean(ball || splat);
    },
    draw(pen, sharp, top, drawBall) {
      if (splat) {
        const { r, x, y, snow } = splat;
        snow.draw(screen, r, Math.min(2, sharp));
        pen.drawImage(screen.canvas, x - r * SIDE, y - r * SIDE + top, r * SIDE * 2, r * (SIDE + DOWN));
      }
      if (ball) drawBall({ ...ball, y: ball.y + top });
    },
  };
}
