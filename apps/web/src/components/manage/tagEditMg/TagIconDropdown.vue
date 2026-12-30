<template>
  <BPopover
    :open="visible"
    class="tag-icon-anchor"
    placement="bottom-left"
    overlay-class-name="tag-icon-overlay"
    :disabled="disabled"
    @update:open="toggle"
  >
    <BButton ref="trigger" class="tag-emblem" :disabled="disabled" :aria-expanded="visible" aria-haspopup="dialog">
      <span class="tag-emblem-icon" aria-hidden="true">
        <SvgIcon :src="preview || icon.resource.tag" :color="previewColor" size="28" />
      </span>
      <span class="tag-emblem-text">{{ t(preview ? 'tagManage.editIcon' : 'tagManage.chooseIcon') }}</span>
    </BButton>
    <template #content>
      <div
        ref="panel"
        v-auto-scrollbar
        class="tag-icon-panel"
        :class="{ 'short-panel': shortPanel }"
        :style="{ '--panel-room': room + 'px' }"
        role="dialog"
        :aria-label="t('tagManage.editIcon')"
        @keydown.tab="cycleFocus"
      >
        <header>
          <strong>{{ t('tagManage.editIcon') }}</strong>
          <BButton type="text" class="icon-action" :aria-label="t('common.close')" @click="close">
            <SvgIcon :src="icon.common.close" size="16" />
          </BButton>
        </header>
        <div class="icon-tabs" role="group" :aria-label="t('tagManage.editIcon')">
          <BButton v-for="tab in tabs" :key="tab" :aria-pressed="mode === tab" @click="mode = tab">{{
            t('tagManage.' + tab)
          }}</BButton>
        </div>
        <slot v-if="mode === 'iconLibrary'" />
        <BButton v-else-if="mode === 'uploadIcon'" class="choose-file" @click="emit('upload')">
          <SvgIcon :src="icon.toolbox.upload" size="24" />
          {{ t('tagManage.localImage') }}
          <small>PNG · JPG · GIF · WebP · SVG ≤ 5 MB</small>
        </BButton>
        <div v-else class="link-entry">
          <div class="tag-icon-link">
            <BInput v-model:value="link" :placeholder="t('tagManage.iconInput')" clearable @enter.prevent="useLink" />
            <BButton type="primary" :disabled="!link.trim()" @click="useLink">{{ t('tagManage.useIcon') }}</BButton>
          </div>
          <small v-if="invalid" role="alert">{{ t('tagManage.badIcon') }}</small>
        </div>
        <footer>
          <BButton type="text" @click="pick('')">{{ t('tagManage.defaultIcon') }}</BButton>
          <BButton type="text" @click="close">{{ t('common.cancel') }}</BButton>
          <slot v-if="mode === 'iconLibrary'" name="apply" />
        </footer>
      </div>
    </template>
  </BPopover>
</template>

