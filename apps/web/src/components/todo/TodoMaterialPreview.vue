<template>
  <BModal
    :visible="true"
    :title="item.title"
    :width="dimension(760, 'layout') + 'px'"
    :fullscreen-mobile="true"
    :show-footer="false"
    @close="emit('close')"
    @update:visible="
      (value) => {
        if (!value) emit('close');
      }
    "
  >
    <NoteReadonlyPreview
      v-if="item.type === 'note'"
      variant="reference"
      :note-id="item.id"
      @open-reference="(target) => emit('open', { ...target, title: target.id })"
    />
    <BLoading v-else-if="loading" inline loading :title="t('common.loading')" />
    <p v-else-if="error" role="status">{{ t('note.resourceMention.resourceUnavailable') }}</p>
    <div v-else-if="file" class="file-frame"
      ><FilePreview embedded :visible="true" :file-info="file" @close="emit('close')"
    /></div>
    <section v-else-if="bookmark" class="bookmark">
      <strong>{{ bookmark.name || item.title }}</strong>
      <p v-if="bookmark.description">{{ bookmark.description }}</p>
      <p v-if="bookmark.summary">{{ bookmark.summary }}</p>
      <a v-if="url" :href="url" target="_blank" rel="noopener noreferrer">{{ url }} ↗</a>
    </section>
    <div class="actions"
      ><BButton @click="emit('close')">{{ t('inbox.relatedBack') }}</BButton></div
    >
  </BModal>
</template>
<script setup lang="ts">
  import { computed, defineAsyncComponent, ref, shallowRef, watch } from 'vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { useI18n } from 'vue-i18n';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import { apiBasePost, apiQueryPost } from '@/http/request';
  import { normalizeReferencedFilePreviewInfo } from '@/utils/noteResourceNavigation';
  import type { ResourcePickerItem } from '@/composables/useResourcePickerSearch';
  const FilePreview = defineAsyncComponent(() => import('@/components/FilePreview.vue'));
  const NoteReadonlyPreview = defineAsyncComponent(
    () => import('@/components/noteLibrary/library/NoteReadonlyPreview.vue'),
  );
  const props = defineProps<{ item: ResourcePickerItem }>();
  const emit = defineEmits<{ close: []; open: [item: ResourcePickerItem] }>();
  const { t } = useI18n();
  const { dimension } = useUiDensity();
  const file = shallowRef<ReturnType<typeof normalizeReferencedFilePreviewInfo>>(null);
  const bookmark = shallowRef<{ name?: string; description?: string; summary?: string; url?: string } | null>(null);
  const url = computed(() => {
    try {
      const value = new URL(bookmark.value?.url || '');
      return ['https:', 'http:'].includes(value.protocol) ? value.href : '';
    } catch {
      return '';
    }
  });
  const loading = ref(false),
    error = ref(false);
  watch(
    () => props.item,
    async (item, _, onCleanup) => {
      let current = true;
      onCleanup(() => {
        current = false;
      });
      file.value = null;
      bookmark.value = null;
      error.value = false;
      loading.value = false;
      if (item.type === 'note') return;
      loading.value = true;
      try {
        const res =
          item.type === 'file'
            ? await apiBasePost('/api/file/getFileInfo', { id: item.id }, { silent: true })
            : await apiQueryPost('/api/bookmark/getBookmarkDetail', { filters: { id: item.id } }, { silent: true });
        if (!current) return;
        if (res?.status !== 200 || !res.data) throw new Error();
        if (item.type === 'file') {
          file.value = normalizeReferencedFilePreviewInfo(res.data, { id: item.id });
          error.value = !file.value;
        } else bookmark.value = res.data;
      } catch {
        if (current) error.value = true;
      } finally {
        if (current) loading.value = false;
      }
    },
    { immediate: true },
  );
</script>
<style scoped>
  .file-frame {
    height: min(64vh, var(--ui-layout-460, 460px));
    min-height: var(--ui-layout-180, 180px);
  }
  .bookmark {
    display: grid;
    gap: var(--ui-space-10, 10px);
    overflow-wrap: anywhere;
  }
  .bookmark p {
    margin: 0;
    white-space: pre-wrap;
  }
  .bookmark a {
    color: var(--primary-color);
    text-decoration: none;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    margin-top: var(--ui-space-12, 12px);
  }
</style>
