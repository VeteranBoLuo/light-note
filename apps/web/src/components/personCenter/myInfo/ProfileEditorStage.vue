<template>
  <section
    class="editor-stage"
    :class="{ 'is-default': !background, 'is-light': background && !background.dark }"
    :style="background ? { '--stage-veil': background.veil, '--stage-ink': background.ink } : undefined"
  >
    <Transition name="editor-stage-art">
      <div :key="backgroundId ?? 'default'" class="editor-stage__art">
        <ProfileBackgroundArt :background-id="backgroundId" />
      </div>
    </Transition>
    <div class="editor-stage__veil" aria-hidden="true" />

    <MobilePageHeader
      v-if="isMobileLayout"
      class="editor-stage__mobile-header"
      :title="t('myInfo.title')"
      :back-disabled="saving"
      @back="emit('close')"
    >
      <BButton v-if="!isGuest" class="editor-stage__security" :disabled="saving" @click="emit('security')">{{
        t('profileAppearance.security')
      }}</BButton>
    </MobilePageHeader>
    <header v-else class="editor-stage__header">
      <h1>{{ t('myInfo.title') }}</h1>
      <BButton v-if="!isGuest" class="editor-stage__security" :disabled="saving" @click="emit('security')">
        <SvgIcon :src="icon.infrastructure.security" size="16" aria-hidden="true" />{{
          t('profileAppearance.security')
        }}
      </BButton>
      <BButton
        class="editor-stage__close"
        icon-only
        :disabled="saving"
        :aria-label="t('common.close')"
        @click="emit('close')"
      >
        <SvgIcon :src="icon.navigation.close" size="18" />
      </BButton>
    </header>

    <div class="editor-stage__identity">
      <div class="editor-stage__avatar" :class="{ 'is-framed': frameId }">
        <AvatarFramePreview
          v-if="frameId"
          :key="frameId"
          :frame-id="frameId"
          :src="avatarSrc"
          :size="avatarSize(framed)"
          layout-mode="slot"
        />
        <SvgIcon v-else :src="avatarSrc" :size="avatarSize(plain)" :density-aware="false" aria-hidden="true" />
      </div>
      <div class="editor-stage__who">
        <div class="editor-stage__name">
          <ProfileInlineField
            v-model:value="name"
            kind="name"
            :label="t('myInfo.nickname')"
            :placeholder="t('myInfo.nickname')"
            :max="20"
            :invalid="nameInvalid"
            :disabled="!editable || saving"
          />
          <MembershipBadge v-if="profile.lifetimeMember" chip />
        </div>
        <div class="editor-stage__meta">
          <span v-if="profile.communityId">@{{ profile.communityId }}</span>
          <span class="editor-stage__level">Lv.{{ profile.level }} {{ profile.levelName }}</span>
        </div>
        <ProfileInlineField
          v-if="bioState === 'ready'"
          v-model:value="bio"
          kind="bio"
          :label="t('communityChat.profile.bioLabel')"
          :placeholder="t('profileAppearance.bioPlaceholder')"
          :max="60"
          :disabled="!editable || saving"
        />
        <p v-else-if="bioState === 'error'" class="editor-stage__bio-state" role="alert"
          >{{ t('profileAppearance.bioLoadFailed')
          }}<BButton type="text" size="small" @click="emit('retryBio')">{{ t('community.feed.retry') }}</BButton></p
        >
        <!-- 简介到达前先留出一行，避免头像和昵称跳动。 -->
        <p v-else-if="bioState === 'loading'" class="editor-stage__bio-state" aria-hidden="true">&nbsp;</p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { CommunityChatAuthorProfile } from '@/api/communityChatApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import ProfileBackgroundArt from '@/components/growth/ProfileBackgroundArt.vue';
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import MembershipBadge from '@/view/membership/MembershipBadge.vue';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { profileBackground } from '@/config/profileBackgrounds';
  import icon from '@/config/icon';
  import ProfileInlineField from './ProfileInlineField.vue';

  const props = defineProps<{
    /** 等级、会员标识与社区号；头像、头像框和背景由试穿状态单独传入。 */
    profile: CommunityChatAuthorProfile;
    avatar: string;
    frameId: string | null;
    backgroundId: string | null;
    bioState: 'ready' | 'loading' | 'error' | 'hidden';
    editable: boolean;
    isGuest: boolean;
    saving: boolean;
    nameInvalid: boolean;
  }>();
  const name = defineModel<string>('name', { required: true });
  const bio = defineModel<string>('bio', { required: true });
  const emit = defineEmits<{ close: []; security: []; retryBio: [] }>();
  const { t } = useI18n();
  const { dimension } = useUiDensity();
  const isMobileLayout = useMobileLayout();
  const background = computed(() => profileBackground(props.backgroundId));
  const avatarSrc = computed(() => props.avatar || icon.communityChat.defaultAvatar);

  // 与下方样式的矮屏断点一致。
  const shortScreen = window.matchMedia?.('(max-height: 760px)');
  const isShort = ref(Boolean(shortScreen?.matches));
  const syncShort = () => (isShort.value = Boolean(shortScreen?.matches));
  onMounted(() => shortScreen?.addEventListener('change', syncShort));
  onBeforeUnmount(() => shortScreen?.removeEventListener('change', syncShort));

  // 依次为电脑、矮屏电脑、手机。佩戴头像框时头像缩小，框体展开后与槽位等大。
  const plain = [104, 88, 76] as const;
  const framed = [84, 72, 58] as const;
  const avatarSize = (sizes: typeof plain | typeof framed) =>
    dimension(sizes[isMobileLayout.value ? 2 : isShort.value ? 1 : 0], 'layout');
