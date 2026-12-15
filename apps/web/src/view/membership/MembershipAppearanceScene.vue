<template>
  <div class="scene" role="img" :aria-label="t('membership.appearancePreview')">
    <ProfileBackgroundArt v-if="background" background-id="background_member_sail" />
    <div class="scene-profile">
      <AvatarFramePreview
        class="scene-avatar"
        :src="avatar || icon.communityChat.defaultAvatar"
        :size="portraitSize"
        :frame-id="frame ? 'frame_member_sail' : null"
        pause-when-offscreen
      />
      <strong v-if="name">{{ name }}</strong>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import ProfileBackgroundArt from '@/components/growth/ProfileBackgroundArt.vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { bookmarkStore } from '@/store';
  import icon from '@/config/icon';

  const props = withDefaults(
    defineProps<{ avatar?: string; frame?: boolean; background?: boolean; name?: string; prominent?: boolean }>(),
    {
      frame: true,
      background: true,
    },
  );

  const { t } = useI18n();
  const device = bookmarkStore();
  const { dimension } = useUiDensity();
  const portraitSize = computed(() => {
    const base = props.prominent ? 60 : device.isMobile ? 38 : device.isTablet ? 44 : 54;
    return dimension(base, 'layout');
  });
</script>

<style scoped>
  .scene {
    --sail-position: center;
    position: relative;
    isolation: isolate;
    aspect-ratio: 3;
    overflow: hidden;
    border-radius: var(--ui-space-10, 10px);
    background: #31243a;
    color: #fff6e6;
  }
  .scene :deep(.profile-background-art) {
    z-index: -1;
  }
  .scene-profile {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    padding-inline: 7%;
  }
  .scene-profile strong {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-shadow: 0 1px 4px #240d22;
  }
</style>
