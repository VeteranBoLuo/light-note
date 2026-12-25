<template>
  <section class="imports">
    <h2><SvgIcon :src="icon.toolbox.upload" size="17" />{{ t('workbench.desk.import') }}</h2>
    <div class="choices">
      <BButton v-for="item in imports" :key="item" trailing-chevron @click="openImport(item)">
        <SvgIcon :src="icon.resource[item]" :class="{ green: item === 'note' }" size="16" />
        {{ t('workbench.desk.import_' + item) }}
      </BButton>
    </div>
  </section>
  <BUpload ref="picker" accept=".html,.htm" :multiple="false" raw-file triggerless @change="previewImport" />
  <BookmarkImportPreview
    v-if="file"
    :visible="true"
    :filename="file.name"
    :preview="preview"
    :loading="checking"
    :importing="importing"
    :error="importError"
    @replace="picker?.open()"
    @confirm="confirmImport"
    @update:visible="closeImport"
  />
</template>
<script setup lang="ts">
  import { bookmarkImportReceipt } from '@/utils/actionReceipts';
  import type { Receipt } from '@/components/base/InlineReceipt.vue';
  import { ref, onBeforeUnmount } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import BookmarkImportPreview, {
    type BookmarkImportDirectoryPreview,
  } from '@/components/manage/bookmarkMg/BookmarkImportPreview.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { clearGlobalSearchCache } from '@/api/search';
  import { apiBasePost } from '@/http/request';
  import { bookmarkStore, inboxStore, useUserStore } from '@/store';
  import { getFeatureShortcut } from '@/config/featureShortcuts';
  import { runFeatureShortcut } from '@/composables/useFeatureShortcuts';
  import { blockGuestWrite } from '@/composables/useGuestGuard';

  const emit = defineEmits<{ imported: [receipt: Receipt | null] }>();
  const { t } = useI18n();
  const router = useRouter();
  const user = useUserStore();
  const owner = user.id;
  const bookmarks = bookmarkStore();
  const inbox = inboxStore();
  const imports = ['bookmark', 'note'] as const;
  let active = true;
  onBeforeUnmount(() => {
    active = false;
  });
  const current = () => active && owner === user.id && !user.adminContext;
  function openImport(type: (typeof imports)[number]) {
    if (type === 'bookmark' && current()) return picker.value?.open();
    const feature = getFeatureShortcut(type + '-import');
    if (feature && current()) void runFeatureShortcut(feature, router, '工作台');
  }
  const picker = ref<{ open: () => void }>();
  const file = ref<File>();
  const preview = ref<BookmarkImportDirectoryPreview | null>(null);
  const checking = ref(false);
  const importing = ref(false);
  const importError = ref('');
  function closeImport(visible: boolean) {
    if (!visible && !importing.value) file.value = undefined;
  }
  async function previewImport(files: File[]) {
    const next = files[0];
    if (!next || !current() || importing.value) return;
    file.value = next;
    preview.value = null;
    importError.value = '';
    checking.value = true;
    try {
      const form = new FormData();
      form.append('file', next);
      const res = await apiBasePost('/api/bookmark/importBookmarksHtml?preview=true', form, { silent: true });
      if (!current() || next !== file.value) return;
      if (res.status === 200) preview.value = res.data;
      else importError.value = res.msg || t('bookmarkHierarchy.previewFailed');
    } catch {
      if (next === file.value) importError.value = t('bookmarkHierarchy.previewFailed');
    } finally {
      if (next === file.value) checking.value = false;
    }
  }
  async function confirmImport(foldersAsTags: boolean) {
    if (
      !current() ||
      !file.value ||
      !preview.value ||
      checking.value ||
      importing.value ||
      blockGuestWrite('workbench-quick-capture', t('inbox.guestPrompt'))
    )
      return;
    emit('imported', null);
    importing.value = true;
    try {
      const form = new FormData();
      form.append('file', file.value);
      form.append('foldersAsTags', String(foldersAsTags));
      const res = await apiBasePost('/api/bookmark/importBookmarksHtml', form, {
        silent: true,
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (!current()) return;
      if (res.status !== 200) throw new Error(res.msg || t('bookmarkHierarchy.importFailed'));
      file.value = undefined;
      clearGlobalSearchCache();
      emit(
        'imported',
        bookmarkImportReceipt(t, res.data || {}, () => void router.push({ name: 'organizeCenter' })),
      );
      void bookmarks.loadTagList(owner, { showLoading: false });
      inbox.notifyCaptured('bookmark');
    } catch (error) {
      if (current()) message.error(error instanceof Error ? error.message : t('bookmarkHierarchy.importFailed'));
    } finally {
      importing.value = false;
    }
  }
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .imports {
    display: flex;
    flex-direction: column;
    gap: .ui-space(14px) [];
    min-width: 0;
    padding: var(--desk-pad);
    border-radius: var(--desk-radius);
    border: 1px solid var(--workspace-border);
    background: var(--card-background);
    box-shadow: var(--desk-shadow);
  }
  h2,
  .choices {
    display: flex;
    align-items: center;
    gap: .ui-space(10px) [];
  }
  h2 {
    font-size: .ui-font(15px) [];
    margin: 0;
    line-height: 1.5;
  }
  h2 :deep(svg),
  .choices :deep(svg) {
    color: var(--primary-color);
  }
  .green {
    color: var(--resource-note-color) !important;
  }
  .choices > * {
    flex: 1;
    min-width: 0;
    min-height: .ui-control(42px) [];
    background: var(--desk-soft);
    border: 1px solid var(--surface-divider-color);
    font-size: .ui-font(13px) [];
    justify-content: space-between;
  }
  @media (max-width: 760px) {
    .choices > * {
      padding-inline: var(--ui-space-8, 8px);
    }
  }
</style>
