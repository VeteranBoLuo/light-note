<template>
  <section class="co-build-empty" :class="{ 'is-mobile': bookmark.isMobile }">
    <h2>{{ t('coBuild.empty.title') }}</h2>
    <ol>
      <li v-for="step in STEPS" :key="step.key">
        <span class="co-build-empty__icon" :class="`is-${step.key}`"><SvgIcon :src="step.icon" size="24" /></span>
        <strong>{{ t(`coBuild.empty.${step.key}`) }}</strong>
        <p>{{ t(`coBuild.empty.${step.key}Desc`) }}</p>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { bookmarkStore } from '@/store';

  const { t } = useI18n();
  const bookmark = bookmarkStore();
  const STEPS = [
    { key: 'write', icon: icon.drawingNote.pen },
    { key: 'vote', icon: icon.coBuild.voteOutline },
    { key: 'notify', icon: icon.settings.notification },
  ];
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  .co-build-empty {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: var(--ui-layout-410, 410px);
    text-align: center;
  }
  h2 {
    margin: 0;
    font-size: var(--ui-font-19, 19px);
    font-weight: 700;
    line-height: 1.5;
  }
  ol {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-20, 20px);
    margin: var(--ui-space-38, 38px) 0 0;
    padding: 0;
    list-style: none;
  }
  li {
    position: relative;
    min-width: 0;
  }
  // 三步之间的虚线，起止各避开图标。
  li + li::before {
    content: '';
    position: absolute;
    top: var(--ui-space-27, 27px);
    right: calc(50% + var(--ui-space-46, 46px));
    left: calc(var(--ui-space-30, 30px) - 50%);
    border-top: 2px dashed var(--co-build-track);
  }
  .co-build-empty__icon {
    .co-build-tint(18px);
    width: var(--ui-layout-56, 56px);
    height: var(--ui-layout-56, 56px);
    margin: 0 auto;
    color: var(--workspace-purple-text);
  }
  .is-vote {
    color: var(--info-color);
  }
  .is-notify {
    color: var(--workspace-note-text);
  }
  strong {
    display: block;
    margin-top: var(--ui-space-14, 14px);
    font-size: var(--ui-font-15, 15px);
    font-weight: var(--scene-strong);
    line-height: 1.6;
  }
  p {
    margin: var(--ui-space-3, 3px) 0 0;
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.65;
  }

  // 手机竖排：图标在左，文字在右，虚线连在图标之间。
  .is-mobile {
    min-height: 0;
    padding: var(--ui-space-14, 14px) 0 var(--ui-space-10, 10px);
    text-align: left;

    h2 {
      font-size: var(--ui-font-18, 18px);
    }
    ol {
      grid-template-columns: minmax(0, 1fr);
      margin-top: var(--ui-space-22, 22px);
    }
    li {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 0 var(--ui-space-14, 14px);
    }
    li + li::before {
      top: calc(0px - var(--ui-space-18, 18px));
      right: auto;
      left: var(--ui-space-21, 21px);
      height: var(--ui-space-16, 16px);
      border-top: 0;
      border-left: 2px dashed var(--co-build-track);
    }
    .co-build-empty__icon {
      grid-row: span 2;
      width: var(--ui-layout-44, 44px);
      height: var(--ui-layout-44, 44px);
      margin: 0;
      border-radius: 14px;
    }
    strong {
      align-self: end;
      margin-top: 0;
    }
    p {
      margin-top: 0;
    }
  }
</style>
