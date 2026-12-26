<template>
  <div class="landing-scene" aria-hidden="true">
    <svg viewBox="0 0 2400 560" preserveAspectRatio="xMidYMax slice">
      <defs>
        <linearGradient
          v-for="layer in LAYERS"
          :id="`${id}-${layer.name}`"
          :key="layer.name"
          gradientUnits="userSpaceOnUse"
          x1="0"
          :y1="layer.top"
          x2="0"
          :y2="layer.bottom"
        >
          <stop :style="{ stopColor: `var(--landing-ridge-${layer.name})` }" />
          <stop offset="1" :style="{ stopColor: 'var(--landing-mist)', stopOpacity: layer.fade }" />
        </linearGradient>
        <radialGradient v-if="sun" :id="`${id}-sun`">
          <stop :style="{ stopColor: 'var(--landing-sun-glow)', stopOpacity: 'var(--landing-sun-strength)' }" />
          <stop offset="1" :style="{ stopColor: 'var(--landing-sun-glow)', stopOpacity: 0 }" />
        </radialGradient>
      </defs>
      <template v-if="sun">
        <circle cx="1770" cy="205" r="150" :fill="`url(#${id}-sun)`" />
        <circle cx="1770" cy="205" r="30" style="fill: var(--landing-sun)" />
      </template>
      <path v-for="layer in LAYERS" :key="layer.name" :d="layer.path" :fill="`url(#${id}-${layer.name})`" />
    </svg>
  </div>
</template>

<script lang="ts">
  /** 固定种子的脊线噪声：每次渲染、预渲染与客户端接管得到的山形都一致。 */
  function createNoise(seed: number) {
    const values: number[] = [];
    let state = seed;
    for (let i = 0; i < 400; i++) values.push((state = (state * 16807) % 2147483647) / 2147483647);
    return (x: number) => {
      const index = Math.floor(x);
      const offset = x - index;
      const eased = offset * offset * (3 - 2 * offset);
      return values[index % 400] * (1 - eased) + values[(index + 1) % 400] * eased;
    };
  }

  function ridgePath(seed: number, base: number, height: number, wavelength: number) {
    const noise = createNoise(seed);
    const points: string[] = [];
    for (let x = 0; x <= 2400; x += 10) {
      let elevation = 0;
      let total = 0;
      let weight = 1;
      let frequency = 1 / wavelength;
      for (let octave = 0; octave < 3; octave++) {
        elevation += weight * (1.03 - Math.sqrt((2 * noise(x * frequency + octave * 37) - 1) ** 2 + 0.03));
        total += weight;
        weight *= 0.26;
        frequency *= 2.1;
      }
      points.push(`${x} ${(base - height * (elevation / total) ** 1.5).toFixed(1)}`);
    }
    return `M${points.join('L')}V560H0Z`;
  }

  const LAYERS = [
    { name: 'far', top: 90, bottom: 380, fade: 0.2, path: ridgePath(4211, 330, 250, 330) },
    { name: 'mid', top: 160, bottom: 440, fade: 0.25, path: ridgePath(977, 400, 250, 270) },
    { name: 'near', top: 250, bottom: 500, fade: 0.35, path: ridgePath(60013, 470, 230, 235) },
  ];
</script>

<script setup lang="ts">
  defineProps<{ id: string; sun?: boolean }>();
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-scene {
    position: absolute;
    left: 50%;
    bottom: 0;
    /* ui-density-fixed: 背景山峦的画布宽度，决定山形疏密 */
    width: max(100%, 1700px);
    height: .ui-layout(640px) [];
    transform: translateX(-50%);
    pointer-events: none;
  }

  svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  @media (max-width: 767px) {
    .landing-scene {
      /* ui-density-fixed: 背景山峦的画布宽度，决定山形疏密 */
      width: 1300px;
      height: .ui-layout(520px) [];
    }
  }
</style>