<script setup lang="ts">
  import { computed, ref, nextTick, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUiDensity } from '@/composables/useUiDensity';
  import BPopover from '@/components/base/BasicComponents/BPopover.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { normalizeTagIconValue } from '@/utils/tagIcon';
  import { getTagIconColor, DEFAULT_TAG_ICON_COLOR } from './tagIconColor';

  const props = defineProps<{ value?: string; disabled?: boolean }>();
  const visible = defineModel<boolean>('visible', { required: true });
  const emit = defineEmits<{ open: []; pick: [value: string]; upload: [] }>();
  const { t } = useI18n();
  const tabs = ['iconLibrary', 'uploadIcon', 'linkIcon'] as const;
  const mode = ref<(typeof tabs)[number]>(tabs[0]);
  const trigger = ref<InstanceType<typeof BButton>>();
  const panel = ref<HTMLElement>();
  const { dimension, density } = useUiDensity();
  const room = ref(0);
  const shortPanel = computed(() => room.value < dimension(496, 'layout'));
  // 新建标签窗口居中时，下方空间较少。按图标底边留出空间，避免面板向上盖住触发按钮。
  function measureRoom() {
    const button = trigger.value?.$el;
    if (button)
      room.value = Math.floor(
        document.documentElement.clientHeight - button.getBoundingClientRect().bottom - dimension(18),
      );
  }
  watch(
    [visible, density],
    ([open], _, onCleanup) => {
      if (!open) return;
      measureRoom();
      window.addEventListener('resize', measureRoom);
      onCleanup(() => window.removeEventListener('resize', measureRoom));
    },
    { flush: 'post' },
  );
  const link = ref('');
  const invalid = ref(false);
  const preview = computed(() => normalizeTagIconValue(props.value));
  const previewColor = computed(() => {
    const color = getTagIconColor(preview.value);
    if (!preview.value) return 'var(--workspace-purple-text)';
    return color && color !== DEFAULT_TAG_ICON_COLOR ? color : 'var(--text-color)';
  });
  watch(link, () => {
    invalid.value = false;
  });
  function toggle(next: boolean) {
    if (!next) {
      visible.value = false;
      return;
    }
    mode.value = tabs[0];
    measureRoom();
    invalid.value = false;
    link.value = /^https?:\/\//i.test(preview.value) ? preview.value : '';
    emit('open');
  }
  watch(visible, async (open) => {
    if (open) {
      await nextTick();
      panel.value
        ?.querySelector<HTMLButtonElement>('.icon-tabs button[aria-pressed=true]')
        ?.focus({ preventScroll: true });
    } else if (panel.value?.contains(document.activeElement)) {
      trigger.value?.$el?.focus({ preventScroll: true });
    }
  });
  function close() {
    visible.value = false;
  }
  function pick(url: string) {
    emit('pick', url);
  }
  function useLink() {
    const normalized = normalizeTagIconValue(link.value);
    if (!/^(https?:\/\/[^\s/?#]+(?:[/?#][^\s]*)?$|data:image\/[a-z0-9.+-]+[;,])/i.test(normalized)) {
      invalid.value = true;
      return;
    }
    pick(normalized);
  }
  function cycleFocus(event: KeyboardEvent) {
    const els = panel.value?.querySelectorAll<HTMLElement>(
      'button:not(:disabled),input:not(:disabled),a[href],[tabindex="0"]',
    );
    if (!els?.length) return;
    const first = els[0],
      last = els[els.length - 1];
    if (event.target !== (event.shiftKey ? first : last)) return;
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
</script>

<style lang="less" scoped>
  .tag-emblem.b_btn {
    pointer-events: auto;
    flex-direction: column;
    gap: var(--ui-space-4, 4px);
    height: auto;
    padding: 0;
    border-radius: 0.95em;
    background: transparent;
    color: var(--workspace-purple-text);
    &:lang(en) {
      min-width: var(--ui-layout-80, 80px);
    }
    &[aria-expanded='true'],
    &:focus-visible {
      --emblem-border: currentColor;
      --emblem-opacity: 1;
    }
    @media (hover: hover) and (pointer: fine) {
      &:not(:disabled):hover {
        background: transparent;
        --emblem-border: currentColor;
        --emblem-opacity: 1;
      }
    }
  }
  .tag-emblem-icon {
    display: grid;
    place-items: center;
    box-sizing: border-box;
    width: var(--ui-layout-52, 52px);
    height: var(--ui-layout-52, 52px);
    border-radius: inherit;
    background: var(--workspace-content);
    border: 1px solid var(--emblem-border, var(--surface-border-color));
  }
  .tag-emblem-text {
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
    line-height: var(--ui-font-14, 14px);
    opacity: var(--emblem-opacity, 0.86);
  }

  .tag-icon-panel {
    --icon-light-ink-bg: #343843;
    --icon-dark-ink-bg: var(--card-background);
    width: min(var(--ui-layout-358, 358px), calc(100vw - var(--ui-space-20, 20px)));
    max-height: calc(100vh - var(--ui-space-24, 24px));
    max-height: calc(100dvh - var(--ui-space-24, 24px));
    box-sizing: border-box;
    overflow: auto;
    color: var(--text-color);
    background: var(--card-background);
    border-radius: inherit;
    padding: var(--ui-space-16, 16px) var(--ui-space-20, 20px) var(--ui-space-12, 12px);
    font-size: var(--ui-font-14, 14px);
  }
  [data-theme='night'] .tag-icon-panel {
    --icon-light-ink-bg: var(--card-background);
    --icon-dark-ink-bg: #e4e7ef;
  }
  .tag-icon-panel.short-panel {
    position: relative;
    display: flex;
    flex-direction: column;
    max-height: min(max(var(--panel-room), var(--ui-layout-320, 320px)), calc(100vh - var(--ui-space-24, 24px)));
    max-height: min(max(var(--panel-room), var(--ui-layout-320, 320px)), calc(100dvh - var(--ui-space-24, 24px)));
    padding-block: var(--ui-space-10, 10px);
    --icon-grid-row: var(--ui-control-34, 34px);
    --icon-grid-gap: var(--ui-space-4, 4px);
    --icon-grid-min: calc(3 * var(--icon-grid-row) + 2 * var(--icon-grid-gap));
    header {
      position: absolute;
      right: var(--ui-space-12, 12px);
      top: var(--ui-space-14, 14px);
      strong {
        display: none;
      }
    }
    .icon-tabs {
      margin: 0 var(--ui-space-34, 34px) var(--ui-space-8, 8px) 0;
    }
    footer {
      margin-top: var(--ui-space-7, 7px);
      padding-top: var(--ui-space-4, 4px);
    }
    :deep(.picker-inline) {
      display: flex;
      flex-direction: column;
      min-height: 0;
    }
    :deep(.icon-section),
    :deep(.color-picker-row),
    :deep(.library-nav) {
      margin-block: var(--ui-space-4, 4px);
    }
    :deep(.icon-options) {
      overflow-y: auto;
      min-height: var(--ui-control-44, 44px);
    }
  }
  header,
  footer,
  .tag-icon-link {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  header strong {
    margin-right: auto;
    font-size: var(--ui-font-16, 16px);
    font-weight: 650;
  }
  .icon-action.b_btn {
    width: var(--ui-control-30, 30px);
    height: var(--ui-control-30, 30px);
    padding: 0;
    color: var(--desc-color);
  }
  .icon-tabs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    padding: var(--ui-space-3, 3px);
    background: var(--surface-panel-bg);
    border-radius: 10px;
    margin: var(--ui-space-10, 10px) 0 var(--ui-space-12, 12px);
  }
  .icon-tabs .b_btn,
  footer > .b_btn {
    background: transparent;
    color: var(--desc-color);
    padding: 0;
    font-size: var(--ui-font-13, 13px);
    height: var(--ui-control-32, 32px);
    border-radius: 8px;
    &:hover {
      color: var(--workspace-purple-text);
      background: var(--hover-background);
    }
  }
  .icon-tabs .b_btn {
    width: 100%;
    min-width: 0;
  }
  .icon-tabs .b_btn[aria-pressed='true'] {
    color: var(--workspace-purple-text);
    font-weight: 600;
    background: var(--card-background);
    box-shadow: 0 1px 4px var(--surface-border-color);
  }
  .choose-file.b_btn {
    width: 100%;
    height: var(--ui-layout-140, 140px);
    border: 1px dashed var(--surface-border-color);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
    background: var(--surface-panel-bg);
    color: var(--workspace-purple-text);
    small {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
  }
  .tag-icon-link .input-container {
    min-width: 0;
    flex: 1;
  }
  .link-entry small {
    color: var(--danger-color);
  }
  footer {
    gap: var(--ui-space-14, 14px);
    margin-top: var(--ui-space-12, 12px);
    > :first-child {
      margin-right: auto;
    }
    border-top: 1px solid var(--surface-border-color);
    padding-top: var(--ui-space-7, 7px);
  }
  @media (max-width: 374px) {
    .tag-icon-panel {
      padding-inline: var(--ui-space-12, 12px);
    }
    .icon-tabs .b_btn {
      font-size: var(--ui-font-12, 12px);
    }
  }
</style>
