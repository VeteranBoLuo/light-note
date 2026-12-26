<template>
  <svg class="landing-boat" viewBox="-44 -40 176 124" aria-hidden="true">
    <defs>
      <linearGradient id="landing-boat-hull" x2=".85" y2="1">
        <stop stop-color="#b5a9ff" />
        <stop offset="1" stop-color="#5448d7" />
      </linearGradient>
      <linearGradient id="landing-boat-fade" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="#fff" stop-opacity=".34" />
        <stop offset="1" stop-color="#fff" stop-opacity="0" />
      </linearGradient>
      <mask id="landing-boat-reflection"><path fill="url(#landing-boat-fade)" d="M-30 63h170v24H-30z" /></mask>
    </defs>
    <g mask="url(#landing-boat-reflection)">
      <path fill="#4842b4" d="M15 63h59l31 36L49 82-10 100z" />
      <path fill="#fffdfa" d="M12 84 54 131 83 85z" />
    </g>
    <path class="trail" d="M-38-8Q-24-34 0-30T30-4" />
    <path fill="#7771dc" d="M-8 31 97 29 55 53z" />
    <path fill="#fffdfa" d="M12 42 54-5l29 46z" />
    <path fill="#c3c2ff" d="m54-5-5 58 34-12z" />
    <image
      v-for="[src, x, y, size, angle] in CARGO"
      :key="x"
      :href="src"
      :width="size"
      :height="size"
      :transform="`translate(${x} ${y}) rotate(${angle} ${size / 2} ${size / 2})`"
    />
    <path fill="url(#landing-boat-hull)" d="m-10 26 59 19 25 18-59-1z" />
    <path fill="#4842b4" d="m13 62 92-37-31 38z" />
    <path fill="#665cde" d="m46 49 59-24-31 38z" />
    <path fill="#a9a1f8" d="m-10 26 56 23 3-4z" />
    <path class="glint" d="M-14 65h28m14 1.5h40m8-1.5h34M-30 71h22m18 2h30m22-1h26M4 79h26m20 1h34" />
  </svg>
</template>

<script setup lang="ts">
  import icon from '@/config/icon';

  /** 图标资源既有 SVG 源码也有 data URI，画布内的 <image> 统一使用后者。 */
  const toDataUri = (value: string) =>
    value.startsWith('data:') ? value : `data:image/svg+xml;base64,${window.btoa(value)}`;

  // 飞向纸船的四类资料：图标、左上角坐标、边长、倾角
  const CARGO: [string, number, number, number, number][] = [
    [toDataUri(icon.resource.bookmarkEmblem), -43, -13, 17, -14],
    [toDataUri(icon.noteTree.libraryEmblem), -11, -39, 17, 8],
    [toDataUri(icon.resource.cloudEmblem), -1, 15, 20, -10],
    [toDataUri(icon.todoWorkspace.emblem), 78, 11, 19, 12],
  ];
</script>

<style lang="less" scoped>
  .landing-boat {
    display: block;
    width: 100%;
    overflow: visible;
  }

  .trail {
    fill: none;
    stroke: var(--landing-accent);
    stroke-width: 1;
    stroke-linecap: round;
    stroke-dasharray: 0.1 3.4;
    opacity: 0.8;
  }

  .glint {
    fill: none;
    stroke: var(--landing-glint);
    stroke-width: 1.1;
    stroke-linecap: round;
    opacity: 0.75;
  }
</style>
