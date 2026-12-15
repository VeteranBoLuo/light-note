<template>
  <header class="quick-search-header" :class="{ 'is-mobile': mobile }" @keydown.esc="dismissHelp">
    <div v-if="!mobile" class="quick-search-heading">
      <div>
        <div class="quick-search-title">
          <h2>{{ t('resourceCenter.title') }}</h2>
          <BButton
            class="quick-search-help"
            type="text"
            tone="muted"
            icon-only
            :aria-label="t('featureShortcut.searchHelp')"
            :aria-expanded="helpOpen"
            :aria-controls="helpId"
            @mousedown.prevent
            @click="toggleHelp"
          >
            <SvgIcon :src="icon.drawingNote.help" size="16" aria-hidden="true" />
          </BButton>
        </div>
        <div class="quick-search-subtitle">
          <p :class="{ 'is-hidden': helpOpen }">{{ t('featureShortcut.subtitle') }}</p>
          <SearchUsageExamples :id="helpId" variant="subtitle" :class="{ 'is-hidden': !helpOpen }" />
        </div>
      </div>
      <BButton type="ghost" icon-only :aria-label="t('resourceCenter.cancel')" @click="emit('close')">
        <SvgIcon :src="icon.navigation.close" size="18" aria-hidden="true" />
      </BButton>
    </div>
    <div class="quick-search-bar">
      <BButton v-if="mobile" type="ghost" icon-only :aria-label="t('common.back')" @click="emit('close')">
        <SvgIcon :src="icon.noteDetail.back" size="19" aria-hidden="true" />
      </BButton>
      <BInput
        :id="mobile ? 'mobile-global-search-input' : 'global-search-input'"
        ref="inputRef"
        v-model:value="keyword"
        :placeholder="placeholder"
        :height="mobile ? '40px' : '48px'"
        :aria-describedby="helpOpen ? helpId : undefined"
        clearable
        @input="onInput"
        @enter="emit('enter')"
        @keydown="onKeydown"
      >
        <template #prefix>
          <SvgIcon :src="icon.navigation.search" :size="mobile ? 17 : 19" aria-hidden="true" />
        </template>
        <template #suffix>
          <BButton
            v-if="mobile"
            class="quick-search-help"
            type="text"
            tone="muted"
            icon-only
            :aria-label="t('featureShortcut.searchHelp')"
            :aria-expanded="helpOpen"
            :aria-controls="helpId"
            @mousedown.prevent
            @click="toggleHelp"
          >
            <SvgIcon :src="icon.drawingNote.help" size="18" aria-hidden="true" />
          </BButton>
          <kbd v-else-if="shortcut">{{ shortcut }}</kbd>
        </template>
      </BInput>
      <BButton v-if="mobile" type="text" tone="muted" class="quick-search-cancel" @click="emit('close')">
        {{ t('globalSearch.cancel') }}
      </BButton>
    </div>
    <PublicSearchScopeControl class="quick-search-scope" publication-entry @publish="emit('publish')" />
    <BCollapse v-if="mobile" :id="helpId" :open="helpOpen">
      <SearchUsageExamples variant="inline" class="quick-search-examples" />
    </BCollapse>
  </header>
</template>

