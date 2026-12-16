<template>
  <BookmarkShelf v-if="currentTag?.name" :inert="bookmark.bookmarkLoading || undefined" class="category-panel">
    <div class="category-heading">
      <h2>{{ currentTag.name }}</h2>
      <BookmarkScopeControl v-if="!bookmark.isMobile" :tag-id="currentTag.id" />
      <BButton v-else type="ghost" @click="emit('reset')">{{ t('home.viewAll') }}</BButton>
    </div>
    <div v-if="currentTag.relatedTagList?.length" class="category-tag">
      <span>{{ t('bookmarkMg.associatedTags') }}</span>
      <ResourceTagChip
        v-for="tag in currentTag.relatedTagList"
        :key="tag.id || tag.name"
        :tag="bookmark.tagsById.get(String(tag.id)) || tag"
        interactive
        max-width="var(--ui-layout-140, 140px)"
        @click="handleToTagPage(tag)"
        v-click-log="{ module: '首页', operation: `点击相关标签【${tag.name}】` }"
      />
    </div>
  </BookmarkShelf>
</template>

<script lang="ts" setup>
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { bookmarkStore } from '@/store';
  import router from '@/router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import ResourceTagChip from '@/components/tag/ResourceTagChip.vue';
  import BookmarkScopeControl from './BookmarkScopeControl.vue';
  import BookmarkShelf from './BookmarkShelf.vue';

  const emit = defineEmits<{ reset: [] }>();
  const bookmark = bookmarkStore();
  const { t } = useI18n();
  const currentTag = computed(() => bookmark.resultScope?.tag);
  function handleToTagPage(tag: { id: string }) {
    bookmark.type = 'normal';
    bookmark.bookmarkSearch = '';
    router.push({ path: '/home/' + tag.id }).then(() => bookmark.refreshData());
  }
</script>

<style lang="less" scoped>
  .category-panel {
    padding: var(--ui-space-20, 20px);
    padding-right: 28%;
    flex: none;
  }
  .category-heading,
  .category-tag {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    flex-wrap: wrap;
  }
  h2 {
    margin: 0;
    font-size: var(--ui-font-20, 20px);
    overflow-wrap: anywhere;
  }
  .category-tag {
    margin-top: var(--ui-space-12, 12px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
  }
  @media (max-width: 767px) {
    .category-panel {
      padding: var(--ui-space-12, 12px);
      --art-size: var(--ui-font-10, 10px);
    }
    .category-heading {
      padding-right: 20%;
    }
    .category-tag {
      overflow-x: auto;
      flex-wrap: nowrap;
      white-space: nowrap;
    }
  }
</style>
