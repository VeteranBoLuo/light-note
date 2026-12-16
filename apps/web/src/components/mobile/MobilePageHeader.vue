<template>
  <header class="mobile-page-header" :style="{ '--header-side': sideWidth ? sideWidth + 'px' : undefined }">
    <div ref="leading" class="mobile-page-header__leading">
      <BButton
        v-if="showBack"
        class="mobile-page-header__back"
        :type="leadingLabel ? 'text' : 'ghost'"
        :icon-only="!leadingLabel"
        :disabled="backDisabled"
        :aria-label="leadingLabel || backLabel || t('common.back')"
        :title="leadingLabel || backLabel || t('common.back')"
        @click="emit('back')"
      >
        <template v-if="leadingLabel">{{ leadingLabel }}</template>
        <SvgIcon v-else :src="icon.arrow_left" size="20" aria-hidden="true" />
      </BButton>
    </div>
    <h1 :id="titleId" class="mobile-page-header__title" :title="title">
      <BButton v-if="titleActionable" class="mobile-page-header__reset" type="ghost" @click="emit('titleClick')">
        <span>{{ title }}</span>
      </BButton>
      <template v-else>{{ title }}</template>
    </h1>
    <div ref="actions" class="mobile-page-header__actions"><slot /></div>
  </header>
</template>

<script setup lang="ts">
  import { onBeforeUnmount, onMounted, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  withDefaults(
    defineProps<{
      title: string;
      titleId?: string;
      showBack?: boolean;
      backLabel?: string;
      backDisabled?: boolean;
      leadingLabel?: string;
      titleActionable?: boolean;
    }>(),
    { showBack: true },
  );
  const emit = defineEmits<{ back: []; titleClick: [] }>();
  const { t } = useI18n();
  const leading = ref<HTMLElement>();
  const actions = ref<HTMLElement>();
  const sideWidth = ref(0);
  let observer: ResizeObserver | undefined;

  // 按较宽一侧对称留位，支持文字操作、权限变化和语言切换。两侧按内容定宽，不受标题影响。
  function measure() {
    sideWidth.value = Math.ceil(
      Math.max(leading.value?.getBoundingClientRect().width || 0, actions.value?.getBoundingClientRect().width || 0),
    );
  }
  onMounted(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(measure);
    observer.observe(leading.value!);
    observer.observe(actions.value!);
  });
  onBeforeUnmount(() => observer?.disconnect());
</script>

<style scoped lang="less">
  .mobile-page-header {
    --mobile-header-column: max(var(--header-side, 0px), var(--ui-control-44, 44px));
    display: grid;
    grid-template-columns: var(--mobile-header-column) minmax(0, 1fr) var(--mobile-header-column);
    align-items: center;
    gap: var(--ui-space-6, 6px);
    height: var(--ui-layout-56, 56px);
    padding: 0 var(--ui-space-12, 12px);
    box-sizing: border-box;
    flex: none;
    color: var(--text-color);
  }
  .mobile-page-header__leading,
  .mobile-page-header__actions {
    display: flex;
    align-items: center;
    width: max-content;
    gap: var(--ui-space-4, 4px);
  }
  .mobile-page-header__actions {
    justify-self: end;
    // 窄屏保留两个图标的空间。较长的文字操作先换行，避免标题消失。
    max-width: max(var(--ui-space-96, 96px), 28vw);
    :slotted(.b_btn:not(.is-icon-only)) {
      max-width: 100%;
      min-width: 0;
      height: auto;
      min-height: var(--ui-control-32, 32px);
      padding-inline: var(--ui-space-6, 6px);
      white-space: normal;
      line-height: 1.3;
      font-size: var(--ui-font-13, 13px);
    }
  }
  .mobile-page-header__back.b_btn {
    min-width: var(--ui-control-44, 44px);
    height: var(--ui-control-44, 44px);
    padding: 0;
    &.is-icon-only {
      width: var(--ui-control-44, 44px);
      color: inherit;
    }
  }
  .mobile-page-header__title {
    margin: 0;
    min-width: 0;
    font-size: var(--ui-font-18, 18px);
    font-weight: 600;
    line-height: 1.4;
    text-align: center;
    color: inherit;
  }
  .mobile-page-header__title,
  .mobile-page-header__reset span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mobile-page-header__reset.b_btn {
    max-width: 100%;
    margin-inline: auto;
    height: var(--ui-control-44, 44px);
    padding: 0;
    font: inherit;
    color: inherit;
    outline-offset: -2px;
  }
</style>
