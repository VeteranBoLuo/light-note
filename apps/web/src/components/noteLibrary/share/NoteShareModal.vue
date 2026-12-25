<template>
  <ShareLinksModal
    v-model:visible="visible"
    :name="note.title || t('note.untitled')"
    :hint="t('shareLinks.noteHint')"
    :source="source"
    :scopes="{ childCount }"
    @close="emit('close')"
  />
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import ShareLinksModal from '@/components/share/ShareLinksModal.vue';
  import type { ShareLinksSource } from '@/components/share/shareLinks';
  import { apiBasePost } from '@/http/request';
  import {
    buildNoteShareUrl,
    clearInactiveNoteShares,
    createNoteShare,
    deleteNoteShare,
    forgetOwnedNoteShareToken,
    getOwnerNoteShareToken,
    listNoteShares,
    readOwnedNoteShareToken,
    revokeNoteShare,
    rotateNoteShare,
    updateNoteShareExpiry,
  } from '@/api/noteShare';

  const props = defineProps<{ note: { id: string; title?: string } }>();
  const emit = defineEmits<{ close: [] }>();
  const visible = defineModel<boolean>('visible', { default: false });
  const { t } = useI18n();

  const source = computed<ShareLinksSource>(() => {
    const noteId = props.note.id;
    // 早期分享的链接原文只留在创建时的会话里，服务端取不到时用它找回。
    const cachedTokens = new Map<string, string>();
    return {
      async list(cursor) {
        const page = await listNoteShares(noteId, cursor);
        return {
          nextCursor: page.nextCursor,
          items: page.items.map((record) => {
            const cached = record.canCopy ? '' : readOwnedNoteShareToken(record.id, record.tokenHint);
            if (cached) cachedTokens.set(record.id, cached);
            return { ...record, scope: record.scopeType, copyable: record.canCopy || Boolean(cached) };
          }),
        };
      },
      async create({ scope, expiry, accessCode, description, maxAccessCount }) {
        const result = await createNoteShare(noteId, {
          ...expiry,
          scopeType: scope,
          accessCode,
          description,
          maxAccessCount,
        });
        return { id: result.id, url: buildNoteShareUrl(result.token) };
      },
      resolveUrl: async (item) => buildNoteShareUrl(await getOwnerNoteShareToken(item.id, cachedTokens.get(item.id))),
      setExpiry: updateNoteShareExpiry,
      async rotate(id) {
        const result = await rotateNoteShare(id);
        forgetOwnedNoteShareToken(id);
        return { id: result.id, url: buildNoteShareUrl(result.token) };
      },
      async stop(id) {
        await revokeNoteShare(id);
        forgetOwnedNoteShareToken(id);
      },
      async remove(id) {
        await deleteNoteShare(id);
        forgetOwnedNoteShareToken(id);
      },
      clearInactive: () => clearInactiveNoteShares(noteId),
    };
  });

  const childCount = ref<number | null>(null);
  watch(
    [visible, () => props.note.id],
    async ([open, noteId]) => {
      childCount.value = null;
      if (!open) return;
      // 只用于在范围选项里写明子页面数量，取不到不影响分享。
      const response = await apiBasePost(
        '/api/note/previewExportScope',
        { rootNoteId: noteId, includeDescendants: false },
        { silent: true },
      ).catch(() => null);
      if (visible.value && props.note.id === noteId && response?.status === 200)
        childCount.value = Number(response.data?.descendantCount) || 0;
    },
    { immediate: true },
  );
</script>
