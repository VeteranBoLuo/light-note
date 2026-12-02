<template>
  <div class="video-preview">
    <div class="video-stage">
      <video
        ref="videoPlayer"
        :src="videoUrl"
        controls
        preload="metadata"
        playsinline
        @loadedmetadata="handleLoaded"
        @loadstart="buffering = true"
        @waiting="buffering = true"
        @seeking="buffering = true"
        @canplay="buffering = false"
        @playing="buffering = false"
        @seeked="handleSeeked"
        @play="handlePlay"
        @pause="
          hasStarted = false;
          buffering = false;
        "
        @ended="
          hasStarted = false;
          buffering = false;
        "
        @error="handleError"
      />
      <span v-if="formatLabel" class="video-format">{{ formatLabel }}</span>
      <BButton
        v-if="loaded && !hasStarted"
        class="video-play-button"
        :aria-label="t('cloudSpace.previewPanel.playVideo')"
        @click="playVideo"
      >
        <SvgIcon :src="icon.ai.play" size="30" aria-hidden="true" />
      </BButton>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { useForegroundLoading } from '@/composables/useForegroundLoading';
  import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import { isEditableShortcutTarget } from '@/config/keyboardShortcuts';
  import { useMobileLayout } from '@/composables/useMobileLayout';

  const { t } = useI18n();
  const props = defineProps<{
    videoUrl: string;
    mimeType?: string;
    formatLabel?: string;
  }>();
  const videoPlayer = ref<HTMLVideoElement | null>(null);
  const loaded = ref(false);
  const buffering = ref(true);
  useForegroundLoading(() => Boolean(props.videoUrl) && buffering.value);
  function handleSeeked() {
    if (videoPlayer.value && videoPlayer.value.readyState >= 2) buffering.value = false;
  }
  const hasStarted = ref(false);
  const isMobileLayout = useMobileLayout();
  const emit = defineEmits<{
    loaded: [];
    error: [error: Error];
  }>();

  const handleLoaded = () => {
    loaded.value = true;
    buffering.value = false;
    emit('loaded');
  };

  const handleError = () => {
    loaded.value = false;
    buffering.value = false;
    hasStarted.value = false;
    emit('error', new Error(t('cloudSpace.previewPanel.mediaLoadFailed')));
  };

  function handlePlay() {
    hasStarted.value = true;
    buffering.value = (videoPlayer.value?.readyState ?? 0) < 3;
  }

  async function playVideo() {
    if (!videoPlayer.value) return;
    buffering.value = videoPlayer.value.readyState < 3;
    try {
      await videoPlayer.value.play();
    } catch {
      buffering.value = false;
      emit('error', new Error(t('cloudSpace.previewPanel.mediaPlayFailed')));
    }
  }

  function handlePlaybackShortcut(event: KeyboardEvent) {
    const isSpace = event.key === ' ' || event.key === 'Spacebar' || event.code === 'Space';
    if (
      !isSpace ||
      isMobileLayout.value ||
      !loaded.value ||
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      isEditableShortcutTarget(event.target)
    ) {
      return;
    }
    event.preventDefault();
    const video = videoPlayer.value;
    if (!video) return;
    if (video.paused || video.ended) void playVideo();
    else video.pause();
  }

  onMounted(() => document.addEventListener('keydown', handlePlaybackShortcut));
  onBeforeUnmount(() => document.removeEventListener('keydown', handlePlaybackShortcut));

  watch(
    () => [props.videoUrl, props.mimeType],
    async () => {
      loaded.value = false;
      buffering.value = true;
      hasStarted.value = false;
      await nextTick();
      videoPlayer.value?.load();
    },
  );
</script>

<style scoped>
  .video-preview {
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--ui-space-20, 20px) var(--ui-space-20, 20px) var(--ui-space-88, 88px);
  }

  .video-stage {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: fit-content;
    max-width: 100%;
    height: fit-content;
    max-height: calc(100vh - var(--ui-layout-160, 160px));
    max-height: calc(100dvh - var(--ui-layout-160, 160px));
    overflow: hidden;
    border: 1px solid var(--card-border-color);
    border-radius: 14px;
    background: #050608;
    box-shadow: 0 18px 52px color-mix(in srgb, #000 28%, transparent);
  }

  video {
    display: block;
    width: auto;
    max-width: 100%;
    height: auto;
    /* ui-density-fixed: subtract the two 1px stage borders from the video height budget */
    max-height: calc(100vh - var(--ui-layout-160, 160px) - 2px);
    /* ui-density-fixed: same border budget for dynamic viewport fallback */
    max-height: calc(100dvh - var(--ui-layout-160, 160px) - 2px);
    background: #000;
    object-fit: contain;
  }

  .video-format {
    position: absolute;
    top: var(--ui-space-12, 12px);
    left: var(--ui-space-12, 12px);
    z-index: 2;
    padding: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
    border: 1px solid rgba(255, 255, 255, 0.28);
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.72);
    color: #fff;
    font-size: var(--ui-font-11, 11px);
    font-weight: 700;
    line-height: 1;
    pointer-events: none;
  }

  .video-play-button {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--ui-control-68, 68px);
    min-width: var(--ui-control-68, 68px);
    height: var(--ui-control-68, 68px);
    padding: 0;
    border: 2px solid rgba(255, 255, 255, 0.92);
    border-radius: 50%;
    background: rgba(0, 0, 0, 0.78);
    color: #fff;
    transform: translate(-50%, -50%);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.34);
  }

  /* Keep native controls usable when a portrait clip is height-constrained. */
  html.light-note-mobile-rendering .video-stage {
    min-width: min(100%, var(--ui-layout-200, 200px));
  }

  html.light-note-mobile-rendering .video-stage video {
    width: 100%;
  }

  html.light-note-mobile-rendering .video-play-button {
    display: none;
  }

  @media (max-width: 600px) {
    .video-preview {
      padding: 12px 10px 76px;
    }

    .video-stage {
      border-radius: 10px;
    }

    .video-play-button {
      width: 60px;
      min-width: 60px;
      height: 60px;
    }
  }
</style>
