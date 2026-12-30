<template>
  <div v-if="quick" class="search-usage-examples is-quick">
    <span>{{ t(mobile ? 'featureShortcut.mobileHelp' : 'featureShortcut.quickHelp') }}</span>
    <div class="quick-examples">
      <span>{{ t('featureShortcut.tryExample') }}</span>
      <BButton
        v-for="example in examples"
        :key="example.query"
        type="ghost"
        @mousedown.prevent
        @click="emit('select', example.query)"
      >
        {{ example.query }}
      </BButton>
      <SvgIcon :src="icon.toolbox.arrow" size="15" aria-hidden="true" />
      <strong>会议记录</strong>
    </div>
  </div>
  <div v-else class="search-usage-examples is-popover">
    <strong>{{ t('featureShortcut.searchHelp') }}</strong>
    <span class="search-usage-hint">{{ t('featureShortcut.searchHelpHint') }}</span>
    <div class="search-usage-grid">
      <span v-for="example in examples" :key="example.query" class="search-usage-example">
        <code>{{ example.query }}</code>
        <span class="search-usage-arrow" aria-hidden="true">→</span>
        <span
          ><mark class="gs-highlight">{{ example.match }}</mark
          >{{ example.rest }}</span
        >
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';

  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  defineProps<{ quick?: boolean; mobile?: boolean }>();
  const emit = defineEmits<{ select: [query: string] }>();
  const { t } = useI18n();
  const examples = [
    { query: '会议', match: '会议', rest: '记录' },
    { query: 'huiyi', match: '会议', rest: '记录' },
    { query: 'hyjl', match: '会议记录', rest: '' },
  ];
</script>

<style scoped lang="less">
  .search-usage-examples {
    display: grid;
    gap: var(--ui-space-6, 6px);
    padding: var(--ui-space-12, 12px);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.5;
  }
  .search-usage-hint,
  .search-usage-arrow {
    color: var(--desc-color);
  }
  .search-usage-grid {
    display: grid;
    gap: var(--ui-space-6, 6px);
  }
  .search-usage-example {
    display: grid;
    grid-template-columns: 6ch auto 1fr;
    gap: var(--ui-space-12, 12px);
    align-items: baseline;
    white-space: nowrap;
  }
  .is-popover .search-usage-grid {
    margin-top: var(--ui-space-2, 2px);
    padding-top: var(--ui-space-8, 8px);
    border-top: 1px solid var(--surface-border-color);
  }
  .is-quick {
    gap: var(--ui-space-8, 8px);
    padding-inline: var(--ui-space-14, 14px);
    border-radius: 10px;
    color: var(--text-color);
    background: rgba(97, 92, 237, 0.06);
  }
  .quick-examples {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    color: var(--desc-color);
    strong {
      color: var(--text-color);
      font-weight: 550;
    }
    .b_btn {
      height: var(--ui-control-28, 28px);
      min-width: var(--ui-layout-48, 48px);
      padding: 0 var(--ui-space-10, 10px);
      color: var(--workspace-purple-text);
      background: var(--menu-body-bg-color);
      border: 1px solid var(--surface-border-color);
      border-radius: 7px;
      font-size: inherit;
      font-weight: 550;
      &:hover,
      &:focus-visible {
        border-color: var(--workspace-purple-text);
        background: var(--workspace-purple-selected);
      }
    }
  }
  @media (max-width: 767px) {
    .is-quick {
      padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    }
    .quick-examples {
      gap: var(--ui-space-5, 5px);
      font-size: var(--ui-font-12, 12px);
    }
    .quick-examples .b_btn {
      height: var(--ui-control-36, 36px);
      min-width: var(--ui-layout-44, 44px);
      padding-inline: var(--ui-space-6, 6px);
      font-size: var(--ui-font-13, 13px);
    }
  }
</style>
