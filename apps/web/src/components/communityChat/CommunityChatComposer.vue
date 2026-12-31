<template>
  <footer ref="element" class="community-composer" :class="{ 'has-history': historyOpen }">
    <div
      v-if="canPost"
      class="community-composer__surface"
      :class="{ 'is-drag-active': dragActive }"
      :aria-busy="uploading"
      @paste="emit('paste', $event)"
      @dragenter.prevent="emit('dragenter', $event)"
      @dragover.prevent="emit('dragover', $event)"
      @dragleave="emit('dragleave', $event)"
      @drop.prevent="emit('drop', $event)"
    >
      <div v-if="dragActive && upload" class="community-composer__drop-overlay" role="status">
        <span aria-hidden="true"><SvgIcon :src="icon.file_upload" size="22" /></span>
        <strong>{{ upload.dropHint }}</strong>
      </div>
      <slot name="before-input" />
      <div v-if="mobile && expressionOpen" class="community-composer__auxiliary">
        <slot name="expressions" />
      </div>
      <div class="community-composer__input"><slot /></div>
      <div class="community-composer__toolbar">
        <div class="community-composer__tools">
          <BPopover
            v-if="!mobile"
            v-model:open="expressionOpen"
            trigger="click"
            placement="top-left"
            overlay-class-name="community-composer__expression-popover"
            @open-change="emit('expression-open-change', $event)"
          >
            <BButton
              class="community-composer__attach"
              :class="{ 'is-active': expressionOpen }"
              :aria-label="t('communityChat.expression.action')"
              :title="t('communityChat.expression.action')"
            >
              <SvgIcon :src="icon.noteDetail.toolbar.emoji" size="19" aria-hidden="true" />
            </BButton>
            <template #content><slot name="expressions" /></template>
          </BPopover>
          <BButton
            v-else
            class="community-composer__attach"
            :class="{ 'is-active': expressionOpen }"
            :aria-label="t('communityChat.expression.action')"
            :title="t('communityChat.expression.action')"
            @click="emit('toggle-mobile-expressions')"
          >
            <SvgIcon :src="icon.noteDetail.toolbar.emoji" size="19" aria-hidden="true" />
          </BButton>
          <BUpload
            v-if="upload"
            raw-file
            multiple
            :accept="upload.accept || ''"
            :max-total-size="null"
            :disabled="upload.disabled"
            @change="emit('files', $event)"
          >
            <BTooltip :title="upload.hint" :disabled="mobile" keyboard always>
              <BButton
                class="community-composer__attach"
                icon-only
                :disabled="upload.disabled"
                :loading="upload.loading"
                :aria-label="upload.label"
                :aria-description="upload.hint"
                :title="mobile ? upload.label : undefined"
              >
                <SvgIcon :src="icon.file_upload" size="19" aria-hidden="true" />
              </BButton>
            </BTooltip>
          </BUpload>
          <slot name="extra-tools" />
          <span v-if="mobile && upload" class="community-composer__upload-hint">{{ upload.hint }}</span>
        </div>
        <div class="community-composer__actions">
          <span v-if="mobile || length > 1800" :class="{ 'is-near-limit': length > 1800 }">{{ length }}/2000</span>
          <span v-else class="community-composer__shortcut">{{ t('communityChat.sendShortcut') }}</span>
          <BButton
            :icon-only="mobile"
            :leading-icon="mobile ? undefined : icon.opinion.send"
            type="primary"
            class="community-composer__send"
            :loading="sending"
            :disabled="!canSend"
            :aria-label="t('communityChat.sendAction')"
            :title="mobile ? t('communityChat.sendAction') : t('communityChat.sendShortcut')"
            @pointerdown="emit('send-pointerdown', $event)"
            @click="emit('send')"
          >
            <SvgIcon v-if="mobile" :src="icon.arrow_right" size="16" aria-hidden="true" />
            <template v-else>{{ t('communityChat.sendAction') }}</template>
          </BButton>
        </div>
      </div>
      <slot name="feedback" />
    </div>
    <slot v-else name="unavailable">
      <div class="community-composer__locked" role="status">
        <SvgIcon :src="icon.message.info" size="17" aria-hidden="true" />
        <span>{{ readonlyMessage }}</span>
      </div>
    </slot>
  </footer>
</template>

