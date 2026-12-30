/* 只负责码头局部绘制。鱼种、轮次与成功与否均来自结算，动画不能改变结果。 */
const FishingMotion = (() => {
  const pi = Math.PI,
    clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
    mix = (a, b, t) => a + (b - a) * t;
  const between = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)],
    smooth = (t) => ((t = clamp(t)), t * t * (3 - 2 * t));
  let current = null;
  const small = matchMedia('(prefers-reduced-motion: reduce)');
  const motion = () => (small.matches ? 0.1 : 1);
  const escapeAfter = GardenModel.RULES.reelWindowMs;
  const warnAt = 0.7;
  const levels = { 常见: 'common', 稀有: 'rare', 珍稀: 'epic', 传说: 'legend' };
  const setPose = (node, value) => node.setAttribute('transform', value);
  const silhouettes = {
    common: {
      length: 90,
      rate: 0.02,
      swing: 0.34,
      ink: '#043955',
      accent: '#a5ecf8',
      body: new Path2D(
        'M0 0 C-4 -11 -17 -16 -33 -15 Q-38 -20 -47 -20 L-42 -13 Q-62 -6 -76 -3 L-76 3 Q-62 6 -42 13 L-47 20 Q-38 20 -33 15 C-17 16 -4 11 0 0Z',
      ),
      tail: new Path2D('M3 -3 Q-8 -8 -20 -13 C-26 -9 -26 9 -20 13 Q-8 8 3 3Z'),
    },
    rare: {
      length: 122,
      rate: 0.014,
      swing: 0.42,
      ink: '#002a54',
      accent: '#80f4ff',
      body: new Path2D(
        'M0 0 C-11 -11 -21 -12 -31 -11 Q-41 -21 -57 -24 L-44 -10 Q-57 -5 -76 -2 L-76 2 Q-57 5 -44 10 L-57 24 Q-41 21 -31 11 C-21 12 -11 11 0 0Z',
      ),
      tail: new Path2D('M3 -2 Q-8 -6 -24 -21 Q-20 -7 -12 0 Q-20 7 -24 21 Q-8 6 3 2Z'),
    },
    epic: {
      length: 150,
      rate: 0.0105,
      swing: 0.26,
      ink: '#201853',
      accent: '#e4c4ff',
      body: new Path2D(
        'M0 0 Q-3 -13 -23 -14 Q-32 -30 -52 -35 L-44 -28 L-61 -29 L-48 -22 L-66 -21 L-50 -16 L-64 -10 L-50 -10 Q-66 -5 -76 -4 L-76 4 Q-66 5 -50 10 L-64 10 L-50 16 L-66 21 L-48 22 L-61 29 L-44 28 L-52 35 Q-32 30 -23 14 Q-3 13 0 0Z',
      ),
      tail: new Path2D('M3 -4 Q-8 -8 -19 -15 Q-27 -11 -24 -6 Q-29 0 -24 6 Q-27 11 -19 15 Q-8 8 3 4Z'),
    },
    legend: {
      length: 194,
      rate: 0.0072,
      swing: 0.38,
      ink: '#051e39',
      accent: '#ffe39a',
      body: new Path2D(
        'M0 0 Q0 -10 -7 -12 Q-16 -15 -28 -13 Q-33 -23 -46 -25 L-40 -11 Q-52 -7 -60 -6 L-67 -10 L-65 -5 L-76 -2 L-76 2 L-65 5 L-67 10 L-60 6 Q-52 7 -40 11 L-46 25 Q-33 23 -28 13 Q-16 15 -7 12 Q0 10 0 0Z',
      ),
      tail: new Path2D('M3 -2 C-7 -3 -12 -13 -24 -17 Q-16 -7 -15 0 Q-16 7 -24 17 C-12 13 -7 3 3 2Z'),
    },
  };
  function silhouette(ctx, kind, angle, len, alpha, clock, power) {
    const model = silhouettes[kind];
    const k = len / 100,
      beat = clock * model.rate,
      stroke = Math.sin(beat);
    ctx.save();
    ctx.rotate(angle);
    ctx.scale(k, k);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = model.ink;
    ctx.fill(model.body);
    ctx.save();
    ctx.translate(-75, 0);
    ctx.rotate(stroke * model.swing * power);
    ctx.fill(model.tail);
    ctx.restore();
    ctx.lineCap = 'round';
    const width = kind === 'common' ? 13 : kind === 'rare' ? 10 : 13;
    const wave = (0.5 + 0.5 * Math.cos(beat * 0.62)) * power;
    for (const flank of [-1, 1]) {
      ctx.save();
      ctx.scale(1, flank);
      ctx.strokeStyle = model.accent;
      ctx.globalAlpha = alpha * (kind === 'common' ? 0.18 : 0.48 + 0.16 * wave);
      ctx.lineWidth = kind === 'common' ? 1 : 1.45;
      ctx.beginPath();
      ctx.moveTo(-6, -width * 0.53);
      ctx.quadraticCurveTo(-13, -width, -25, -width * 0.86);
      ctx.stroke();
      if (kind === 'epic') {
        ctx.globalAlpha = alpha * (0.55 + 0.2 * wave);
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(-27 - i * 4, -11 + i);
          ctx.quadraticCurveTo(-34 - i * 4, -23 + i * 5, -46 - 5 * i, -30 + 6 * i);
          ctx.stroke();
        }
      }
      if (kind === 'legend') {
        ctx.fillStyle = model.accent;
        for (let i = 0; i < 7; i++) {
          ctx.globalAlpha = alpha * (0.6 + 0.24 * Math.sin(beat * 0.7 + i) * power);
          ctx.beginPath();
          ctx.arc(-13 - i * 6, -5.4 - (i % 2) * 2.8 + i * 0.36, 1.08 - i * 0.057, 0, pi * 2);
          ctx.fill();
        }
      }
      if (kind !== 'common') {
        const reach = kind === 'epic' ? 36 : 27;
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = alpha * (0.48 + 0.18 * wave);
        ctx.beginPath();
        ctx.moveTo(-9, -width - 3);
        ctx.bezierCurveTo(-28, -width - 5, -35, -reach - 4 * wave, -70 - wave * 7, -reach - 2);
        ctx.stroke();
        if (kind !== 'rare') {
          ctx.lineWidth = 0.92;
          ctx.globalAlpha = alpha * (0.36 + 0.12 * wave);
          ctx.beginPath();
          ctx.moveTo(-45, -reach - 6);
          ctx.quadraticCurveTo(-67, -reach - 10, -89, -reach - 4);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }
  const tugs = [
    [0.135, 0.153, 0.22],
    [0.346, 0.131, 0.34],
    [0.508, 0.112, 0.44],
    [0.635, 0.119, 0.72],
    [0.781, 0.087, 0.78],
    [0.869, 0.076, 0.92],
    [0.947, 0.145, 1],
  ];
  function strain(u) {
    let force = 0;
    for (const [start, span, power] of tugs) {
      const a = (u - start) / span;
      if (a >= 0 && a < 1) force += power * smooth(a / 0.28) * (1 - smooth((a - 0.34) / 0.66));
    }
    return force;
  }

  function create(pond, round) {
    current?.stop();
    const mode = levels[round.quality] || 'common';
    const heavy = () => round.count > 1;
    const canvas = document.createElement('canvas');
    canvas.className = 'fishing-water';
    canvas.setAttribute('aria-hidden', 'true');
    const pen = canvas.getContext('2d');
    let g, unit, sy, mask, compact, spot, home, firstFrame, runEnd, fish;
    let phase = '',
      time = 0,
      stamp = 0,
      started = 0,
      frame = 0,
      duration = 0,
      previousSide = 1;
    let waterBottom = 0;
    let resistedAt = -500,
      pulls = round.index - 1;
    // 普通影子也可能空竿，提前复用水族渲染器中裁好的普通鱼。
    if (!heavy())
      FishMotion.portrait('blue').then(
        (image) => {
          fish = image;
        },
        () => {},
      );
    const hanging = () => GardenCourtyard.hanging(g);
    const sign = () => (spot[0] > g.center[0] * 0.45 + g.w * 0.275 ? -1 : 1);
    const constrain = (x, y) => GardenCourtyard.landing(x, y, g);
    function resize(next) {
      const prev = g;
      pond = next;
      compact = document.documentElement.classList.contains('light-note-mobile-rendering');
      const data = GardenCourtyard.fishingGeometry(compact);
      if (!data.view) return;
      g = { ...data, w: data.view[0], h: data.view[1] };
      const svg = pond.querySelector('.pond-art'),
        m = svg.getScreenCTM();
      if (!m || !m.a || !m.d) return;
      unit = Math.abs(m.a);
      sy = Math.abs(m.d);
      // 极窄或超宽构图下，水域原画的底部可能在视口外。
      waterBottom = Math.min(g.h, (innerHeight - m.f) / sy);
      if (canvas.parentNode !== pond) pond.prepend(canvas);
      const scale = Math.min(devicePixelRatio || 1, 2);
      const width = Math.round(g.w * unit * scale),
        height = Math.round(g.h * sy * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      if (pen) pen.setTransform(canvas.width / g.w, 0, 0, canvas.height / g.h, 0, 0);
      const [ox, oy] = g.origin;
      setPose(pond.querySelector('.rod-mount'), `translate(${ox} ${oy}) scale(${g.mountScale})`);
      setPose(pond.querySelector('.float-size'), `scale(${1 / unit} ${1 / sy})`);
      const map = (p) => constrain((p[0] / prev.w) * g.w, (p[1] / prev.h) * g.h);
      if (!prev) {
        spot = constrain(...(pond.dataset.landing?.split(',').map(Number) || g.center));
        home = spot;
      } else if (g.h !== prev.h || g.origin[0] !== prev.origin[0]) {
        spot = map(spot);
        home = map(home);
        if (runEnd) runEnd = map(runEnd);
        if (firstFrame) firstFrame.p = map(firstFrame.p);
      }
      pond.dataset.landing = home.join(',');
      mask = new Path2D();
      if (g.region) {
        g.region.forEach(([x, y], i) => (i ? mask.lineTo(x, y) : mask.moveTo(x, y)));
        mask.closePath();
      } else mask.rect(0, 0, g.w, g.h);
    }
    function gear(at, force = 0, lift = 0, bend = 0, depth = 0) {
      const [, ty, , y] = GardenCourtyard.drawGear(
        pond,
        g,
        unit,
        sy,
        at,
        force * motion(),
        lift * motion(),
        bend * motion(),
        depth,
      );
      if (phase !== 'bite' && phase !== 'rest') return;
      const u = time / escapeAfter;
      if (u < warnAt) return;
      // 靠近浮漂的一段逐渐从琥珀变为红色，仍能看到原来的钓线。
      const heat = smooth((u - 0.767) / 0.092);
      const gradient = pen.createLinearGradient(0, Math.max(ty, y - 87 / unit), 0, y);
      gradient.addColorStop(0, 'rgba(255,161,43,0)');
      gradient.addColorStop(0.55, 'rgb(255,' + Math.round(mix(160, 78, heat)) + ',48)');
      gradient.addColorStop(1, 'rgb(255,' + Math.round(mix(125, 46, heat)) + ',34)');
      pen.save();
      pen.globalAlpha = smooth((u - warnAt) / 0.065);
      pen.lineWidth = (2 + heat * 0.4 + strain(u) * motion() * 0.62) / unit;
      pen.lineCap = 'round';
      pen.strokeStyle = gradient;
      pen.stroke(new Path2D(pond.querySelector('.fishing-line').getAttribute('d')));
      pen.restore();
    }
    function oval(p, w, h, col, alpha, stroke = 0, rot = 0) {
      pen.globalAlpha = clamp(alpha);
      pen.beginPath();
      pen.ellipse(...p, w, h, rot, 0, pi * 2);
      if (stroke) {
        pen.strokeStyle = col;
        pen.lineWidth = stroke;
        pen.stroke();
      } else {
        pen.fillStyle = col;
        pen.fill();
      }
      pen.globalAlpha = 1;
    }
    function ripples(p, t, strength = 1) {
      if (t < 0 || t > 1) return;
      const a = 1 - t,
        r = (13 + 109 * (1 - a * a)) * strength;
      oval(p, r, r * 0.28, '#058eae', a * 0.58, 4);
      oval([p[0], p[1] - 1], r, r * 0.28, '#defeff', a, 2.6);
    }
    function splash(p, t, power = 1, ripple = true) {
      if (t < 0 || t > 1) return;
      if (ripple) ripples(p, t, power);
      if (small.matches) return;
      const n = 20;
      for (let i = 0; i < n; i++) {
        const u = t * (1.02 + (0.44 * (i % 5)) / 5);
        if (u >= 1) continue;
        const dx = (i % 2 ? 1 : -1) * (25 + 87 * (0.5 + 0.5 * Math.cos(34 * i)));
        const dy = 21 + 74 * (0.5 + 0.5 * Math.cos(9 * i));
        const x = p[0] + dx * power * u,
          y = p[1] - (dy * 3.8 * u * (1 - u) + Math.sin(i * 5) * 12 * u) * power;
        const size = (1.35 + (i % 4) * 0.8) * power;
        oval([x, y], size, size * (2.4 - 1.6 * u), '#86e7ff', (1 - u * u) * 0.91, 0, Math.atan2(dx, dy * (1 - 2 * u) * 3.8));
        oval([x - 0.7, y - 1], size * 0.65, size * 0.96, '#f4ffff', 1 - u * u);
      }
    }
    function shade(p, angle, amount, scale = 1) {
      if (amount <= 0) return;
      const model = silhouettes[mode];
      const len = model.length * scale * clamp(0.49 / unit, 0.82, compact ? 1.36 : 1.22);
      const strength = small.matches ? 0 : phase === 'run' || phase === 'escape' ? 1.2 : phase === 'rest' ? 0.6 : 1;
      const clock = small.matches ? 0 : stamp;
      pen.save();
      pen.clip(mask);
      pen.translate(...p);
      const room = waterBottom - p[1];
      const tilt = clamp((len * 0.37 - room) / len, 0, 0.28);
      const angleInWater = angle + Math.cos(angle) * tilt;
      silhouette(pen, mode, angleInWater, len, clamp(amount * 1.34), clock, strength);
      pen.restore();
    }
    function bubbles(p, t, amount) {
      if (small.matches) return;
      for (let i = 0; i < 7; i++) {
        const u = (t / 640 + i * 0.198) % 1;
        const x = p[0] + Math.sin(i * 21.61 + u) * 38,
          y = p[1] + 13 - 27 * u;
        oval([x, y], 2 + (i % 4), 2 + (i % 4), '#caffff', Math.sin(u * pi) * amount, 1.5);
      }
    }
    function flight(s, t) {
      const [x, y] = hanging();
      return [mix(x, s[0], 1 - (1 - t) ** 2), mix(y, s[1], t * t)];
    }
    function floatCast(t) {
      const p = small.matches ? spot : flight(spot, t);
      gear(p, 0, 0, 0, 0);
      oval(spot, 21, 6.6, '#f0ffff', 0.86 * (1 - t), 2);
    }
    function swim(t) {
      const side = sign(),
        a = clamp((t - 115) / 1160);
      const u = small.matches
        ? 1
        : mode === 'rare'
          ? 0.62 * smooth(a / 0.52) + 0.38 * smooth((a - 0.58) / 0.42)
          : mode === 'legend'
            ? 1 - (1 - a) ** 1.55
            : mode === 'epic'
              ? smooth(a)
              : smooth((a - 0.09) / 0.86);
      const distance = Math.min(g.w * 0.34, mode === 'legend' ? 258 : 310);
      const arc = mode === 'rare' ? 19 : mode === 'epic' ? 39 : mode === 'legend' ? 33 : 22;
      const p = constrain(spot[0] + side * (distance * (1 - u) + 6), spot[1] + arc * Math.sin(pi * u) + 6);
      const slope = (mode === 'legend' ? 0.105 : mode === 'epic' ? 0.21 : 0.16) * Math.sin(pi * 2 * u);
      const angle = (side === 1 ? pi : 0) - slope * side;
      shade(p, angle, 0.45 * smooth((t - 155) / 530), 0.88 + 0.12 * u);
      const tap1 = clamp((t - 926) / 224),
        tap2 = clamp((t - 1310) / 239);
      const dip = 0.115 * Math.sin(pi * tap1) + 0.18 * Math.sin(pi * tap2);
      const b = [spot[0] + side * 18 * dip * motion(), spot[1] + Math.sin(t * 0.009) * 1.2 * motion()];
      gear(b, 0.16 * dip, 0, Math.sin(t * 0.008) * 3, dip);
      splash(spot, t / 575, 0.48);
      ripples(spot, (t - 920) / 410, 0.25);
      ripples(spot, (t - 1300) / 350, 0.32);
      if (t > 1070) bubbles(spot, t, 0.24);
    }
    function pose() {
      const u = clamp(time / escapeAfter),
        rest = phase === 'rest';
      const side = rest ? previousSide : sign();
      const pressure = smooth((u - 0.26) / 0.68),
        lunge = smooth((u - 0.883) / 0.117);
      const strike = smooth(time / 116) * (1 - smooth((time - 178) / 258));
      const recoil = smooth((time - 282) / 145) * (1 - smooth((time - 427) / 204));
      const effort = small.matches ? pressure * 0.44 : strain(u);
      const weight = mode === 'legend' ? 1.17 : heavy() ? 1.05 : 0.92;
      const load = pressure * 0.32 + effort * 0.64 + lunge * 0.18;
      const breath = Math.sin(u * (18 + 19 * u)) * (rest ? 0.032 : 0.048) * motion();
      const base = rest ? 0.08 + 0.095 * smooth(time / 115) : 0.23 * smooth(time / 96);
      const depth = clamp(base + breath + strike * 0.89 + load * 0.74 - 0.16 * recoil, 0, 0.98);
      const pull = clamp((base * 0.83 + strike * 1.04 + load + breath - 0.24 * recoil) * weight, 0, 1.57);
      const bend = rest ? side * 14 * smooth((time - 309) / 200) * (1 - smooth(load / 0.55)) : 0;
      const drift = (2 + pressure * 6) * Math.sin(u * (14 + 9 * u)) * smooth(time / 350);
      const dx = side * (drift + weight * (effort * 11 + strike * 5 + lunge * 24)) * motion();
      const x = clamp(spot[0] + dx, 26, g.w - 26);
      const y = spot[1] + (2 * Math.sin(u * 31) + 3 * effort) * motion();
      return { p: [x, y], depth, pull, bend, pressure, effort, side };
    }
    function biteWake(p, age, strength) {
      if (age < 0 || age > 1) return;
      const r = (15 + 108 * (1 - (1 - age) ** 1.85)) * strength;
      const h = r * 0.288,
        alpha = 1 - smooth((age - 0.19) / 0.81);
      const width = clamp(2 / unit, 2.8, 5.5) * (1 - 0.58 * age);
      oval([p[0], p[1] + 2], r, h, '#075979', alpha * 0.64, width + 2.1);
      oval(p, r, h, '#ddffff', alpha * 0.94, width);
      if (small.matches) return;
      pen.save();
      pen.translate(...p);
      pen.strokeStyle = '#fffceb';
      pen.lineWidth = width * 1.28;
      pen.lineCap = 'round';
      pen.globalAlpha = alpha;
      for (let i = 0; i < 5; i++) {
        const a = i * 1.27 + 0.16 * age;
        pen.beginPath();
        pen.ellipse(0, 0, r, h, 0, a, a + 0.25 + 0.08 * (i % 3));
        pen.stroke();
      }
      pen.restore();
    }
    function onLine() {
      const rest = phase === 'rest',
        u = clamp(time / escapeAfter);
      const { p, depth, pull, bend, pressure, effort, side } = pose();
      const face = (rest ? side : -side) === 1 ? 0 : pi;
      const rhythm = mode === 'legend' ? 10 : mode === 'epic' ? 15 : mode === 'rare' ? 24 : 31;
      const sweep = (0.095 + pressure * 0.17) * Math.sin(u * (rhythm + 15 * u)) * motion();
      shade([p[0], p[1] + 8], face + sweep, 0.45 + effort * 0.12);
      gear(p, pull, 0, bend, depth);
      splash(spot, (time - 88) / 502, heavy() ? 0.93 : 0.78, false);
      biteWake(spot, (time - 92) / 1080, heavy() ? 1.13 : 1.02);
      biteWake(spot, (time - 325) / 930, 0.82);
      for (const [start, span, power] of tugs) {
        const elapsed = (u - start) / span;
        if (elapsed < 0.17 || elapsed > 1.38) continue;
        const age = (elapsed - 0.17) / 1.21;
        if (power < 0.55 || small.matches) ripples(p, age, 0.49 + power * 0.59);
        else splash(p, age, power * (heavy() ? 0.92 : 0.72));
      }
      if (!rest || pressure > 0.02) bubbles(p, time, (rest ? 0 : 0.26) + 0.35 * pressure + 0.27 * effort);
    }
    function rushPoint(t) {
      const u = smooth((t - 0.045) / 0.875);
      const a = between(firstFrame.p, runEnd, u);
      const bounce = Math.sin(pi * u);
      const x = a[0] + previousSide * Math.sin(pi * 2.5 * u) * bounce * 14;
      const level = constrain(x, a[1] + bounce * 43);
      // 通过标定过的水面避让栈桥，向下留出浮漂吃水空间。
      level[1] = Math.max(level[1], Math.min(waterBottom - 25, a[1] + bounce * 35));
      return between(a, level, Math.min(1, bounce * 5));
    }
    function rush(t) {
      const wave = smooth(t / 0.19) * (1 - smooth((t - 0.74) / 0.26));
      const pos = small.matches ? between(spot, runEnd, smooth(t)) : rushPoint(t);
      const turn = smooth(t / 0.22);
      const start = previousSide === 1 ? pi : 0;
      const power = wave * (mode === 'legend' ? 1.39 : 1.12);
      const resistance = Math.sin(pi * clamp((time - resistedAt) / 246)) * wave;
      const flex = power * (1 + 0.15 * Math.sin(t * 6 * pi)) + firstFrame.pull * (1 - turn) + resistance * 0.38;
      const tension = 0.08 + 0.43 * wave + 0.07 * wave * Math.sin(pi * t * 8);
      const depth = mix(firstFrame.depth, tension, turn);
      if (!small.matches) {
        pen.save();
        pen.lineCap = 'round';
        for (const flank of [-1, 1]) {
          for (let j = 1; j <= 8; j++) {
            const prev = t - j * 0.019;
            if (prev < 0) break;
            const a = rushPoint(prev),
              b = rushPoint(prev + 0.019);
            pen.globalAlpha = wave * (9 - j) * 0.11;
            pen.lineWidth = 5.2 - j * 0.42;
            pen.strokeStyle = '#e5ffff';
            pen.beginPath();
            pen.moveTo(a[0], a[1] + flank * (4 + j * 2.6));
            pen.lineTo(b[0], b[1] + flank * (4 + (j - 1) * 2.6));
            pen.stroke();
          }
        }
        pen.restore();
      }
      const swingUp = firstFrame.p[1] > g.h - 116;
      const angle = start + (swingUp ? -1 : 1) * previousSide * pi * turn + Math.sin(t * 13) * 0.12 * motion();
      shade([pos[0], pos[1] + 8], angle, 0.53 * (1 - 0.42 * Math.sin(pi * turn)));
      gear(pos, flex, 0.21 * wave, firstFrame.bend * (1 - turn), depth);
      splash(spot, t / 0.31, mode === 'legend' ? 0.63 : 0.48, false);
      bubbles(pos, time, 0.82 * wave);
    }
    function battle(t) {
      const { p, depth, pull } = firstFrame;
      const curve = Math.sin(pi * t),
        wobble = curve * Math.sin((heavy() ? 4.4 : 2.6) * pi * t);
      const d = sign() * wobble * (heavy() ? 51 : 26) * motion();
      const x = mix(p[0], spot[0], t) + d,
        y = mix(p[1], spot[1], t) + curve * 10;
      const f = clamp(mix(pull, 0, t) + (0.88 * curve + 0.38 * wobble), 0, 1.6);
      const side = heavy() ? previousSide : -sign();
      shade([x, y + 7], (side === 1 ? 0 : pi) + wobble * 0.28 * motion(), 0.48 * (1 - smooth((t - 0.68) / 0.32)));
      gear([x, y], f, 0.51 * t, firstFrame.bend * (1 - smooth(t / 0.18)), mix(depth, 0.95, t));
      ripples([x, y], t, 0.95);
      bubbles([x, y], time, 0.8);
      splash(spot, (t - 0.12) / 0.74, heavy() ? 0.8 : 0.46);
      if (heavy()) splash([x, y], (t - 0.59) / 0.5, 0.55);
    }
    function escape(t) {
      const side = sign(),
        u = smooth(t / 0.58);
      const release = firstFrame?.p || spot;
      const p = constrain(release[0] + side * u * g.w * 0.39, release[1] + 33 * Math.sin(pi * u));
      const angle = side === 1 ? 0 : pi;
      if (!small.matches) shade(p, angle + (pulls && previousSide === side ? 0 : pi * (1 - smooth(t / 0.22))), 0.49 * (1 - u));
      ripples(release, t * 1.65, 0.61);
      bubbles(p, time, 0.65 * (1 - u));
      splash(release, t * 2.3, 0.79);
      const v = smooth((t - 0.28) / 0.72),
        b = between(firstFrame?.p || spot, hanging(), v);
      const snap = 1 - smooth(t / 0.17);
      b[1] -= 32 * Math.sin(pi * v) * motion();
      gear(
        b,
        (firstFrame?.pull || 0) * snap,
        0.25 * Math.sin(v * pi),
        18 * Math.sin(v * pi),
        (firstFrame?.depth || 0) * snap + 0.23 * Math.sin(pi * clamp(t * 7)),
      );
    }
    function freeHook(top, point, tilt, opacity) {
      if (opacity <= 0) return;
      pen.save();
      pen.globalAlpha = clamp(opacity);
      pen.lineCap = 'round';
      pen.lineJoin = 'round';
      pen.beginPath();
      pen.moveTo(...top);
      pen.lineTo(...point);
      pen.strokeStyle = '#fff9de';
      pen.lineWidth = 1.25 / unit;
      pen.stroke();
      pen.translate(...point);
      pen.rotate(tilt);
      const k = clamp(0.88 / unit, 0.95, 1.8);
      pen.scale(k, k);
      pen.beginPath();
      pen.moveTo(0, 0);
      pen.lineTo(0, 7);
      pen.bezierCurveTo(0, 14, 10, 14, 10, 6);
      pen.lineTo(8, 8);
      pen.lineWidth = 3.3;
      pen.strokeStyle = '#463c26';
      pen.stroke();
      pen.lineWidth = 1.6;
      pen.strokeStyle = '#fff2bc';
      pen.stroke();
      pen.restore();
    }
    function jumpingFish(center, w, angle, side, tail, water, opacity) {
      if (opacity <= 0) return;
      if (!fish?.width) {
        shade(center, (side === 1 ? 0 : pi) + angle * side, opacity * 0.75, 1.08);
        return;
      }
      const h = (w * fish.height) / fish.width;
      pen.save();
      pen.beginPath();
      pen.rect(0, 0, g.w, water + 2);
      pen.clip();
      pen.translate(...center);
      pen.scale(side, 1);
      pen.rotate(angle);
      pen.globalAlpha = opacity;
      const joint = 0.215,
        axis = (joint - 0.5) * w;
      pen.save();
      pen.translate(axis, 0);
      pen.rotate(tail);
      pen.drawImage(fish, 0, 0, fish.width * joint + 3, fish.height, -joint * w, -h * 0.5, w * joint + (3 * w) / fish.width, h);
      pen.restore();
      pen.drawImage(fish, joint * fish.width, 0, (1 - joint) * fish.width, fish.height, axis, -h * 0.5, (1 - joint) * w, h);
      pen.restore();
    }
    function breakaway(t) {
      const smallMove = small.matches,
        dir = sign(),
        mobile = compact;
      const w = clamp(56 / unit, 92, 162);
      const startX = clamp(spot[0] - dir * 0.25 * w, w * 0.56, g.w - w * 0.56);
      const kick = 0.405,
        leave = 0.59;
      const endX = clamp(startX + dir * (smallMove ? 0.24 : mobile ? 1.06 : 1.32) * w, 24, g.w - 24);
      const landing = constrain(endX, Math.max(spot[1], constrain(endX, 0)[1] + 18));
      const u = clamp(t / leave),
        after = clamp((u - kick) / (1 - kick));
      const h = smallMove ? 56 : Math.min(180, g.h * 0.31);
      function path(a) {
        const post = clamp((a - kick) / (1 - kick));
        const cross = 0.09 * a + 0.91 * post;
        const x = mix(startX, landing[0], cross);
        const water = mix(spot[1], landing[1], cross);
        const y = water + w * 0.385 - h * 4 * a * (1 - a);
        const pitch = smallMove
          ? -0.24 + 0.6 * post
          : -0.87 +
            0.16 * Math.sin(a * 12) +
            1.48 * smooth((a - 0.35) / 0.5) +
            0.27 * Math.sin((a - 0.38) * 29) * Math.sin(a * pi);
        return { x, y, water, pitch, mouth: [x + dir * w * 0.455 * Math.cos(pitch), y + w * 0.455 * Math.sin(pitch)] };
      }
      const body = path(u),
        root = after ? path(kick) : body;
      const emerge = smooth(u / 0.15);
      const apex = between(spot, root.mouth, emerge);
      const leader = (smallMove ? 19 : 33) * emerge;
      const pull = [apex[0], apex[1] - leader];
      const loose = clamp((t - leave * kick) / (1 - leave * kick));
      const fade = smooth((loose - 0.09) / 0.91);
      const rod = between(pull, hanging(), fade);
      const pop = smallMove ? 0 : Math.sin(Math.min(1, loose / 0.37) * pi) * Math.exp(-loose * 2.2);
      rod[1] -= 109 * pop;
      rod[0] -= dir * motion() * (39 * pop + 22 * Math.sin(loose * pi * 4) * Math.sin(pi * loose) * (1 - loose));
      const flex = 0.47 * emerge * (1 - smooth(loose / 0.11));
      const lift = 0.51 * (1 - fade) + 0.63 * pop;
      gear(rod, flex, lift, dir * 24 * pop, 0.95 * (1 - emerge));
      const hookSwing = motion() * dir * 0.84 * Math.sin(loose * pi * 5) * Math.exp(-loose * 2.8);
      const hookTip = [rod[0] + leader * Math.sin(hookSwing), rod[1] + leader * Math.cos(hookSwing)];
      freeHook(rod, hookTip, -hookSwing, emerge * (1 - smooth((loose - 0.64) / 0.32)));
      if (u < 1) {
        const air = Math.sin(pi * u);
        const tail =
          motion() * (0.15 * Math.sin(u * 21) + 0.47 * Math.sin((u - kick) * 36) * Math.exp(-Math.abs(u - kick) * 8));
        oval([body.x, body.water], w * 0.4, 7, '#063d56', 0.28 * air);
        jumpingFish([body.x, body.y], w, body.pitch, dir, tail, body.water, clamp(u * 14));
        if (!smallMove) {
          for (let i = 0; i < 7; i++) {
            const k = u - (0.13 + i * 0.044);
            if (k <= 0 || k > 0.35) continue;
            const y = body.y + 25 + 1000 * k * k;
            if (y < body.water) oval([body.x - dir * (w * 0.27 + i * 2 + 30 * k), y], 1.9, 3.4, '#e0fbff', 1 - k / 0.35);
          }
        }
      }
      if (t > leave && !smallMove) {
        const swim = clamp((t - leave) / (1 - leave));
        const p = constrain(landing[0] + dir * (w * 0.27 + swim * g.w * 0.24), landing[1] + 22 * Math.sin(pi * swim));
        shade(p, (dir === 1 ? 0 : pi) + dir * 0.21 * Math.sin(swim * pi), 0.5 * (1 - smooth(swim)), 0.97);
        bubbles(p, time, 0.68 * (1 - swim));
      }
      splash(spot, t / 0.41, 0.9);
      splash(landing, (t - 0.51) / 0.435, 1.07);
      ripples(landing, (t - 0.595) / 0.4, 0.78);
    }

    function draw(now) {
      if (!g || !pond.isConnected || !phase || document.hidden) return;
      stamp = now;
      time = Math.max(0, now - started);
      const t = clamp(time / duration);
      if (!pen) {
        GardenCourtyard.drawGear(pond, g, unit, sy, spot, 0, 0, 0, phase === 'bite' || phase === 'rest' ? 0.5 : 0);
        return;
      }
      pen.clearRect(0, 0, g.w, g.h);
      switch (phase) {
        case 'cast':
          floatCast(t);
          break;
        case 'wait':
          swim(1600 * t);
          break;
        case 'bite':
        case 'rest':
          onLine();
          break;
        case 'run':
          rush(t);
          break;
        case 'pull':
          battle(t);
          break;
        case 'breakaway':
          breakaway(t);
          break;
        case 'escape':
          escape(t);
          break;
        case 'land': {
          const p = between(spot, hanging(), smooth(t));
          gear(p, 0, 0.51 * (1 - t), 0, 0.95 * (1 - t));
          splash(spot, t, heavy() ? 1 : 0.7);
          break;
        }
      }
    }
    function tick(now) {
      frame = 0;
      if (document.hidden || !pond.isConnected) return;
      draw(now);
      if (time < duration) frame = requestAnimationFrame(tick);
    }
    function play(next, ms, elapsed = 0) {
      if (phase === 'bite' || phase === 'rest') {
        time = clamp(performance.now() - started, 0, escapeAfter);
        firstFrame = pose();
      }
      if (next === 'run') {
        // 刷新可能从挣扎中途开始，按当前落点恢复牵引。
        if (!firstFrame) firstFrame = { p: spot, depth: 0.3, pull: 0.7, bend: 0 };
        previousSide = phase === 'rest' ? -previousSide : sign();
        pulls++;
        const x = spot[0] + previousSide * g.w * (mode === 'legend' ? 0.39 : 0.31);
        // 避开岸边与屏幕底部，停下时留出鱼尾和水花的位置。
        const near = constrain(x, 0);
        const y = Math.min(waterBottom - 55, Math.max(near[1] + 40, spot[1] - 35));
        runEnd = constrain(near[0], y);
        resistedAt = -500;
      }
      if (next === 'rest') {
        if (runEnd) spot = runEnd;
        else previousSide = -sign();
      }
      phase = next;
      duration = Math.max(1, ms);
      started = performance.now() - elapsed;
      cancelAnimationFrame(frame);
      tick(performance.now());
    }
    function stop() {
      if (current !== api) return;
      current = null;
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', resume);
      canvas.remove();
    }
    function resume() {
      cancelAnimationFrame(frame);
      if (!document.hidden) tick(performance.now());
    }
    const api = {
      play,
      stop,
      resist() {
        if (phase === 'run' && time - resistedAt > 300) resistedAt = time;
      },
      resize(next) {
        resize(next);
        resume();
      },
    };
    current = api;
    resize(pond);
    document.addEventListener('visibilitychange', resume);
    return api;
  }
  return { create, resize: (pond) => current?.resize(pond) };
})();
