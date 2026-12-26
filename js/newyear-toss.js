// Снежок, который снеговик бросает «в экран»: летит на зрителя, разбивается о стекло и стекает.
// Часть новогоднего оформления, рисует на холсте из js/newyear-drifts.js.

const FLIGHT = 0.6; // секунд в полёте
const MELT = [4.6, 6.6]; // когда пятно начинает исчезать и когда исчезло, секунды после удара

const random = (from, to) => from + Math.random() * (to - from);
const clamp = (n) => Math.min(1, Math.max(0, n));
const ease = (n) => clamp(n) ** 2 * (3 - 2 * clamp(n));

/** Форма пятна: неровная середина, брызги вокруг и потёки разной длины. */
function shape(r) {
  const waves = [[3, 0.09], [5, 0.08], [8, 0.06], [13, 0.045], [21, 0.03], [34, 0.022]].map(([times, high]) => ({ times, high: high * random(0.5, 1), phase: random(0, 7) }));
  return {
    edge: Array.from({ length: 160 }, (_, i) => {
      const a = (i / 160) * Math.PI * 2;
      return { a, far: r * waves.reduce((sum, w) => sum + w.high * Math.sin(a * w.times + w.phase), 0.86) };
    }),
    // Бугры: свет сверху слева, тень снизу справа
    bumps: Array.from({ length: 26 }, () => {
      const a = random(0, Math.PI * 2);
      const far = Math.sqrt(Math.random()) * r * 0.8;
      return { x: Math.cos(a) * far, y: Math.sin(a) * far, size: r * random(0.1, 0.26) };
    }),
    drops: Array.from({ length: 70 }, () => {
      const near = Math.random() ** 1.3;
      return { a: random(0, Math.PI * 2), far: r * (0.98 + near * 1.05), size: r * (0.012 + 0.075 * Math.random() ** 2.6) * (1.2 - near * 0.6), long: random(1, 4.5), slip: random(0, 0.6), lumps: Array.from({ length: 9 }, () => random(0.72, 1.2)) };
    }),
    runs: Array.from({ length: 7 }, (_, i) => {
      const x = ((i + random(0.1, 0.9)) / 7) * 1.5 - 0.75;
      return { x: x * r, y: Math.sqrt(1 - x * x) * r * 0.62, wide: r * random(0.1, 0.24), long: r * (0.4 + 2.6 * Math.random() ** 1.6), lumps: Array.from({ length: 11 }, () => random(0.82, 1.14)), wait: random(0.15, 0.9), time: random(2.6, 4.6), phase: random(0, 7) };
    }),
  };
}

