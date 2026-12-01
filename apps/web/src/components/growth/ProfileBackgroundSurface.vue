<template>
  <div
    class="profile-background-surface"
    :class="{
      'is-decorated': background && !banner,
      'is-art-palette': background && !banner && !themeCover,
      'is-night-art': background?.dark && !banner && !themeCover,
      'is-theme-cover': background && !banner && themeCover,
    }"
  >
    <ProfileBackgroundArt
      v-if="background"
      :background-id="backgroundId"
      :class="{ 'profile-background-surface__banner': banner }"
    />
    <div v-if="background && !banner" class="profile-background-surface__veil" aria-hidden="true" />
    <slot />
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import ProfileBackgroundArt from './ProfileBackgroundArt.vue';
  import { profileBackground } from '@/config/profileBackgrounds';
  const props = defineProps<{ backgroundId?: string | null; banner?: boolean; themeCover?: boolean }>();
  const background = computed(() => profileBackground(props.backgroundId));
</script>

<style scoped lang="less">
  .profile-background-surface > .profile-background-surface__banner {
    position: relative;
    inset: auto;
    height: var(--ui-layout-76, 76px);
    border-radius: inherit;
    border-end-start-radius: 0;
    border-end-end-radius: 0;
  }
  .profile-background-surface.is-decorated {
    position: relative;
    isolation: isolate;
    min-width: 0;
    border: 1px solid var(--surface-border-color);
    border-radius: 16px;
    color: var(--text-color);
  }
  .profile-background-surface.is-art-palette {
    --text-color: #263530;
    --desc-color: #4f625a;
    --primary-color: #365d56;
    --card-background: #fbfcfa;
    --surface-border-color: #b7c9c0;
    --primary-btn-bg-color: var(--card-background);
    --workspace-purple-text: var(--primary-color);
    background-color: #f4f5ee;
  }
  .profile-background-surface.is-theme-cover {
    background-color: var(--workspace-panel-bg-color);
  }
  .is-theme-cover .profile-background-surface__veil {
    background: linear-gradient(90deg, var(--workspace-panel-bg-color) 40%, transparent 84%);
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--workspace-panel-bg-color) 96%, transparent),
      color-mix(in srgb, var(--workspace-panel-bg-color) 83%, transparent) 43%,
      transparent 84%
    );
  }
  .profile-background-surface__veil {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    background: linear-gradient(90deg, rgba(249, 248, 240, 0.85), rgba(249, 248, 240, 0.38) 56%, transparent 94%);
  }
  // 等级胶囊跟随插画表面；实色背景避免移动混色回退继承弹窗外层的深色底。
  .profile-background-surface.is-art-palette :deep(.growth-level-chip) {
    --b-chip-fg: var(--tier-light);
    --b-chip-border: var(--tier-light);
    --b-chip-bg: var(--card-background);
  }
  .is-decorated > :slotted(*) {
    position: relative;
    z-index: 1;
  }
  .is-night-art .profile-background-surface__veil {
    background: linear-gradient(
      90deg,
      rgba(17, 21, 44, 0.94),
      rgba(17, 21, 44, 0.76) 28%,
      rgba(17, 21, 44, 0.3) 48%,
      transparent 72%
    );
  }
  .profile-background-surface.is-night-art :deep(.chat-profile-content__identity-copy) {
    grid-template-columns: minmax(0, 1fr);
    max-width: var(--ui-layout-260, 260px);
    overflow-wrap: anywhere;
    text-shadow:
      0 1px 2px #11152c,
      0 0 6px #11152c;
  }
  .profile-background-surface.is-night-art :deep(.growth-level-chip) {
    --b-chip-fg: var(--tier-dark);
    --b-chip-border: var(--tier-dark);
    --b-chip-bg: var(--card-background);
  }
  .profile-background-surface.is-night-art {
    --text-color: #f6f5ff;
    --desc-color: #d8dbf2;
    --primary-color: #d5ceff;
    --card-background: #252e56;
    --surface-border-color: #7783aa;
    background-color: #1b2348;
  }
  html.light-note-mobile-rendering .is-night-art .profile-background-surface__veil {
    background: linear-gradient(
      90deg,
      rgba(17, 21, 44, 0.96),
      rgba(17, 21, 44, 0.78) 56%,
      rgba(17, 21, 44, 0.4) 82%,
      transparent
    );
  }
  html.light-note-mobile-rendering
    .profile-background-surface.is-art-palette:not(.is-night-art)
    .profile-background-surface__veil {
    background: linear-gradient(
      90deg,
      rgba(249, 248, 240, 0.9),
      rgba(249, 248, 240, 0.82) 64%,
      rgba(249, 248, 240, 0.64)
    );
  }
</style>
