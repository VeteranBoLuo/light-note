<template>
  <div class="bookmark-shelf">
    <div class="landscape" aria-hidden="true">
      <span class="sun"></span>
      <span class="ridge distant"></span>
      <span class="ridge near"></span>
      <span class="orbit"></span>
      <span class="stars">✦</span>
      <div class="papers">
        <span class="paper violet"></span>
        <span class="paper apricot"></span>
        <span class="paper cover"><span class="ribbon">✦</span></span>
      </div>
    </div>
    <slot />
  </div>
</template>

<style scoped lang="less">
  .bookmark-shelf {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    border-radius: 15px;
    background: var(--workspace-purple-selected);
    background-image: linear-gradient(
      110deg,
      transparent 25%,
      color-mix(in srgb, var(--primary-color) 9%, transparent) 75%,
      color-mix(in srgb, var(--warning-color) 16%, transparent)
    );
  }
  .landscape {
    position: absolute;
    inset: 0 0 0 auto;
    width: var(--art-width, 45%);
    pointer-events: none;
    z-index: -1;
    mask-image: linear-gradient(to right, transparent, black 38%);
    font-size: var(--art-size, var(--ui-font-16, 16px));
    * {
      position: absolute;
    }
  }
  .sun {
    width: calc(var(--art-size, var(--ui-font-16, 16px)) * 2.7);
    aspect-ratio: 1;
    right: 43%;
    top: 17%;
    border-radius: 50%;
    background: linear-gradient(#fff9cf, #ffbc7c);
    box-shadow: 0 0 2.6em #ffcd8580;
  }
  .ridge {
    inset: 0;
    background: linear-gradient(182deg, #aaa3ef, #dad8ff);
    clip-path: polygon(0 68%, 15% 48%, 24% 59%, 40% 34%, 56% 56%, 68% 36%, 78% 48%, 100% 16%, 100% 100%, 0 100%);
    opacity: 0.52;
  }
  .near {
    background: linear-gradient(160deg, #c9ccfc 30%, #867de4);
    clip-path: polygon(0 90%, 17% 54%, 30% 71%, 43% 48%, 56% 65%, 73% 46%, 84% 59%, 100% 37%, 100% 100%, 0 100%);
    opacity: 0.86;
  }
  .orbit {
    right: 29%;
    top: 62%;
    width: 55%;
    height: calc(var(--art-size, var(--ui-font-16, 16px)) * 3);
    transform: rotate(-13deg);
    border-top: 2px dashed #ffffffbd;
    border-radius: 50%;
  }
  .stars {
    right: 6%;
    top: 10%;
    font-size: calc(var(--art-size, var(--ui-font-16, 16px)) * 1.4);
    color: #fffef1;
    text-shadow: -8em 0.2em #978fee;
  }
  .papers {
    width: calc(var(--art-size, var(--ui-font-16, 16px)) * 7);
    aspect-ratio: 28 / 33;
    top: 21%;
    right: var(--art-inset, 15%);
    transform: rotate(12deg) skewY(-4deg);
    filter: drop-shadow(0 0.4em 0.5em #41388738);
  }
  .paper {
    inset: 0;
    border-radius: 0.65em;
    border: 1px solid #ffffffaa;
    box-shadow: 0.1em -0.1em 0.25em #43359919;
  }
  .violet {
    background: linear-gradient(130deg, #8272ef, #493fa9);
    transform: translate(-25%, 15%) rotate(-30deg);
  }
  .apricot {
    background: linear-gradient(130deg, #fcdb91, #faa16b);
    transform: translate(-15%, 6%) rotate(-16deg);
  }
  .cover {
    background: linear-gradient(123deg, #fffdf8 12%, #f6f4ff 55%, #c2bdf4);
    box-shadow:
      0.2em 0.1em #dfdfef,
      0.3em 0.15em #fff;
    &::before {
      content: '';
      position: absolute;
      top: 14%;
      left: 14%;
      width: 32%;
      height: 4%;
      border-radius: 0.3em;
      background: #b0a7e8;
      box-shadow:
        0 1em #d5d4ed,
        0.9em 1em #d5d4ed,
        0 1.7em #d5d4ed,
        0 2.4em #d5d4ed,
        0.8em 2.4em #d5d4ed;
    }
  }
  .ribbon {
    top: -3%;
    right: 12%;
    width: 25%;
    height: 54%;
    text-align: center;
    line-height: 2;
    color: #fff4c1;
    background: linear-gradient(90deg, #5346d2, #786aff 12%, #6153e5 62%, #4536bf);
    clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%);
  }
</style>
