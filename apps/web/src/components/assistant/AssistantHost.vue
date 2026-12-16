<template>
  <BButton
    v-if="available && !shown && !obscured && route.name !== 'help'"
    type="primary"
    class="assistant-launch"
    :class="{ mobile, raised: mobile && bottomNav, waiting }"
    :aria-label="t(waiting ? 'assistant.waiting' : 'assistant.open')"
    @click="show"
  >
    <span v-if="waiting && !mobile">{{ t('assistant.waiting') }}</span>
    <SvgIcon :src="icon.organize.spark" :size="mobile ? 23 : 25" />
  </BButton>
  <AssistantDrawer
    v-if="mounted && available"
    :open="shown"
    :mobile="mobile"
    :guide-key="example"
    @consumed="example = undefined"
    @guide="visitGuide"
    @close="shown = false"
    @waiting="waiting = $event"
    @denied="reset"
  />
</template>
<script setup lang="ts">
  import { computed, defineAsyncComponent, onMounted, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { bookmarkStore } from '@/store';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useRouter, useRoute } from 'vue-router';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { useGuideBridge } from './guide';
  import { assistantAvailable, type GuideKey } from '@/api/assistantStatus';
  const props = defineProps<{ obscured: boolean; bottomNav: boolean }>();
  const AssistantDrawer = defineAsyncComponent(() => import('./AssistantDrawer.vue'));
  const { t } = useI18n();
  const router = useRouter(),
    route = useRoute(),
    guide = useGuideBridge();
  const example = ref<GuideKey>();
  async function visitGuide() {
    const owner = guide?.owner.value;
    if (!owner) return;
    const go = () => {
      if (guide?.owner.value === owner) void router.push({ name: 'help', query: { section: t('aiGuide.heading') } });
    };
    const hide = () => {
      shown.value = false;
    };
    if (mobile.value) await closeCurrentMobileOverlayThen(hide, go);
    else {
      hide();
      go();
    }
  }
  function launch(key: GuideKey) {
    if (
      !guide?.owner.value ||
      props.obscured ||
      shown.value ||
      !navigator.onLine ||
      document.hidden ||
      route.name !== 'help'
    )
      return false;
    probe?.abort();
    available.value = true;
    example.value = key;
    show();
    return true;
  }
  const bookmark = bookmarkStore();
  const mobile = computed(() => bookmark.isMobile);
  const available = ref(false),
    shown = ref(false),
    waiting = ref(false),
    mounted = ref(false);
  let probe: AbortController | undefined;
  function reset() {
    example.value = undefined;
    available.value = false;
    shown.value = mounted.value = waiting.value = false;
  }
  async function check() {
    probe?.abort();
    if (document.visibilityState === 'hidden' || !navigator.onLine) return;
    const controller = (probe = new AbortController());
    try {
      const ok = await assistantAvailable(controller.signal);
      if (!controller.signal.aborted) {
        if (!ok) reset();
        else available.value = true;
      }
    } catch {
      if (!controller.signal.aborted) reset();
    }
  }
  function show() {
    mounted.value = true;
    shown.value = true;
  }
  watch(shown, (v) => {
    if (!v) example.value = undefined;
  });
  watch(
    () => props.obscured,
    (v) => {
      if (v) shown.value = false;
    },
  );
  onMounted(() => {
    if (guide) guide.launch.value = launch;
    void check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
  });
  onBeforeUnmount(() => {
    probe?.abort();
    if (guide?.launch.value === launch) guide.launch.value = null;
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('online', check);
  });
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .assistant-launch.b_btn {
    position: fixed;
    z-index: 300;
    bottom: calc(var(--ui-space-24, 24px) + env(safe-area-inset-bottom, 0px));
    right: .ui-space(22px) [];
    height: .ui-control(48px) [];
    min-width: .ui-control(48px) [];
    border-radius: 16px;
    padding: 0 .ui-space(10px) [];
    gap: .ui-space(8px) [];
    background: linear-gradient(138deg, var(--primary-color), var(--button-primary-pressed));
    box-shadow: 0 5px 15px -3px color-mix(in srgb, var(--button-primary-bg) 38%, transparent);
    &:hover {
      background: var(--button-primary-hover);
    }
    &.mobile {
      right: .ui-space(14px) [];
      height: .ui-control(44px) [];
      min-width: .ui-control(44px) [];
    }
    &.raised {
      bottom: calc(var(--ui-layout-56, 56px) + env(safe-area-inset-bottom, 0px) + var(--ui-space-14, 14px));
    }
    &.mobile.waiting:after {
      content: '!';
      position: absolute;
      top: 0;
      right: 0;
      transform: translate(25%, -25%);
      border-radius: 50%;
      font-weight: 700;
      width: .ui-layout(18px) [];
      line-height: .ui-layout(18px) [];
      background: var(--chip-pending-bg);
      color: var(--chip-pending-fg);
      border: 1px solid var(--chip-pending-border);
    }
  }
</style>
