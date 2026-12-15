<template>
  <div class="profile-editor-identity" :class="{ 'is-decorated': profile.backgroundId }">
    <header class="profile-editor-identity__person">
      <component
        :is="avatarEditable ? BButton : 'span'"
        v-bind="
          avatarEditable
            ? { type: 'text', iconOnly: true, 'aria-label': t('myInfo.chooseAvatar') }
            : { 'aria-hidden': true }
        "
        class="profile-editor-identity__avatar"
        :class="{ 'has-frame': frameId }"
        :style="{ '--profile-editor-avatar-slot': `${avatarSlot}px` }"
        @click="avatarEditable && $emit('edit-avatar')"
      >
        <AvatarFramePreview
          v-if="frameId"
          :frame-id="frameId"
          :src="avatar"
          :size="avatarSize"
          layout-mode="slot"
          pause-when-offscreen
        />
        <span v-else class="profile-editor-identity__avatar-image">
          <SvgIcon :src="avatar" :size="avatarSize" :density-aware="false" />
        </span>
      </component>
      <div class="profile-editor-identity__copy">
        <div class="profile-editor-identity__name">
          <strong :title="profile.name">{{ profile.name || t('communityChat.memberFallback') }}</strong>
          <MembershipBadge
            v-if="profile.lifetimeMember"
            class="profile-editor-identity__vip"
            chip
            interactive
            :disabled="membershipDisabled"
            @click="$emit('open-membership')"
          />
        </div>
        <div class="profile-editor-identity__meta">
          <span v-if="profile.communityId">@{{ profile.communityId }}</span>
          <span>Lv.{{ profile.level }} {{ profile.levelName }}</span>
          <span v-if="profile.role !== 'member'">{{ t(`communityChat.authorRole.${profile.role}`) }}</span>
        </div>
        <small v-if="profile.title" class="profile-editor-identity__title">{{ profile.title }}</small>
      </div>
      <slot />
    </header>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { CommunityChatAuthorProfile } from '@/api/communityChatApi';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import MembershipBadge from '@/view/membership/MembershipBadge.vue';
  import { avatarFrameStableSlot } from '@/config/avatarFrameArtwork';
  import { frameVariant } from '@/config/growthFrames';
  import icon from '@/config/icon';
  import { useUiDensity } from '@/composables/useUiDensity';

  const props = defineProps<{
    profile: CommunityChatAuthorProfile;
    avatarEditable?: boolean;
    membershipDisabled?: boolean;
  }>();
  defineEmits<{ 'edit-avatar': []; 'open-membership': [] }>();
  const { t } = useI18n();
  const { dimension } = useUiDensity();
  const frameId = computed(() => (frameVariant(props.profile.frameId) ? props.profile.frameId : null));
  const avatar = computed(() => props.profile.avatar || icon.communityChat.defaultAvatar);
  const avatarSize = computed(() => dimension(frameId.value ? 44 : 80, 'layout'));
  // 佩戴头像框时为画布出血留足空间。
  const avatarSlot = computed(() => frameId.value ? avatarFrameStableSlot(avatarSize.value) : avatarSize.value);
</script>

<style scoped lang="less">
  .profile-editor-identity__person {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    padding-block: var(--ui-space-8, 8px) var(--ui-space-20, 20px);
    border-bottom: 1px solid var(--surface-divider-color);
  }
  .is-decorated .profile-editor-identity__person {
    align-items: flex-start;
    padding-block: var(--ui-space-10, 10px) 0;
    border: 0;
  }
  .is-decorated .profile-editor-identity__avatar {
    margin-top: calc(var(--profile-editor-avatar-slot) / -2 - var(--ui-space-10, 10px));
  }
  .profile-editor-identity__avatar,
  .profile-editor-identity__avatar.b_btn {
    position: relative;
    width: var(--profile-editor-avatar-slot);
    height: var(--profile-editor-avatar-slot);
    flex: 0 0 var(--profile-editor-avatar-slot);
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--background-color);
    box-shadow: 0 0 0 var(--ui-space-2, 2px) var(--background-color), 0 2px 8px rgba(28, 32, 64, 0.1);
  }
  .profile-editor-identity__avatar.has-frame {
    background: radial-gradient(circle, var(--background-color) 57%, transparent 58%);
    box-shadow: none;
  }
  .profile-editor-identity__avatar-image {
    display: grid;
    clip-path: circle(50%);
  }
  .profile-editor-identity__avatar-image :deep(img) {
    object-fit: cover;
  }
  .profile-editor-identity__copy {
    flex: 1 1 var(--ui-layout-128, 128px);
    min-width: 0;
    display: grid;
    gap: var(--ui-space-5, 5px);
  }
  .profile-editor-identity__name {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
  }
  .profile-editor-identity__vip {
    flex-shrink: 0;
  }
  .profile-editor-identity__vip :deep(.vip-mark) {
    color: #684221;
    border-color: #f6d69d;
    background: #ffe4b8;
  }
  .profile-editor-identity__name strong {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: var(--ui-font-19, 19px);
    line-height: 1.32;
    font-weight: 700;
  }
  .profile-editor-identity__meta,
  .profile-editor-identity__title {
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.5;
  }
  .profile-editor-identity__meta {
    font-size: var(--ui-font-12, 12px);
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    overflow-wrap: anywhere;
    gap: var(--ui-space-4, 4px) 0;
  }
  .profile-editor-identity__meta span + span::before {
    display: inline-block;
    vertical-align: middle;
    content: '';
    width: var(--ui-space-3, 3px);
    height: var(--ui-space-3, 3px);
    margin: 0 var(--ui-space-8, 8px);
    border-radius: 50%;
    background: var(--desc-color);
  }
  .profile-editor-identity__title {
    overflow-wrap: anywhere;
  }
</style>
