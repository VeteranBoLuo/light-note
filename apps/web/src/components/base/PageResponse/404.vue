<template>
  <div class="not-found" :class="{ 'is-mobile': isMobile }" v-auto-scrollbar>
    <header class="not-found__header">
      <RouterLink class="not-found__brand" to="/app" replace>
        <img src="/favicon.svg" alt="" width="28" height="28" />
        <span>{{ t('landing.brandShort') }}</span>
      </RouterLink>
    </header>

    <main class="not-found__main" aria-labelledby="not-found-title">
      <div class="not-found__body">
        <div class="not-found__copy">
          <h1 id="not-found-title">{{ t('notFound.title') }}</h1>
          <p class="not-found__description">
            <span>{{ t('notFound.description') }}</span>
            <span>{{ t('notFound.hint') }}</span>
          </p>
          <div class="not-found__actions">
            <!-- 主入口是页面链接；返回是动作，复用 BButton。 -->
            <RouterLink class="not-found__home" to="/app" replace>{{ t('notFound.home') }}</RouterLink>
            <BButton class="not-found__back" type="text" @click="goBack">
              <SvgIcon :src="icon.noteDetail.back" size="18" aria-hidden="true" />
              {{ t('notFound.back') }}
            </BButton>
          </div>
        </div>

        <div class="not-found__art" aria-hidden="true">
          <div class="not-found__sheet not-found__sheet--purple"></div>
          <div class="not-found__sheet not-found__sheet--back"></div>
          <div class="not-found__sheet not-found__sheet--front">
            <span class="not-found__fold"></span>
            <span class="not-found__code">404</span>
            <span class="not-found__rule"></span>
            <span class="not-found__rule not-found__rule--short"></span>
            <span class="not-found__dot"></span>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import { RouterLink, useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import icon from '@/config/icon';

  const { t } = useI18n();
  const router = useRouter();
  const isMobile = useMobileLayout();

  function goBack() {
    const previous = router.options.history.state.back;
    if (typeof previous === 'string' && previous.startsWith('/') && !previous.startsWith('//')) {
      const target = router.resolve(previous);
      if (target.matched.length && target.name !== 'not-found') {
        router.back();
        return;
      }
    }
    void router.replace('/app');
  }

  useMobileTopBar(['not-found'], { ownTopBar: true, onBack: goBack });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .not-found {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    padding: .ui-space(36px) [] .ui-space(44px) [];
    overflow: auto;
    background: var(--surface-page-bg);
    color: var(--text-color);
  }

  .not-found__header {
    flex: none;
  }

  .not-found__brand {
    display: inline-flex;
    align-items: center;
    gap: .ui-space(10px) [];
    color: var(--text-color);
    font-size: .ui-font(22px) [];
    font-weight: 700;
    line-height: 1.4;
    text-decoration: none;

    img {
      width: .ui-layout(28px) [];
      height: .ui-layout(28px) [];
    }
  }

  .not-found__main {
    display: flex;
    flex: 1 0 auto;
    align-items: center;
    justify-content: center;
    padding-block: .ui-space(64px) [];
  }

  .not-found__body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: .ui-space(64px) [];
    width: 100%;
    max-width: .ui-layout(800px) [];
  }

  .not-found__copy {
    min-width: 0;
  }

  h1 {
    margin: 0;
    font-size: .ui-font(40px) [];
    font-weight: 700;
    line-height: 1.35;
    letter-spacing: -0.025em;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  .not-found__description {
    display: grid;
    gap: .ui-space(2px) [];
    margin: .ui-space(24px) [] 0 0;
    color: var(--desc-color);
    font-size: .ui-font(16px) [];
    line-height: 1.75;
    overflow-wrap: anywhere;
  }

  .not-found__actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(24px) [];
    margin-top: .ui-space(28px) [];
  }

  .not-found__home {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    height: .ui-control(36px) [];
    padding-inline: .ui-space(24px) [];
    border-radius: 8px;
    background: var(--primary-color);
    color: var(--chip-bookmark-fg);
    font-size: .ui-font(14px) [];
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    touch-action: manipulation;
  }

  .not-found__back.b_btn {
    gap: .ui-space(8px) [];
    height: .ui-control(36px) [];
    color: var(--desc-color);
    line-height: 1;
  }

  .not-found__brand:focus-visible,
  .not-found__home:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 4px;
  }

  @media (hover: hover) and (pointer: fine) {
    .not-found__home:hover {
      box-shadow:
        0 0 0 2px var(--surface-page-bg),
        0 0 0 3px var(--primary-color);
    }
  }

  .not-found__home:active {
    opacity: 0.8;
  }

  .not-found__art {
    position: relative;
    width: .ui-layout(280px) [];
    height: .ui-layout(300px) [];
  }

  .not-found__sheet {
    position: absolute;
    box-sizing: border-box;
    width: 78%;
    height: 86%;
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
  }

  .not-found__sheet--purple {
    top: 5%;
    left: 5%;
    transform: rotate(-15deg);
    border-color: var(--primary-color);
    background: var(--primary-color);
    opacity: 0.2;
  }

  .not-found__sheet--back {
    top: 5%;
    left: 11%;
    transform: rotate(-6deg);
    background: var(--surface-panel-bg);
    box-shadow: var(--surface-card-shadow);
  }

  .not-found__sheet--front {
    top: 10%;
    left: 18%;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding: .ui-space(64px) [] .ui-space(28px) [] 0;
    background: var(--surface-card-bg);
    clip-path: polygon(0 0, calc(100% - .ui-layout(44px) []) 0, 100% .ui-layout(44px) [], 100% 100%, 0 100%);
  }

  .not-found__fold {
    position: absolute;
    top: 0;
    right: 0;
    width: .ui-layout(44px) [];
    height: .ui-layout(44px) [];
    border-bottom: 1px solid var(--surface-border-color);
    border-left: 1px solid var(--surface-border-color);
    border-bottom-left-radius: 10px;
    background: var(--surface-panel-bg);
    clip-path: polygon(0 0, 100% 100%, 0 100%);
  }

  .not-found__code {
    align-self: center;
    color: var(--workspace-purple-text);
    font-size: calc(.ui-font(44px) [] * 2);
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.06em;
  }

  .not-found__rule {
    width: 100%;
    height: .ui-layout(8px) [];
    margin-top: .ui-space(18px) [];
    border-radius: 4px;
    background: var(--surface-border-color);
  }

  .not-found__rule--short {
    width: 62%;
    margin-top: .ui-space(10px) [];
  }

  .not-found__dot {
    position: absolute;
    right: .ui-space(18px) [];
    bottom: .ui-space(18px) [];
    width: .ui-layout(8px) [];
    height: .ui-layout(8px) [];
    border-radius: 50%;
    background: var(--workspace-purple-text);
  }

  .not-found.is-mobile {
    padding: max(.ui-space(24px) [], env(safe-area-inset-top)) .ui-space(22px) []
      max(.ui-space(24px) [], env(safe-area-inset-bottom));

    .not-found__brand {
      font-size: .ui-font(20px) [];
    }

    .not-found__main {
      align-items: flex-start;
      padding-block: clamp(.ui-space(32px) [], 9vh, .ui-space(80px) []);
    }

    .not-found__body {
      grid-template-columns: minmax(0, 1fr);
      justify-items: center;
      gap: min(.ui-space(36px) [], 4.5vh);
    }

    .not-found__copy {
      order: 1;
      text-align: center;
    }

    h1 {
      font-size: .ui-font(28px) [];
    }

    .not-found__description {
      margin-top: .ui-space(18px) [];
      font-size: .ui-font(14px) [];
    }

    .not-found__actions {
      justify-content: center;
      gap: .ui-space(20px) [];
    }

    .not-found__home,
    .not-found__back.b_btn {
      height: .ui-control(32px) [];
    }

    .not-found__home {
      padding-inline: .ui-space(20px) [];
    }

    .not-found__art {
      width: min(.ui-layout(220px) [], 31vh);
      height: min(.ui-layout(240px) [], 34vh);
    }

    .not-found__sheet--front {
      padding: min(.ui-space(48px) [], 6.8vh) min(.ui-space(22px) [], 3.1vh) 0;
    }

    .not-found__code {
      font-size: min(calc(.ui-font(44px) [] * 1.6), 10vh);
    }
  }
</style>
