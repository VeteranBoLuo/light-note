<template>
  <svg
    v-if="banner"
    class="note-import-hill"
    viewBox="0 0 420 120"
    preserveAspectRatio="xMaxYMax slice"
    aria-hidden="true"
  >
    <path d="M60 120 118 74 158 96 226 44 282 86 336 56 384 88 420 66V120Z" fill="var(--s1a)" />
    <path d="M20 120Q110 78 200 98T340 90T420 82V120Z" fill="var(--s2a)" opacity=".75" />
  </svg>
  <svg
    v-else
    class="note-import-scene"
    :class="`is-${state}`"
    overflow="visible"
    viewBox="0 0 680 400"
    preserveAspectRatio="xMidYMax slice"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="ni-h1" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="var(--s1a)" />
        <stop offset="1" stop-color="var(--s1b)" />
      </linearGradient>
      <linearGradient id="ni-h2" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="var(--s2a)" />
        <stop offset="1" stop-color="var(--s2b)" />
      </linearGradient>
      <linearGradient id="ni-h3" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="var(--s3a)" />
        <stop offset="1" stop-color="var(--s3b)" />
      </linearGradient>
      <radialGradient id="ni-glow">
        <stop offset="0" stop-color="var(--sg)" stop-opacity="var(--sgo)" />
        <stop offset="1" stop-color="var(--sg)" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="ni-sun" cx=".4" cy=".35">
        <stop offset="0" stop-color="var(--sua)" />
        <stop offset="1" stop-color="var(--sub2)" />
      </radialGradient>
      <linearGradient id="ni-fbk" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#7a6ff0" />
        <stop offset="1" stop-color="#4a42c4" />
      </linearGradient>
      <linearGradient id="ni-ffr" x1="0" y1="0" x2=".25" y2="1">
        <stop offset="0" stop-color="#a39bfb" />
        <stop offset=".5" stop-color="#8177f3" />
        <stop offset="1" stop-color="#6259e6" />
      </linearGradient>
      <linearGradient id="ni-pp" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fff" />
        <stop offset="1" stop-color="#f1effe" />
      </linearGradient>
      <linearGradient id="ni-bm" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#7f76f5" />
        <stop offset="1" stop-color="#5b54e5" />
      </linearGradient>
      <linearGradient id="ni-bw" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#5c9bf5" />
        <stop offset="1" stop-color="#2f6fdc" />
      </linearGradient>
      <linearGradient id="ni-bh" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#2cc7a4" />
        <stop offset="1" stop-color="#079274" />
      </linearGradient>
      <linearGradient id="ni-bf" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ffb35c" />
        <stop offset="1" stop-color="#f58a1f" />
      </linearGradient>
      <filter id="ni-sh" x="-40%" y="-40%" width="180%" height="190%">
        <feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#352c8c" flood-opacity=".3" />
      </filter>
      <filter id="ni-sh2" x="-40%" y="-40%" width="180%" height="190%">
        <feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#352c8c" flood-opacity=".2" />
      </filter>
      <filter id="ni-bl" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="7" /></filter>
      <symbol id="ni-card" viewBox="0 0 70 88" overflow="visible">
        <path d="M8 0H48L70 22V80a8 8 0 0 1-8 8H8a8 8 0 0 1-8-8V8a8 8 0 0 1 8-8Z" fill="url(#ni-pp)" />
        <path d="M48 0 70 22H56a8 8 0 0 1-8-8Z" fill="#d9d4fc" />
        <rect x="12" y="18" width="26" height="5" rx="2.5" fill="#b9b2f6" />
        <rect x="12" y="31" width="46" height="4" rx="2" fill="#e0dcfb" />
        <rect x="12" y="41" width="40" height="4" rx="2" fill="#e0dcfb" />
      </symbol>
    </defs>
    <circle cx="520" cy="120" r="130" fill="url(#ni-glow)" />
    <circle cx="520" cy="124" r="34" fill="url(#ni-sun)" />
    <path
      d="M0 268 62 226 118 250 204 178 262 222 338 160 414 220 486 186 560 236 624 204 680 232V400H0Z"
      fill="url(#ni-h1)"
    />
    <path
      d="M204 178 262 222 236 218 216 200ZM338 160 414 220 376 212 348 184ZM486 186 560 236 520 230 496 206Z"
      fill="var(--sno)"
    />
    <path d="M0 306Q92 256 196 288T398 276T560 288T680 266V400H0Z" fill="url(#ni-h2)" />
    <path d="M0 352Q150 308 300 332T540 322T680 308V400H0Z" fill="url(#ni-h3)" />
    <g fill="var(--st1)"><path d="m566 324 10-34 10 34ZM589 322l8-26 8 26ZM622 318l12-40 12 40Z" /></g>
    <g fill="var(--st2)"><path d="m74 338 9-29 9 29ZM98 334l7-21 7 21ZM148 330l8-25 8 25Z" /></g>
    <g class="fly">
      <path
        d="M118 92C170 34 236 44 238 82 240 116 196 112 204 84 214 50 286 66 320 128"
        fill="none"
        stroke="var(--sln)"
        stroke-width="1.8"
        stroke-dasharray="4 6"
        stroke-linecap="round"
      />
      <g filter="url(#ni-sh2)" transform="translate(64 66) rotate(8)">
        <path d="M0 32 62 0 40 52 24 38Z" fill="#fff" />
        <path d="M62 0 24 38 21 54 32 45Z" fill="#a59df8" />
        <path d="M0 32 62 0 24 38Z" fill="#ece9ff" />
      </g>
    </g>
    <ellipse cx="342" cy="362" rx="140" ry="13" fill="#2b2374" opacity=".34" filter="url(#ni-bl)" />
    <g filter="url(#ni-sh)">
      <path
        d="M232 206a14 14 0 0 1 14-14h54c5 0 9 2 12 6l8 11h116a14 14 0 0 1 14 14v116a14 14 0 0 1-14 14H246a14 14 0 0 1-14-14Z"
        fill="url(#ni-fbk)"
      />
    </g>
    <g class="in">
      <g transform="rotate(-7 300 250)"><rect x="258" y="196" width="92" height="116" rx="8" fill="#e6e2fd" /></g>
      <g transform="rotate(5 390 250)">
        <rect x="336" y="190" width="92" height="116" rx="8" fill="#f7f6ff" />
        <rect x="350" y="206" width="36" height="6" rx="3" fill="#b9b2f6" />
        <rect x="350" y="220" width="62" height="5" rx="2.5" fill="#dedafb" />
        <rect x="350" y="231" width="54" height="5" rx="2.5" fill="#dedafb" />
      </g>
    </g>
    <g class="cards">
      <g class="c c1">
        <g filter="url(#ni-sh2)" transform="translate(196 134) rotate(-16)">
          <use href="#ni-card" width="70" height="88" />
          <template v-if="restore">
            <rect x="10" y="55" width="24" height="24" rx="6" fill="url(#ni-bh)" />
            <path d="M18 61h8M18 66.5h8M18 72h5" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" />
          </template>
          <template v-else>
            <rect x="10" y="56" width="36" height="21" rx="5" fill="url(#ni-bw)" />
            <path
              d="m18 61.5 3.2 10 3.3-9 3.3 9 3.2-10"
              fill="none"
              stroke="#fff"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
              transform="translate(3.5 0)"
            />
          </template>
        </g>
      </g>
      <g class="c c2">
        <g filter="url(#ni-sh2)" transform="translate(286 82) rotate(-4)">
          <use href="#ni-card" width="78" height="98" />
          <g v-if="restore" transform="translate(11 61)">
            <rect width="27" height="27" rx="6.5" fill="url(#ni-bm)" />
            <path d="M9 7.5h9V20l-4.5-3.6L9 20Z" fill="#fff" />
          </g>
          <g v-else transform="translate(11 62)">
            <rect width="42" height="24" rx="5.5" fill="url(#ni-bm)" />
            <path
              d="M8 17V8l5.5 6L19 8v9M29.5 7.5v9M25.5 13l4 4 4-4"
              fill="none"
              stroke="#fff"
              stroke-width="2.3"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </g>
        </g>
      </g>
      <g class="c c3">
        <g filter="url(#ni-sh2)" transform="translate(396 104) rotate(12)">
          <use href="#ni-card" width="70" height="88" />
          <template v-if="restore">
            <rect x="10" y="55" width="24" height="24" rx="6" fill="url(#ni-bf)" />
            <path
              d="M17.5 72H27a3.4 3.4 0 0 0 .5-6.75A5.3 5.3 0 0 0 17.3 64.5 3.8 3.8 0 0 0 17.5 72Z"
              fill="#fff"
            />
          </template>
          <template v-else>
            <rect x="10" y="56" width="38" height="21" rx="5" fill="url(#ni-bh)" />
            <path
              d="m21 62-4.5 4.5L21 71M37 62l4.5 4.5L37 71M31.5 61l-5 11"
              fill="none"
              stroke="#fff"
              stroke-width="2.1"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </template>
        </g>
      </g>
    </g>
    <g filter="url(#ni-sh2)">
      <path
        d="M222 262a14 14 0 0 1 14-15.5H446a14 14 0 0 1 14 15.5l-9 77a16 16 0 0 1-16 14H247a16 16 0 0 1-16-14Z"
        fill="url(#ni-ffr)"
      />
      <path
        d="M224 258a13 13 0 0 1 12-10H446a13 13 0 0 1 12 10"
        fill="none"
        stroke="#c9c4ff"
        stroke-width="1.6"
        opacity=".8"
      />
    </g>
    <g class="mk" transform="translate(341 300)">
      <path
        class="dn"
        :d="restore ? 'M-15-7A17 17 0 1 1-17 3M-17-17V-6H-6' : 'M0-20V14M-14 1 0 15 14 1'"
        fill="none"
        stroke="#fff"
        stroke-width="6.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <path
        class="ok"
        d="M-17-1-5 11 18-13"
        fill="none"
        stroke="#fff"
        stroke-width="7"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </g>
    <g fill="var(--ssp)">
      <path d="m488 214 3.6 10 10 3.6-10 3.6-3.6 10-3.6-10-10-3.6 10-3.6Z" />
      <path d="m174 246 2.6 7 7 2.6-7 2.6-2.6 7-2.6-7-7-2.6 7-2.6Z" />
      <path d="m268 62 2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2Z" />
    </g>
  </svg>
