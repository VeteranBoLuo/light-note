<template>
  <BButton
    size="small"
    class="community-profile-action-button"
    :class="{
      'is-follow': action === 'follow',
      'is-following': action === 'follow' && following,
    }"
    :loading="loading"
    :aria-label="action === 'follow' && following ? t('community.feed.unfollow') : label"
  >
    <span class="profile-action-content">
      <SvgIcon class="profile-action-icon" :src="glyph" size="14" aria-hidden="true" />
      <span class="profile-action-label" :data-reserve-label="action === 'follow' ? t('community.feed.followed') : undefined">
        <span>{{ label }}</span>
      </span>
    </span>
  </BButton>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps<{
    action: 'follow' | 'edit' | 'background';
    following?: boolean;
    loading?: boolean;
  }>();
  const { t } = useI18n();

  const label = computed(() => {
    if (props.action === 'edit') return t('community.feed.editProfileShort');
    if (props.action === 'background') return t('profileBackgrounds.change');
    return t(props.following ? 'community.feed.followed' : 'community.feed.follow');
  });
  const glyph = computed(() => {
    if (props.action === 'edit') return icon.communityChat.profileEdit;
    if (props.action === 'background') return icon.toolbox.image;
    return props.following ? icon.organize.check : icon.common.plus;
  });
</script>

<style scoped lang="less">
  .community-profile-action-button.b_btn {
    --profile-action-bg: var(--card-background);
    --profile-action-border: var(--surface-border-color);
    --profile-action-color: var(--text-color);
    position: relative;
    padding: 0;
    min-height: var(--ui-control-36, 36px);
    border: 0;
    border-radius: var(--ui-space-6, 6px);
    background: transparent;
    font-size: var(--ui-font-13, 13px);
  }
  .community-profile-action-button.is-follow {
    --profile-action-bg: var(--primary-color);
    --profile-action-border: transparent;
    --profile-action-color: var(--primary-contrast-color, #fff);
  }
  .community-profile-action-button.is-following {
    --profile-action-bg: var(--chip-pin-bg);
    --profile-action-border: var(--chip-pin-border);
    --profile-action-color: var(--chip-pin-fg);
  }
  .profile-action-content {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    min-height: var(--ui-control-32, 32px);
    padding-inline: var(--ui-space-10, 10px);
    gap: var(--ui-space-4, 4px);
    border: 1px solid var(--profile-action-border);
    border-radius: inherit;
    background: var(--profile-action-bg);
    color: var(--profile-action-color);
    font-weight: 600;
    line-height: 1.25;
  }
  .is-follow .profile-action-content {
    min-width: var(--ui-layout-76, 76px);
  }
  .profile-action-label {
    display: grid;
  }
  .profile-action-label > span,
  .profile-action-label[data-reserve-label]::after {
    grid-area: 1 / 1;
  }
  .profile-action-label[data-reserve-label]::after {
    content: attr(data-reserve-label);
    visibility: hidden;
  }
  .community-profile-action-button.loading {
    .profile-action-icon {
      visibility: hidden;
    }
    :deep(.btn-spinner) {
      position: absolute;
      z-index: 1;
      inset-inline-start: calc(var(--ui-space-10, 10px) + 1px);
      margin: 0;
      color: var(--profile-action-color);
    }
  }
  @media (hover: hover) and (pointer: fine) {
    .community-profile-action-button:not(:disabled):hover .profile-action-content {
      filter: brightness(1.08);
    }
  }
  @media (max-width: 767px) {
    .community-profile-action-button.b_btn {
      min-height: var(--ui-control-44, 44px);
      font-size: var(--ui-font-12, 12px);
    }
  }
</style>
