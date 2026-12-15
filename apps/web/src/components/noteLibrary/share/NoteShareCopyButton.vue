<template>
  <BButton aria-live="polite" @click="copy" @mouseleave="copied && reset()">
    {{ t(copied ? 'noteShare.copied' : 'noteShare.copyLink') }}
  </BButton>
</template>

<script setup lang="ts">
  import { onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { buildNoteShareUrl, copyNoteShareUrl, getOwnerNoteShareToken } from '@/api/noteShare';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';

  const props = defineProps<{ shareId: string; cachedToken?: string; initiallyCopied?: boolean }>();
  const emit = defineEmits<{ refresh: []; manual: [url: string]; copied: [] }>();
  const { t } = useI18n();
  const copied = ref(false);
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function reset() {
    attempt++;
    clearTimeout(timer);
    copied.value = false;
  }

  function showCopied() {
    copied.value = true;
    clearTimeout(timer);
    timer = setTimeout(reset, 2000);
  }

  async function copy() {
    reset();
    const current = attempt;
    const id = props.shareId;
    const tokenRequest = getOwnerNoteShareToken(id, props.cachedToken);
    // WebKit requires the clipboard write to start inside the click gesture.
    let clipboardWrite: Promise<boolean> | undefined;
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      try {
        const content = tokenRequest.then((token) => new Blob([buildNoteShareUrl(token)], { type: 'text/plain' }));
        void content.catch(() => {});
        clipboardWrite = navigator.clipboard.write([new ClipboardItem({ 'text/plain': content })]).then(() => true, () => false);
      } catch {
        // Unsupported promised clipboard items use the plain-text fallback below.
      }
    }
    let token: string;
    try {
      token = await tokenRequest;
    } catch (error) {
      if (current === attempt) message.warning(error instanceof Error ? error.message : t('noteShare.manageFailed'));
      emit('refresh');
      return;
    }
    try {
      if (!(await clipboardWrite)) await copyNoteShareUrl(token);
      if (current !== attempt) return;
      emit('copied');
      showCopied();
    } catch {
      if (current === attempt) emit('manual', buildNoteShareUrl(token));
    }
  }

  watch(() => props.shareId, reset);
  watch(() => props.initiallyCopied, (value) => { if (value) showCopied(); }, { immediate: true });
  onBeforeUnmount(reset);
</script>
