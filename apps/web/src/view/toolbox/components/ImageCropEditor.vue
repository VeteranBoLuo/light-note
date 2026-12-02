<template>
  <section
    class="image-crop-editor"
    :class="{ 'is-mobile': mobile }"
    :aria-label="t('toolbox.imageWorkbench.edit')"
    @keydown.esc.stop="emit('cancel')"
  >
    <header class="image-crop-editor__header">
      <div>
        <h2 v-if="!mobile">{{ t('toolbox.imageWorkbench.edit') }}</h2>
        <p>{{ fileName }}</p>
      </div>
      <div v-if="!mobile" class="image-crop-editor__tools">
        <BButton @click="rotate(-1)">{{ t('toolbox.imageWorkbench.turnLeft') }}</BButton>
        <BButton @click="rotate(1)">{{ t('toolbox.imageWorkbench.turnRight') }}</BButton>
        <BButton @click="edit = fullImageEdit()">{{ t('toolbox.imageWorkbench.reset') }}</BButton>
      </div>
    </header>

    <div class="image-crop-editor__stage">
      <div ref="stage" class="image-crop-editor__viewport">
        <div v-if="frame.width" ref="imageFrame" class="image-crop-editor__image" :style="frameStyle">
          <img :src="url" :alt="fileName" :style="imageStyle" draggable="false" />
          <div
            class="image-crop-editor__crop"
            role="group"
            :aria-label="t('toolbox.imageWorkbench.cropArea')"
            :style="cropStyle"
            @pointerdown="startDrag($event, 'move')"
            @pointermove="dragCrop"
            @pointerup="stopDrag"
            @pointercancel="stopDrag"
            @lostpointercapture="stopDrag"
          >
            <span class="image-crop-editor__guides" aria-hidden="true"></span>
            <BButton
              v-for="corner in corners"
              :key="corner"
              class="image-crop-editor__handle"
              :class="`is-${corner}`"
              icon-only
              :aria-label="t(`toolbox.imageWorkbench.corner.${corner}`)"
              @pointerdown.stop="startDrag($event, corner)"
              @keydown="adjustKeyboard($event, corner)"
            />
          </div>
        </div>
      </div>
    </div>

    <footer class="image-crop-editor__footer">
      <span aria-live="off">{{ t('toolbox.imageWorkbench.cropSize', pixels) }}</span>
      <div v-if="mobile" class="image-crop-editor__tools">
        <BButton @click="rotate(-1)">{{ t('toolbox.imageWorkbench.turnLeft') }}</BButton>
        <BButton @click="rotate(1)">{{ t('toolbox.imageWorkbench.turnRight') }}</BButton>
        <BButton @click="edit = fullImageEdit()">{{ t('toolbox.imageWorkbench.reset') }}</BButton>
      </div>
      <div v-else class="image-crop-editor__actions">
        <BButton @click="emit('cancel')">{{ t('common.cancel') }}</BButton>
        <BButton type="primary" @click="emit('apply')">{{ t('toolbox.imageWorkbench.apply') }}</BButton>
      </div>
    </footer>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import {
    fullImageEdit,
    imageCropPixels,
    moveImageCrop,
    orientedImageSize,
    resizeImageCrop,
    rotateImageEdit,
    type ImageCrop,
    type ImageCropCorner,
    type ImageEdit,
  } from '@/utils/imageWorkbenchGeometry';

  const props = defineProps<{ url: string; fileName: string; width: number; height: number; mobile?: boolean }>();
  const edit = defineModel<ImageEdit>({ required: true });
  const emit = defineEmits<{ cancel: []; apply: [] }>();
  const { t } = useI18n();
  const corners: ImageCropCorner[] = ['nw', 'ne', 'sw', 'se'];
  const stage = ref<HTMLElement | null>(null);
  const imageFrame = ref<HTMLElement | null>(null);
  const available = ref({ width: 0, height: 0 });
  let observer: ResizeObserver | undefined;
  let drag: {
    id: number;
    kind: ImageCropCorner | 'move';
    startX: number;
    startY: number;
    crop: ImageCrop;
    width: number;
    height: number;
  } | null = null;

  const frame = computed(() => {
    const size = orientedImageSize(props.width, props.height, edit.value.turns);
    const scale = Math.min(available.value.width / size.width, available.value.height / size.height, 1);
    return { width: size.width * scale, height: size.height * scale, scale };
  });
  const frameStyle = computed(() => ({ width: `${frame.value.width}px`, height: `${frame.value.height}px` }));
  const imageStyle = computed(() => ({
    width: `${props.width * frame.value.scale}px`,
    height: `${props.height * frame.value.scale}px`,
    transform: `translate(-50%, -50%) rotate(${edit.value.turns * 90}deg)`,
  }));
  const cropStyle = computed(() => {
    const { left, top, right, bottom } = edit.value.crop;
    return {
      left: `${left * 100}%`,
      top: `${top * 100}%`,
      right: `${(1 - right) * 100}%`,
      bottom: `${(1 - bottom) * 100}%`,
    };
  });
  const pixels = computed(() => imageCropPixels(props.width, props.height, edit.value));

  function rotate(direction: -1 | 1) {
    drag = null;
    edit.value = rotateImageEdit(edit.value, direction);
  }

  function startDrag(event: PointerEvent, kind: ImageCropCorner | 'move') {
    if (event.button !== 0 || drag || !imageFrame.value) return;
    if (kind === 'move') event.preventDefault();
    const { width, height } = imageFrame.value.getBoundingClientRect();
    if (!width || !height) return;
    drag = {
      id: event.pointerId,
      kind,
      startX: event.clientX,
      startY: event.clientY,
      crop: edit.value.crop,
      width,
      height,
    };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function dragCrop(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = (event.clientX - drag.startX) / drag.width;
    const dy = (event.clientY - drag.startY) / drag.height;
    const crop =
      drag.kind === 'move' ? moveImageCrop(drag.crop, dx, dy) : resizeImageCrop(drag.crop, drag.kind, dx, dy);
    edit.value = { ...edit.value, crop };
  }

  function stopDrag(event: PointerEvent) {
    if (event.pointerId === drag?.id) drag = null;
  }

  function adjustKeyboard(event: KeyboardEvent, corner: ImageCropCorner) {
    const offsets: Record<string, readonly [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const delta = offsets[event.key];
    if (!delta) return;
    event.preventDefault();
    const step = event.shiftKey ? 0.005 : 0.025;
    edit.value = { ...edit.value, crop: resizeImageCrop(edit.value.crop, corner, delta[0] * step, delta[1] * step) };
  }

  function syncStage() {
    if (stage.value) available.value = { width: stage.value.clientWidth, height: stage.value.clientHeight };
  }

  onMounted(() => {
    syncStage();
    if (typeof ResizeObserver !== 'function' || !stage.value) return;
    observer = new ResizeObserver(syncStage);
    observer.observe(stage.value);
  });
  onBeforeUnmount(() => observer?.disconnect());
</script>

<style scoped lang="less">
  .image-crop-editor {
    display: grid;
    gap: var(--ui-space-12, 12px);
  }
  .image-crop-editor__header,
  .image-crop-editor__footer,
  .image-crop-editor__actions,
  .image-crop-editor__tools {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    flex-wrap: wrap;
  }
  .image-crop-editor__header,
  .image-crop-editor__footer {
    justify-content: space-between;
  }
  .image-crop-editor__header h2,
  .image-crop-editor__header p {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .image-crop-editor__header h2 {
    font-size: var(--ui-font-16, 16px);
  }
  .image-crop-editor__header p,
  .image-crop-editor__footer > span {
    color: var(--desc-color);
  }
  .image-crop-editor__stage {
    position: relative;
    height: clamp(var(--ui-layout-240, 240px), 46vh, var(--ui-layout-480, 480px));
    overflow: hidden;
    background: var(--workspace-canvas);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
  }
  .image-crop-editor__viewport {
    position: absolute;
    inset: var(--ui-space-12, 12px);
    display: grid;
    place-items: center;
  }
  .image-crop-editor__image {
    position: relative;
  }
  .image-crop-editor__image img {
    position: absolute;
    left: 50%;
    top: 50%;
    max-width: none;
    pointer-events: none;
    user-select: none;
  }
  .image-crop-editor__crop {
    position: absolute;
    border: 1px solid #fff;
    outline: 1px solid var(--primary-color);
    box-shadow: 0 0 0 100vmax rgb(0 0 0 / 44%);
    cursor: move;
    touch-action: none;
  }
  .image-crop-editor__guides {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background:
      linear-gradient(
        to right,
        transparent calc(33.33% - 1px),
        rgb(255 255 255 / 65%) 33.33%,
        transparent calc(33.33% + 1px),
        transparent calc(66.66% - 1px),
        rgb(255 255 255 / 65%) 66.66%,
        transparent calc(66.66% + 1px)
      ),
      linear-gradient(
        to bottom,
        transparent calc(33.33% - 1px),
        rgb(255 255 255 / 65%) 33.33%,
        transparent calc(33.33% + 1px),
        transparent calc(66.66% - 1px),
        rgb(255 255 255 / 65%) 66.66%,
        transparent calc(66.66% + 1px)
      );
  }
  .image-crop-editor__handle.b_btn {
    position: absolute;
    width: var(--ui-control-32, 32px);
    height: var(--ui-control-32, 32px);
    padding: 0;
    border: 0;
    background: transparent;
    touch-action: none;
  }
  .image-crop-editor__handle::after {
    content: '';
    display: block;
    width: var(--ui-space-10, 10px);
    height: var(--ui-space-10, 10px);
    border-radius: 3px;
    background: #fff;
    border: 1px solid var(--primary-color);
  }
  .image-crop-editor__handle.is-nw {
    top: 0;
    left: 0;
    transform: translate(-40%, -40%);
    cursor: nwse-resize;
  }
  .image-crop-editor__handle.is-ne {
    top: 0;
    right: 0;
    transform: translate(40%, -40%);
    cursor: nesw-resize;
  }
  .image-crop-editor__handle.is-sw {
    bottom: 0;
    left: 0;
    transform: translate(-40%, 40%);
    cursor: nesw-resize;
  }
  .image-crop-editor__handle.is-se {
    bottom: 0;
    right: 0;
    transform: translate(40%, 40%);
    cursor: nwse-resize;
  }

  @media (max-width: 767px) {
    .image-crop-editor.is-mobile {
      padding: var(--ui-space-12, 12px);
    }
    .image-crop-editor__header {
      justify-content: center;
      text-align: center;
    }
    .image-crop-editor__stage {
      height: 46vh;
    }
    .image-crop-editor__footer {
      justify-content: center;
      text-align: center;
    }
    .image-crop-editor__tools {
      width: 100%;
      justify-content: center;
    }
    .image-crop-editor__tools :deep(.b_btn) {
      min-height: var(--mobile-touch-size);
    }
    .image-crop-editor__handle.b_btn {
      width: var(--mobile-touch-size);
      height: var(--mobile-touch-size);
    }
  }
</style>
