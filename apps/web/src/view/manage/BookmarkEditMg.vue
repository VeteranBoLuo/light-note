<template>
  <BookmarkEditMobile v-if="bookmark.isMobile" :key="String(route.query.captureDraft || '')" />
  <BookmarkEdit v-else :key="String(route.query.captureDraft || '')" />
</template>

<script lang="ts" setup>
  import { defineAsyncComponent } from 'vue';
  import { useRoute } from 'vue-router';
  import { bookmarkStore } from '@/store';

  const BookmarkEdit = defineAsyncComponent(() => import('@/components/manage/bookmarkEditMg/BookmarkEdit.vue'));
  const BookmarkEditMobile = defineAsyncComponent(
    () => import('@/components/manage/bookmarkEditMg/BookmarkEditMobile.vue'),
  );

  const route = useRoute();
  const bookmark = bookmarkStore();
</script>

<style lang="less"></style>
