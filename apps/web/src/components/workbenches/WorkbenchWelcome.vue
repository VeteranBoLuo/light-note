<template>
  <section class="welcome">
    <div class="copy">
      <div class="label">
        <span class="spark"><SvgIcon :src="icon.organize.spark" size="18" /></span>
        <h2>{{ t('workbench.desk.startTitle') }}</h2>
        <span class="badge">{{ t('workbench.desk.guide') }}</span>
      </div>
      <h3>{{ t('workbench.desk.welcome', { name: user.alias || user.userName || t('membership.account') }) }}</h3>
      <p>{{ t('workbench.desk.intro') }}</p>
      <div class="guide-actions">
        <BButton type="primary" class="quick-start" aria-haspopup="dialog" @click="$emit('start')">
          {{ t('workbench.desk.quickStart') }}
        </BButton>
        <BButton type="text" @click="$emit('dismiss')">{{ t('workbench.desk.skipGuide') }}</BButton>
      </div>
    </div>
    <div class="fd-art" aria-hidden="true">
      <div class="fd-halo"></div><div class="fd-orbit"></div
      ><div class="fd-book"
        ><div class="fd-slip"></div
        ><div class="fd-page"
          ><div class="fd-title"></div><div class="fd-lines"></div><div class="fd-lines"></div
          ><div class="fd-lines"></div><div class="fd-lines"></div><div class="fd-lines"></div></div
        ><div class="fd-coils"></div><div class="fd-flag"></div
      ></div>
      <div class="fd-pen"></div><div class="fd-tick"></div><div class="fd-spark"></div
      ><div class="fd-spark fd-spark2"></div><div class="fd-spark fd-spark3"></div><div class="fd-ball"></div>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  defineEmits<{ start: []; dismiss: [] }>();
  const { t } = useI18n();
  const user = useUserStore();
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .welcome {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    font-size: .ui-font(16px) [];
    color: var(--text-color);
    border: 1px solid #dcdfff;
    border-radius: 1em;
    padding: var(--ui-space-24, 24px) var(--ui-space-30, 30px);
    background:
      radial-gradient(ellipse at 86% 110%, #dcdcff, transparent 52%),
      linear-gradient(117deg, #efefff, #f6f7ff 53%, #e6ebff);
  }
  html[data-theme='night'] .welcome {
    background: linear-gradient(115deg, #272645, #202033 53%, #303560);
    border-color: #484979;
  }
  .copy {
    max-width: 64%;
    overflow-wrap: anywhere;
  }
  .label {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }
  .spark {
    display: grid;
    place-items: center;
    width: calc(var(--ui-layout-100, 100px) * 0.32);
    height: calc(var(--ui-layout-100, 100px) * 0.32);
    background: linear-gradient(135deg, #9a86ff, #5840f2);
    color: white;
    border-radius: 0.65em;
    box-shadow: 0 0.25em 0.7em #6354ff26;
  }
  .badge {
    font-size: var(--ui-font-12, 12px);
    padding: var(--ui-space-4, 4px) var(--ui-space-12, 12px);
    border-radius: 2em;
    background: var(--card-background);
    border: 1px solid var(--surface-divider-color);
    color: var(--workspace-purple-text);
  }
  h2 {
    font-size: var(--ui-font-16, 16px);
    margin: 0;
  }
  h3 {
    font-size: var(--ui-font-25, 25px);
    line-height: 1.4;
    margin: var(--ui-space-10, 10px) 0 var(--ui-space-5, 5px);
  }
  p {
    color: var(--desc-color);
    font-size: var(--ui-font-15, 15px);
    line-height: 1.7;
    margin: 0;
  }
  .guide-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin-top: var(--ui-space-18, 18px);
  }
  html.light-note-mobile-rendering .quick-start {
    min-height: var(--ui-control-44, 44px);
    padding-inline: var(--ui-space-18, 18px);
  }
  .fd-art {
    --art-unit:var(--ui-layout-100, 100px);
    position: absolute;
    right: 6%;
    top: 50%;
    width: calc(var(--art-unit) * 3.5);
    height: calc(var(--art-unit) * 2.2);
    transform: translateY(-50%);
    pointer-events: none;
    z-index: -1;
  }
  .fd-halo {
    position: absolute;
    width: calc(var(--art-unit) * 3.18);
    height: calc(var(--art-unit) * 3.18);
    border-radius: 50%;
    top: calc(var(--art-unit) * -0.25);
    left: calc(var(--art-unit) * 0.07);
    background: linear-gradient(145deg, #ffffff81, #fff0 61%);
    border: calc(var(--art-unit) * 0.01) solid #ffffff55;
  }
  .fd-orbit {
    position: absolute;
    top: calc(var(--art-unit) * 0.62);
    left: calc(var(--art-unit) * -0.76);
    height: calc(var(--art-unit) * 1.24);
    width: calc(var(--art-unit) * 5.0);
    border-radius: 50%;
    border: calc(var(--art-unit) * 0.015) solid #fff9;
    transform: rotate(-16deg);
    box-shadow: 0 calc(var(--art-unit) * 0.12) 0 calc(var(--art-unit) * -0.11) #fff4;
  }
  .fd-book {
    position: absolute;
    top: calc(var(--art-unit) * 0.29);
    left: calc(var(--art-unit) * 1.09);
    width: calc(var(--art-unit) * 1.34);
    height: calc(var(--art-unit) * 1.64);
    transform: rotate(11deg) skew(-6deg);
    border-radius: calc(var(--art-unit) * 0.1) calc(var(--art-unit) * 0.14) calc(var(--art-unit) * 0.14) calc(var(--art-unit) * 0.1);
    background: linear-gradient(120deg, #999bff, #6d62e6);
    box-shadow:
      inset calc(var(--art-unit) * -0.03) calc(var(--art-unit) * -0.03) calc(var(--art-unit) * 0.01) #594ad8,
      0 calc(var(--art-unit) * 0.16) calc(var(--art-unit) * 0.24) calc(var(--art-unit) * -0.09) #4d43ae60;
  }
  .fd-slip {
    position: absolute;
    inset: 0 calc(var(--art-unit) * 0.06) calc(var(--art-unit) * 0.06) calc(var(--art-unit) * 0.05);
    border-radius: calc(var(--art-unit) * 0.1);
    background: linear-gradient(60deg, #ecebff, #dad9fd);
    box-shadow: 0 calc(var(--art-unit) * 0.02) calc(var(--art-unit) * 0.02) #6258cb6b;
  }
  .fd-page {
    position: absolute;
    inset: calc(var(--art-unit) * -0.04) calc(var(--art-unit) * 0.08) calc(var(--art-unit) * 0.12) calc(var(--art-unit) * 0.04);
    border-radius: calc(var(--art-unit) * 0.09);
    background: linear-gradient(125deg, #f8f7ff, #fff 55%, #efefff);
    padding: calc(var(--art-unit) * 0.31) calc(var(--art-unit) * 0.15) 0 calc(var(--art-unit) * 0.24);
    box-shadow: 0 calc(var(--art-unit) * 0.02) calc(var(--art-unit) * 0.02) #9791cb80;
  }
  .fd-title {
    width: calc(var(--art-unit) * 0.46);
    height: calc(var(--art-unit) * 0.09);
    border-radius: calc(var(--art-unit) * 0.06);
    background: linear-gradient(#8b84f6, #b4affe);
    margin-bottom: calc(var(--art-unit) * 0.17);
  }
  .fd-lines {
    height: calc(var(--art-unit) * 0.04);
    border-radius: calc(var(--art-unit) * 0.1);
    background: #d7dafb;
    margin-top: calc(var(--art-unit) * 0.1);
  }
  .fd-lines:nth-child(4) {
    width: 75%;
  }
  .fd-lines:last-child {
    width: 52%;
  }
  .fd-flag {
    position: absolute;
    right: calc(var(--art-unit) * 0.26);
    top: calc(var(--art-unit) * -0.05);
    width: calc(var(--art-unit) * 0.16);
    height: calc(var(--art-unit) * 0.35);
    background: linear-gradient(112deg, #ffdf95, #ffa444);
    clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%);
  }
  .fd-coils {
    position: absolute;
    left: calc(var(--art-unit) * -0.06);
    top: calc(var(--art-unit) * 0.1);
    width: calc(var(--art-unit) * 0.2);
    height: calc(var(--art-unit) * 1.31);
    background: repeating-linear-gradient(
      transparent 0 calc(var(--art-unit) * 0.06),
      #9996ea calc(var(--art-unit) * 0.06),
      #f5f6ff calc(var(--art-unit) * 0.09),
      #7367de calc(var(--art-unit) * 0.12),
      transparent calc(var(--art-unit) * 0.13) calc(var(--art-unit) * 0.2)
    );
    filter: drop-shadow(calc(var(--art-unit) * 0.01) calc(var(--art-unit) * 0.01) calc(var(--art-unit) * 0.01) #6455ad66);
  }
  .fd-pen {
    position: absolute;
    height: calc(var(--art-unit) * 1.4);
    left: calc(var(--art-unit) * 2.36);
    top: calc(var(--art-unit) * 0.39);
    width: calc(var(--art-unit) * 0.18);
    transform: rotate(40deg);
    border-radius: calc(var(--art-unit) * 0.09) calc(var(--art-unit) * 0.09) calc(var(--art-unit) * 0.01) calc(var(--art-unit) * 0.01);
    background:
      linear-gradient(transparent 0 calc(var(--art-unit) * 0.17), #edeaff calc(var(--art-unit) * 0.17), #fff calc(var(--art-unit) * 0.19), #c6bff3 calc(var(--art-unit) * 0.22), transparent calc(var(--art-unit) * 0.22)),
      linear-gradient(90deg, #6854ea, #a39afd 25%, #8171fb 60%, #5947d8);
    box-shadow: calc(var(--art-unit) * 0.06) calc(var(--art-unit) * 0.09) calc(var(--art-unit) * 0.07) #4933ae33;
  }
  .fd-pen:before {
    content: '';
    position: absolute;
    top: 99%;
    width: 100%;
    height: calc(var(--art-unit) * 0.24);
    background: linear-gradient(#ffe5b0, #ffbc6a 70%, #4d458c 71%);
    clip-path: polygon(0 0, 100% 0, 50% 100%);
  }
  .fd-tick {
    position: absolute;
    top: calc(var(--art-unit) * 0.64);
    left: calc(var(--art-unit) * 0.55);
    width: calc(var(--art-unit) * 0.44);
    height: calc(var(--art-unit) * 0.44);
    background: linear-gradient(140deg, #9cebd6, #2ab993);
    border-radius: calc(var(--art-unit) * 0.14);
    transform: rotate(-15deg);
    box-shadow:
      inset calc(var(--art-unit) * 0.02) calc(var(--art-unit) * 0.02) calc(var(--art-unit) * 0.02) #efffffa6,
      inset calc(var(--art-unit) * -0.02) calc(var(--art-unit) * -0.03) calc(var(--art-unit) * 0.02) #1ca6816b,
      0 calc(var(--art-unit) * 0.09) calc(var(--art-unit) * 0.14) #5b92ab3d;
  }
  .fd-tick:after {
    content: '';
    position: absolute;
    width: calc(var(--art-unit) * 0.18);
    height: calc(var(--art-unit) * 0.09);
    left: calc(var(--art-unit) * 0.11);
    top: calc(var(--art-unit) * 0.13);
    border: solid white;
    border-width: 0 0 calc(var(--art-unit) * 0.04) calc(var(--art-unit) * 0.04);
    transform: rotate(-45deg);
    border-radius: calc(var(--art-unit) * 0.01);
  }
  .fd-spark {
    position: absolute;
    top: calc(var(--art-unit) * 1.17);
    left: calc(var(--art-unit) * 2.91);
    width: calc(var(--art-unit) * 0.28);
    height: calc(var(--art-unit) * 0.33);
    background: linear-gradient(150deg, #ffe3a8, #ffa62d);
    clip-path: polygon(50% 0, 63% 35%, 100% 50%, 65% 64%, 50% 100%, 36% 65%, 0 50%, 36% 36%);
  }
  .fd-spark2 {
    top: calc(var(--art-unit) * 0.41);
    left: calc(var(--art-unit) * 0.11);
    transform: scale(0.63);
    background: #a79afa;
  }
  .fd-spark3 {
    top: calc(var(--art-unit) * 1.47);
    left: calc(var(--art-unit) * 0.37);
    transform: scale(0.5);
    background: #fff;
  }
  .fd-ball {
    position: absolute;
    right: calc(var(--art-unit) * 0.09);
    top: calc(var(--art-unit) * 0.5);
    width: calc(var(--art-unit) * 0.12);
    height: calc(var(--art-unit) * 0.12);
    border-radius: 50%;
    background: radial-gradient(circle at 22% 18%, #fff, #aca4ff 69%);
    box-shadow: 0 calc(var(--art-unit) * 0.06) calc(var(--art-unit) * 0.12) #6955e136;
  }
  .fd-art {
    transform: translateY(-50%) scale(0.9);
  }
  @media (max-width: 1150px) {
    .fd-art {
      right: 2%;
      transform: translateY(-50%) scale(0.8);
    }
    .welcome {
      padding: var(--ui-space-20, 20px);
    }
    h3 {
      font-size: var(--ui-font-21, 21px);
    }
    p {
      font-size: var(--ui-font-14, 14px);
    }
  }
  @media (max-width: 960px) {
    .fd-art {
      right: -1.65em;
      transform: translateY(-50%) scale(0.69);
    }
  }
  @media (max-width: 760px) {
    .fd-art {
      right: -6.9em;
      top: -4em;
      transform: scale(0.4);
    }
    .copy {
      max-width: 100%;
    }
    h3 {
      font-size: var(--ui-font-19, 19px);
      max-width: 74%;
      margin-top: var(--ui-space-16, 16px);
    }
    .welcome {
      padding: var(--ui-space-16, 16px);
    }
    .label {
      font-size: var(--ui-font-14, 14px);
    }
  }
  @media (max-width: 390px) {
    .fd-art {
      right: -8em;
      transform: scale(0.3);
    }
  }
</style>