<script setup lang="ts">
  import { ref, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCollapse from '@/components/base/BasicComponents/BCollapse.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import PublicSearchScopeControl from '@/components/publicResources/PublicSearchScopeControl.vue';
  import icon from '@/config/icon';
  import SearchUsageExamples from './SearchUsageExamples.vue';

  defineProps<{ mobile?: boolean; placeholder: string; shortcut?: string }>();
  const emit = defineEmits<{ input: []; enter: []; keydown: [event: KeyboardEvent]; close: []; publish: [] }>();
  const keyword = defineModel<string>({ required: true });
  const { t } = useI18n();
  const inputRef = ref<InstanceType<typeof BInput>>();
  const helpId = useId();
  const helpOpen = ref(false);

  function focus() {
    inputRef.value?.focus();
  }
  function toggleHelp() {
    helpOpen.value = !helpOpen.value;
    focus();
  }
  function onInput(value: string) {
    // 点清空时焦点会离开输入框，立即恢复以便继续输入并保留软键盘。
    if (!value) focus();
    emit('input');
  }
  function dismissHelp(event: KeyboardEvent) {
    if (!helpOpen.value || event.isComposing || event.keyCode === 229) return;
    event.stopPropagation();
    event.preventDefault();
    helpOpen.value = false;
    focus();
  }
  function onKeydown(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') helpOpen.value = false;
    emit('keydown', event);
  }
  watch(keyword, () => {
    helpOpen.value = false;
  });
  defineExpose({ focus });
</script>

<style scoped lang="less">
  .quick-search-header {
    flex-shrink: 0;
    padding: var(--ui-space-16, 16px) var(--ui-space-18, 18px) var(--ui-space-8, 8px);
    border-bottom: 1px solid var(--surface-divider-color);
  }
  .quick-search-heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    margin-bottom: var(--ui-space-12, 12px);
  }
  .quick-search-bar,
  .quick-search-title {
    display: flex;
    align-items: center;
  }
  .quick-search-title {
    gap: var(--ui-space-4, 4px);
  }
  .quick-search-title .quick-search-help {
    height: var(--ui-control-24, 24px);
  }
  .quick-search-heading h2 {
    margin: 0;
    font-size: var(--ui-font-18, 18px);
    line-height: 1.35;
    font-weight: 700;
  }
  .quick-search-subtitle {
    /* 两种文案共用一格，按较高的内容留位，切换时输入框与结果不跳动。 */
    display: grid;
    margin-top: var(--ui-space-3, 3px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.4;
  }
  .quick-search-subtitle > * {
    grid-area: 1 / 1;
    margin: 0;
  }
  .quick-search-subtitle .is-hidden {
    visibility: hidden;
  }
  .quick-search-bar {
    gap: var(--ui-space-8, 8px);
  }
  .quick-search-heading > .b_btn,
  .quick-search-bar > .b_btn {
    flex-shrink: 0;
    color: var(--desc-color);
  }
  .quick-search-bar > .input-container {
    min-width: 0;
    flex: 1;
  }
  .quick-search-bar :deep(.b-input) {
    border-radius: 13px;
    font-size: var(--ui-font-15, 15px);
  }
  .quick-search-bar :deep(.prefix-icon) {
    color: var(--desc-color);
    pointer-events: none;
  }
  .quick-search-header:not(.is-mobile) :deep(.b-input:focus + .prefix-icon) {
    color: var(--workspace-purple-text);
  }
  .quick-search-header:not(.is-mobile) .quick-search-bar :deep(.b-input:placeholder-shown) {
    padding-right: var(--ui-space-68, 68px) !important;
  }
  .quick-search-help[aria-expanded='true'] {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    border-radius: 50%;
  }
  .quick-search-bar kbd {
    padding: var(--ui-space-2, 2px) var(--ui-space-5, 5px);
    border: 1px solid var(--surface-border-color);
    border-radius: 6px;
    color: var(--desc-color);
    font-family: inherit;
    font-size: var(--ui-font-11, 11px);
  }
  .quick-search-scope {
    margin-top: var(--ui-space-8, 8px);
  }
  .quick-search-header:not(.is-mobile) .quick-search-scope {
    margin-top: var(--ui-space-6, 6px);
    font-weight: 400;
    :deep(.b-switch__track) {
      /* 只缩小轨道的视觉尺寸，保留开关原有的点击区域。 */
      transform: scale(0.86);
    }
    :deep(.public-search-scope__publish) {
      color: var(--workspace-purple-text);
    }
  }
  .quick-search-examples {
    margin-top: var(--ui-space-10, 10px);
  }
  .quick-search-header.is-mobile {
    padding: var(--ui-space-6, 6px) var(--ui-space-12, 12px) var(--ui-space-8, 8px);
  }
  .is-mobile .quick-search-bar {
    gap: var(--ui-space-4, 4px);
    margin-inline: calc(-1 * var(--ui-space-10, 10px)) calc(-1 * var(--ui-space-6, 6px));
  }
  .is-mobile .quick-search-bar :deep(.b-input) {
    border-radius: 10px;
    font-size: var(--ui-font-13, 13px);
  }
  .is-mobile .quick-search-bar :deep(.b-input:placeholder-shown) {
    padding-right: var(--ui-space-44, 44px) !important;
  }
  .is-mobile .quick-search-bar :deep(.suffix-icon) {
    right: 0;
  }
  .is-mobile .quick-search-bar .is-icon-only {
    width: var(--ui-control-44, 44px);
    height: var(--ui-control-44, 44px);
  }
  .is-mobile .quick-search-help[aria-expanded='true'] {
    padding: var(--ui-space-7, 7px);
    background-clip: content-box;
  }
  .is-mobile .quick-search-cancel {
    padding-inline: var(--ui-space-6, 6px);
    font-size: var(--ui-font-13, 13px);
  }
  .is-mobile .quick-search-bar :deep(.input-clear-btn)::after {
    content: '';
    position: absolute;
    inset: calc(-1 * var(--ui-space-13, 13px));
  }
</style>
