<template>
  <svg
    class="landing-map"
    viewBox="36 0 424 196"
    preserveAspectRatio="xMidYMid slice"
    role="img"
    :aria-label="t('landing.gather.lake.mapAlt')"
  >
    <path class="lake" d="M0 0h460v196H0z" />
    <g class="land">
      <path
        d="M0 0h460v196h-34q-16-34-8-70 6-34-14-58-24-18-64-14-60 8-118-4-52-12-104-2-52 8-68 30-20 34-12 72 4 26-6 46H0z"
      />
      <path d="M134 98q4-22 40-24 44-4 60 14 8 14-18 22-38 10-66 4-16-4-16-16z" />
    </g>
    <g class="causeway">
      <path stroke-width="13" d="M228 96q62 4 108-14 40-16 62-30" />
      <path stroke-width="13" d="M104 40q-10 60 2 170" />
      <path stroke-width="9" d="M142 92q-18-14-34-42" />
    </g>
    <g class="tree">
      <circle v-for="[x, y, r] in TREES" :key="`${x}-${y}`" :cx="x" :cy="y" :r="r" />
    </g>
    <path class="route" d="M396 53q-24 15-60 29-46 18-108 14l-40 1q-30-1-46-6-18-13-34-39-10 40-6 90" />
    <g class="stop">
      <circle v-for="[x, y] in STOPS" :key="x" :cx="x" :cy="y" r="8" />
    </g>
    <g class="label">
      <text x="378" y="86" text-anchor="middle">{{ t('landing.gather.lake.mapStart') }}</text>
      <text x="190" y="128" text-anchor="middle">{{ t('landing.gather.lake.mapMiddle') }}</text>
      <text x="118" y="149">{{ t('landing.gather.lake.mapEnd') }}</text>
    </g>
    <path class="glint" d="M262 140h34m-14 9h40m-70 18h26M330 120h22" />
  </svg>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';

  const { t } = useI18n();
  const TREES = [
    [160, 88, 5],
    [172, 83, 6],
    [210, 86, 5],
    [40, 26, 8],
    [58, 20, 6],
    [250, 18, 7],
    [268, 24, 5],
    [438, 96, 8],
    [444, 118, 6],
    [22, 130, 8],
  ];
  const STOPS = [
    [396, 53],
    [190, 97],
    [102, 144],
  ];
</script>

<style lang="less" scoped>
  .landing-map {
    display: block;
    width: 100%;
    height: 100%;
  }

  .lake {
    fill: var(--landing-lake);
  }

  .land {
    fill: var(--landing-land);
  }

  .causeway {
    fill: none;
    stroke: var(--landing-land);
    stroke-linecap: round;
  }

  .tree {
    fill: var(--landing-tree);
  }

  .route {
    fill: none;
    stroke: var(--landing-accent);
    stroke-width: 3;
    stroke-linecap: round;
    stroke-dasharray: 0.1 7;
  }

  .stop {
    fill: var(--landing-accent);
    stroke: var(--landing-card);
    stroke-width: 3;
  }

  .label {
    fill: var(--landing-ink);
    /* ui-density-fixed: 地图内文字跟随 SVG 画布缩放 */
    font-size: 14px;
    font-weight: 700;
  }

  .glint {
    fill: none;
    stroke: var(--landing-glint);
    stroke-width: 2;
    stroke-linecap: round;
    opacity: 0.6;
  }
</style>
