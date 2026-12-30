<template>
  <div
    class="profile-background-surface"
    :class="{
      'is-decorated': !banner,
      'is-default': !background,
      'is-night-art': background?.dark && !banner,
      'is-wide-art': !banner && wide,
    }"
  >
    <ProfileBackgroundArt :background-id="backgroundId" :paused="paused" :class="{ 'profile-background-surface__banner': banner }" />
    <div v-if="!banner" class="profile-background-surface__veil" aria-hidden="true" />
    <slot />
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import ProfileBackgroundArt from './ProfileBackgroundArt.vue';
  import { profileBackground } from '@/config/profileBackgrounds';
  const props = defineProps<{ backgroundId?: string | null; banner?: boolean; wide?: boolean; paused?: boolean }>();
  const background = computed(() => profileBackground(props.backgroundId));
</script>

<style scoped lang="less">
  .profile-background-surface > .profile-background-surface__banner {
    position: relative;
    inset: auto;
    height: auto;
    aspect-ratio: 3;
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
  .profile-background-surface.is-decorated:not(.is-default) {
    --text-color: #263530;
    --desc-color: #4f625a;
    --primary-color: #365d56;
    --card-background: #fbfcfa;
    --surface-border-color: #b7c9c0;
    --primary-btn-bg-color: var(--card-background);
    --workspace-purple-text: var(--primary-color);
    background-color: #f4f5ee;
  }

  .profile-background-surface__veil {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    background: linear-gradient(90deg, rgba(249, 248, 240, 0.85), rgba(249, 248, 240, 0.38) 56%, transparent 94%);
  }
  // 默认背景有深浅两张，文字与控件直接跟随主题，只补衬底。
  .is-default {
    --default-veil: 242, 240, 251;
  }
  html[data-theme='night'] .is-default {
    --default-veil: 32, 31, 43;
  }
  .is-default .profile-background-surface__veil {
    background: linear-gradient(
      90deg,
      rgba(var(--default-veil), 0.86),
      rgba(var(--default-veil), 0.6) 56%,
      transparent 94%
    );
  }
  .profile-background-surface.is-default.is-decorated :deep(.growth-level-chip) {
    --b-chip-bg: var(--card-background);
  }
  // 等级胶囊跟随插画表面；实色背景避免移动混色回退继承弹窗外层的深色底。
  .profile-background-surface.is-decorated:not(.is-default) :deep(.growth-level-chip) {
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
  .profile-background-surface.is-night-art.is-decorated :deep(.growth-level-chip) {
    --b-chip-fg: var(--tier-dark);
    --b-chip-border: var(--tier-dark);
    --b-chip-bg: var(--card-background);
  }
  .profile-background-surface.is-night-art.is-decorated {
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
    .profile-background-surface.is-decorated:not(.is-night-art, .is-default)
    .profile-background-surface__veil {
    background: linear-gradient(
      90deg,
      rgba(249, 248, 240, 0.9),
      rgba(249, 248, 240, 0.82) 64%,
      rgba(249, 248, 240, 0.64)
    );
  }

  .profile-background-surface.is-wide-art {
    /* ui-density-fixed: 装扮预览的高度扣除上下各 1px 的描边。 */
    --profile-art-height: calc(var(--ui-layout-176, 176px) - 2px);
  }

  // 让夜景、船和水面共用完整的 3:1 画幅。长简介撑高主页时，画面贴底并向上融入底色。
  .profile-background-surface.is-wide-art.is-night-art {
    --profile-night-base: #15162e;
    background-color: var(--profile-night-base);

    > .profile-background-art {
      left: auto;
      width: var(--profile-art-width, 100%);
      -webkit-mask-image: linear-gradient(90deg, transparent, #000 38%);
      mask-image: linear-gradient(90deg, transparent, #000 38%);

      @media (min-width: 768px) {
        top: auto;
        max-width: calc(var(--profile-art-height) * 3);
        aspect-ratio: 3;

        &::after {
          content: '';
          position: absolute;
          inset: 0;
          background: linear-gradient(var(--profile-night-base), transparent 8%);
        }
      }
    }

    .profile-background-surface__veil {
      background: linear-gradient(90deg, rgba(17, 21, 44, 0.9), rgba(17, 21, 44, 0.74) 38%, transparent 70%);
    }
  }
</style>
