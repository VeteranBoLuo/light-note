<template>
  <div
    class="local-file-drop"
    :class="{ 'is-dragging': depth > 0 && !disabled }"
    @dragenter.prevent="depth++"
    @dragover.prevent
    @dragleave.prevent="depth = Math.max(0, depth - 1)"
    @drop.prevent.stop="drop"
  >
    <span class="local-file-drop__icon"><SvgIcon :src="glyph" size="28" aria-hidden="true" /></span>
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
    glyph: string;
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
  .local-file-drop {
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

  .local-file-drop__icon {
    display: grid;
    place-items: center;
    width: var(--ui-control-44, 44px);
    height: var(--ui-control-44, 44px);
    color: var(--primary-color);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
    background: var(--card-background);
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
