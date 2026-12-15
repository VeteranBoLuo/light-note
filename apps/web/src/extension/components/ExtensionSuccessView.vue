<template>
  <section class="ln-extension-view">
    <div class="ln-card result">
      <div class="ln-extension-result__summary" role="status">
        <span class="ln-extension-result__mark"><SvgIcon :src="icon.organize.check" size="20" /></span>
        <div>
          <h1>{{ heading }}</h1>
          <p>{{ result.title }}</p>
          <p v-if="result.hostname && result.hostname !== result.title">{{ result.hostname }}</p>
          <p v-if="result.duplicate && result.inbox">{{ t('browserExtension.panel.existingInbox') }}</p>
        </div>
      </div>
      <div class="ln-row">
        <BButton type="text" size="small" @click="openResource">
          {{
            t('browserExtension.panel.view_' + (result.type === 'file' && !result.resourceId ? 'cloud' : result.type))
          }}
          <SvgIcon :src="icon.noteTree.openPage" size="14" />
        </BButton>
        <BButton type="primary" @click="emit('continue')">{{ t('browserExtension.success.continue') }}</BButton>
      </div>
    </div>
    <strong>{{ t('browserExtension.panel.next') }}</strong>
    <div class="ln-card next">
      <BButton
        v-for="item in entries.filter((entry) => entry.type !== result.type)"
        :key="item.type"
        type="text"
        :leading-icon="item.icon"
        :class="item.type"
        trailing-chevron
        @click="emit('select', item.type)"
      >
        {{ t('browserExtension.' + item.label) }}
      </BButton>
    </div>
    <footer class="ln-actions">
      <a :href="EXTENSION_INBOX_URL" class="ln-link" target="_blank" rel="noopener noreferrer">{{
        t('browserExtension.panel.toInbox')
      }}</a>
      <BButton type="text" size="inline" @click="emit('continue')">{{ t('browserExtension.back') }}</BButton>
    </footer>
  </section>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { EXTENSION_INBOX_URL, extensionResourceUrl } from '../success';
  import type { ExtensionSuccess } from '../types';

  const props = defineProps<{ result: ExtensionSuccess }>();
  const emit = defineEmits<{ continue: []; select: [type: ExtensionSuccess['type']] }>();
  const { t } = useI18n();
  const entries = [
    { type: 'bookmark', label: 'home.currentPage', icon: icon.resource.bookmark },
    { type: 'note', label: 'home.newNote', icon: icon.resource.note },
    { type: 'todo', label: 'todo.title', icon: icon.todoWorkspace.checkSquare },
    { type: 'file', label: 'home.uploadFile', icon: icon.resource.file },
  ] as const;
  const heading = computed(() => {
    if (props.result.duplicate) return t('browserExtension.panel.duplicate');
    if (props.result.inbox) return t('browserExtension.panel.savedInbox');
    return t('browserExtension.panel.saved_' + props.result.type);
  });

  function openResource() {
    window.open(extensionResourceUrl(props.result), '_blank', 'noopener,noreferrer');
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .result {
    padding: .ui-space(14px) [];
  }
  .ln-row {
    flex-wrap: wrap;
    border-top: 1px solid var(--workspace-border);
    margin-top: .ui-space(16px) [];
    padding-top: .ui-space(12px) [];
  }
  .file :deep(.btn-icon) {
    color: #eb8b18;
  }
  .todo :deep(.btn-icon) {
    color: #2394ea;
  }
  .note :deep(.btn-icon) {
    color: #0caa8c;
  }
  .next :deep(.btn-chevron) {
    margin-left: auto;
  }
  .next {
    padding: .ui-space(5px) [];
    .b_btn {
      width: 100%;
      justify-content: flex-start;
      gap: .ui-space(10px) [];
      height: .ui-control(46px) [];
      color: var(--text-color);
    }
  }
</style>
