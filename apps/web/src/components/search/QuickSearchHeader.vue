<template>
  <header class="quick-search-header" :class="{ 'is-mobile': mobile }">
    <div v-if="!mobile" class="quick-search-heading">
      <h2>{{ t('resourceCenter.title') }}</h2>
      <BButton type="ghost" icon-only :aria-label="t('resourceCenter.cancel')" @click="emit('close')">
        <SvgIcon :src="icon.navigation.close" size="18" aria-hidden="true" />
      </BButton>
    </div>
    <div class="quick-search-bar">
      <BButton v-if="mobile" type="ghost" icon-only :aria-label="t('common.back')" @click="emit('close')">
        <SvgIcon :src="icon.arrow_left" size="20" aria-hidden="true" />
      </BButton>
      <BInput
        :id="mobile ? 'mobile-global-search-input' : 'global-search-input'"
        ref="inputRef"
        v-model:value="keyword"
        :placeholder="placeholder"
        :height="mobile ? '42px' : '46px'"
        :aria-describedby="helpOpen ? helpId : undefined"
        autocomplete="off"
        @input="emit('input')"
        @enter="emit('enter')"
        @keydown="onKeydown"
      >
        <template #prefix>
          <SvgIcon :src="icon.navigation.search" :size="mobile ? 18 : 20" aria-hidden="true" />
        </template>
        <template #suffix>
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
            <SvgIcon :src="icon.drawingNote.help" :size="mobile ? 20 : 18" aria-hidden="true" />
          </BButton>
          <BButton
            v-if="keyword"
            class="quick-search-clear"
            type="ghost"
            icon-only
            :aria-label="t('resourceCenter.clear')"
            @mousedown.prevent
            @click="setKeyword('')"
          >
            <SvgIcon :src="icon.navigation.close" size="15" aria-hidden="true" />
          </BButton>
          <kbd v-else-if="!mobile && shortcut">{{ shortcut }}</kbd>
        </template>
      </BInput>
    </div>
    <BCollapse :id="helpId" :open="helpOpen">
      <SearchUsageExamples quick :mobile="mobile" class="quick-search-examples" @select="setKeyword" />
    </BCollapse>
    <PublicSearchScopeControl
      class="quick-search-scope"
      publication-entry
      @change="dismissHelp"
      @publish="emit('publish')"
    />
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
  function setKeyword(value: string) {
    keyword.value = value;
    emit('input');
    dismissHelp();
  }
  function dismissHelp() {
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
  defineExpose({ focus, helpOpen, dismissHelp, setKeyword });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .quick-search-header {
    flex-shrink: 0;
    padding: .ui-space(12px) [] .ui-space(20px) [] .ui-space(4px) [];
    border-bottom: 1px solid var(--surface-divider-color);
  }
  .quick-search-heading,
  .quick-search-bar {
    display: flex;
    align-items: center;
  }
  .quick-search-heading {
    justify-content: space-between;
    margin-bottom: .ui-space(8px) [];
    h2 {
      margin: 0;
      font-size: .ui-font(18px) [];
      line-height: 1.35;
      font-weight: 700;
    }
    .b_btn {
      margin-right: calc(-1 * var(--ui-space-5, 5px));
    }
  }
  .quick-search-header .is-icon-only {
    flex-shrink: 0;
    color: var(--desc-color);
    width: .ui-control(28px) [];
    height: .ui-control(28px) [];
    border-radius: 8px;
  }
  .quick-search-bar {
    > .input-container {
      min-width: 0;
      flex: 1;
    }
    :deep(.b-input) {
      border-radius: 12px;
      font-size: .ui-font(15px) [];
      padding-left: .ui-space(40px) [] !important;
      padding-right: .ui-space(100px) [] !important;
      background: var(--surface-panel-bg);
      &:focus {
        background: var(--menu-body-bg-color);
        box-shadow: 0 0 0 3px #645cef12;
      }
    }
    :deep(.prefix-icon) {
      left: .ui-space(12px) [];
      color: var(--workspace-purple-text);
      pointer-events: none;
    }
    :deep(.suffix-icon) {
      display: flex;
      align-items: center;
      gap: .ui-space(6px) [];
    }
    .quick-search-help[aria-expanded='true'] {
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
    }
    kbd,
    .quick-search-clear {
      min-width: .ui-layout(34px) [];
    }
    kbd {
      box-sizing: border-box;
      text-align: center;
      padding: .ui-space(2px) [] .ui-space(5px) [];
      border: 1px solid var(--surface-border-color);
      border-radius: 5px;
      color: var(--desc-color);
      font-family: inherit;
      font-size: .ui-font(11px) [];
    }
  }
  .quick-search-examples {
    margin-top: .ui-space(10px) [];
  }
  .quick-search-scope {
    margin-top: .ui-space(4px) [];
  }
  .quick-search-header:not(.is-mobile) .quick-search-scope {
    min-height: .ui-control(34px) [];
    font-weight: 400;
    :deep(.b-switch__track) {
      transform: scale(0.86);
    }
  }
  .quick-search-header.is-mobile {
    padding: .ui-space(7px) [] .ui-space(14px) [] .ui-space(6px) [];
    .quick-search-bar {
      margin-left: calc(-1 * var(--ui-space-10, 10px));
      gap: .ui-space(1px) [];
      > .b_btn {
        color: var(--text-color);
      }
      :deep(.b-input) {
        padding-left: .ui-space(36px) [] !important;
        padding-right: .ui-space(90px) [] !important;
        &:placeholder-shown {
          padding-right: .ui-space(46px) [] !important;
        }
      }
      :deep(.suffix-icon) {
        right: 0;
        gap: 0;
      }
      .is-icon-only {
        width: .ui-control(44px) [];
        height: .ui-control(44px) [];
      }
      .quick-search-help[aria-expanded='true'] {
        background: transparent;
      }
      .quick-search-clear {
        order: -1;
      }
    }
    .quick-search-scope {
      margin-top: .ui-space(6px) [];
    }
    .quick-search-examples {
      margin-top: .ui-space(8px) [];
    }
  }
</style>
