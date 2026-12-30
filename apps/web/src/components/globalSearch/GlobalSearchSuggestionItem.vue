<template>
  <div class="gs-suggestion-row">
    <BButton
      class="gs-suggestion"
      :title="item.nameHint?.full"
      :class="`gs-suggestion--${item.type}`"
      @click="emit('open', item)"
    >
      <span class="gs-suggestion__badge" aria-hidden="true">
        <SvgIcon :src="getSearchTypeIcon(item.type)" size="17" />
      </span>
      <span class="gs-suggestion__main">
        <span class="gs-suggestion__title" v-html="highlightedTitle"></span>
        <small class="gs-suggestion__meta"
          ><span v-if="item.origin === 'public'" class="gs-suggestion__public"
            >{{ t('publicResources.public') }} · {{ item.publicResource?.author.name }} · </span
          ><span v-html="highlightKeyword(metaText, keyword, false)"></span
          ><span v-if="matchedTag" v-html="' · #' + highlightKeyword(matchedTag, keyword)"></span
        ></small>
      </span>
    </BButton>
    <BTooltip v-if="item.type === 'file'" :title="t('resourceCenter.locateFile')">
      <BButton
        class="gs-suggestion__locate"
        icon-only
        :aria-label="`${t('resourceCenter.locateFile')}：${item.title}`"
        @click.stop="emit('locate', item)"
      >
        <SvgIcon :src="icon.toolbox.locate" size="17" aria-hidden="true" />
      </BButton>
    </BTooltip>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { SearchResultItem } from '@/api/search';
  import { getSearchTypeIcon } from '@/components/searchCenter/searchMeta';
  import { highlightKeyword, searchSegments } from '@/utils/globalSearchHighlight';

  const props = defineProps<{ item: SearchResultItem; keyword: string }>();
  const emit = defineEmits<{ open: [item: SearchResultItem]; locate: [item: SearchResultItem] }>();

  const { t } = useI18n();

  const highlightedTitle = computed(() => highlightKeyword(props.item.title, props.keyword, props.item.titleMatch));

  // 副标题统一为「类型 · 状态或时间」：待办等类型的状态串由服务端按语言拼好，
  // 前端不重复实现一套状态文案。
  const matchedTag = computed(
    () => props.item.tags?.find((tag) => searchSegments(tag.name, props.keyword).some((part) => part.highlight))?.name,
  );
  const metaText = computed(() => {
    const typeLabel = t(`resourceCenter.types.${props.item.type}`);
    if (props.item.origin === 'public') return [typeLabel, props.item.description].filter(Boolean).join(' · ');
    if (props.item.nameHint) return typeLabel + ' · ' + props.item.nameHint.short;
    const detail = String(props.item.description || props.item.extra || '').trim();
    return detail ? `${typeLabel} · ${detail}` : typeLabel;
  });
</script>

<style scoped lang="less">
  .gs-suggestion__public {
    color: var(--workspace-purple-text);
  }
  .gs-suggestion-row {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: var(--ui-space-4, 4px);
  }

  .gs-suggestion__locate {
    width: var(--ui-control-44, 44px);
    height: var(--ui-control-44, 44px);
    padding: 0;
    color: var(--text-color);
    background: transparent;
  }

  .gs-suggestion.b_btn {
    min-width: 0;
    flex: 1 1 auto;
    width: 100%;
    min-height: var(--ui-control-56, 56px);
    padding: 0 var(--ui-space-6, 6px);
    gap: var(--ui-space-10, 10px);
    justify-content: flex-start;
    border-radius: 12px;
    color: var(--text-color);
    background: transparent !important;
    text-align: left;
  }

  .gs-suggestion.b_btn:active {
    background: var(--hover-background) !important;
  }

  @media (hover: hover) and (pointer: fine) {
    .gs-suggestion.b_btn:hover {
      background: var(--hover-background) !important;
    }
  }

  .gs-suggestion__badge {
    width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    border-radius: 10px;
    color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 12%, transparent);
  }

  .gs-suggestion--bookmark .gs-suggestion__badge {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .gs-suggestion--note .gs-suggestion__badge {
    color: var(--workspace-note-text);
    background: var(--workspace-note-selected);
  }
  .gs-suggestion--file .gs-suggestion__badge {
    color: var(--workspace-file-text);
    background: var(--workspace-file-selected);
  }
  .gs-suggestion--tag .gs-suggestion__badge {
    color: var(--workspace-tag-text);
    background: var(--workspace-tag-selected);
  }
  .gs-suggestion--todo .gs-suggestion__badge {
    color: var(--todo-module-color);
    background: rgba(14, 165, 233, 0.1);
  }

  .gs-suggestion__main {
    min-width: 0;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-3, 3px);
  }

  .gs-suggestion__title {
    display: block;
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: var(--ui-font-14, 14px);
    font-weight: 600;
    line-height: 1.35;
  }

  .gs-suggestion__meta {
    display: block;
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.4;
  }
</style>
