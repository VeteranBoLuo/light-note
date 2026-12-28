// Normalized illustration coordinates. Receipts and prize values stay in the DOM.
type Paint = string | CanvasGradient;
/** 画布铺满整个舞台，主体的位置和大小由调用方按版面测量后传入，单位为画布像素。 */
export interface LotterySceneView {
  scale: number;
  x: number;
  y: number;
  /** 深色主题下，每日惊喜的日光换成暮色。 */
  dusk: boolean;
  /** 只画背景，把中间让给揭晓结果。 */
  bare: boolean;
  /** 文字和按钮所在区域 [左, 上, 宽, 高]，星点不落在里面。 */
  clear: readonly number[][];
}
export function drawLotteryScene(
  a: CanvasRenderingContext2D,
  paid: boolean,
  charge: number,
  pop: number,
  view: LotterySceneView,
) {
  const { width, height } = a.canvas;
  const { scale, dusk } = view;
  const floatTime = charge * 1.5 + pop * 0.55;
  const burst = Math.sin(Math.PI * Math.min(1, pop * 3.6));
  a.save();
  a.setTransform(scale, 0, 0, scale, view.x, view.y);
  const tau = Math.PI * 2,
    sin = Math.sin,
    cos = Math.cos,
    unit = (n) => Math.min(1, Math.max(0, n)),
    ease = (n) => 1 - (1 - unit(n)) ** 3,
    seed = (n) => Math.abs(Math.sin(n * 127.1 + 98.1) * 3654.345) % 1;
  function gradient(x: number, y: number, x1: number, y1: number, ...colors: string[]) {
    let g = a.createLinearGradient(x, y, x1, y1);
    colors.forEach((z, i) => g.addColorStop(i / (colors.length - 1), z));
    return g;
  }
  function halo(x: number, y: number, r: number, col: string) {
    let g = a.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, col.startsWith('#') ? col.slice(0, 7) + '00' : 'rgba(170,170,255,0)');
    a.fillStyle = g;
    a.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function line(x: number, y: number, u: number, v: number, col: Paint, w = 1) {
    a.beginPath();
    a.moveTo(x, y);
    a.lineTo(u, v);
    a.lineWidth = w;
    a.strokeStyle = col;
    a.stroke();
  }
  function poly(points: number[][], fill: Paint, edge: Paint = null, w = 1) {
    a.beginPath();
    points.forEach(([x, y], i) => (i ? a.lineTo(x, y) : a.moveTo(x, y)));
    a.closePath();
    a.fillStyle = fill;
    a.fill();
    if (edge) {
      a.lineWidth = w;
      a.strokeStyle = edge;
      a.stroke();
    }
  }
  function star(x: number, y: number, r: number, col: Paint, phi = 0) {
    a.save();
    a.translate(x, y);
    a.rotate(phi);
    poly(
      Array.from({ length: 8 }, (_, i) => [
        sin((i * tau) / 8) * r * (i % 2 ? 0.24 : 1),
        cos((i * tau) / 8) * r * (i % 2 ? 0.24 : 1),
      ]),
      col,
    );
    a.restore();
  }
  function ellipse(x: number, y: number, w: number, h: number, col: Paint, fill = false, rot = 0, lw = 1) {
    a.beginPath();
    a.ellipse(x, y, w, h, rot, 0, tau);
    if (fill) {
      a.fillStyle = col;
      a.fill();
    } else {
      a.strokeStyle = col;
      a.lineWidth = lw;
      a.stroke();
    }
  }
  function coin(x: number, y: number, r: number, f: number) {
    a.save();
    a.translate(x, y);
    a.rotate(0.3 * sin(f));
    a.scale(0.17 + 0.83 * Math.abs(cos(f)), 1);
    ellipse(0, 2, r, r, '#c26a24', true);
    ellipse(0, 0, r, r, gradient(-r, -r, r, r, '#fff4ae', '#ffcb4e', '#ffa435'), true);
    ellipse(0, 0, r * 0.79, r * 0.79, '#fff4b2', false, 0, 2);
    star(0, 0, r * 0.65, '#fffada');
    a.restore();
  }
  a.fillStyle = paid
    ? gradient(0, -40, 0, 600, '#0c0c26', '#1c1250', '#130f33')
    : dusk
      ? gradient(0, -40, 0, 620, '#2b2852', '#46365f', '#483552')
      : gradient(0, -40, 0, 620, '#d7d8ff', '#ffe3db', '#fff3dd');
  a.fillRect(-width / scale, -view.y / scale, (width * 2) / scale, height / scale);
  a.save();
  a.globalCompositeOperation = paid ? 'lighter' : 'source-over';
  if (paid) {
    halo(-228, 106, 240, '#293cb25e');
    halo(237, 296, 260, '#a6239b55');
    halo(620, 70, 330, '#3b3bc84d');
    halo(660, 520, 340, '#7a2bb14d');
    halo(0, 192, 210, '#684fff65');
    for (let j = 0; j < 4; j++) {
      let off = j * 37;
      a.beginPath();
      a.moveTo(-640, 330 + off);
      a.bezierCurveTo(-180, 16 + off, 380, 520 - off, 1050, -120 - off);
      a.strokeStyle = ['#7758ff22', '#568dff30', '#7b6dfb1c', '#d573ff19'][j];
      a.lineWidth = 0.8;
      a.stroke();
    }
  } else {
    halo(0, 176, 295, dusk ? '#ffd9a030' : '#fffbf580');
    for (let k = 0; k < 24; k++) {
      let u = (k / 24) * tau + floatTime * 0.07;
      poly(
        [
          [0, 185],
          [1300 * cos(u), 185 + 1300 * sin(u)],
          [1300 * cos(u + 0.12), 185 + 1300 * sin(u + 0.12)],
        ],
        dusk ? gradient(0, 185, 0, 435, '#ffe2b81e', '#ffe2b806') : gradient(0, 185, 0, 435, '#fff9de99', '#fff8ee15'),
      );
    }
  }
  for (let i = 0; i < (paid ? 420 : 100); i++) {
    let u = seed(i * 3) * tau,
      r = 45 + seed(i * 5) * 860,
      j = sin(floatTime * 2 + i) * 0.35 + 0.6;
    let trail = paid && pop === 0 ? charge ** 2 : 0;
    r *= 1 - 0.7 * trail;
    let x = cos(u) * r,
      y = 191 + sin(u) * r * 0.75;
    const px = x * scale + view.x,
      py = y * scale + view.y;
    if (view.clear.some(([l, t, w, h]) => px > l && px < l + w && py > t && py < t + h)) continue;
    a.globalAlpha = j;
    if (trail > 0) line(x, y, x * (1 + trail * 0.5), y + (y - 191) * trail * 0.5, '#9eacff9c', 1.5);
    if (i % 8 === 0) star(x, y, 2 + seed(i) * 4, paid ? '#e3edff' : i % 3 ? '#f4b548' : '#9680e5', 0.18);
    else ellipse(x, y, paid ? 1 : 1.8, paid ? 1 : 1.8, paid ? '#9caeff' : '#deaa827f', true);
  }
  a.globalAlpha = 1;
  a.restore();
  if (view.bare) {
    a.restore();
    return;
  }
  if (paid) {
    let spin = floatTime * 0.24 + charge ** 3 * 7;
    a.save();
    a.translate(0, 196);
    a.globalCompositeOperation = 'lighter';
    a.globalAlpha = 1 - 0.83 * ease(pop * 3);
    for (let n = 0; n < 4; n++) {
      let r = [208, 229, 171, 151][n] * (1 - 0.44 * charge + 0.7 * ease(pop * 3)),
        h = [52, 64, 117, 74][n],
        phi = [-0.23, 0.32, -0.5, 0.68][n] + (n % 2 ? 1 : -1) * sin(spin * 0.81) * 0.33;
      a.save();
      a.rotate(phi);
      ellipse(0, 0, r, h, n % 2 ? '#8dabff66' : '#f8c09f80');
      for (let j = 0; j < 2; j++) {
        let u = spin * (n % 2 ? -1 : 1) * (n + 1) + j * Math.PI + n;
        for (let k = 0; k < 32; k++) {
          let v = u - k * 0.03;
          a.globalAlpha = (1 - k / 32) * 0.6 * (1 - pop);
          line(
            r * cos(v),
            h * sin(v),
            r * cos(v - 0.032),
            h * sin(v - 0.032),
            n % 2 ? '#69acff' : '#fab88b',
            2 - k * 0.04,
          );
        }
        a.globalAlpha = 1 - pop;
        halo(r * cos(u), h * sin(u), 13, n % 2 ? '#41afff' : '#ff9b76');
        star(r * cos(u), h * sin(u), 6, '#ffffff');
      }
      a.restore();
    }
    a.restore();
    for (let n = 0; n < 5; n++)
      ellipse(
        0,
        318,
        65 + n * 19,
        9 + n * 3,
        gradient(-110, 300, 120, 328, '#7c64ff08', '#6fa9ff84', '#ed7aff50', '#744bea0a'),
        false,
        0,
        1.1,
      );
    halo(0, 242, 140, '#98bdff47');
    if (pop < 0.24) {
      let rot = spin + charge * 1.5,
        scale = (1 + 0.12 * sin(charge * Math.PI * 2) - 0.14 * charge) * (1 + pop * 2),
        y = 183 + sin(floatTime * 1.6) * 6;
      a.save();
      a.translate(0, y);
      a.scale(scale, scale);
      a.globalAlpha = 1 - unit(pop * 5);
      const pts: number[][] = [],
        faces: number[][][] = [],
        vtx = (r, u, y) => {
          let x = r * cos(u),
            z = r * sin(u),
            v = y * 0.96 + z * 0.28,
            q = 520 / (520 - (z * 0.96 - y * 0.28));
          return [x * q, v * q, z];
        };
      for (let i = 0; i < 6; i++) {
        let u = (i * tau) / 6 + rot;
        pts.push(vtx(65, u, -16));
        pts.push(vtx(52, u + 0.38, 25));
      }
      for (let i = 0; i < 6; i++) {
        let v = pts[2 * i],
          w = pts[(2 * i + 2) % 12],
          s = pts[2 * i + 1],
          p = pts[(2 * i + 3) % 12];
        faces.push([v, w, vtx(0, 0, -112)], [v, w, s], [w, s, p], [s, p, vtx(0, 0, 106)]);
      }
      let colors = ['#67e7ff', '#88afff', '#7867ff', '#bd83ff', '#ffd4ed', '#6859fa', '#9afffc', '#dfacff'];
      faces.sort((a, b) => a.reduce((n, p) => n + p[2], 0) - b.reduce((n, p) => n + p[2], 0));
      for (let f of faces) {
        let [x, y] = f[0],
          [u, v] = f[2],
          tint = Math.floor((f[0][0] + 80) / 20) % 8;
        poly(f, gradient(x, y, u, v, colors[tint], colors[(tint + 3) % 8], '#4736d4'), '#e8e8ffb0', 1.25);
      }
      a.globalCompositeOperation = 'lighter';
      halo(0, -7, 85, '#8278ffaf');
      halo(0, 0, 30, '#fffdfc');
      star(0, 0, 27, 'white');
      a.restore();
    }
    if (!pop && charge) {
      a.save();
      a.globalCompositeOperation = 'lighter';
      halo(0, 185, 210 * charge, 'rgba(170,170,255,' + charge ** 3 + ')');
      a.restore();
    }
  } else {
    ellipse(0, 295, 130, 18, '#9264b01c', true);
    for (let i = 0; i < 3; i++) ellipse(0, 291, 116 + 31 * i, 18 + i * 7, '#ffffffce', false, 0, 1.5);
    for (let i = 0; i < 6; i++) {
      let u = i * 1.6 + floatTime * 0.65;
      coin((i % 2 ? -1 : 1) * (170 + 50 * cos(u)), 72 + i * 39 + 16 * sin(u), 13 + i * 1.7, u);
    }
    function parcel(w: number, y: number, h: number, top: boolean) {
      let x = w * 0.62,
        v = w * 0.39,
        k = w * 0.215;
      a.lineJoin = 'round';
      poly(
        [
          [-x, y],
          [-x, y + h],
          [0, y + h + k],
          [0, y + k],
        ],
        gradient(-x, y, 0, y + h, top ? '#aa8dff' : '#9876fa', '#644ad6'),
        '#7359ce',
        1,
      );
      poly(
        [
          [0, y + k],
          [0, y + h + k],
          [v, y + h + k * 0.3],
          [v, y + k * 0.3],
        ],
        gradient(0, y, v, y + h, '#6950d4', '#452ba9'),
      );
      poly(
        [
          [-x, y],
          [-x + v, y - k * 0.7],
          [v, y + k * 0.3],
          [0, y + k],
        ],
        gradient(-x, y, v, y, '#deceff', '#9676ff'),
        '#efe1ff',
        1,
      );
      let gold = gradient(-x, y, v, y + h, '#fc9b32', '#fff2a2', '#ffb830', '#ffdc79');
      for (let [dx, dy] of [
        [-x, k * -1],
        [v, -0.7 * k],
      ])
        poly(
          [
            [dx * 0.39, y + k + dy * 0.39],
            [dx * 0.61, y + k + dy * 0.61],
            [dx * 0.61, y + k + dy * 0.61 + h],
            [dx * 0.39, y + k + dy * 0.39 + h],
          ],
          gold,
        );
      if (top) {
        let cx = (v - x) / 2,
          cy = y + k * 0.15;
        a.save();
        a.translate(cx, cy);
        for (let sign of [-1, 1]) {
          a.save();
          a.scale(sign, 1);
          a.beginPath();
          a.moveTo(0, 0);
          a.bezierCurveTo(45, -77, 80, 6, 0, 0);
          a.strokeStyle = gradient(5, -37, 16, 4, '#ffb62d', '#ffeca0', '#e98928');
          a.lineWidth = 13;
          a.stroke();
          a.restore();
        }
        ellipse(0, 0, 14, 10, gold, true);
        a.restore();
      }
    }
    a.save();
    a.translate(18, 179 + sin(floatTime * 2.4) * 5 + 12 * charge);
    a.rotate(sin(33 * charge) * 0.09 * charge * (1 - ease(pop * 6)));
    a.globalAlpha = 1 - ease((pop - 0.1) * 3);
    parcel(158, 0, 75, false);
    a.save();
    a.globalAlpha = 0.76;
    for (let k = 0; k < 7; k++)
      star([-83, -14, 10, 46, -24, -72, 42][k], [38, 65, 51, 42, 87, 63, 74][k], k % 2 ? 3 : 5, '#ffedc6');
    a.restore();
    halo(-15, 0, 80, '#fff1ab85');
    a.save();
    a.translate(95 * ease(pop * 2.7), -150 * ease(pop * 2.7) - charge * 9);
    a.rotate(ease(pop * 3) * 0.67);
    parcel(170, -32, 32, true);
    a.restore();
    a.restore();
  }
  if (pop > 0) {
    a.save();
    if (paid) a.globalCompositeOperation = 'lighter';
    halo(0, 184, 1 + burst * 290, paid ? '#e8c5ffde' : '#fff19a');
    if (paid)
      ellipse(
        0,
        188,
        330 * ease(pop * 2),
        155 * ease(pop * 2),
        'rgba(176,173,255,' + burst + ')',
        false,
        0,
        1 + burst * 2,
      );
    for (let i = 0; i < (paid ? 128 : 68); i++) {
      let u = i * 2.399,
        dist = (74 + seed(i + 43) * 340) * ease(pop * 1.47),
        x = cos(u) * dist,
        y = 180 + sin(u) * dist * 0.69 + pop * pop * 100;
      a.globalAlpha = 1 - unit((pop - 0.5) * 1.94);
      if (paid) line(x, y, x * (1 - 0.22 * burst), y - (y - 180) * 0.21 * burst, i % 2 ? '#ffb884' : '#88caff', 1.3);
      if (i % 5 === 0) star(x, y, 3 + 7 * seed(i), i % 2 ? '#ffcd69' : '#fff', pop * 3);
      else if (!paid && i % 7 === 0) coin(x, y, 14, u + pop * 6);
      else if (!paid) {
        a.save();
        a.translate(x, y);
        a.rotate(u + pop * 6);
        a.fillStyle = ['#d96d9b', '#886af1', '#efa82a'][i % 3];
        a.fillRect(0, 0, 6, 12);
        a.restore();
      }
    }
    a.restore();
  }
  a.restore();
}
