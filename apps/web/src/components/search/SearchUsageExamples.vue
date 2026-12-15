<template>
  <div class="search-usage-examples" :class="`is-${variant}`">
    <strong v-if="variant !== 'subtitle'">{{ t('featureShortcut.searchHelp') }}</strong>
    <span v-if="variant === 'popover'" class="search-usage-hint">{{ t('featureShortcut.searchHelpHint') }}</span>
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

  withDefaults(defineProps<{ variant?: 'popover' | 'inline' | 'subtitle' }>(), { variant: 'popover' });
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
  .is-subtitle {
    color: var(--text-color);
    padding: 0;
    font-size: inherit;
    line-height: inherit;
  }
  .is-subtitle .search-usage-grid {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-12, 12px);
  }
  .is-subtitle .search-usage-example {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }
  .is-subtitle .search-usage-example + .search-usage-example {
    border-left: 1px solid var(--surface-border-color);
    padding-left: var(--ui-space-12, 12px);
  }
  .is-inline {
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--ui-space-16, 16px);
    padding: var(--ui-space-10, 10px) var(--ui-space-16, 16px);
    border-radius: 10px;
    color: var(--text-color);
    background: var(--workspace-purple-selected);
  }
  .is-inline strong {
    color: var(--workspace-purple-text);
  }
  .is-inline .search-usage-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .is-inline .search-usage-example {
    display: flex;
    justify-content: center;
    gap: var(--ui-space-8, 8px);
    border-left: 1px solid var(--surface-border-color);
  }
  @media (max-width: 767px) {
    .is-inline {
      font-size: var(--ui-font-12, 12px);
      gap: var(--ui-space-10, 10px);
      padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    }
    .is-inline .search-usage-grid {
      grid-template-columns: 1fr;
      gap: var(--ui-space-2, 2px);
    }
    .is-inline .search-usage-example {
      display: grid;
      padding-left: var(--ui-space-12, 12px);
    }
  }
</style>
