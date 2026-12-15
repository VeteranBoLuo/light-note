<template>
  <div
    class="local-file-drop"
    :class="{ 'is-dragging': depth > 0 && !disabled }"
    @dragenter.prevent="depth++"
    @dragover.prevent
    @dragleave.prevent="depth = Math.max(0, depth - 1)"
    @drop.prevent.stop="drop"
  >
    <span class="drop-art" :class="accept.startsWith('image/') ? 'is-image_workbench' : 'is-pdf_organizer'" aria-hidden="true">
      <span class="illustration"></span>
    </span>
    <h2>{{ title }}</h2>
    <p>{{ hint }}</p>
    <BUpload raw-file multiple :accept="accept" :max-total-size="null" :disabled="disabled" @change="choose">
      <BButton type="primary" :disabled="disabled">
        <SvgIcon :src="icon.toolbox.upload" size="16" aria-hidden="true" />{{ button }}
      </BButton>
    </BUpload>
  </div>
</template>

<script setup lang="ts">
  import { ref } from 'vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps<{
    title: string;
    hint: string;
    accept: string;
    button: string;
    disabled?: boolean;
  }>();
  const emit = defineEmits<{ files: [value: File[]] }>();
  const depth = ref(0);

  function choose(files: File[]) {
    if (!props.disabled && files.length) emit('files', files);
  }

  function drop(event: DragEvent) {
    depth.value = 0;
    choose(Array.from(event.dataTransfer?.files || []));
  }
</script>

<style scoped lang="less">
  @import (reference) '../toolboxPresentation.less';
  .toolbox-drop-art();
  .local-file-drop {
    align-content: center;
    min-height: clamp(var(--ui-layout-320, 320px), 62vh, var(--ui-layout-560, 560px));
    box-sizing: border-box;
    min-width: 0;
    display: grid;
    justify-items: center;
    text-align: center;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-24, 24px) var(--ui-space-16, 16px);
    border: 1px dashed var(--surface-border-color);
    border-radius: 14px;
    background: var(--workspace-canvas);
  }

  .local-file-drop.is-dragging {
    border-color: var(--primary-color);
    background: var(--workspace-hover);
  }

  .local-file-drop .drop-art {
    width: clamp(var(--ui-layout-80, 80px), 16vh, var(--ui-layout-140, 140px));
  }
  .local-file-drop :deep(.b_btn) {
    min-height: var(--ui-control-42, 42px);
    padding-inline: var(--ui-space-24, 24px);
    margin-top: var(--ui-space-10, 10px);
  }
  h2,
  p {
    margin: 0;
  }
  h2 {
    font-size: var(--ui-font-18, 18px);
  }
  p {
    color: var(--desc-color);
  }
</style>