</script>

<style scoped lang="less">
  .editor-stage {
    /* 衬底与文字色随画面走。默认值用于深色画面，浅色画面和默认背景在下面覆盖。 */
    --stage-control: rgba(20, 14, 50, 0.42);
    --stage-control-hover: rgba(20, 14, 50, 0.62);
    --stage-control-ink: #fff;
    --stage-chip: rgba(255, 255, 255, 0.2);
    --stage-field-hover: rgba(255, 255, 255, 0.16);
    position: relative;
    flex: none;
    height: var(--ui-layout-300, 300px);
    color: var(--stage-ink);
    transition: color 0.3s ease;
  }
  .editor-stage.is-light,
  .editor-stage.is-default {
    --stage-control: rgba(255, 255, 255, 0.72);
    --stage-control-hover: #fff;
    --stage-control-ink: var(--stage-ink);
    --stage-chip: rgba(255, 255, 255, 0.62);
    --stage-field-hover: rgba(255, 255, 255, 0.5);
  }
  .editor-stage.is-default {
    --stage-veil: 242, 240, 251;
    --stage-ink: #2a2648;
  }
  html[data-theme='night'] .editor-stage.is-default {
    --stage-veil: 32, 31, 43;
    --stage-ink: #fff;
    --stage-control: rgba(20, 14, 50, 0.42);
    --stage-control-hover: rgba(20, 14, 50, 0.62);
    --stage-chip: rgba(255, 255, 255, 0.2);
    --stage-field-hover: rgba(255, 255, 255, 0.16);
  }
  .editor-stage__art,
  .editor-stage__veil {
    position: absolute;
    inset: 0;
    overflow: hidden;
    /* 靠右对齐，月亮不会被裁掉。 */
    --sail-position: 100% center;
  }
  .editor-stage__veil {
    pointer-events: none;
    background:
      linear-gradient(
        90deg,
        rgba(var(--stage-veil), 0.86),
        rgba(var(--stage-veil), 0.66) 42%,
        rgba(var(--stage-veil), 0) 76%
      ),
      linear-gradient(rgba(var(--stage-veil), 0.4), rgba(var(--stage-veil), 0) 26%);
  }
  html[data-theme='night'] .editor-stage__veil::after {
    content: '';
    position: absolute;
    inset: 0;
    background: rgba(12, 10, 28, 0.18);
  }
  .editor-stage-art-enter-active {
    transition:
      opacity 0.42s ease,
      transform 0.9s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .editor-stage-art-leave-active {
    transition: opacity 0.42s ease 0.1s;
  }
  .editor-stage-art-enter-from {
    opacity: 0;
    transform: scale(1.035);
  }
  .editor-stage-art-leave-to {
    opacity: 0;
  }

  .editor-stage__header {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    height: var(--ui-layout-64, 64px);
    padding: 0 var(--ui-space-20, 20px) 0 var(--ui-space-32, 32px);
    h1 {
      flex: 1;
      margin: 0;
      font-size: var(--ui-font-16, 16px);
      font-weight: 600;
      line-height: 1.4;
    }
  }
  .editor-stage__mobile-header {
    position: relative;
    color: inherit;
  }
  .editor-stage .editor-stage__security.b_btn,
  .editor-stage .editor-stage__close.b_btn {
    height: var(--ui-control-36, 36px);
    border-radius: 999px;
    color: var(--stage-control-ink);
    background: var(--stage-control);
    &:enabled:hover {
      background: var(--stage-control-hover);
    }
  }
  .editor-stage .editor-stage__security.b_btn {
    gap: var(--ui-space-6, 6px);
    padding-inline: var(--ui-space-12, 12px);
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
  }
  .editor-stage .editor-stage__close.b_btn {
    width: var(--ui-control-36, 36px);
    padding: 0;
  }

  .editor-stage__identity {
    position: absolute;
    top: var(--ui-layout-64, 64px);
    right: var(--ui-space-32, 32px);
    bottom: var(--ui-space-26, 26px);
    left: var(--ui-space-24, 24px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-16, 16px);
  }
  .editor-stage__avatar {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--ui-layout-156, 156px);
    height: var(--ui-layout-156, 156px);
    > * {
      animation: editor-stage-pop 0.45s cubic-bezier(0.2, 1.3, 0.4, 1);
    }
    &:not(.is-framed) > * {
      border-radius: 50%;
      background-color: var(--background-color);
      box-shadow:
        0 0 0 4px rgba(255, 255, 255, 0.95),
        0 14px 30px rgba(20, 10, 60, 0.38);
    }
  }
  @keyframes editor-stage-pop {
    from {
      opacity: 0.3;
      transform: scale(0.93);
    }
  }
  .editor-stage__who {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--ui-space-6, 6px);
  }
  .editor-stage__name {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    width: 100%;
    min-width: 0;
  }
  .editor-stage__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
    font-size: var(--ui-font-13, 13px);
    line-height: var(--ui-layout-20, 20px);
  }
  .editor-stage__level {
    padding: 0 var(--ui-space-9, 9px);
    border-radius: 999px;
    background: var(--stage-chip);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
  }
  .editor-stage__bio-state {
    display: flex;
    align-items: center;
    min-height: var(--ui-layout-28, 28px);
    margin: 0;
    font-size: var(--ui-font-13, 13px);
    .b_btn {
      color: inherit;
      text-decoration: underline;
    }
  }
  @media (min-width: 768px) and (max-height: 760px) {
    .editor-stage {
      height: var(--ui-layout-248, 248px);
    }
    .editor-stage__header {
      height: var(--ui-layout-56, 56px);
    }
    .editor-stage__identity {
      top: var(--ui-layout-50, 50px);
      bottom: var(--ui-space-24, 24px);
    }
    .editor-stage__avatar {
      width: var(--ui-layout-136, 136px);
      height: var(--ui-layout-136, 136px);
    }
  }
  @media (max-width: 767px) {
    .editor-stage {
      height: calc(var(--ui-layout-292, 292px) + env(safe-area-inset-top));
      padding-top: env(safe-area-inset-top);
      box-sizing: border-box;
    }
    .editor-stage__veil {
      background:
        linear-gradient(rgba(var(--stage-veil), 0.34), rgba(var(--stage-veil), 0) 28%),
        linear-gradient(
          0deg,
          rgba(var(--stage-veil), 0.94) 14%,
          rgba(var(--stage-veil), 0.7) 46%,
          rgba(var(--stage-veil), 0) 82%
        );
    }
    .editor-stage__identity {
      top: auto;
      right: var(--ui-space-14, 14px);
      bottom: var(--ui-space-32, 32px);
      left: var(--ui-space-8, 8px);
      gap: var(--ui-space-4, 4px);
    }
    .editor-stage__avatar {
      width: var(--ui-layout-112, 112px);
      height: var(--ui-layout-112, 112px);
    }
    .editor-stage__who {
      gap: var(--ui-space-2, 2px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .editor-stage,
    .editor-stage-art-enter-active,
    .editor-stage-art-leave-active {
      transition: none;
    }
    .editor-stage__avatar > * {
      animation: none;
    }
  }
</style>
