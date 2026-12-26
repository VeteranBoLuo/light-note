<template>
  <ol class="install-steps">
    <li v-for="(step, index) in STEPS[platform]" :key="step.key">
      <span class="install-steps__index">{{ index + 1 }}</span>
      <div>
        <strong
          >{{ t(`pwa.steps.${platform}.${step.key}.title`)
          }}<span v-if="step.icon" class="install-steps__icon" aria-hidden="true"
            ><SvgIcon :src="step.icon" size="15" /></span
        ></strong>
        <p>{{ t(`pwa.steps.${platform}.${step.key}.desc`) }}</p>
        <div v-if="step.key === 'confirm'" class="install-steps__option" aria-hidden="true">
          {{ t('pwa.steps.ios.confirm.option') }}<i></i>
        </div>
      </div>
    </li>
  </ol>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  /** 把网页版添加到主屏幕的步骤，安装弹窗与下载页共用。 */
  defineProps<{ platform: 'ios' | 'phone' }>();

  const { t } = useI18n();
  const STEPS: Record<'ios' | 'phone', { key: string; icon?: string }[]> = {
    ios: [{ key: 'share', icon: icon.pwa.iosShare }, { key: 'add', icon: icon.common.plus }, { key: 'confirm' }],
    phone: [{ key: 'menu' }, { key: 'add' }],
  };
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .install-steps {
    --install-soft: #efedff;
    --install-muted: #5b5f70;

    display: grid;
    gap: .ui-space(18px) [];
    margin: 0;
    padding: 0;
    color: var(--text-color);
    line-height: 1.65;
    list-style: none;

    html[data-theme='night'] & {
      --install-soft: #34335a;
      --install-muted: var(--desc-color);
    }

    li {
      display: grid;
      grid-template-columns: .ui-layout(26px) [] minmax(0, 1fr);
      gap: 0 .ui-space(14px) [];
    }

    strong {
      display: block;
      font-size: .ui-font(16px) [];
      font-weight: 700;
      line-height: .ui-layout(26px) [];
    }

    p {
      margin: .ui-space(3px) [] 0 0;
      color: var(--install-muted);
      font-size: .ui-font(15px) [];
    }
  }

  .install-steps__index,
  .install-steps__icon {
    background: var(--install-soft);
    color: var(--workspace-purple-text);
  }

  .install-steps__index {
    display: grid;
    place-items: center;
    width: .ui-layout(26px) [];
    height: .ui-layout(26px) [];
    border-radius: 50%;
    font-size: .ui-font(14px) [];
    font-weight: 700;
  }

  .install-steps__icon {
    display: inline-grid;
    place-items: center;
    width: .ui-layout(24px) [];
    height: .ui-layout(24px) [];
    margin-left: .ui-space(5px) [];
    border-radius: 7px;
    line-height: 1;
    vertical-align: middle;
    transform: translateY(-1px);
  }

  .install-steps__option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(12px) [];
    max-width: .ui-layout(300px) [];
    margin-top: .ui-space(9px) [];
    padding: .ui-space(9px) [] .ui-space(14px) [];
    border: 1px solid var(--workspace-border);
    border-radius: 12px;
    background: var(--workspace-canvas);
    font-size: .ui-font(15px) [];

    /* iOS 系统开关的示意 */
    i {
      position: relative;
      flex: none;
      width: .ui-layout(44px) [];
      height: .ui-layout(26px) [];
      border-radius: 13px;
      background: #34c759;

      &::after {
        content: '';
        position: absolute;
        top: 3px;
        right: 3px;
        width: .ui-layout(20px) [];
        height: .ui-layout(20px) [];
        border-radius: 50%;
        background: #fff;
      }
    }
  }
</style>
