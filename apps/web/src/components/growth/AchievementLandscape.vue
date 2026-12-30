<template>
  <canvas ref="art" class="award-landscape" aria-hidden="true" />
</template>
<script setup lang="ts">
  import { ref, onMounted, onBeforeUnmount, watch } from 'vue';

  const props = defineProps<{ sheet?: boolean; violet: boolean }>();
  const art = ref<HTMLCanvasElement>();
  let resize: ResizeObserver | undefined;
  let theme: MutationObserver | undefined;

  // 静态插画，只在尺寸或配色改变时绘制。固定种子保持每次打开时的山形一致。
  onMounted(() => {
    if (!art.value || typeof ResizeObserver === 'undefined' || typeof Path2D === 'undefined') return;
    resize = new ResizeObserver(paint);
    resize.observe(art.value);
    theme = new MutationObserver(paint);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  });
  watch(() => props.violet, paint, { flush: 'post' });
  onBeforeUnmount(() => {
    resize?.disconnect();
    theme?.disconnect();
  });

  function paint() {
    const canvas = art.value;
    if (!canvas) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    canvas.width = w * 2;
    canvas.height = h * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const g = ctx;
    g.scale(2, 2);
    const sty = getComputedStyle(canvas),
      color = (name: string) => sty.getPropertyValue('--' + name).trim();
    const cx = w / 2,
      cy = h * (props.sheet ? 0.56 : 0.507),
      rad = h * (props.sheet ? 0.34 : 0.365);
    let seed = 3788;
    function rnd() {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    }
    const PI = Math.PI;
    function line(p: Path2D, col: string, opacity: number, size = 1) {
      g.globalAlpha = opacity;
      g.strokeStyle = col;
      g.lineWidth = size;
      g.stroke(p);
    }
    function fill(p: Path2D, col: string | CanvasGradient, opacity: number) {
      g.globalAlpha = opacity;
      g.fillStyle = col;
      g.fill(p);
    }
    // 放射线与同心环
    g.save();
    g.translate(cx, cy);
    for (let j = 0; j < 104; j++) {
      g.rotate((2 * PI) / 104);
      const p = new Path2D();
      p.moveTo(rad * 0.72, 0);
      p.lineTo(rad * (1.16 + rnd() * 0.31), 0);
      line(p, color('gold'), 0.065 + rnd() * 0.115, 0.65);
    }
    for (const [r, opacity, thick] of [
      [0.96, 0.52, 0.8],
      [1.015, 0.28, 0.65],
      [1.21, 0.2, 0.7],
    ]) {
      const p = new Path2D();
      p.arc(0, 0, rad * r, 0, 2 * PI);
      line(p, color('line'), opacity, thick);
    }
    g.restore();
    // 山脊、雾和远处的飞鸟
    for (let layer = 0; layer < 4; layer++) {
      const yBase = h * (0.44 + layer * 0.088),
        ridge = new Path2D();
      function elevation(x: number) {
        const t = x / w;
        return (
          yBase +
          h *
            (0.175 * Math.sin(t * PI) +
              0.025 * Math.sin(t * 26 + 1.8 * layer) +
              0.014 * Math.sin(t * 43 + layer * 4) +
              0.008 * Math.sin(t * 86 + layer)) +
          (rnd() - 0.5) * 2
        );
      }
      for (let x = 0; x < w + 2; x += 1.5) ridge.lineTo(x, elevation(x));
      line(ridge, color('line'), 0.33 + layer * 0.08, 0.8);
      const shape = new Path2D(ridge);
      shape.lineTo(w, h);
      shape.lineTo(0, h);
      shape.closePath();
      const wash = g.createLinearGradient(0, yBase, 0, yBase + h * 0.35);
      wash.addColorStop(0, color('land'));
      wash.addColorStop(1, color('mist'));
      fill(shape, wash, 0.16 + layer * 0.065);
      for (let j = 0; j < 26; j++) {
        const p = new Path2D();
        const x = rnd() * w,
          y = yBase + rnd() * h * 0.22;
        p.moveTo(x - 35, y);
        p.lineTo(x + 30 * rnd(), y);
        line(p, color('mist'), rnd() * 0.63, rnd() * 2);
      }
    }
    for (const [x, y, r] of [
      [-0.42, 0.43, 4],
      [-0.29, 0.28, 2.7],
      [-0.22, 0.425, 5.3],
      [0.254, 0.24, 4.6],
      [0.325, 0.435, 3.7],
      [0.21, 0.61, 3.7],
      [-0.32, 0.58, 2.6],
      [0.16, 0.12, 2],
    ]) {
      g.save();
      g.translate(cx + x * w, h * y);
      const p = new Path2D();
      p.moveTo(0, -r * 1.32);
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI) / 2;
        p.quadraticCurveTo(
          0.12 * r * (Math.cos(ang) + Math.sin(ang)),
          0.12 * r * (Math.sin(ang) - Math.cos(ang)),
          r * Math.cos(ang) * (k % 2 ? 1.32 : 1),
          r * Math.sin(ang) * (k % 2 ? 1.32 : 1),
        );
      }
      fill(p, color('gold'), 0.82);
      g.restore();
    }
    for (let k = 0; k < 40; k++) {
      const x = rnd() * w,
        y = (0.18 + rnd() * 0.53) * h;
      const p = new Path2D();
      p.arc(x, y, 0.4 + rnd() * 0.95, 0, PI * 2);
      fill(p, color('gold'), 0.3 + 0.52 * rnd());
    }
    for (const [x, y, r] of [
      [0.115, 0.36, 7],
      [0.153, 0.313, 5],
      [0.82, 0.34, 6],
      [0.856, 0.315, 4],
    ]) {
      const p = new Path2D();
      p.moveTo(x * w - r, y * h - 2);
      p.quadraticCurveTo(x * w - r * 0.2, y * h - 1, x * w, y * h + 2);
      p.quadraticCurveTo(x * w + 0.15 * r, y * h - 1, x * w + r, y * h - 3);
      line(p, color('meta'), 0.48, 0.95);
    }
  }
</script>
<style scoped>
  .award-landscape {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: var(--ui-layout-228, 228px);
    pointer-events: none;
    background:
      radial-gradient(ellipse 58% 78% at 50% 52%, var(--horizon), transparent 96%),
      linear-gradient(var(--sky), var(--mist) 87%);
    mask-image: linear-gradient(black 52%, transparent 99%);
  }
</style>
