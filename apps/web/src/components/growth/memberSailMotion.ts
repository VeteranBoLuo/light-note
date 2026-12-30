// 原画为 384 方图。只在共享的离屏画布中合成装饰，头像始终由父组件独立绘制。
type Brush = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
const W = 384;
const { PI, sin, cos, sqrt, pow, abs, max, min, round, floor } = Math;
const tau = PI * 2,
  clamp = (x: number) => min(1, max(0, x)),
  fract = (x: number) => x - floor(x),
  sq = (x: number) => x * x;
function buf(n: number) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  // 月石逐帧写像素，最终合成帧还要多次作为 drawImage 的读取源。
  const context = c.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas unavailable');
  return context;
}
const stroke = (g: Brush, p: Path2D, col: Paint, w: number) => {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke(p);
};
const fill = (g: Brush, p: Path2D, col: Paint) => {
  g.fillStyle = col;
  g.fill(p);
};
const circle = (g: Brush, x: number, y: number, r: number, color: Paint) => {
  g.beginPath();
  g.arc(x, y, r, 0, tau);
  g.fillStyle = color;
  g.fill();
};
function stops(grad: CanvasGradient, a: [number, string][]) {
  a.forEach(([p, c]) => grad.addColorStop(p, c));
  return grad;
}
function halo(g: Brush, x: number, y: number, r: number, c: string) {
  circle(
    g,
    x,
    y,
    r,
    stops(g.createRadialGradient(x, y, 0, x, y, r), [
      [0, c],
      [1, 'rgba(255,220,128,0)'],
    ]),
  );
}
function star(g: Brush, x: number, y: number, r: number, a: number, c = '#fffcdb') {
  if (a < 0.01) return;
  g.save();
  g.translate(x, y);
  g.globalAlpha = a;
  const p = new Path2D();
  p.moveTo(0, -r);
  p.quadraticCurveTo(0.1 * r, -0.1 * r, r, 0);
  p.quadraticCurveTo(0.1 * r, 0.1 * r, 0, r);
  p.quadraticCurveTo(-0.1 * r, 0.1 * r, -r, 0);
  p.quadraticCurveTo(-0.1 * r, -0.1 * r, 0, -r);
  fill(g, p, c);
  g.restore();
}
function bez(p: number[], u: number, j: number) {
  const v = 1 - u;
  return v * v * v * p[j] + 3 * v * v * u * p[j + 2] + 3 * v * u * u * p[j + 4] + u * u * u * p[j + 6];
}
const silkRigs: [number[], number[], number][] = [
  [[127, 19, 150, 32, 178, 19, 198, 51], [108, 59, 121, 61, 139, 66, 153, 76], 8],
  [[89, 47, 109, 59, 140, 55, 153, 76], [73, 112, 88, 106, 101, 106, 112, 110], 10],
  [[50, 108, 69, 107, 94, 99, 112, 110], [31, 203, 51, 184, 69, 174, 87, 179], 11],
];
function joinRim(g: Brush) {
  const trimGold = stops(g.createLinearGradient(29, 201, 58, 256), [
    [0, '#c87539'],
    [0.37, '#ffe1a4'],
    [0.6, '#fff6d9'],
    [0.83, '#e69859'],
    [1, '#ae511f'],
  ]);
  const trailing = new Path2D('M50 174C19 206 43 241 65 254C43 231 35 202 54 178Z');
  fill(g, trailing, trimGold);
  stroke(g, trailing, '#b86939', 1.1);
  const filament = new Path2D('M43 188Q27 217 57 248M15 233Q24 246 63 252');
  stroke(g, filament, '#a05938', 3.5);
  stroke(g, filament, trimGold, 2.2);
  const bow = new Path2D('M183 32Q194 43 222 35Q203 45 200 50Z');
  fill(
    g,
    bow,
    stops(g.createLinearGradient(197, 33, 195, 51), [
      [0, '#ac6a39'],
      [0.3, '#fff1d6'],
      [0.59, '#d2abc7'],
      [1, '#f8dbb5'],
    ]),
  );
  stroke(g, bow, '#cf9458', 1.4);
}
// 两根固定帆桁之间用曲面模拟吃风，三片帆依次受力。用相邻点的法线计算贝母光泽。
function sails(g: Brush, t: number) {
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';

  silkRigs.forEach(([top, bot, depth], i) => {
    const a = (t * tau) / 4.8 - i * 0.79 + 0.52,
      wind = 0.55 + 0.4 * sin(a) + 0.13 * sin(2 * a + 0.45);
    function pt(u: number, v: number) {
      const r = sin(PI * v),
        near = pow(1 - u, 2),
        fall = pow(u, 3),
        pulse = sin(a - 1.9 * u + 0.38 * v);
      const slack = r * (1.4 + 12 * wind + 3 * sin(a * 2 - v * 3)) * near * 0.51;
      const z = r * (0.72 + 0.44 * pulse + 0.13 * sin(2 * a + 4 * u)) * depth * (0.46 + 0.54 * sin(PI * u));
      const x = bez(top, u, 0) * (1 - v) + bez(bot, u, 0) * v + r * ((16 - 2 * i) * near - 4 * fall) - slack - z * 0.27;
      const y = bez(top, u, 1) * (1 - v) + bez(bot, u, 1) * v - r * near * wind * 4 + z * 0.32;
      return [x, y, z];
    }
    const U = 13,
      V = 9,
      grid = Array.from({ length: U + 1 }, (_, u) => Array.from({ length: V + 1 }, (_, v) => pt(u / U, v / V)));
    const hull = new Path2D();
    function edge(path: Path2D, v: number[][]) {
      for (const [x, y] of v) path.lineTo(x, y);
    }
    edge(
      hull,
      grid.map((r) => r[0]),
    );
    edge(hull, grid[U]);
    edge(hull, grid.map((r) => r[V]).reverse());
    edge(hull, grid[0].slice().reverse());
    hull.closePath();
    g.save();
    g.clip(hull);
    fill(g, hull, '#f8deca');
    for (let u = 0; u < U; u++) {
      const strip = new Path2D();
      edge(strip, grid[u]);
      edge(strip, grid[u + 1].slice().reverse());
      strip.closePath();
      const p = grid[u][0],
        b = grid[u][V],
        grad = g.createLinearGradient(p[0], p[1], b[0], b[1]);
      for (let v = 0; v < V; v += 2) {
        const o = grid[u][v],
          q = grid[u + 1][v],
          d = grid[u][v + 1];
        const ax = q[0] - o[0],
          ay = q[1] - o[1],
          az = q[2] - o[2],
          bx = d[0] - o[0],
          by = d[1] - o[1],
          bz = d[2] - o[2];
        const nx = ay * bz - az * by,
          ny = az * bx - ax * bz,
          nz = ax * by - ay * bx,
          len = sqrt(nx * nx + ny * ny + nz * nz) || 1;
        const luminance = clamp((-0.45 * nx - 0.57 * ny + 0.69 * nz) / len);
        const sheen = pow(clamp((-0.35 * nx - 0.31 * ny + 0.885 * nz) / len), 12);
        const band = cos(u * 0.8 + v * 0.35 + 2 * a),
          shine = pow(0.5 + 0.5 * cos(a - (4 * u) / U + (0.6 * v) / V), 10);
        const k = luminance * 0.57 + 0.32 * sheen + 0.34 * shine;

        const hue = cos((4.2 * u) / U + v * 0.28 + a),
          l = clamp(k + 0.06 * band);
        grad.addColorStop(
          v / (V - 1),
          'rgb(' +
            round(212 + 59 * l + 13 * hue) +
            ',' +
            round(183 + 77 * l + 5 * band) +
            ',' +
            round(213 + 36 * l - 14 * hue) +
            ')',
        );
      }
      fill(g, strip, grad);
      stroke(g, strip, grad, 1.1);
    }

    const silk = stops(g.createLinearGradient(top[0], top[1], bot[0], bot[1]), [
      [0, '#a3456628'],
      [0.18, '#ffd69b36'],
      [0.27, '#fff2d200'],
      [0.58, '#daf8ff20'],
      [0.88, '#ffebcd40'],
      [1, '#8a461767'],
    ]);
    fill(g, hull, silk);
    for (let h = 1; h < 3; h++) {
      const seam = new Path2D();
      for (let j = 0; j <= V; j++) {
        const [x, y] = pt(0.3 * h + 0.18 * sin((PI * j) / V), j / V);
        seam.lineTo(x, y);
      }
      stroke(g, seam, 'rgba(255,250,215,.39)', 0.92);
    }
    g.restore();
    const gold = stops(g.createLinearGradient(top[0], top[1], bot[0], bot[1]), [
      [0, '#a34a1f'],
      [0.2, '#fff2b9'],
      [0.5, '#e39a4e'],
      [0.83, '#fff2c8'],
      [1, '#b36324'],
    ]);
    stroke(g, hull, '#ac6135', 2.8);
    stroke(g, hull, gold, 1.85);
    const spar = new Path2D();
    edge(
      spar,
      grid.map((r) => r[0]),
    );
    stroke(g, spar, '#fff3c9', 1.1);
    circle(g, top[0], top[1], 3.2, '#b05b25');
    circle(g, top[0] - 0.3, top[1] - 0.3, 2.4, '#ffe290');
    circle(g, top[0] - 0.7, top[1] - 1.2, 1.25, 'white');
    const u = fract(t / 2.8 - 0.25 - i * 0.14),
      x = bez(top, u, 0),
      y = bez(top, u, 1);
    star(g, x, y, 7, sq(sin(PI * u)) * 0.9);
  });
  g.restore();
}
// 三道浪尖错峰抬升，水珠沿抛物线溅回。
function sea(g: Brush, t: number, pic: HTMLCanvasElement) {
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const phase = (t * tau) / 3.6;
  const currents = [
    [196, 301, 249, 321, 342, 279, 353, 227],
    [225, 303, 306, 314, 381, 219, 361, 177],
    [245, 276, 309, 279, 365, 193, 338, 156],
  ];
  for (let j = 0; j < 3; j++) {
    const f = fract(t / 3.6 + 0.33 * j),
      p = currents[j],
      path = new Path2D();
    for (let k = 0; k <= 16; k++) {
      const u = clamp(f - 0.28 + (0.28 * k) / 16),
        lift = 3 * sin(phase - 7 * u + j);
      path.lineTo(bez(p, u, 0) + lift, bez(p, u, 1) + lift);
    }
    g.globalAlpha = 0.9 * sin(PI * f);
    stroke(g, path, '#87cbe6', 5);
    stroke(g, path, '#fff9da', 1.8);
  }
  g.globalAlpha = 1;
  for (const [cx, cy, scale, lag] of [
    [250, 260, 0.66, 0],
    [295, 230, 1, 0.24],
    [291, 164, 0.9, 0.51],
  ]) {
    const p = fract(t / 3.6 - lag + 0.12),
      z = tau * p,
      energy = 0.5 + 0.5 * sin(z);
    g.save();
    g.translate(cx, cy);
    g.scale(scale, scale);
    g.translate(10, 6);
    g.scale(0.79, 0.8);
    const lift = 19 * energy,
      tipX = 3 - 10 * energy,
      tipY = 4 - lift * 0.33,
      turn = 11 + 6 * cos(z);
    const path = new Path2D();
    path.moveTo(33, 54);
    path.bezierCurveTo(66, 25, 61, -7 - lift, 33, -15 - lift);
    path.bezierCurveTo(9, -21 - lift, tipX - 8, -5 - lift * 0.65, tipX, tipY);
    path.bezierCurveTo(tipX + 8, tipY + 8, turn + 5, tipY - 4, turn, tipY - 8);
    path.bezierCurveTo(35, -14, 46, 15, 18, 35);
    path.quadraticCurveTo(9, 44, 4, 50);
    path.bezierCurveTo(12, 58, 26, 59, 33, 54);
    const water = stops(g.createRadialGradient(17, 11, 15, 17, 11, 50 + energy * 9), [
      [0, '#985474'],
      [0.14, '#597eaf'],
      [0.26, '#7dcce2'],
      [0.38, '#d7edff'],
      [0.57, '#c99cd9'],
      [0.73, '#ffe6d6'],
      [0.84, '#fffadd'],
      [1, '#a86059'],
    ]);
    fill(g, path, water);
    g.save();
    g.clip(path);
    g.save();
    g.globalAlpha = 0.44;
    g.globalCompositeOperation = 'soft-light';
    g.scale(1 / scale, 1 / scale);
    g.drawImage(pic, -cx, -cy);
    g.restore();
    for (let j = 0; j < 6; j++) {
      const q = fract(p * 2 + j / 6),
        flow = new Path2D();
      flow.moveTo(5, 53);
      flow.bezierCurveTo(45 + 30 * q, 33, 53 + 16 * q, -28 - lift, 0, tipY - 9 + 14 * q);
      g.globalAlpha = 0.46 * sin(q * PI);
      stroke(g, flow, '#fffdf4', 2.4 - j * 0.17);
    }
    g.restore();
    stroke(g, path, '#d79662', 2.5);
    stroke(g, path, '#ffefc9', 1.45);
    const foam = new Path2D();
    foam.moveTo(53, 12);
    foam.bezierCurveTo(57, -13 - lift, 2, -29 - lift, tipX, tipY);
    stroke(g, foam, '#fffbe7', 2.8);
    const pearl = stops(g.createRadialGradient(tipX + 4, tipY - 4, 0.3, tipX + 6, tipY - 2, 7), [
      [0, 'white'],
      [0.53, '#ffeace'],
      [1, '#c88f88'],
    ]);
    circle(g, tipX + 6, tipY - 2, 5, pearl);
    g.restore();
    for (let i = 0; i < 3; i++) {
      const q = (p - 0.17 - i * 0.041) / 0.35;
      if (q < 0 || q > 1) continue;
      const x = cx + scale * (55 + (20 + 5 * i) * q),
        y = cy + scale * (-14 - (156 + i * 31) * q + (174 + i * 30) * q * q),
        r = scale * (5.8 - i * 1.05) * sin(PI * q) ** 0.55;
      const col = stops(g.createRadialGradient(x - r * 0.25, y - r * 0.5, 0.2, x, y, r + 0.3), [
        [0, '#fff'],
        [0.48, '#e9fbff'],
        [0.77, '#9ad3f2'],
        [1, '#ba8dd4'],
      ]);
      circle(g, x, y, r, col);
      if (i === 0) star(g, x, y, 8, sq(sin(PI * q)));
    }
  }
  g.restore();
}

