<template>
  <section v-if="items.length" class="tag-match-strip" :aria-label="t('resourceCenter.tagMatches.title')">
    <span class="tag-match-strip__heading" :title="t('resourceCenter.tagMatches.hint')">
      {{ t('resourceCenter.tagMatches.title') }}
      <span v-if="items.length > 1">{{ items.length }}</span>
    </span>
    <div class="tag-match-strip__list">
      <BButton
        v-for="item in items"
        :key="item.id"
        class="tag-match-card"
        :title="[item.name, item.description, t('resourceCenter.tagMatches.hint')].filter(Boolean).join(' · ')"
        :aria-label="t('resourceCenter.tagMatches.open', { name: item.name })"
        @click="emit('open', item)"
      >
        <span class="tag-match-card__icon" aria-hidden="true">
          <SvgIcon :src="item.iconUrl || icon.resource.tag" size="15" />
        </span>
        <span class="tag-match-card__body">
          <strong v-html="highlightKeyword(item.name, keyword || '')"></strong>
          <span class="tag-match-card__counts">
            <span class="tag-total">{{
              t('resourceCenter.tagMatches.resourceCount', { count: item.counts.total })
            }}</span>
            <span v-if="item.counts.bookmark">{{ t('resourceCenter.types.bookmark') }} {{ item.counts.bookmark }}</span>
            <span v-if="item.counts.note">{{ t('resourceCenter.types.note') }} {{ item.counts.note }}</span>
            <span v-if="item.counts.file">{{ t('resourceCenter.types.file') }} {{ item.counts.file }}</span>
          </span>
        </span>
        <SvgIcon class="tag-match-card__arrow" :src="icon.arrow_right" size="15" aria-hidden="true" />
      </BButton>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { highlightKeyword } from '@/utils/globalSearchHighlight';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import type { TagMatchItem } from '@/api/search.ts';

  defineProps<{ items: TagMatchItem[]; keyword?: string }>();
  const emit = defineEmits<{ open: [item: TagMatchItem] }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  .tag-match-strip {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    padding-block: var(--ui-space-4, 4px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
  }
  .tag-match-strip__heading {
    flex: none;
    max-width: 28%;
  }
  .tag-match-strip__list {
    display: flex;
    min-width: 0;
    flex: 1;
    gap: var(--ui-space-8, 8px);
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: thin;
    scroll-snap-type: x proximity;
  }
  .tag-match-card {
    scroll-snap-align: start;
  }
  .tag-match-card.b_btn {
    line-height: 1.45;
    display: flex;
    flex: none;
    max-width: 100%;
    min-width: 0;
    height: auto;
    min-height: var(--ui-control-32, 32px);
    padding: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
    gap: var(--ui-space-6, 6px);
    color: var(--workspace-tag-text);
    font-size: inherit;
    background: color-mix(in srgb, var(--workspace-tag-selected) 52%, var(--workspace-content));
    border: 1px solid color-mix(in srgb, var(--workspace-tag-text) 18%, var(--workspace-content));
    border-radius: 9px;
    &:hover,
    &:focus-visible {
      border-color: var(--workspace-tag-text);
      outline-offset: -2px;
    }
  }
  .tag-match-card__icon {
    display: flex;
    flex: none;
  }
  .tag-match-card__body,
  .tag-match-card__counts {
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
  }
  strong {
    max-width: min(100%, var(--ui-layout-180, 180px));
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tag-match-card__counts {
    color: var(--workspace-muted);
    font-weight: 400;
    white-space: nowrap;
  }
  .tag-total {
    color: var(--workspace-tag-text);
    border-right: 1px solid var(--workspace-border);
    padding-right: var(--ui-space-8, 8px);
    &:only-child {
      border: 0;
      padding: 0;
    }
  }
  .tag-match-card__arrow {
    margin-left: auto;
    flex: none;
  }
  @media (max-width: 767px) {
    .tag-match-card.b_btn {
      min-height: var(--mobile-touch-size, var(--ui-control-44, 44px));
      padding-inline: var(--ui-space-8, 8px);
      flex: 0 0 100%;
      font-size: var(--ui-font-11, 11px);
    }
    .tag-match-card__counts {
      gap: var(--ui-space-6, 6px);
    }
  }
</style>
