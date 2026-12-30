<template>
  <section class="search-shelf">
    <header>
      <SvgIcon :src="icon.noteDetail.history" size="17" aria-hidden="true" />
      <h3>{{ t(historyCount ? 'resourceCenter.discover.recent' : 'resourceCenter.sort.updated') }}</h3>
      <BButton type="text" class="browse" @click="emit('browse')">
        {{ t('resourceCenter.discover.all') }} <SvgIcon :src="icon.noteTree.chevron" size="15" aria-hidden="true" />
      </BButton>
    </header>
    <slot />
    <div v-if="featured.length" class="shelf-grid">
      <BButton v-for="item in featured" :key="item.type + item.id" class="shelf-card" @click="emit('preview', item)">
        <span v-if="item.type === 'todo'" class="art todo-art">
          <TodoSearchMeta compact :item="item" />
          <span
            >{{ t('resourceCenter.todo.priority') }} ·
            {{ t(`resourceCenter.todo.priority${item.priority ?? 1}`) }}</span
          >
        </span>
        <SearchArtwork v-else :item="item" class="art" />
        <span class="caption">
          <SearchArtwork :item="item" badge />
          <span class="copy">
            <strong>{{ item.title }}</strong>
            <small
              >{{ getSearchTypeLabel(t, item.type) }}<template v-if="stamp(item)"> · {{ stamp(item) }}</template></small
            >
          </span>
        </span>
      </BButton>
    </div>
    <template v-if="suggested.length">
      <header>
        <SvgIcon :src="icon.organize.spark" size="17" aria-hidden="true" />
        <h3>{{ t('resourceCenter.discover.suggest') }}</h3>
        <small>{{
          t(related ? 'resourceCenter.discover.basedOnTags' : 'resourceCenter.discover.basedOnUpdates')
        }}</small>
      </header>
      <div class="suggestions">
        <BButton v-for="item in suggested" :key="item.type + item.id" class="suggestion" @click="emit('preview', item)">
          <SearchArtwork :item="item" badge />
          <span class="copy">
            <strong>{{ item.title }}</strong>
            <small>{{ getSearchTypeLabel(t, item.type) }} · {{ recommendation(item) }}</small>
          </span>
          <SvgIcon class="chevron" :src="icon.noteTree.chevron" size="14" aria-hidden="true" />
        </BButton>
      </div>
    </template>
  </section>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import TodoSearchMeta from './TodoSearchMeta.vue';
  import SearchArtwork from './SearchArtwork.vue';
  import { getSearchTypeLabel } from './searchMeta';
  import type { DisplaySearchItem } from './searchUtils';
  import type { DeskVisit } from '@/utils/deskHistory';

  const props = defineProps<{ items: DisplaySearchItem[]; historyCount: number; visits: DeskVisit[] }>();
  const emit = defineEmits<{ preview: [item: DisplaySearchItem]; browse: [] }>();
  const { t, locale } = useI18n();
  const featured = computed(() => props.items.slice(0, props.historyCount || 4));
  const suggested = computed(() => props.items.slice(featured.value.length, featured.value.length + 3));
  const tags = computed(() => new Set(featured.value.flatMap((item) => item.tagNames)));
  const related = computed(
    () => props.historyCount && suggested.value.some((item) => item.tagNames.some((tag) => tags.value.has(tag))),
  );
  function recommendation(item: DisplaySearchItem) {
    const tag = props.historyCount && item.tagNames.find((name) => tags.value.has(name));
    return tag
      ? t('resourceCenter.discover.sharedTag', { tag })
      : stamp(item, true) || t('resourceCenter.sort.updated');
  }
  function stamp(item: DisplaySearchItem, updated = false) {
    const at =
      props.historyCount && !updated
        ? props.visits.find((v) => v.key === item.type + '-' + item.id)?.at
        : item.updatedAtMs;
    if (!at) return '';
    const age = Math.max(0, Date.now() - at);
    if (age >= 86400000) {
      const date = new Date(at);
      return date.toLocaleDateString(locale.value, {
        year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
        month: 'short',
        day: 'numeric',
      });
    }
    const relative = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' });
    return age < 60000
      ? relative.format(0, 'second')
      : age < 3600000
        ? relative.format(-Math.floor(age / 60000), 'minute')
        : relative.format(-Math.floor(age / 3600000), 'hour');
  }
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .search-shelf {
    padding-bottom: var(--ui-space-22, 22px);
  }
  header,
  .caption,
  .suggestion.b_btn,
  .browse.b_btn {
    display: flex;
    align-items: center;
    gap: var(--ui-space-9, 9px);
    min-width: 0;
  }
  header {
    margin: var(--ui-space-16, 16px) 0 var(--ui-space-10, 10px);
    color: var(--workspace-purple-text);
    min-height: var(--ui-layout-28, 28px);
    h3 {
      margin: 0;
      font-size: var(--ui-font-17, 17px);
      color: var(--workspace-text);
      line-height: 1.4;
    }
  }
  small,
  .browse.b_btn {
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    font-weight: 400;
    line-height: 1.45;
  }
  .browse.b_btn {
    margin-left: auto;
    padding: 0;
    font-size: var(--ui-font-13, 13px);
    flex: none;
  }
  .browse.b_btn:hover {
    color: var(--workspace-purple-text);
  }
  .todo-art {
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding-inline: var(--ui-space-16, 16px);
    gap: var(--ui-space-8, 8px);
    background: linear-gradient(115deg, var(--chip-todo-bg), var(--workspace-canvas));
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .chevron {
    margin-left: auto;
  }
  .chevron,
  .browse :last-child {
    transform: rotate(-90deg);
    flex: none;
    color: var(--workspace-muted);
  }
  .shelf-grid,
  .suggestions {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--ui-space-18, 18px);
  }
  .suggestions {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .shelf-card.b_btn,
  .suggestion.b_btn {
    .workspace-content-surface();
    min-width: 0;
    width: 100%;
    height: auto;
    padding: 0;
    border: 1px solid var(--workspace-border);
    border-radius: 14px;
    overflow: hidden;
    text-align: left;
    color: var(--workspace-text);
    line-height: 1.4;
    @media (hover: hover) and (pointer: fine) {
      &:hover {
        background: var(--surface-card-hover-bg);
        border-color: var(--workspace-purple-text);
      }
    }
    &:focus-visible {
      outline: 2px solid var(--primary-color);
      outline-offset: -2px;
    }
  }
  .shelf-card.b_btn {
    display: block;
  }
  .art {
    height: var(--ui-layout-94, 94px);
    border-radius: 0;
  }
  .caption {
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px);
    align-items: flex-start;
  }
  .copy {
    display: grid;
    min-width: 0;
    gap: var(--ui-space-4, 4px);
    strong,
    small {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    strong {
      font-size: var(--ui-font-15, 15px);
      font-weight: 600;
      line-height: 1.55;
    }
  }
  .suggestion.b_btn {
    justify-content: flex-start;
    padding: var(--ui-space-10, 10px) var(--ui-space-15, 15px);
    gap: var(--ui-space-12, 12px);
    min-height: var(--ui-layout-68, 68px);
    strong {
      font-size: var(--ui-font-14, 14px);
    }
    .badge {
      width: var(--ui-layout-42, 42px);
      height: var(--ui-layout-42, 42px);
      border-radius: 11px;
    }
  }
  @media (max-width: 1199px) {
    .shelf-grid,
    .suggestions {
      gap: var(--ui-space-10, 10px);
    }
    .caption {
      padding: var(--ui-space-11, 11px) var(--ui-space-10, 10px);
    }
  }
  @media (max-width: 767px) {
    header {
      margin: var(--ui-space-12, 12px) 0 var(--ui-space-6, 6px);
      h3 {
        font-size: var(--ui-font-15, 15px);
      }
      small {
        font-size: var(--ui-font-11, 11px);
      }
    }
    .browse.b_btn {
      height: var(--ui-control-44, 44px);
    }
    .art {
      height: var(--ui-layout-75, 75px);
    }
    .todo-art {
      padding-inline: var(--ui-space-8, 8px);
      font-size: var(--ui-font-11, 11px);
      gap: var(--ui-space-4, 4px);
      .todo-search-meta {
        gap: var(--ui-space-3, 3px);
        font-size: inherit;
      }
    }
    .shelf-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .suggestions {
      grid-template-columns: 1fr;
    }
    .caption {
      gap: var(--ui-space-6, 6px);
    }
    .copy strong {
      font-size: var(--ui-font-14, 14px);
    }
    .copy small {
      font-size: var(--ui-font-11, 11px);
    }
  }
</style>