</template>

<script setup lang="ts">
  /**
   * 导入和恢复窗口的主题插画：拖入时纸张落进文件夹，完成后变成对勾；恢复时纸张换成笔记、书签和文件。
   * 颜色变量由外层按深浅主题提供。
   */
  withDefaults(defineProps<{ state?: 'idle' | 'over' | 'in' | 'done'; banner?: boolean; restore?: boolean }>(), {
    state: 'idle',
    banner: false,
    restore: false,
  });
</script>

<style scoped lang="less">
  .note-import-scene {
    position: absolute;
    inset: auto 0 0;
    display: block;
    width: 100%;
  }
  .c {
    transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.3, 1);
  }
  .ok {
    display: none;
  }
  /* ui-density-fixed: 插画内部坐标，随整幅图一起缩放 */
  .is-over .c1,
  .is-in .c1 {
    transform: translate(46px, 52px);
  }
  /* ui-density-fixed: 插画内部坐标，随整幅图一起缩放 */
  .is-over .c2,
  .is-in .c2 {
    transform: translate(6px, 56px);
  }
  /* ui-density-fixed: 插画内部坐标，随整幅图一起缩放 */
  .is-over .c3,
  .is-in .c3 {
    transform: translate(-36px, 54px);
  }
  .is-done .cards,
  .is-done .dn {
    display: none;
  }
  .is-done .ok {
    display: block;
  }
  .note-import-hill {
    position: absolute;
    right: 0;
    bottom: 0;
    /* ui-density-fixed: 横幅插画固定比例 */
    width: 420px;
    max-width: 100%;
    height: 100%;
    opacity: 0.75;
    -webkit-mask: linear-gradient(90deg, transparent, #000 60%);
    mask: linear-gradient(90deg, transparent, #000 60%);
  }
  @media (prefers-reduced-motion: reduce) {
    .c {
      transition: none;
    }
  }
</style>
