<template>
  <div class="landing-cta" data-landing-cta>
    <a
      class="landing-btn is-primary landing-cta__main landing-only-mobile landing-only-android"
      href="/download/android"
      target="_blank"
      rel="noopener noreferrer"
    >
      <SvgIcon :src="icon.cloudSpace.download" size="18" aria-hidden="true" />{{ t('landing.cta.android') }}
    </a>
    <BButton
      class="landing-btn is-primary landing-cta__start"
      :data-landing-early-action="earlyAction"
      :disabled="pending"
      :aria-busy="starting || undefined"
      @pointerdown="actions.prefetchStart"
      @focus="actions.prefetchStart"
      @click="actions.start(source)"
    >
      <span class="landing-cta__start-label">{{ t('landing.cta.start') }}</span>
      <span class="landing-cta__web-label">{{ t('landing.cta.web') }}</span>
      <SvgIcon
        class="landing-btn__spinner landing-cta__loading"
        :src="icon.message.loading"
        size="18"
        aria-hidden="true"
      />
      <SvgIcon class="landing-cta__arrow" :src="icon.arrow_right" size="18" aria-hidden="true" />
    </BButton>
    <BButton
      v-if="!isStandalone"
      class="landing-btn is-outline landing-only-mobile landing-only-ios"
      @click="openGuide(guideSource)"
      >{{ t('landing.cta.homeScreen') }}</BButton
    >
    <BButton
      class="landing-btn is-outline landing-cta__account"
      :data-landing-early-action="LANDING_EARLY_ACTIONS.account"
      :disabled="pending"
      :aria-busy="activeAction === 'account' || undefined"
      @pointerdown="actions.prefetchAccount"
      @focus="actions.prefetchAccount"
      @click="actions.openAccount()"
    >
      <SvgIcon
        class="landing-btn__spinner landing-cta__loading"
        :src="icon.message.loading"
        size="16"
        aria-hidden="true"
      />
      {{ t('landing.cta.account') }}
    </BButton>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { usePwaInstall } from '@/composables/usePwaInstall';
  import icon from '@/config/icon';
  import { LANDING_EARLY_ACTIONS } from '@/config/landingEarlyIntent.ts';
  import { useLandingActions } from '../landingActions.ts';

  /** 首屏与末屏共用的一组主操作：电脑先看示例，Android 手机先下载，iPhone 先打开网页版。 */
  const props = defineProps<{ place: 'hero' | 'final' }>();

  const { t } = useI18n();
  const { isStandalone, openGuide } = usePwaInstall();
  const actions = useLandingActions();
  const { activeAction, pending } = actions;
  const starting = computed(() => activeAction.value === 'primary');
  const isHero = computed(() => props.place === 'hero');
  const source = computed(() => (isHero.value ? 'landing_primary' : 'landing_final'));
  const guideSource = computed(() => (isHero.value ? 'landing' : 'landing-final'));
  const earlyAction = computed(() =>
    isHero.value ? LANDING_EARLY_ACTIONS.heroPrimary : LANDING_EARLY_ACTIONS.finalPrimary,
  );
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-cta {
    display: flex;
    flex: none;
    gap: .ui-space(12px) [];
  }

  .landing-cta__web-label,
  .landing-cta__loading {
    display: none;
  }

  /* 主按钮用转圈替换右侧箭头；账号按钮的转圈放在左侧留白里，两者都不改变按钮宽度。 */
  [aria-busy='true'] > .landing-cta__loading {
    display: inline-block;
  }

  [aria-busy='true'] > .landing-cta__arrow {
    display: none;
  }

  .landing-cta__account .landing-cta__loading {
    position: absolute;
    left: 5px;
  }

  @media (max-width: 767px) {
    .landing-cta {
      flex-wrap: wrap;
      width: 100%;
    }

    .landing-btn {
      flex: 1 1 0;
      padding-inline: .ui-space(12px) [];
    }

    .landing-cta__main,
    html[data-landing-os='ios'] .landing-cta__start {
      flex-basis: 100%;
      min-height: .ui-control(52px) [];
    }

    /* 有安装包的手机把网页版降为次要入口。 */
    html:not([data-landing-os='ios']) .landing-cta__start {
      border-color: var(--landing-line);
      background: var(--landing-card);
      color: var(--landing-ink);

      .landing-cta__start-label,
      .landing-cta__arrow {
        display: none;
      }

      .landing-cta__web-label {
        display: inline;
      }

      > .landing-cta__loading {
        position: absolute;
        left: 5px;
      }
    }
  }
</style>
