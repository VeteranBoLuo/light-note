<template>
  <BModal
    :visible="true"
    :title="title"
    :show-footer="false"
    :history-closable="false"
    modal-class="manor-settings-modal"
    mask-class="manor-settings-mask"
    initial-focus=":scope"
    @close="emit('leave', 'close')"
  >
    <template #title>
      <span class="manor-sign">{{ title }}</span>
    </template>
    <template v-if="reminders" #headerActions>
      <BButton
        class="manor-back"
        :aria-label="t('manor.menu.back')"
        @click="switchPage(false)"
        @keydown.esc.stop.prevent="switchPage(false)"
      >
        <span class="manor-art is-back" aria-hidden="true"></span>
      </BButton>
    </template>
    <div ref="content" v-auto-scrollbar.unstyled class="manor-paper manor-scrollbar" @keydown="backOnEscape">
      <ManorReminderPreferences v-if="reminders" appearance="game" />
      <ManorMenuHome
        v-else
        :summary="summary"
        :music-enabled="musicEnabled"
        :playback-failed="playbackFailed"
        @music="emit('music', $event)"
        @settings="switchPage(true)"
        @leave="emit('leave', $event)"
      />
    </div>
  </BModal>
</template>

<script lang="ts">
  export interface ManorMenuSummary {
    days: number;
    done: number;
    total: number;
    level: number;
    growthReady: boolean;
    waterReady: boolean;
    waterPending: boolean;
    leaderboard: boolean;
  }
  export type MenuDestination = 'close' | 'daily' | 'level' | 'memories' | 'leaderboard' | 'rules';
</script>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { vAutoScrollbar } from '@/directives/autoScrollbar';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { registerMobileOverlayHistory, releaseMobileOverlayHistory, type MobileOverlayHistoryHandle } from '@/utils/mobileOverlayHistory';
  import ManorMenuHome from './ManorMenuHome.vue';
  import ManorReminderPreferences from './ManorReminderPreferences.vue';

  defineProps<{ summary: ManorMenuSummary; musicEnabled: boolean; playbackFailed: boolean }>();
  const emit = defineEmits<{ leave: [destination: MenuDestination]; music: [enabled: boolean] }>();
  const { t } = useI18n();
  const content = ref<HTMLElement>();
  const reminders = ref(false);
  const mobile = useMobileLayout();
  const title = computed(() => t(reminders.value ? 'manor.reminders.title' : 'manor.menu.title'));

  async function switchPage(show: boolean) {
    reminders.value = show;
    await nextTick();
    const pane = content.value;
    if (!pane) return;
    pane.scrollTop = 0;
    pane
      .querySelector<HTMLElement>(show ? '[role="switch"]:not([aria-disabled])' : '[data-action="reminder-settings"]')
      ?.focus({ preventScroll: true });
  }

  function backToMenu() {
    if (!reminders.value) return false;
    void switchPage(false);
    return true;
  }
  defineExpose({ backToMenu });

  // 两页共用一个历史占位。返回到首页后补回占位，点关闭则一次退出整个弹框。
  let historyHandle: MobileOverlayHistoryHandle | null = null;
  watch([mobile, reminders], ([isMobile]) => {
    if (isMobile) {
      historyHandle ??= registerMobileOverlayHistory(() => {
        historyHandle = null;
        if (!backToMenu()) emit('leave', 'close');
      });
    } else {
      releaseMobileOverlayHistory(historyHandle);
      historyHandle = null;
    }
  }, { immediate: true });
  onBeforeUnmount(() => releaseMobileOverlayHistory(historyHandle));

  function backOnEscape(event: KeyboardEvent) {
    if (!reminders.value || event.key !== 'Escape' || event.isComposing || event.repeat) return;
    event.stopPropagation();
    event.preventDefault();
    void switchPage(false);
  }
</script>

