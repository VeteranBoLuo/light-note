<template>
  <section class="landing-block landing-only-android">
    <div class="landing-wrap">
      <h2 class="landing-phrases">{{ t('download.features.title') }}</h2>
      <div class="dl-features">
        <article v-for="feature in FEATURES" :key="feature.key" :class="{ 'is-wide': feature.shots.length > 1 }">
          <div>
            <h3>{{ t(`download.features.${feature.key}.title`) }}</h3>
            <p>{{ t(`download.features.${feature.key}.desc`) }}</p>
          </div>
          <!-- 截图同为 600×1024，比例写错会拉伸。 -->
          <div class="dl-features__phones" aria-hidden="true">
            <template v-for="(shot, index) in feature.shots" :key="shot">
              <i v-if="index"><SvgIcon :src="icon.arrow_right" size="20" /></i>
              <div class="landing-phone">
                <LandingShots
                  :items="[{ key: shot, alt: '' }]"
                  :active="shot"
                  :width="600"
                  :height="1024"
                  :source="phoneShot"
                />
              </div>
            </template>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import LandingShots from '@/view/landing/components/LandingShots.vue';
  import { useLandingShots } from '@/view/landing/landingShots.ts';

  const { t } = useI18n();
  const { phoneShot } = useLandingShots();

  // 分享用两台手机表示先后：在浏览器里点分享，轻笺收到同一个网址。
  const FEATURES = [
    { key: 'share', shots: ['shareto', 'share'] },
    { key: 'calendar', shots: ['calendar'] },
    { key: 'files', shots: ['mfiles'] },
  ];
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .dl-features {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: .ui-space(20px) [];
    margin-top: .ui-space(30px) [];
  }

  article {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: .ui-space(26px) [];
    padding: .ui-space(28px) [] .ui-space(28px) [] .ui-space(32px) [];
    border-radius: 24px;
    background: linear-gradient(170deg, var(--landing-canvas), var(--landing-sky));

    &.is-wide {
      grid-column: span 2;
    }
  }

  h3 {
    font-size: .ui-font(20px) [];
    font-weight: 700;
  }

  p {
    margin-top: .ui-space(8px) [];
    color: var(--landing-muted);
    font-size: .ui-font(15px) [];
    text-wrap: balance;
  }

  .dl-features__phones {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: .ui-space(18px) [];

    .landing-phone {
      flex: 0 1 .ui-layout(230px) [];
      min-width: 0;
    }

    i {
      display: grid;
      flex: none;
      place-items: center;
      width: .ui-layout(40px) [];
      height: .ui-layout(40px) [];
      border-radius: 50%;
      background: var(--landing-card);
      box-shadow: var(--landing-lift);
      color: var(--landing-accent);
    }
  }

  /* 四列放不下同样大小的手机时改两列，分享独占一行。 */
  @media (max-width: 1240px) {
    .dl-features {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 767px) {
    .dl-features {
      grid-template-columns: minmax(0, 1fr);
      gap: .ui-space(16px) [];
      margin-top: .ui-space(22px) [];
    }

    article {
      gap: .ui-space(20px) [];
      padding: .ui-space(22px) [] .ui-space(20px) [] .ui-space(24px) [];

      &.is-wide {
        grid-column: auto;
      }

      /* 只有一台手机的卡片左文右图，不必竖着占满一屏。 */
      &:not(.is-wide) {
        display: grid;
        grid-template-columns: minmax(0, 1fr) ~'min(var(--ui-layout-144, 144px), 46%)';
        align-items: center;
        gap: .ui-space(18px) [];
      }
    }

    h3 {
      font-size: .ui-font(19px) [];
    }

    .dl-features__phones {
      gap: .ui-space(10px) [];

      i {
        width: .ui-layout(30px) [];
        height: .ui-layout(30px) [];
      }
    }
  }
</style>
