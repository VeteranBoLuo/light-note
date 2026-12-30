<template>
  <div v-if="failed" class="appearance-state" role="alert">
    <strong>{{ t('profileAppearance.loadFailed') }}</strong>
    <p>{{ t('profileAppearance.loadFailedHint') }}</p>
    <BButton type="soft" @click="emit('retry')">{{ t('profileAppearance.reload') }}</BButton>
  </div>
  <div
    v-else-if="loading"
    class="appearance-grid"
    :class="[`is-${slotName}`, { 'is-pending': phase === 'hidden' }]"
    role="status"
    :aria-label="t('common.loading')"
  >
    <span v-for="index in slotName === 'frame' ? 15 : slotName === 'background' ? 6 : 3" :key="index" class="appearance-skeleton" />
  </div>
  <template v-else>
    <section v-for="group in groups" :key="group.key" class="appearance-group">
      <h2 v-if="group.name">{{ group.name }}</h2>
      <div
        class="appearance-grid"
        :class="`is-${slotName}`"
        role="group"
        :aria-label="group.name || t(`profileAppearance.tab.${slotName}`)"
      >
        <BButton
          v-for="option in group.options"
          :key="option.id ?? 'none'"
          class="appearance-option"
          :class="[option.rarity && `is-${option.rarity}`, { 'is-selected': option.id === selected }]"
          :aria-pressed="option.id === selected"
          :disabled="disabled"
          @click="emit('pick', option.id)"
        >
          <span class="appearance-option__art">
            <template v-if="slotName === 'frame'">
              <AvatarFramePreview
                v-if="option.id"
                :frame-id="option.id"
                :src="avatarSrc"
                :size="dimension(isMobileLayout ? 46 : 50, 'layout')"
                layout-mode="slot"
                pause-when-offscreen
              />
              <SvgIcon
                v-else
                class="appearance-option__bare"
                :src="avatarSrc"
                :size="dimension(isMobileLayout ? 46 : 50, 'layout')"
                :density-aware="false"
                aria-hidden="true"
              />
            </template>
            <template v-else-if="slotName === 'background'">
              <ProfileBackgroundArt :background-id="option.id" thumbnail />
              <span v-if="profileBackground(option.id)?.animated" class="appearance-option__motion">
                <SvgIcon :src="icon.ai.play" size="12" aria-hidden="true" />{{ t('profileAppearance.motion') }}
              </span>
            </template>
            <span v-else class="appearance-option__chat" aria-hidden="true">
              <span class="appearance-message">
                <SvgIcon :src="icon.communityChat.defaultAvatar" size="30" />
                <span>{{ t('profileAppearance.bubble.exampleIncoming') }}</span>
              </span>
              <span class="appearance-message is-own">
                <SvgIcon :src="avatarSrc" size="30" />
                <span :class="chatBubbleClass(option.id as ChatBubbleId)">{{
                  t('profileAppearance.bubble.exampleOutgoing')
                }}</span>
              </span>
            </span>
            <span v-if="option.id === selected" class="appearance-option__check" aria-hidden="true">
              <SvgIcon :src="icon.filterPanel.check" size="14" />
            </span>
          </span>
          <span class="appearance-option__copy">
            <strong>{{ option.name }}</strong>
            <small v-if="option.id === equipped" class="appearance-option__badge">{{
              t('profileAppearance.using')
            }}</small>
            <small v-else-if="access(option) === 'claimable'" class="appearance-option__badge is-ready">{{
              t('profileAppearance.claimable')
            }}</small>
            <small v-else-if="meta(option)"
              ><SvgIcon :src="meta(option)!.icon" size="13" aria-hidden="true" />{{ meta(option)!.text }}</small
            >
          </span>
        </BButton>
      </div>
    </section>
  </template>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { ChatBubbleId } from '@lightnote/shared';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import ProfileBackgroundArt from '@/components/growth/ProfileBackgroundArt.vue';
  import { chatBubbleClass } from '@/components/communityChat/chatBubbleStyle';
  import { useLoadingPhase } from '@/composables/useLoadingHint';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { useUiDensity } from '@/composables/useUiDensity';
  import type { AppearanceAccess, AppearanceOption, AppearanceSlot } from '@/composables/useProfileAppearance';
  import { profileBackground } from '@/config/profileBackgrounds';
  import icon from '@/config/icon';

  const props = defineProps<{
    slotName: AppearanceSlot;
    options: AppearanceOption[];
    selected: string | null;
    equipped: string | null;
    avatar: string;
    loading: boolean;
    failed: boolean;
    disabled: boolean;
    access: (option: AppearanceOption) => AppearanceAccess;
    progress: (option: AppearanceOption) => string;
  }>();
  const emit = defineEmits<{ pick: [id: string | null]; retry: [] }>();
  const { t } = useI18n();
  const { dimension } = useUiDensity();
  const isMobileLayout = useMobileLayout();
  const phase = useLoadingPhase(() => props.loading);
  const avatarSrc = computed(() => props.avatar || icon.communityChat.defaultAvatar);

  // 打开时正在用的头像框排在最前。之后换用别的不重新排序，避免刚点的格子跳走。
  const initiallyEquipped = props.equipped;
  const RARITIES = ['legendary', 'epic', 'rare', 'basic'] as const;
  const groups = computed(() => {
    if (props.slotName !== 'frame') return [{ key: 'all', name: '', options: props.options }];
    const claimable = (option: AppearanceOption) => props.access(option) === 'claimable';
    const isMine = (option: AppearanceOption) => !option.id || Boolean(option.item?.owned) || claimable(option);
    const rank = (option: AppearanceOption) =>
      !option.id ? 0 : claimable(option) ? 1 : option.id === initiallyEquipped ? 2 : 3 + RARITIES.indexOf(option.rarity!);
    return [
      {
        key: 'mine',
        name: t('profileAppearance.mine'),
        options: props.options.filter(isMine).sort((left, right) => rank(left) - rank(right)),
      },
      ...RARITIES.map((rarity) => ({
        key: rarity,
        name: t(`growth.frameRarity.${rarity}`),
        options: props.options.filter((option) => option.rarity === rarity && !isMine(option)),
      })),
    ].filter((group) => group.options.length);
  });

  function meta(option: AppearanceOption) {
    switch (props.access(option)) {
      case 'member':
        return { icon: icon.growth.crown, text: t('profileAppearance.memberOnly') };
      case 'achievement':
        return { icon: icon.growth.reward, text: props.progress(option) || t('growth.frameAchievementOnly') };
      case 'level':
        return { icon: icon.growth.lock, text: `Lv.${option.item?.minLevel}` };
      case 'owned':
      case 'claimable':
        return null;
      default:
        return option.item ? { icon: icon.growth.coin, text: Number(option.item.cost || 0).toLocaleString() } : null;
    }
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/skeleton.less';
  @import '@/components/communityChat/memberChatBubble.less';

  .appearance-group + .appearance-group {
    margin-top: var(--ui-space-26, 26px);
  }
  .appearance-group h2 {
    margin: 0 0 var(--ui-space-12, 12px);
    font-size: var(--ui-font-15, 15px);
    font-weight: 650;
    line-height: 1.5;
  }
  .appearance-grid {
    display: grid;
    &.is-frame {
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: var(--ui-space-12, 12px);
    }
    &.is-background,
    &.is-bubble {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--ui-space-20, 20px) var(--ui-space-18, 18px);
    }
    &.is-pending {
      visibility: hidden;
    }
  }
  .appearance-skeleton {
    height: var(--ui-layout-150, 150px);
    border-radius: 18px;
    .skeleton-fill();
  }
  .appearance-grid .appearance-option.b_btn {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    width: 100%;
    min-width: 0;
    height: auto;
    padding: 0;
    color: var(--text-color);
    background: none;
    line-height: 1.5;
    white-space: normal;
  }
  .appearance-option__art {
    position: relative;
    display: block;
    width: 100%;
    border-radius: 18px;
    transition:
      transform 0.2s ease,
      box-shadow 0.2s ease;
  }
  .appearance-option__check {
    position: absolute;
    top: calc(-1 * var(--ui-space-6, 6px));
    right: calc(-1 * var(--ui-space-6, 6px));
    display: grid;
    place-items: center;
    width: var(--ui-layout-24, 24px);
    height: var(--ui-layout-24, 24px);
    border-radius: 50%;
    color: #fff;
    background: var(--primary-color);
    box-shadow: 0 0 0 3px var(--background-color);
  }
  .appearance-option__copy {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
    width: 100%;
    box-sizing: border-box;
    padding: var(--ui-space-10, 10px) var(--ui-space-4, 4px) 0;
    text-align: start;
    strong {
      min-width: 0;
      font-size: var(--ui-font-14, 14px);
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    small {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: var(--ui-space-4, 4px);
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
      font-variant-numeric: tabular-nums;
    }
    .appearance-option__badge {
      color: var(--workspace-purple-text);
      font-weight: 600;
      &.is-ready {
        color: var(--success-color);
      }
    }
  }

  /* 头像框：收藏卡 */
  .is-frame > .appearance-option.b_btn {
    align-items: center;
    padding: var(--ui-space-8, 8px) var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    border-radius: 18px;
    background: var(--surface-panel-bg);
    transition: transform 0.2s ease;
    &.is-legendary {
      background: radial-gradient(90% 62% at 50% 34%, rgba(255, 190, 84, 0.3), transparent), var(--surface-panel-bg);
    }
    &.is-epic {
      background: radial-gradient(90% 62% at 50% 34%, rgba(151, 112, 255, 0.24), transparent), var(--surface-panel-bg);
    }
    &.is-rare {
      background: radial-gradient(90% 62% at 50% 34%, rgba(84, 176, 255, 0.2), transparent), var(--surface-panel-bg);
    }
    &.is-selected {
      box-shadow:
        0 0 0 2px var(--background-color),
        0 0 0 4px var(--primary-color);
    }
    .appearance-option__art {
      position: static;
      display: grid;
      place-items: center;
      height: var(--ui-layout-110, 110px);
    }
    .appearance-option__bare {
      border-radius: 50%;
    }
    .appearance-option__copy {
      flex-direction: column;
      padding: 0;
      text-align: center;
      strong {
        font-size: var(--ui-font-13, 13px);
      }
    }
    .appearance-option__badge {
      position: absolute;
      top: var(--ui-space-8, 8px);
      left: var(--ui-space-8, 8px);
      padding: 0 var(--ui-space-7, 7px);
      border-radius: 9px;
      background: var(--background-color);
      font-size: var(--ui-font-11, 11px);
      line-height: var(--ui-layout-18, 18px);
      &.is-ready {
        color: var(--background-color);
        background: var(--success-color);
      }
    }
  }

  /* 背景与聊天气泡：大图 */
  .is-background .appearance-option__art {
    aspect-ratio: 2.35;
    --sail-position: 100% center;
    :deep(.profile-background-art) {
      position: absolute;
      height: 100%;
      aspect-ratio: auto;
      border-radius: inherit;
    }
  }
  .appearance-option__motion {
    position: absolute;
    bottom: var(--ui-space-10, 10px);
    left: var(--ui-space-10, 10px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-3, 3px);
    padding: 0 var(--ui-space-8, 8px) 0 var(--ui-space-6, 6px);
    border-radius: 999px;
    color: #fff;
    background: rgba(20, 14, 40, 0.74);
    font-size: var(--ui-font-11, 11px);
    font-weight: 600;
    line-height: var(--ui-layout-20, 20px);
  }
  .is-background .is-selected .appearance-option__art,
  .is-bubble .is-selected .appearance-option__art {
    box-shadow:
      0 0 0 3px var(--background-color),
      0 0 0 6px var(--primary-color);
  }
  .is-bubble .appearance-option__art {
    background: var(--surface-panel-bg);
  }
  .appearance-option__chat {
    display: grid;
    gap: var(--ui-space-14, 14px);
    padding: var(--ui-space-22, 22px) var(--ui-space-18, 18px);
  }
  .appearance-message {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
    text-align: start;
    > :first-child {
      flex: none;
      border-radius: 50%;
      background-color: var(--background-color);
    }
    > :last-child {
      box-sizing: border-box;
      min-width: 0;
      padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
      border: 1px solid transparent;
      border-radius: 5px 15px 15px;
      background: var(--background-color);
      font-size: var(--ui-font-13, 13px);
      line-height: 1.5;
    }
    &.is-own {
      flex-direction: row-reverse;
      > :last-child {
        border-radius: 15px 5px 15px 15px;
        color: #fff;
        background: var(--button-primary-bg);
        &:is(.is-member-bubble, .is-summit-bubble) {
          .member-chat-bubble();
        }
      }
    }
  }

  .appearance-state {
    display: grid;
    justify-items: center;
    padding-block: var(--ui-space-64, 64px);
    text-align: center;
    strong {
      font-size: var(--ui-font-16, 16px);
      font-weight: 600;
    }
    p {
      margin: var(--ui-space-4, 4px) 0 var(--ui-space-18, 18px);
      color: var(--desc-color);
      font-size: var(--ui-font-14, 14px);
    }
  }
  @media (hover: hover) and (pointer: fine) {
    .is-frame > .appearance-option.b_btn:enabled:hover,
    .appearance-option.b_btn:enabled:hover > .appearance-option__art {
      transform: translateY(-3px);
    }
    .is-frame > .appearance-option.b_btn:enabled:hover > .appearance-option__art {
      transform: none;
    }
  }
  /* 横屏手机仍按电脑的列数排，只有竖屏手机减少列数。 */
  @media (max-width: 599px) {
    .appearance-grid.is-frame {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--ui-space-10, 10px);
    }
    .appearance-grid.is-background {
      gap: var(--ui-space-16, 16px) var(--ui-space-12, 12px);
    }
    .appearance-grid.is-bubble {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--ui-space-16, 16px);
    }
    .is-background .appearance-option__art {
      aspect-ratio: 1.75;
    }
    .is-background .appearance-option__copy,
    .appearance-option__chat {
      flex-wrap: wrap;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .appearance-option__art,
    .is-frame > .appearance-option.b_btn {
      transition: none;
    }
  }
</style>