export function tossing(grain) {
  const layer = document.createElement('canvas');
  const brush = layer.getContext('2d');
  let ball; // снежок в полёте
  let splat; // пятно на стекле

  /** Замкнутая линия через точки без острых углов. */
  const smooth = (points) => {
    const [ax, ay] = points.at(-1);
    const [bx, by] = points[0];
    brush.beginPath();
    brush.moveTo((ax + bx) / 2, (ay + by) / 2);
    points.forEach(([x, y], i) => {
      const [nx, ny] = points[(i + 1) % points.length];
      brush.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    });
    brush.fill();
  };

  /** Неровный комочек снега. */
  const clump = (x, y, wide, high, lumps) => {
    smooth(lumps.map((far, i) => {
      const a = (i / lumps.length) * Math.PI * 2;
      return [x + Math.cos(a) * wide * far, y + Math.sin(a) * high * far];
    }));
  };

  /** Весь силуэт одним цветом. По нему сверху ложатся тень и фактура. */
  const fill = (color, down) => {
    const { r, age, edge, drops, runs } = splat;
    const melted = ease((age - 1.4) / 4.4);
    const pop = 0.55 + 0.45 * ease(age / 0.09);
    const sink = r * 1.1 * clamp(age / 6) ** 1.6;
    brush.fillStyle = color;
    brush.save();
    brush.translate(0, down);
    smooth(edge.map(({ a, far }) => [Math.cos(a) * far * pop * (1 - melted * 0.55), Math.sin(a) * far * pop * (1 - melted * 0.7) + sink]));
    for (const d of drops) {
      const far = d.far * pop;
      const y = Math.sin(d.a) * far + d.slip * r * Math.max(0, age - 0.6) * 0.22;
      const size = d.size * (1 - melted * 0.6);
      // Комочек с хвостом к месту удара
      const cx = Math.cos(d.a) * far;
      const back = { x: Math.cos(d.a) * size, y: Math.sin(d.a) * size };
      brush.beginPath();
      brush.moveTo(cx - back.y * 0.7, y + back.x * 0.7);
      brush.lineTo(cx - back.x * d.long, y - back.y * d.long);
      brush.lineTo(cx + back.y * 0.7, y - back.x * 0.7);
      brush.fill();
      clump(cx, y, size, size, d.lumps);
    }
    for (const run of runs) {
      const part = clamp((age - run.wait) / run.time);
      if (!part) continue;
      const slide = run.long * (part + 0.045 * (Math.sin(part * 17 + run.phase) - Math.sin(run.phase))); // то прилипает, то срывается
      const x = run.x * (1 - melted * 0.45);
      const top = run.y * (1 - melted * 0.7) * 0.7 + sink;
      const end = Math.max(top, run.y + slide);
      const wide = run.wide * (1 - melted * 0.45);
      // Сверху потёк тает и сужается, внизу сползает комок снега
      const neck = wide * (0.42 - 0.34 * ease((age - 1) / 3));
      brush.beginPath();
      brush.moveTo(x - neck * 1.8, top);
      brush.quadraticCurveTo(x - neck * 0.5, top + (end - top) * 0.35, x - wide * 0.42, end);
      brush.lineTo(x + wide * 0.42, end);
      brush.quadraticCurveTo(x + neck * 0.5, top + (end - top) * 0.35, x + neck * 1.8, top);
      brush.fill();
      clump(x, end, wide * 0.62, wide * 0.85, run.lumps);
    }
    brush.restore();
  };

  const drawSplat = (pen, sharp, top) => {
    const { r, x, y, age } = splat;
    brush.setTransform(1, 0, 0, 1, 0, 0);
    brush.globalCompositeOperation = 'source-over';
    brush.clearRect(0, 0, layer.width, layer.height);
    brush.setTransform(sharp, 0, 0, sharp, r * 2.6 * sharp, r * 2.6 * sharp);
    fill('#9db9c7', r * 0.018);
    fill('#fafcfb', 0);
    brush.globalCompositeOperation = 'source-atop';
    const tone = brush.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.5);
    tone.addColorStop(0, '#ffffff00');
    tone.addColorStop(1, '#7f9fb24d');
    brush.fillStyle = tone;
    brush.fillRect(-r * 2.6, -r * 2.6, r * 5.2, r * 8);
    for (const down of [-1.6, 1.6]) brush.drawImage(grain, -r * 1.6, r * down, r * 3.2, r * 3.2);
    const melted = ease((age - 1.4) / 4.4);
    for (const b of splat.bumps) {
      const at = [b.x * (1 - melted * 0.55), b.y * (1 - melted * 0.7) + r * 1.1 * clamp(age / 6) ** 1.6];
      for (const [shift, color] of [[0.3, '#7d9db0'], [-0.18, '#ffffff']]) {
        const glow = brush.createRadialGradient(at[0] + b.size * shift, at[1] + b.size * shift, 0, at[0] + b.size * shift, at[1] + b.size * shift, b.size);
        glow.addColorStop(0, `${color}${shift > 0 ? '55' : 'cc'}`);
        glow.addColorStop(1, `${color}00`);
        brush.fillStyle = glow;
        brush.fillRect(at[0] - b.size * 1.4, at[1] - b.size * 1.4, b.size * 2.8, b.size * 2.8);
      }
    }
    pen.globalAlpha = 0.97 * (1 - ease((age - MELT[0]) / (MELT[1] - MELT[0])));
    pen.drawImage(layer, x - r * 2.6, y - r * 2.6 + top, r * 5.2, r * 8);
    pen.globalAlpha = 1;
  };

  return {
    /** Можно ли бросать: одного пятна на экране достаточно. */
    free: () => !ball && !splat,
    /** Куда прилетит. Снеговик заранее поднимает руку с этой стороны. */
    target() {
      const r = Math.min(140, Math.max(60, Math.min(innerWidth, innerHeight) * 0.15));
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
          splat = { ...target, ...shape(target.r), age: 0 };
          layer.width = Math.round(target.r * 5.2 * sharp);
          layer.height = Math.round(target.r * 8 * sharp);
          ball = undefined;
          hit(target);
        }
      } else if (splat) {
        splat.age += passed;
        if (splat.age > MELT[1]) splat = undefined;
      }
      return Boolean(ball || splat);
    },
    draw(pen, sharp, top, drawBall) {
      if (splat) drawSplat(pen, sharp, top);
      if (ball) drawBall({ ...ball, y: ball.y + top });
    },
  };
}
