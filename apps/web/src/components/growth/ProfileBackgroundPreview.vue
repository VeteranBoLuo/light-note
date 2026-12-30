<template>
  <BModal
    v-model:visible="visible"
    :title="t('profileBackgrounds.previewTitle')"
    width="var(--ui-layout-760, 760px)"
    modal-class="background-preview-modal"
    mask-class="background-preview-mask"
    :close-disabled="busy"
  >
    <template #title>
      <div class="preview-title" aria-live="polite" @touchstart="startTouch" @touchend="dismiss">
        <strong>{{ selected.name }}</strong>
        <span v-if="selected.animated"
          ><SvgIcon :src="icon.ai.play" size="12" />{{ t('profileBackgrounds.animated') }}</span
        >
      </div>
    </template>
    <div class="background-preview">
      <BTabs v-model:active-tab="scene" class="growth-segments" variant="segment" :options="scenes" />
      <div class="preview-art" @touchstart="startTouch" @touchend="swipe">
        <ChatUserProfileContent :profile="profile" identity-only :background-paused="paused">
          <template #identityDescription>
            <p class="preview-bio" :class="{ 'is-hidden': scene !== 'page' }">{{
              t('profileBackgrounds.previewBio')
            }}</p>
          </template>
        </ChatUserProfileContent>
        <BButton
          v-if="selected.animated"
          type="text"
          icon-only
          class="preview-motion"
          :aria-label="t(paused ? 'profileBackgrounds.play' : 'profileBackgrounds.pause')"
          @click="paused = !paused"
        >
          <SvgIcon :src="paused ? icon.ai.play : icon.ai.pause" size="16" />
        </BButton>
      </div>
      <div class="preview-caption">
        <strong>{{ t('profileBackgrounds.previewHint') }}</strong>
        <span>{{ index + 1 }} / {{ items.length }}</span>
      </div>
      <div class="preview-options">
        <BButton
          v-for="item in items"
          :key="item.id"
          type="text"
          class="preview-option"
          :aria-pressed="item.id === selected.id"
          :disabled="busy"
          @click="emit('select', item)"
        >
          <span class="preview-thumb"><ProfileBackgroundArt :background-id="item.id" thumbnail /></span>
          <span :title="item.name">{{ item.name }}</span>
        </BButton>
      </div>
    </div>
    <template #footer>
      <div class="preview-footer"><slot name="footer" /></div>
    </template>
  </BModal>
</template>

<script setup lang="ts">
  import { computed, nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import { useGrowth } from '@/composables/useGrowth';
  import type { CommunityChatAuthorProfile } from '@/api/communityChatApi';
  import ChatUserProfileContent from '@/components/communityChat/ChatUserProfileContent.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import ProfileBackgroundArt from './ProfileBackgroundArt.vue';

  type Option = { id: string; name: string; animated: boolean };
  const props = defineProps<{ items: Option[]; selected: Option; busy: boolean }>();
  const visible = defineModel<boolean>('visible');
  const emit = defineEmits<{ select: [item: Option] }>();
  const { t } = useI18n();
  const user = useUserStore();
  const { shop, growth } = useGrowth();
  const scene = ref('card');
  const scenes = computed(() => ['card', 'page'].map((key) => ({ key, label: t('profileBackgrounds.' + key) })));
  const paused = ref(false);
  const index = computed(() => props.items.findIndex((item) => item.id === props.selected.id));
  watch(
    () => props.selected.id,
    () => {
      paused.value = false;
    },
  );
  const profile = computed<CommunityChatAuthorProfile>(() => ({
    name: user.alias || t('profileBackgrounds.previewName'),
    avatar: user.headPicture || '',
    userPublicId: '',
    communityId: '',
    role: 'member',
    level: shop.value?.level || 1,
    levelName: growth.value?.name || '',
    title: null,
    frameId: shop.value?.equippedFrame || null,
    frameRarity: null,
    backgroundId: props.selected.id === 'default' ? null : props.selected.id,
    bio: '',
    communityTenureLabel: null,
    achievements: [],
    achievementCount: 0,
    hasMoreAchievements: false,
  }));
  function step(direction: number) {
    if (props.busy) return;
    const count = props.items.length;
    emit('select', props.items[(index.value + direction + count) % count]);
  }
  let startX = 0;
  let startY = 0;
  function startTouch(event: TouchEvent) {
    startX = event.touches[0].clientX;
    startY = event.touches[0].clientY;
  }
  function swipe(event: TouchEvent) {
    const dx = event.changedTouches[0].clientX - startX;
    const dy = event.changedTouches[0].clientY - startY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }
  function dismiss(event: TouchEvent) {
    if (!props.busy && event.changedTouches[0].clientY - startY > 50) visible.value = false;
  }
  function keydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (!target.closest('.background-preview-modal') || target.closest('.growth-segments')) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
      if (target.closest('.preview-option')) {
        const options = target.closest('.preview-options');
        nextTick(() => options?.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true }));
      }
    }
  }
  onMounted(() => document.addEventListener('keydown', keydown));
  onBeforeUnmount(() => document.removeEventListener('keydown', keydown));