<style lang="less">
  @import (less) '../../../public/manor/knowledge-garden-v19/manor-scrollbar.css';

  .manor-settings-mask {
    background: rgba(37, 45, 25, 0.43);
    backdrop-filter: blur(var(--ui-space-6, 6px));
  }
  .manor-settings-mask .modal-view.manor-settings-modal {
    --text-color: #513015;
    --desc-color: #81532a;
    --primary-color: #638c25;
    --error-color: #a03925;
    width: var(--ui-layout-580, 580px);
    height: var(--ui-layout-430, 430px);
    min-width: 0;
    max-width: calc(100% - var(--ui-space-36, 36px));
    max-height: calc(100% - var(--ui-space-48, 48px));
    padding: 0 var(--ui-space-12, 12px) var(--ui-space-12, 12px);
    color: var(--text-color);
    border: 3px solid #b97a38;
    border-radius: var(--ui-layout-26, 26px);
    background:
      repeating-linear-gradient(
        178deg,
        #fff4bf33 0 0.5%,
        transparent 0.7% 2%,
        #a55a1a11 2.5% 3%,
        transparent 3.2% 5.6%
      ),
      linear-gradient(#f8d596, #e7ab60 54%, #f2c686);
    box-shadow:
      inset 0 0 0 3px #ffe4a8,
      inset 0 0 0 4px #dc994e,
      inset 0 7px 6px #fff1b9,
      0 5px #926032,
      0 14px 24px #311c1166;

    &::before,
    &::after {
      content: '';
      position: absolute;
      bottom: var(--ui-space-6, 6px);
      width: var(--ui-layout-9, 9px);
      height: var(--ui-layout-9, 9px);
      border-radius: 50%;
      background: radial-gradient(circle at 30% 24%, #fff5b1, #ef9d36 37%, #8c4014 75%);
    }
    &::before {
      left: var(--ui-space-7, 7px);
    }
    &::after {
      right: var(--ui-space-7, 7px);
    }
    .modal-header {
      position: static;
      height: var(--ui-layout-46, 46px);
      padding: 0;
      border: 0;
      justify-content: center;
    }
    .modal-title {
      color: inherit;
    }
    .manor-sign {
      --leaf-size: var(--ui-layout-62, 62px);
      position: relative;
      display: grid;
      place-items: center;
      box-sizing: border-box;
      min-width: var(--ui-layout-208, 208px);
      min-height: var(--ui-layout-56, 56px);
      padding-inline: var(--ui-space-32, 32px);
      transform: translateY(-26%) rotate(-0.6deg);
      border: 3px solid #ffe9a3;
      border-radius: var(--ui-layout-19, 19px);
      background: linear-gradient(178deg, #b0cc58 12%, #95b946 13% 46%, #749f30 48%, #507725);
      color: #fffde3;
      font-weight: 900;
      font-size: var(--ui-font-25, 25px);
      line-height: 1.05;
      text-shadow:
        0 2px #42611e,
        0 3px 2px #304611;
      box-shadow:
        0 0 0 2px #b77b37,
        0 5px #9b622a,
        0 8px 8px #88480050,
        inset 0 0 0 2px #577e24,
        inset 0 4px 1px #f1ff99;
      &::before,
      &::after {
        content: '';
        position: absolute;
        width: var(--leaf-size);
        height: var(--leaf-size);
        background-image: url('/manor/knowledge-garden-v19/farm/game-ui-r53.webp');
        background-repeat: no-repeat;
        filter: drop-shadow(0 2px 1px #54331366);
      }
      &::before {
        left: calc(-0.5 * var(--leaf-size));
        background-size: 647.4453% 323.7226%;
        background-position: 79.6% 99.6737%;
      }
      &::after {
        right: calc(-0.5 * var(--leaf-size));
        background-size: 645.0909% 322.5455%;
        background-position: 99.3329% 100%;
      }
    }
    .modal-close.b_btn,
    .manor-back.b_btn {
      position: absolute;
      display: grid;
      place-items: center;
      top: calc(-1 * var(--ui-space-12, 12px));
      width: var(--ui-control-44, 44px);
      height: var(--ui-control-44, 44px);
      padding: 0;
      border: 3px solid #ffedb9;
      border-radius: 50%;
      color: #fff9e8;
      box-shadow:
        0 0 0 1px #bd6b2c,
        0 4px #ac5629,
        0 6px 6px #6e370f55,
        inset 0 2px 2px #ffd79b;
      &:hover {
        filter: brightness(1.06);
      }
    }
    .modal-close.b_btn {
      right: calc(-1 * var(--ui-space-12, 12px));
      background: linear-gradient(#ffab74, #fb7648 52%, #e65a34);
    }
    .manor-back.b_btn {
      left: calc(-1 * var(--ui-space-12, 12px));
      background: linear-gradient(#fff1b2, #fac04e);
    }
    .manor-art {
      display: inline-block;
      flex: none;
      aspect-ratio: 1;
      background-image: url('/manor/knowledge-garden-v19/farm/game-ui-r53.webp');
      background-repeat: no-repeat;
      &.is-back {
        width: var(--ui-layout-26, 26px);
        background-size: 649.82% 324.91%;
        background-position: 99.27% 57%;
      }
      &.is-water {
        background-size: 657.04% 328.52%;
        background-position: 20.74% 56.73%;
      }
    }
    .modal-content {
      padding: 0;
      overflow: hidden;
      border: 2px solid #c58c4a;
      border-radius: var(--ui-space-16, 16px);
      background: radial-gradient(ellipse at 50% 12%, #fffefa 15%, #fffaeb 65%, #ffebc2);
      box-shadow:
        inset 0 0 0 2px #fffdf2,
        0 2px #ffe3a6;
    }
    .manor-paper {
      box-sizing: border-box;
      height: 100%;
      overflow: hidden auto;
      overscroll-behavior: contain;
      padding: var(--ui-space-12, 12px);
      --manor-scrollbar-size: var(--ui-space-6, 6px);
      --manor-scrollbar-inset: var(--ui-space-1, 1px);
    }
    .b-switch {
      min-width: var(--ui-control-44, 44px);
      min-height: var(--ui-control-44, 44px);
      justify-content: center;
    }
    .b-switch__track {
      background: linear-gradient(#ad8150, #cda679);
      box-shadow:
        inset 0 1px 3px #58300699,
        0 1px #fff;
    }
    .b-switch.is-checked .b-switch__track {
      background: linear-gradient(#6da324, #a1cd44);
    }
    .b-switch__thumb {
      background: linear-gradient(#fffff0, #ffefc7);
      box-shadow:
        inset 0 -2px #e4c185,
        0 1px 2px #66370888;
    }
    :is(.b-switch, .b_btn):focus-visible {
      outline: 2px solid #557023;
      outline-offset: 1px;
    }
    @media (max-width: 540px) {
      height: var(--ui-layout-470, 470px);
      padding: 0 var(--ui-space-8, 8px) var(--ui-space-9, 9px);
      .manor-paper {
        padding: var(--ui-space-10, 10px) var(--ui-space-8, 8px);
      }
      .manor-sign {
        --leaf-size: var(--ui-layout-50, 50px);
        min-width: var(--ui-layout-154, 154px);
        font-size: var(--ui-font-20, 20px);
        padding-inline: var(--ui-space-24, 24px);
      }
      .modal-header {
        height: var(--ui-layout-42, 42px);
      }
      &::before,
      &::after {
        bottom: var(--ui-space-4, 4px);
      }
    }
    @media (max-height: 480px) {
      .modal-header {
        height: var(--ui-layout-36, 36px);
      }
      .manor-sign {
        --leaf-size: var(--ui-layout-50, 50px);
        min-height: var(--ui-layout-44, 44px);
        font-size: var(--ui-font-19, 19px);
      }
      .manor-paper {
        padding-block: var(--ui-space-6, 6px);
      }
    }
    @media (prefers-reduced-motion: no-preference) {
      .manor-paper > * {
        animation: manor-menu-page 0.15s ease-out;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      &,
      .b-switch__thumb,
      .b_btn {
        animation: none;
        transition: none;
      }
    }
  }
  @keyframes manor-menu-page {
    from {
      opacity: 0.55;
      translate: 0 var(--ui-space-3, 3px);
    }
    to {
      opacity: 1;
      translate: 0 0;
    }
  }
</style>