<script setup lang="ts">
  import { ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  defineProps<{
    canPost: boolean;
    canSend: boolean;
    length: number;
    mobile: boolean;
    sending?: boolean;
    historyOpen?: boolean;
    readonlyMessage: string;
    dragActive?: boolean;
    uploading?: boolean;
    upload?: { label: string; hint: string; dropHint: string; disabled: boolean; accept?: string; loading?: boolean };
  }>();
  const expressionOpen = defineModel<boolean>('expressionOpen', { default: false });
  const emit = defineEmits<{
    'expression-open-change': [open: boolean];
    'toggle-mobile-expressions': [];
    'send-pointerdown': [event: PointerEvent];
    files: [files: File[]];
    send: [];
    paste: [event: ClipboardEvent];
    dragenter: [event: DragEvent];
    dragover: [event: DragEvent];
    dragleave: [event: DragEvent];
    drop: [event: DragEvent];
  }>();
  const { t } = useI18n();
  const element = ref<HTMLElement>();
  defineExpose({ element });
</script>

<style scoped lang="less">
  .community-composer {
    width: 100%;
    max-width: var(--chat-lane-width, 100%);
    margin-inline: auto;
    box-sizing: border-box;
    padding: var(--ui-space-7, 7px) var(--chat-lane-gutter, var(--ui-space-24, 24px)) var(--ui-space-12, 12px);
  }

  .community-composer:not(.has-history) {
    margin-inline-start: var(--chat-lane-closed-start, auto);
  }

  .community-composer__surface {
    width: 100%;
    min-width: 0;
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    background: var(--surface-page-bg, var(--background-color));
    transition:
      border-color 0.16s ease,
      box-shadow 0.16s ease;
  }

  .community-composer__surface:focus-within {
    border-color: var(--primary-color);
    box-shadow: 0 0 0 2px var(--primary-shadow-color, rgba(97, 92, 237, 0.12));
  }

  .community-composer__surface.is-drag-active {
    border: 2px dashed var(--primary-color);
  }

  .community-composer__drop-overlay {
    position: absolute;
    inset: var(--ui-space-5, 5px);
    z-index: 3;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-9, 9px);
    border: 1px solid var(--primary-color);
    border-radius: 11px;
    color: var(--primary-color);
    background: var(--card-background);
    pointer-events: none;
  }

  .community-composer__drop-overlay > span {
    width: var(--ui-layout-34, 34px);
    height: var(--ui-layout-34, 34px);
    display: grid;
    place-items: center;
    border: 1px solid var(--primary-color);
    border-radius: 10px;
  }

  .community-composer__drop-overlay strong {
    font-size: var(--ui-font-12, 12px);
  }

  .community-composer__auxiliary {
    min-width: 0;
    padding: var(--ui-space-8, 8px) var(--ui-space-8, 8px) 0;
    display: flex;
    padding-bottom: var(--ui-space-8, 8px);
    border-bottom: 1px solid var(--surface-border-color);
  }

  .community-composer__auxiliary > :slotted(*) {
    width: 100%;
  }

  .community-composer__input {
    width: 100%;
    min-width: 0;
    display: block;
    font-size: var(--ui-font-13, 13px);
  }

  :global(.community-composer__expression-popover) {
    width: var(--ui-layout-360, 360px);
    max-width: calc(100% - var(--ui-space-16, 16px));
    box-sizing: border-box;
    overflow: hidden;
  }

  .community-composer__input :deep(.b-textarea) {
    min-height: var(--chat-input-height, var(--ui-layout-42, 42px));
    max-height: var(--ui-layout-112, 112px);
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px) var(--ui-space-2, 2px) !important;
    resize: none;
    border: 0 !important;
    border-radius: 0;
    outline: 0;
    box-shadow: none !important;
    background: transparent !important;
    font-size: var(--ui-font-13, 13px);
    line-height: 1.45;
  }

  .community-composer__toolbar,
  .community-composer__tools,
  .community-composer__actions {
    min-width: 0;
    display: flex;
    align-items: center;
  }

  .community-composer__toolbar {
    box-sizing: border-box;
    min-height: var(--chat-toolbar-height, var(--ui-layout-50, 50px));
    padding: var(--ui-space-1, 1px) var(--ui-space-6, 6px) var(--ui-space-5, 5px) var(--ui-space-7, 7px);
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }

  .community-composer__tools {
    flex: 1 1 auto;
    gap: var(--ui-space-8, 8px);
  }

  .community-composer__tools :deep(.community-composer__attach) {
    width: var(--ui-layout-32, 32px);
    min-width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    min-height: var(--ui-layout-32, 32px);
    padding: 0;
    display: grid;
    place-items: center;
    border: 1px solid transparent !important;
    border-radius: 10px;
    color: var(--desc-color);
    background: transparent !important;
  }

  .community-composer__tools :deep(.community-composer__attach:hover),
  .community-composer__tools :deep(.community-composer__attach:focus-visible),
  .community-composer__tools :deep(.community-composer__attach.is-active) {
    border-color: var(--surface-border-color) !important;
    color: var(--primary-color);
    background: var(--workspace-panel-bg-color) !important;
  }

  .community-composer__tools :deep(.community-composer__attach.is-active) {
    border-color: var(--primary-color) !important;
  }

  .community-composer__upload-hint,
  .community-composer__actions > span {
    color: var(--desc-color);
    font-size: var(--ui-font-9, 9px);
    line-height: 1.5;
  }

  .community-composer__actions {
    flex: 0 0 auto;
    gap: var(--ui-space-9, 9px);
  }

  .community-composer__actions > span {
    min-width: var(--ui-layout-42, 42px);
    text-align: right;
  }

  .community-composer__actions > span.is-near-limit {
    color: var(--danger-color);
    font-weight: 700;
  }

  .community-composer__send.is-icon-only {
    width: var(--ui-layout-34, 34px);
    min-width: var(--ui-layout-34, 34px);
    height: var(--ui-layout-34, 34px);
    min-height: var(--ui-layout-34, 34px);
    padding: 0;
    display: grid;
    place-items: center;
    border-radius: 12px;
  }

  .community-composer__send :deep(.btn-spinner) {
    margin-right: 0;
  }

  @media (min-width: 768px) {
    .community-composer__input,
    .community-composer__input :deep(.b-textarea) {
      font-size: var(--ui-font-15, 15px);
    }

    .community-composer__input :deep(.b-textarea) {
      padding: var(--ui-space-11, 11px) var(--ui-space-15, 15px) var(--ui-space-2, 2px) !important;
      line-height: 1.6;
    }

    .community-composer__toolbar {
      padding: var(--ui-space-3, 3px) var(--ui-space-12, 12px) var(--ui-space-9, 9px) var(--ui-space-9, 9px);
    }

    .community-composer__tools {
      flex: none;
    }

    .community-composer__actions {
      flex: 0 1 auto;
      gap: var(--ui-space-14, 14px);
    }

    .community-composer__actions > span {
      font-size: var(--ui-font-12, 12px);
    }

    .community-composer__send.b_btn {
      flex: none;
      height: var(--ui-control-34, 34px);
    }
  }

  @media (max-width: 1199px) {
    .community-composer.has-history .community-composer__shortcut {
      display: none;
    }
  }

  @media (min-width: 768px) and (max-width: 899px) {
    // 记录侧栏展开后，给投票入口、完整字数和发送按钮留出空间。
    .community-composer.has-history {
      .community-composer__toolbar {
        padding-inline: var(--ui-space-6, 6px);
        flex-wrap: wrap;
        gap: var(--ui-space-6, 6px);
      }

      .community-composer__tools,
      .community-composer__actions {
        flex: none;
        gap: var(--ui-space-4, 4px);
      }

      .community-composer__actions {
        margin-inline-start: auto;
      }
    }
  }

  .community-composer__locked {
    width: 100%;
    min-height: var(--ui-layout-44, 44px);
    box-sizing: border-box;
    padding: 0 var(--ui-space-12, 12px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    color: var(--desc-color);
    background: var(--workspace-panel-bg-color);
    font-size: var(--ui-font-12, 12px);
  }

  @media (max-width: 767px) {
    .community-composer {
      padding: var(--ui-space-5, 5px) var(--chat-lane-gutter, var(--ui-space-8, 8px))
        calc(var(--ui-space-8, 8px) + env(safe-area-inset-bottom));
    }

    .community-composer__surface {
      border-radius: 13px;
    }

    .community-composer__auxiliary {
      padding-inline: var(--ui-space-6, 6px);
    }

    .community-composer__input :deep(.b-textarea) {
      max-height: var(--ui-layout-96, 96px);
      padding: var(--ui-space-7, 7px) var(--ui-space-9, 9px) var(--ui-space-1, 1px) !important;
    }

    .community-composer__toolbar {
      min-height: var(--chat-toolbar-height, var(--ui-layout-49, 49px));
      padding: var(--ui-space-1, 1px) var(--ui-space-5, 5px) var(--ui-space-4, 4px) var(--ui-space-6, 6px);
      gap: var(--ui-space-7, 7px);
    }

    .community-composer__tools {
      gap: var(--ui-space-5, 5px);
    }

    .community-composer__tools :deep(.community-composer__attach),
    .community-composer__send {
      width: var(--ui-layout-34, 34px);
      min-width: var(--ui-layout-34, 34px);
      height: var(--ui-layout-34, 34px);
      min-height: var(--ui-layout-34, 34px);
    }

    .community-composer__upload-hint {
      font-size: var(--ui-font-8, 8px);
    }

    .community-composer__actions {
      gap: var(--ui-space-5, 5px);
    }

    .community-composer__actions > span {
      min-width: var(--ui-layout-38, 38px);
      font-size: var(--ui-font-8, 8px);
    }

    .community-composer.has-history .community-composer__toolbar {
      flex-wrap: wrap;
    }

    .community-composer.has-history .community-composer__actions {
      margin-inline-start: auto;
    }

    .community-composer.has-history .community-composer__upload-hint {
      min-width: 0;
      overflow-wrap: anywhere;
    }
  }

  @media (max-width: 359px) {
    .community-composer__upload-hint {
      display: none;
    }
  }
</style>