</script>

<style lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .background-preview-mask.mask-container {
    background: rgba(23, 26, 48, 0.42);
    backdrop-filter: blur(3px);
    .background-preview-modal {
      border-radius: 20px;
      .modal-header {
        padding: .ui-space(15px) [] .ui-space(24px) [] .ui-space(8px) [];
        border: none;
      }
      .modal-content {
        flex: 0 1 auto;
        padding: 0 .ui-space(24px) [] .ui-space(20px) [];
      }
    }
    @media (max-width: 767px) {
      align-items: flex-end;
      .background-preview-modal {
        max-width: 100%;
        border-radius: 20px 20px 0 0;
        .modal-header {
          padding: .ui-space(15px) [] .ui-space(16px) [] .ui-space(6px) [];
        }
        .modal-content {
          padding: 0 .ui-space(16px) [] .ui-space(16px) [];
        }
      }
    }
  }
</style>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  @import './growthSegments.less';
  .preview-title,
  .preview-title span,
  .preview-caption,
  .preview-footer {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
  }
  .preview-title {
    height: .ui-control(34px) [];
    strong {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    span {
      flex: none;
      gap: .ui-space(3px) [];
      padding: .ui-space(4px) [] .ui-space(7px) [];
      border-radius: 7px;
      background: var(--workspace-purple-selected);
      color: var(--workspace-purple-text);
      font-size: .ui-font(11px) [];
      line-height: 1.3;
    }
  }
  .background-preview {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: .ui-space(12px) [];
    .growth-segments.tab-container.is-segment {
      width: min(100%, var(--ui-layout-228, 228px));
      justify-self: center;
    }
  }
  // 两个场景共用一个画幅。简介只占用画面内的空间，不参与弹窗高度计算。
  .preview-art {
    position: relative;
    height: .ui-layout(224px) [];
    touch-action: pan-y;
    --sail-position: 89% center;
    :deep(.chat-profile-content) {
      display: block;
    }
    :deep(.chat-profile-content),
    :deep(.profile-background-surface) {
      height: 100%;
      box-sizing: border-box;
      min-height: 0;
    }
    :deep(.profile-background-surface.is-decorated) {
      display: flex;
      align-items: center;
      overflow: hidden;
      border: none;
      border-radius: 14px;
    }
    :deep(.profile-background-surface.is-decorated > .chat-profile-content__identity) {
      min-height: 0;
      width: 100%;
      padding: .ui-space(20px) [];
      gap: .ui-space(12px) [];
    }
    :deep(.profile-background-surface.is-decorated .chat-profile-content__identity-copy) {
      max-width: 55%;
      min-width: 0;
    }
  }
  .preview-bio {
    // 名片也保留简介的行高，切换场景时头像、昵称和等级不会跳动。
    &.is-hidden {
      visibility: hidden;
    }
    margin: 0;
    color: var(--text-color);
    font-size: .ui-font(13px) [];
    line-height: 1.5;
  }
  .preview-motion.b_btn {
    position: absolute;
    bottom: .ui-space(10px) [];
    right: .ui-space(10px) [];
    width: .ui-control(34px) [];
    height: .ui-control(34px) [];
    border-radius: 50%;
    color: white;
    background: rgba(0, 0, 0, 0.55);
    &:hover {
      background: rgba(0, 0, 0, 0.76);
    }
    @media (prefers-reduced-motion: reduce) {
      display: none;
    }
  }
  .preview-caption {
    justify-content: space-between;
    font-size: .ui-font(13px) [];
    span {
      color: var(--desc-color);
      font-size: .ui-font(12px) [];
      font-variant-numeric: tabular-nums;
    }
  }
  .preview-options {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: .ui-space(8px) [];
  }
  .preview-option.b_btn {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    height: auto;
    width: 100%;
    min-width: 0;
    padding: .ui-space(3px) [];
    gap: .ui-space(6px) [];
    line-height: 1.4;
    font-size: .ui-font(12px) [];
    color: var(--desc-color);
    span:last-child {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    &[aria-pressed='true'] {
      color: var(--workspace-purple-text);
      font-weight: 600;
      .preview-thumb {
        outline: 2px solid var(--primary-color);
        outline-offset: 1px;
      }
    }
  }
  .preview-thumb {
    display: block;
    position: relative;
    overflow: hidden;
    aspect-ratio: 2.2;
    border-radius: 7px;
    --sail-position: 89% center;
    :deep(.profile-background-art) {
      position: absolute;
      aspect-ratio: auto;
    }
  }
  .preview-footer {
    flex: none;
    justify-content: space-between;
    padding: .ui-space(18px) [] .ui-space(24px) [];
    border-top: 1px solid var(--surface-border-color);
    :deep(.b_btn) {
      width: .ui-layout(144px) [];
      height: .ui-control(40px) [];
      flex: none;
      padding-inline: .ui-space(6px) [];
    }
  }
  @media (max-width: 767px) {
    .preview-title {
      touch-action: none;
      &::before {
        content: '';
        position: absolute;
        top: .ui-space(8px) [];
        left: 50%;
        transform: translateX(-50%);
        width: .ui-layout(38px) [];
        height: .ui-layout(4px) [];
        border-radius: 6px;
        background: var(--surface-border-color);
      }
    }
    .background-preview .growth-segments.tab-container.is-segment {
      width: 100%;
    }
    .background-preview .preview-art {
      height: .ui-layout(184px) [];
      :deep(.profile-background-surface.is-decorated.is-night-art .profile-background-surface__veil) {
        background: linear-gradient(90deg, rgba(17, 21, 44, 0.76), rgba(17, 21, 44, 0.42) 42%, transparent 76%);
      }
      :deep(
        .profile-background-surface.is-decorated:not(.is-night-art, .is-default) .profile-background-surface__veil
      ) {
        background: linear-gradient(90deg, rgba(249, 248, 240, 0.84), rgba(249, 248, 240, 0.66) 46%, transparent 90%);
      }
      :deep(.profile-background-surface.is-decorated > .chat-profile-content__identity) {
        padding: .ui-space(10px) [];
        gap: .ui-space(8px) [];
      }
    }
    .preview-options {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: .ui-space(4px) [];
    }
    .preview-footer {
      padding: .ui-space(12px) [] .ui-space(16px) [] calc(var(--ui-space-12, 12px) + env(safe-area-inset-bottom, 0px));
      :deep(.b_btn) {
        width: .ui-layout(116px) [];
        height: .ui-control(44px) [];
        font-size: .ui-font(13px) [];
      }
    }
    .preview-art :deep(.chat-profile-content__identity-copy > strong) {
      font-size: .ui-font(16px) [];
    }
    .preview-motion.b_btn {
      width: .ui-control(40px) [];
      height: .ui-control(40px) [];
    }
  }
  @media (max-width: 355px) {
    .background-preview .preview-art {
      height: .ui-layout(154px) [];
    }
    .preview-bio {
      font-size: .ui-font(12px) [];
    }
  }
</style>