// 所有尺寸复用同一套原画坐标。月石直径只有 52 个原画像素，球面投影只预计算一次。
export function createSailPainter(pic: HTMLImageElement) {
  const base = buf(W),
    frame = buf(W),
    moon = buf(44);
  base.drawImage(pic, 0, 0);
  // 去掉旧宽帆，补全珐琅外沿，避免帆布鼓起时露出双影。
  const trim = new Path2D(
    'M0 0H223V33Q213 44 186 32L198 51Q168 47 151 76Q128 86 112 110Q80 139 86 178Q54 178 36 198Q39 231 63 252Q23 246 14 232H0Z',
  );

  base.globalCompositeOperation = 'destination-out';
  fill(base, trim, 'white');
  base.globalCompositeOperation = 'source-over';
  joinRim(base);
  // 头像孔偏左上。合成时统一扣出 56/64 的头像净区，避免逐个头像创建遮罩层。
  const opening = stops(frame.createRadialGradient(185.47, 186.62, 94.4, 185.47, 186.62, 100.4), [
    [0, '#fff'],
    [1, 'transparent'],
  ]);
  const orb = moon.createImageData(44, 44),
    rays: number[][] = [];
  for (let i = 0; i < 44 * 44; i++) {
    const x = ((i % 44) - 21.5) / 21.4,
      y = (floor(i / 44) - 21.5) / 21.4,
      r = x * x + y * y;
    if (r > 1) continue;
    const z = sqrt(1 - r),
      s = pow(clamp(1 - sq((x + 0.32) / 0.46) - sq((y + 0.44) / 0.28)), 6);
    rays.push([i * 4, x, y, z, s, clamp(z * 8)]);
  }
  function lunar(g: Brush, t: number) {
    const theta = (t * tau) / 16,
      s = sin(theta),
      c = cos(theta),
      phase = 1.12 * sin(theta + 0.58),
      lx = sin(phase);
    const pixels = orb.data;
    for (const [i, x, y, z, spec, aa] of rays) {
      const a = c * x - s * z,
        b = s * x + c * z;
      const grain =
        sin(8 * a + 5 * y + 3 * b) +
        0.54 * cos(9 * b - 16 * y) +
        0.41 * sin(23 * a + 17 * b + 12 * y) +
        0.22 * sin(47 * a - 31 * y + 5 * b);
      const veins = pow(1 - min(1, abs(grain + 0.2)), 6);
      const basin =
        clamp(1.3 - 9 * (sq(a - 0.27) + sq(y - 0.33) + sq(b - 0.85))) +
        clamp(1.35 - 23 * (sq(a + 0.7) + sq(y + 0.19) + sq(b - 0.65)));
      const marble = 0.69 + 0.18 * grain + 0.46 * veins + 0.11 * cos(33 * a + 31 * y + 13 * b) - 0.26 * basin;

      const diffuse = 0.5 + 0.5 * (0.39 * x * lx - 0.26 * y + 0.86 * z);
      const pearl = clamp(0.58 * marble + 0.48 * diffuse + 0.17 * veins + 0.4 * spec - 0.16);
      const ribbon = pow(clamp(1 - abs(0.8 * a + 0.41 * b + 0.28 * y - 0.18) * 3.2), 3);
      const flare = clamp(0.68 * spec + 0.32 * ribbon + 0.48 * pow(1 - z, 2));
      pixels[i] = 251 + 12 * pearl;
      pixels[i + 1] = 134 + 115 * pearl + 70 * flare;
      pixels[i + 2] = 36 + 162 * pearl + 125 * flare + 20 * veins;
      pixels[i + 3] = 255 * aa;
    }
    moon.putImageData(orb, 0, 0);
    const gl = pow(0.5 + 0.5 * cos((t * tau) / 5.6 - 0.77), 7);
    halo(g, 283, 56, 47, 'rgba(255,199,72,' + (0.2 + 0.29 * gl) + ')');
    g.drawImage(moon.canvas, 257, 30, 52, 52);
    const ring = new Path2D();
    ring.arc(283, 56, 25.5, 0, tau);
    stroke(g, ring, '#ffeaa9', 1.25);

    const k = (t * tau) / 16;
    star(g, 283 + 19 * sin(k), 56 - 15 * cos(k), 3 + 4 * gl, 0.48 + 0.33 * sin(2 * k));
  }

  // 顶栏和聊天里只有一百多像素，直接按显示大小绘制，不必每帧画满原画尺寸再缩小。
  return (time: number, size = W) => {
    if (frame.canvas.width !== size) {
      frame.canvas.width = frame.canvas.height = size;
      frame.scale(size / W, size / W);
    }
    frame.clearRect(0, 0, W, W);
    frame.drawImage(base.canvas, 0, 0);
    sails(frame, time);
    sea(frame, time, base.canvas);
    lunar(frame, time);
    const peak = pow(0.5 + 0.5 * cos(((time - 4.4) * tau) / 11.2), 22);
    halo(frame, 191, 329, 34, 'rgba(255,205,78,' + (0.1 + 0.7 * peak) + ')');
    frame.globalCompositeOperation = 'destination-out';
    frame.fillStyle = opening;
    frame.fillRect(84, 85, 204, 204);
    frame.globalCompositeOperation = 'source-over';
    return frame.canvas;
  };
}
