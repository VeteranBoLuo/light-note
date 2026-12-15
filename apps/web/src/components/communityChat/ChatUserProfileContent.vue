<template>
  <div
    ref="contentRoot"
    class="chat-profile-content"
    :class="{
      'chat-profile-content--identity-only': identityOnly,
      'chat-profile-content--stable': stableLayout,
      'chat-profile-content--card': cardLayout,
      'chat-profile-content--mobile': cardLayout && isMobileLayout,
      'chat-profile-content--public': publicLayout,
    }"
  >
    <div v-if="loading && cardLayout" class="profile-skeleton" role="status" :aria-label="t('communityChat.profile.loading')">
      <div class="profile-skeleton__identity" aria-hidden="true"><span /><span /></div>
      <span class="profile-skeleton__actions" aria-hidden="true" />
      <span class="profile-skeleton__bio" aria-hidden="true" />
      <span class="profile-skeleton__heading" aria-hidden="true" />
      <div class="profile-skeleton__items" aria-hidden="true"><span /><span /><span /></div>
      <span class="profile-skeleton__heading" aria-hidden="true" />
      <span class="profile-skeleton__post" aria-hidden="true" />
    </div>
    <div v-else-if="loading" class="chat-profile-content__state">
      <BLoading inline loading :title="t('communityChat.profile.loading')" />
    </div>

    <div v-else-if="error || !profile" class="chat-profile-content__state" role="status">
      <span class="chat-profile-content__state-icon" aria-hidden="true">
        <SvgIcon :src="icon.message.info" size="20" />
      </span>
      <strong>{{ t('communityChat.profile.loadFailed') }}</strong>
      <span>{{ t('communityChat.profile.loadFailedDescription') }}</span>
      <BButton size="small" @click="emit('retry')">{{ t('communityChat.profile.retry') }}</BButton>
    </div>

    <template v-else>
      <div v-if="view !== 'summary'" class="chat-profile-content__subview-header">
        <BButton class="chat-profile-content__back" @click="view = 'summary'">
          <SvgIcon :src="icon.arrow_left" size="16" aria-hidden="true" />
          {{ t('communityChat.profile.backToCard') }}
        </BButton>
        <strong>{{ subviewTitle }}</strong>
      </div>

      <template v-if="view === 'summary'">
        <header v-if="publicLayout && !isMobileLayout" class="chat-profile-content__public-heading">
          <h1>{{ t('community.feed.profile') }}</h1>
          <slot name="identityActions" />
        </header>
        <ProfileBackgroundSurface
          :background-id="profile.backgroundId"
          :banner="publicLayout && isMobileLayout"
          :wide="publicLayout || stableLayout"
          :class="{
            'chat-profile-content__hero': !publicLayout && $slots.identityActions,
            'chat-profile-content__public-hero': publicLayout,
          }"
        >
          <ProfileIdentity :profile="profile">
            <slot name="identityDescription" />
            <template v-if="publicLayout && isMobileLayout && $slots.identityActions" #headingActions>
              <slot name="identityActions" />
            </template>
            <template v-if="inlineIdentityActions && !identityOnly" #utility>
              <ProfileUtilityActions />
            </template>
            <template
              v-if="inlineIdentityActions && !identityOnly && communityActions && profile.userPublicId"
              #actions
            >
              <CommunityProfileActions
                :user-public-id="profile.userPublicId"
                :prepared-profile="actionsProfile"
                :own-card="isOwn"
                card-layout
                @navigate="emit('navigate', $event)"
              />
            </template>
          </ProfileIdentity>
          <slot v-if="!publicLayout" name="identityActions" />
        </ProfileBackgroundSurface>
        <template v-if="!identityOnly">
          <div
            v-if="
              cardLayout &&
              !inlineIdentityActions &&
              (isOwn || (communityActions && profile.userPublicId) || (authenticated && chatActions))
            "
            class="chat-profile-content__toolbar"
          >
            <ProfileUtilityActions v-if="isOwn" />
            <CommunityProfileActions
              v-if="communityActions && profile.userPublicId"
              :user-public-id="profile.userPublicId"
              :prepared-profile="actionsProfile"
              :own-card="isOwn"
              card-layout
              @navigate="emit('navigate', $event)"
            />
            <ProfileUtilityActions v-if="!isOwn" />
          </div>
          <CommunityProfileActions
            v-else-if="!cardLayout && communityActions && profile.userPublicId"
            :user-public-id="profile.userPublicId"
            :prepared-profile="actionsProfile"
            @navigate="emit('navigate', $event)"
          />

          <section
            v-if="!$slots.identityDescription"
            class="chat-profile-content__bio"
            :aria-label="t('communityChat.profile.bio')"
          >
            <div v-if="!cardLayout" class="chat-profile-content__section-heading">
              <span>
                <SvgIcon :src="icon.userCenter.info" size="16" aria-hidden="true" />
                <strong>{{ t('communityChat.profile.bio') }}</strong>
              </span>
            </div>
            <p :class="{ 'is-empty': !profile.bio }">
              {{
                profile.bio || t(cardLayout ? 'communityChat.profile.bioEmptyShort' : 'communityChat.profile.bioEmpty')
              }}
            </p>
            <p v-if="!cardLayout && profile.communityTenureLabel" class="chat-profile-content__tenure">
              <SvgIcon :src="icon.growth.tenure" size="15" aria-hidden="true" />
              <span>{{ profile.communityTenureLabel }}</span>
            </p>
          </section>

          <LeaderboardProfileHonors
            v-if="cardLayout && profile.leaderboardHonors?.length"
            :honors="profile.leaderboardHonors"
            :linked="linkLeaderboard"
            @navigate="emit('navigate', $event)"
          />

          <section v-if="publicLayout" class="chat-profile-content__public-honors" aria-labelledby="public-profile-honors-title">
            <header class="chat-profile-content__public-honors-heading">
              <h2 id="public-profile-honors-title">{{ t('communityChat.profile.publicHonors') }}</h2>
              <BButton
                v-if="profile.achievementCount > 0"
                type="text"
                tone="muted"
                size="inline"
                trailing-chevron
                :aria-label="t('communityChat.profile.viewAllAchievements', { count: profile.achievementCount })"
                @click="openAllAchievements"
              >
                {{ t('communityChat.profile.allAchievementsLink', { count: profile.achievementCount }) }}
              </BButton>
              <slot name="achievementActions" />
            </header>
            <div class="chat-profile-content__public-honors-body">
              <LeaderboardProfileHonors
                v-if="profile.leaderboardHonors?.length"
                :honors="profile.leaderboardHonors"
                :linked="linkLeaderboard"
                compact
              />
              <AchievementGrid
                v-if="featuredAchievements.length || !profile.leaderboardHonors?.length"
                :achievements="featuredAchievements"
              />
            </div>
          </section>
          <section v-else class="chat-profile-content__achievements" :aria-label="t('communityChat.profile.achievements')">
            <div class="chat-profile-content__section-heading">
              <span>
                <SvgIcon v-if="!cardLayout" :src="icon.userCenter.growth" size="17" aria-hidden="true" />
                <strong>{{ t('communityChat.profile.featuredAchievements') }}</strong>
              </span>
              <BButton
                v-if="cardLayout && hasMoreAchievements && !compact"
                type="text"
                class="chat-profile-content__all-link"
                :aria-label="t('communityChat.profile.viewAllAchievements', { count: profile.achievementCount })"
                @click="openAllAchievements"
              >
                {{ t('communityChat.profile.allAchievementsLink', { count: profile.achievementCount }) }}
                <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
              </BButton>
              <small v-else>{{
                t('communityChat.profile.achievementCount', { count: profile.achievementCount })
              }}</small>
              <slot name="achievementActions" />
            </div>

            <AchievementGrid :achievements="featuredAchievements" />

            <BButton
              v-if="!cardLayout && hasMoreAchievements && !compact"
              type="text"
              class="chat-profile-content__view-all"
              @click="openAllAchievements"
            >
              {{ t('communityChat.profile.viewAllAchievements', { count: profile.achievementCount }) }}
              <SvgIcon :src="icon.arrow_right" size="15" aria-hidden="true" />
            </BButton>
          </section>

          <section
            v-if="cardLayout && previewPosts?.length"
            class="chat-profile-content__posts"
            :aria-label="t('communityChat.profile.posts')"
          >
            <div class="chat-profile-content__section-heading">
              <strong>{{ t('communityChat.profile.posts') }}</strong>
            </div>
            <BButton
              v-for="post in previewPosts"
              :key="post.publicId"
              type="text"
              class="chat-profile-content__post"
              @click="emit('navigate', '/community/posts/' + encodeURIComponent(post.publicId))"
            >
              <span>
                <strong>{{ post.title || t('community.feed.thought') }}</strong>
                <small v-if="post.excerpt">{{ post.excerpt }}</small>
              </span>
              <SvgIcon :src="icon.arrow_right" size="14" class="chat-profile-content__post-chevron" aria-hidden="true" />
            </BButton>
          </section>

          <div v-if="!cardLayout && isOwn && authenticated" class="chat-profile-content__actions chat-profile-content__actions--own">
            <BButton type="primary" @click="emit('edit')">
              <SvgIcon :src="icon.communityChat.profileEdit" size="16" aria-hidden="true" />
              {{ t('community.feed.editProfileShort') }}
            </BButton>
          </div>

          <div
            v-else-if="!cardLayout && authenticated && memberActions.length && !isOwn"
            class="chat-profile-content__actions chat-profile-content__actions--moderation"
            :class="{ 'is-single': memberActions.length === 1 }"
          >
            <BButton v-if="profile.role !== 'official'" @click="emit('block')">
              <SvgIcon :src="icon.navigation.permissions" size="16" aria-hidden="true" />
              {{ t('communityChat.blocks.action') }}
            </BButton>
            <BButton v-if="chatActions === true" type="danger" @click="emit('report')">
              <SvgIcon :src="icon.message.warning" size="16" aria-hidden="true" />
              {{ t('communityChat.report.action') }}
            </BButton>
          </div>

          <div v-else-if="!authenticated && chatActions && !isOwn" class="chat-profile-content__visitor-action">
            <span>{{ t('communityChat.profile.visitorHint') }}</span>
            <BButton type="primary" @click="emit('login')">{{ t('communityChat.guestLoginAction') }}</BButton>
          </div>

          <p v-if="!cardLayout && !compact && !publicLayout" class="chat-profile-content__privacy">
            <SvgIcon :src="icon.growth.lock" size="14" aria-hidden="true" />
            <span>{{ t('communityChat.profile.privacy') }}</span>
          </p>
        </template>
      </template>

      <section v-else-if="view === 'achievements'" class="chat-profile-content__subview">
        <div v-if="allAchievementsLoading" class="chat-profile-content__subview-state">
          <BLoading inline loading :title="t('communityChat.profile.loadingAchievements')" />
        </div>
        <div v-else-if="allAchievementsError" class="chat-profile-content__subview-state" role="status">
          <SvgIcon :src="icon.message.warning" size="22" aria-hidden="true" />
          <span>{{ t('communityChat.profile.achievementsLoadFailed') }}</span>
          <BButton size="small" @click="emit('loadAllAchievements')">
            {{ t('communityChat.profile.retry') }}
          </BButton>
        </div>
        <template v-else>
          <p class="chat-profile-content__subview-description">
            {{ t('communityChat.profile.allAchievementsDescription', { count: profile.achievementCount }) }}
          </p>
          <AchievementGrid :achievements="allAchievements || profile.achievements" expanded />
        </template>
      </section>
    </template>
  </div>

  <BModal
    v-if="detailAchievement || publicAchievementsOpen"
    v-model:visible="detailVisible"
    :title="detailAchievement ? t('communityChat.profile.achievementDetailTitle') : subviewTitle"
    :width="detailAchievement && !publicAchievementsOpen ? 'min(var(--ui-layout-380, 380px), 90vw)' : 'min(var(--ui-layout-520, 520px), 90vw)'"
    :show-footer="false"
    :mask-closable="true"
  >
    <div ref="achievementModalBody">
      <BButton v-if="publicAchievementsOpen && detailAchievement" type="text" size="small" @click="returnToAchievements">
        <SvgIcon :src="icon.arrow_left" size="16" aria-hidden="true" />
        {{ t('communityChat.profile.backToAchievements') }}
      </BButton>
      <div v-if="detailAchievement" class="chat-profile-content__achievement-detail">
        <AchievementEmblem
          :achievement-key="detailAchievement.key"
          :group="detailAchievement.group"
          :size="104"
          showcase
        />
        <div class="chat-profile-content__achievement-detail-copy">
          <strong>{{ achievementName(detailAchievement.key) }}</strong>
          <span>{{ achievementGroupName(detailAchievement.group) }}</span>
        </div>
        <p>{{ achievementDescription(detailAchievement.key) }}</p>
      </div>
      <AchievementGrid v-else :achievements="allAchievements || profile?.achievements" expanded />
    </div>
  </BModal>
</template>

<script setup lang="ts">
  import MembershipBadge from '@/view/membership/MembershipBadge.vue';
  import type { ProfilePostPreview } from '@/api/communityFeedApi';
  import CommunityProfileActions from '@/components/community/CommunityProfileActions.vue';
  import { computed, defineComponent, h, nextTick, ref, watch, type PropType } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type {
    CommunityChatAuthorProfile,
    CommunityChatPublicAchievement,
  } from '@/api/communityChatApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import type { BActionMenuItem } from '@/components/base/BasicComponents/actionMenu';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import AchievementEmblem from '@/components/growth/AchievementEmblem.vue';
  import LeaderboardProfileHonors from '@/components/growth/leaderboard/LeaderboardProfileHonors.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import ProfileBackgroundSurface from '@/components/growth/ProfileBackgroundSurface.vue';
  import GrowthLevelChip from '@/components/growth/GrowthLevelChip.vue';
  import icon from '@/config/icon';
  import { frameVariant } from '@/config/growthFrames';
  import { profileBackground } from '@/config/profileBackgrounds';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { avatarFrameStableSlot } from '@/config/avatarFrameArtwork';
  import type { CommunityProfileActionsState } from '@/composables/useCommunityChatProfile';

  type ProfileView = 'summary' | 'achievements';

  const props = withDefaults(
    defineProps<{
      identityOnly?: boolean;
      compact?: boolean;
      /** 仅弹窗名片使用紧凑布局；公开主页与装扮预览沿用各自的结构。 */
      cardLayout?: boolean;
      publicLayout?: boolean;
      linkLeaderboard?: boolean;
      /** 装扮预览：头像槽按最大头像框预留、默认与插画背景共用同一盒模型，切换时名片内容不位移。 */
      stableLayout?: boolean;
      communityActions?: boolean;
      chatActions?: boolean | 'block';
      actionsProfile?: CommunityProfileActionsState | null;
      profile?: CommunityChatAuthorProfile | null;
      previewPosts?: ProfilePostPreview[];
      loading?: boolean;
      error?: boolean;
      authenticated?: boolean;
      isOwn?: boolean;
      allAchievements?: CommunityChatPublicAchievement[] | null;
      allAchievementsLoading?: boolean;
      allAchievementsError?: boolean;
      sessionKey?: number;
    }>(),
    {
      identityOnly: false,
      compact: false,
      cardLayout: false,
      stableLayout: false,
      communityActions: true,
      chatActions: true,
      profile: null,
      loading: false,
      error: false,
      authenticated: false,
      isOwn: false,
      allAchievements: null,
      allAchievementsLoading: false,
      allAchievementsError: false,
      sessionKey: 0,
    },
  );

  const emit = defineEmits<{
    navigate: [path: string];
    edit: [];
    retry: [];
    loadAllAchievements: [];
    block: [];
    report: [];
    login: [];
  }>();
  const { t, te } = useI18n();
  const isMobileLayout = useMobileLayout();
  const inlineIdentityActions = computed(
    () => props.cardLayout && !isMobileLayout.value && !profileBackground(props.profile?.backgroundId),
  );
  const view = ref<ProfileView>('summary');
  const memberActions = computed<BActionMenuItem[]>(() => [
    ...(!props.chatActions || props.profile?.role === 'official'
      ? []
      : [{ key: 'block', label: t('communityChat.blocks.action'), icon: icon.navigation.permissions }]),
    ...(props.chatActions === true
      ? [{ key: 'report', label: t('communityChat.report.title'), icon: icon.message.warning, danger: true }]
      : []),
  ]);
  function selectMemberAction(key: string) {
    if (key === 'block') emit('block');
    else if (key === 'report') emit('report');
  }
  const ProfileUtilityActions = defineComponent({
    name: 'CommunityChatProfileUtilityActions',
    setup() {
      return () => {
        if (props.isOwn && props.authenticated) {
          return h(
            BButton,
            { type: 'text', class: 'chat-profile-content__edit', onClick: () => emit('edit') },
            {
              default: () => [
                h(SvgIcon, { src: icon.communityChat.profileEdit, size: 16, 'aria-hidden': 'true' }),
                t('community.feed.editProfileShort'),
              ],
            },
          );
        }
        if (!props.authenticated || !memberActions.value.length) return null;
        const label = t('communityChat.profile.moreActions');
        return h(
          BActionMenu,
          {
            items: memberActions.value,
            'aria-label': label,
            zIndex: 800,
            placement: 'bottom-right',
            class: 'chat-profile-content__more',
            onSelect: selectMemberAction,
          },
          {
            default: () =>
              h(
                BButton,
                { type: 'text', iconOnly: true, 'aria-label': label },
                { default: () => h(SvgIcon, { src: icon.common.more, size: 16, 'aria-hidden': 'true' }) },
              ),
          },
        );
      };
    },
  });
  const detailAchievement = ref<CommunityChatPublicAchievement | null>(null);
  const detailVisible = ref(false);
  const publicAchievementsOpen = ref(false);
  const achievementModalBody = ref<HTMLElement>();
  const featuredAchievements = computed(() => (props.profile?.achievements || []).slice(0, 3));
  const hasMoreAchievements = computed(() => {
    if (!props.profile) return false;
    return (
      Boolean(props.profile.hasMoreAchievements) ||
      props.profile.achievementCount > featuredAchievements.value.length ||
      props.profile.achievements.length > featuredAchievements.value.length
    );
  });

  function achievementName(key: string) {
    const i18nKey = `growth.achName.${key}`;
    return te(i18nKey) ? t(i18nKey) : key;
  }

  function achievementGroupName(group: string) {
    const i18nKey = `growth.achGroup.${group}`;
    return te(i18nKey) ? t(i18nKey) : group;
  }

  function achievementDescription(key: string) {
    const i18nKey = `growth.achDesc.${key}`;
    return te(i18nKey) ? t(i18nKey) : t('communityChat.profile.achievementDescriptionFallback');
  }

  function focusAchievementModalBody() {
    void nextTick(() => achievementModalBody.value?.querySelector('button')?.focus({ preventScroll: true }));
  }

  function openAchievementDetail(achievement: CommunityChatPublicAchievement) {
    if (!detailVisible.value) publicAchievementsOpen.value = false;
    detailAchievement.value = achievement;
    detailVisible.value = true;
    if (publicAchievementsOpen.value) focusAchievementModalBody();
  }
  function returnToAchievements() {
    detailAchievement.value = null;
    focusAchievementModalBody();
  }

  const { dimension } = useUiDensity();
  const ProfileIdentity = defineComponent({
    name: 'CommunityChatProfileIdentity',
    props: {
      profile: { type: Object as PropType<CommunityChatAuthorProfile>, required: true },
    },
    setup(identityProps, { slots }) {
      return () => {
        const profile = identityProps.profile;
        const validFrameId = profile.frameId && frameVariant(profile.frameId) ? profile.frameId : null;
        const adaptiveAvatar = props.cardLayout || props.publicLayout;
        const baseAvatarSize = adaptiveAvatar ? (isMobileLayout.value ? 52 : 64) : props.compact ? 52 : 68;
        const avatarSize =
          props.stableLayout || adaptiveAvatar ? dimension(baseAvatarSize, 'layout') : baseAvatarSize;
        const avatar = validFrameId
          ? h(AvatarFramePreview, {
              frameId: validFrameId,
              src: profile.avatar || icon.communityChat.defaultAvatar,
              size: avatarSize,
            })
          : h(SvgIcon, {
              class: 'chat-profile-content__avatar-image',
              densityAware: false,
              src: profile.avatar || icon.communityChat.defaultAvatar,
              size: avatarSize,
            });
        const tags = [
          h(GrowthLevelChip, {
            class: 'chat-profile-content__level',
            level: profile.level,
            name: profile.levelName,
          }),
        ];
        if (profile.lifetimeMember) tags.push(h(MembershipBadge, { chip: true }));
        if (profile.role !== 'member') {
          tags.push(h('span', { class: 'chat-profile-content__role' }, t(`communityChat.authorRole.${profile.role}`)));
        }
        const shouldHighlightFrame = profile.frameRarity === 'epic' || profile.frameRarity === 'legendary';
        if (validFrameId && shouldHighlightFrame) {
          tags.push(
            h(
              'span',
              { class: ['chat-profile-content__rarity', `is-${profile.frameRarity}`] },
              t(`communityChat.profile.rarity.${profile.frameRarity}`),
            ),
          );
        }
        return h('header', { class: 'chat-profile-content__identity' }, [
          h(
            'span',
            {
              class: ['chat-profile-content__avatar', { 'is-framed': validFrameId }],
              style: props.stableLayout
                ? { '--profile-avatar-slot': `${avatarFrameStableSlot(avatarSize)}px` }
                : undefined,
              'aria-hidden': 'true',
            },
            [avatar],
          ),
          h('div', { class: 'chat-profile-content__identity-copy' }, [
            props.cardLayout
              ? h('div', { class: 'chat-profile-content__identity-title' }, [
                  h('strong', profile.name || t('communityChat.memberFallback')),
                  slots.utility?.(),
                ])
              : h('strong', profile.name || t('communityChat.memberFallback')),
            profile.communityId
              ? h('small', { class: 'chat-profile-content__community-id' }, `@${profile.communityId}`)
              : null,
            h('span', { class: 'chat-profile-content__identity-tags' }, tags),
            profile.title ? h('small', { class: 'chat-profile-content__profile-title' }, profile.title) : null,
            props.cardLayout && profile.communityTenureLabel
              ? h('small', { class: 'chat-profile-content__tenure' }, [
                  h(SvgIcon, { src: icon.growth.tenure, size: 14, 'aria-hidden': 'true' }),
                  h('span', profile.communityTenureLabel),
                ])
              : null,
            props.publicLayout ? null : slots.default?.(),
            slots.actions ? h('div', { class: 'chat-profile-content__identity-actions' }, slots.actions()) : null,
          ]),
          slots.headingActions ? h('div', { class: 'chat-profile-content__heading-actions' }, slots.headingActions()) : null,
          props.publicLayout && slots.default
            ? h('div', { class: 'chat-profile-content__public-description' }, slots.default())
            : null,
        ]);
      };
    },
  });

  const AchievementGrid = defineComponent({
    name: 'CommunityChatAchievementGrid',
    props: {
      achievements: {
        type: Array as PropType<CommunityChatPublicAchievement[]>,
        default: () => [],
      },
      expanded: { type: Boolean, default: false },
    },
    setup(gridProps) {
      return () => {
        const compactPublic = props.publicLayout && !gridProps.expanded;
        const useButton = props.cardLayout || props.publicLayout;
        const emblemSize = useButton
          ? dimension(props.publicLayout ? 40 : 32, 'layout')
          : props.compact ? 38 : 30;
        if (!gridProps.achievements.length) {
          if (compactPublic) {
            return h('p', { class: 'chat-profile-content__public-empty' }, t(
              props.profile?.achievementCount ? 'communityChat.profile.noFeaturedAchievements' : 'communityChat.profile.noAchievementsTitle',
            ));
          }
          return h('div', { class: 'chat-profile-content__empty' }, [
            h(SvgIcon, { src: icon.growth.level, size: props.cardLayout ? 24 : 20, 'aria-hidden': 'true' }),
            props.cardLayout
              ? h('span', { class: 'chat-profile-content__empty-copy' }, [
                  h('strong', t('communityChat.profile.noAchievementsTitle')),
                  h('span', t('communityChat.profile.noAchievementsHint')),
                ])
              : h('span', t('communityChat.profile.noAchievements')),
          ]);
        }
        return h(
          'div',
          {
            class: [
              'chat-profile-content__achievement-list',
              {
                'chat-profile-content__achievement-list--expanded': gridProps.expanded,
                'chat-profile-content__achievement-list--public': compactPublic,
                'chat-profile-content__achievement-list--gallery': props.publicLayout && gridProps.expanded,
                'chat-profile-content__achievement-list--single':
                  props.cardLayout && !gridProps.expanded && gridProps.achievements.length === 1,
                'chat-profile-content__achievement-list--three':
                  props.cardLayout && !gridProps.expanded && gridProps.achievements.length === 3,
              },
            ],
          },
          gridProps.achievements.map((achievement) => {
            const attributes = {
              class: 'chat-profile-content__achievement',
              key: achievement.key,
              ...(useButton ? {} : { role: 'button', tabindex: 0 }),
              'aria-label': t('communityChat.profile.viewAchievementDetail', {
                name: achievementName(achievement.key),
              }),
              onClick: () => openAchievementDetail(achievement),
              onKeydown: (event: KeyboardEvent) => {
                if (useButton) return;
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                openAchievementDetail(achievement);
              },
            };
            const children = [
              h(AchievementEmblem, {
                achievementKey: achievement.key,
                group: achievement.group,
                size: emblemSize,
              }),
              h('span', { class: 'chat-profile-content__achievement-copy' }, [
                h('strong', achievementName(achievement.key)),
                compactPublic && isMobileLayout.value ? null : h('small', achievementGroupName(achievement.group)),
              ]),
              props.cardLayout
                ? h(SvgIcon, {
                    src: icon.arrow_right,
                    size: 14,
                    class: 'chat-profile-content__achievement-chevron',
                    'aria-hidden': 'true',
                  })
                : null,
            ];
            return useButton
              ? h(BButton, { ...attributes, type: props.publicLayout ? 'ghost' : undefined }, { default: () => children })
              : h('span', attributes, children);
          }),
        );
      };
    },
  });

  const contentRoot = ref<HTMLElement>();
  watch(() => props.loading, async (loading, wasLoading, onCleanup) => {
    const root = contentRoot.value;
    if (!props.cardLayout || !wasLoading || loading || !root?.animate ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const height = root.offsetHeight;
    let animation: Animation | undefined;
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
      animation?.cancel();
    });
    await nextTick();
    if (cancelled || !root.isConnected) return;
    animation = root.animate([
      { height: height + 'px', opacity: 0, overflow: 'hidden' },
      { height: root.offsetHeight + 'px', opacity: 1, overflow: 'hidden' },
    ], { duration: 160, easing: 'ease-out' });
  });

  const subviewTitle = computed(() => t('communityChat.profile.allAchievements'));
  function openAllAchievements() {
    if (props.publicLayout) {
      detailAchievement.value = null;
      publicAchievementsOpen.value = true;
      detailVisible.value = true;
      return;
    }
    view.value = 'achievements';
    emit('loadAllAchievements');
  }
  watch(
    () => props.sessionKey,
    () => {
      view.value = 'summary';
    },
  );
</script>

<style lang="less">
  .chat-profile-content {
    min-height: var(--ui-layout-260, 260px);
    display: grid;
    align-content: start;
    gap: var(--ui-space-16, 16px);
    color: var(--text-color);
  }

  .profile-skeleton {
    display: grid;
    gap: var(--ui-space-20, 20px);

    span {
      display: block;
      border-radius: var(--ui-space-8, 8px);
      background: var(--workspace-divider);
    }

    &__identity {
      display: flex;
      align-items: center;
      gap: var(--ui-space-16, 16px);
      min-height: var(--ui-layout-144, 144px);
      padding-inline: var(--ui-space-16, 16px);
      border-radius: var(--ui-space-12, 12px);
      background: var(--workspace-canvas);

      span:first-child {
        width: var(--ui-layout-80, 80px);
        height: var(--ui-layout-80, 80px);
        border-radius: 50%;
      }
      span:last-child { width: 42%; height: var(--ui-layout-48, 48px); }
    }

    &__actions { width: 54%; height: var(--ui-control-32, 32px); }
    &__bio { width: 72%; height: var(--ui-layout-16, 16px); }
    &__heading { width: 22%; height: var(--ui-layout-14, 14px); }
    &__items {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--ui-space-8, 8px);
      height: var(--ui-layout-64, 64px);
    }
    &__post { height: var(--ui-layout-64, 64px); }
  }

  .chat-profile-content--identity-only {
    min-height: 0;
  }

  .chat-profile-content__state,
  .chat-profile-content__subview-state {
    min-height: var(--ui-layout-240, 240px);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: var(--ui-space-9, 9px);
    color: var(--desc-color);
    text-align: center;
  }

  .chat-profile-content__state strong {
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
  }

  .chat-profile-content__state > span:not(.chat-profile-content__state-icon) {
    max-width: var(--ui-layout-340, 340px);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.6;
  }

  .chat-profile-content__state-icon {
    width: var(--ui-layout-40, 40px);
    height: var(--ui-layout-40, 40px);
    display: grid;
    place-items: center;
    border: 1px solid var(--primary-color);
    border-radius: 13px;
    color: var(--primary-color);
  }

  .chat-profile-content__identity {
    min-width: 0;
    padding: var(--ui-space-15, 15px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-14, 14px);
    border: 1px solid var(--surface-border-color);
    border-radius: 16px;
    background: var(--workspace-panel-bg-color);
  }

  .profile-background-surface.is-decorated > .chat-profile-content__identity {
    // 名片沿用资料页的整体高度，内边距计入下限；大头像框与长文字仍可自然撑开。
    box-sizing: border-box;
    background: transparent;
    border: 0;
    min-height: var(--ui-layout-160, 160px);
    padding: var(--ui-space-16, 16px);
  }

  .chat-profile-content__hero.profile-background-surface.is-decorated > .chat-profile-content__identity {
    min-height: var(--ui-layout-200, 200px);
    padding: 0;
  }

  .chat-profile-content__avatar {
    width: 76px;
    height: 76px;
    flex: 0 0 76px;
    display: grid;
    place-items: center;
  }

  // 名片头像框沿用组件的真实外径占位，避免高阶主题越过 76px 头像盒后压住昵称与标签。
  .chat-profile-content__avatar.is-framed {
    width: auto;
    min-width: 0;
    height: auto;
    min-height: 76px;
    flex: 0 0 auto;
  }

  // 装扮预览由父级给定高度：描边统一交给背景面，默认与插画背景共用同一内边距；
  // 头像槽按最大头像框预留，文字列宽度固定，任意切换背景或头像框时名片内容不位移。
  .chat-profile-content--stable {
    height: 100%;
    min-height: 0;
    grid-template-rows: minmax(0, 1fr);
  }

  .chat-profile-content--stable > .profile-background-surface {
    box-sizing: border-box;
    min-height: 0;
    border: 1px solid var(--surface-border-color);
    border-radius: 16px;
  }

  .chat-profile-content--stable .chat-profile-content__identity,
  .chat-profile-content--stable .profile-background-surface.is-decorated > .chat-profile-content__identity {
    box-sizing: border-box;
    height: 100%;
    min-height: 0;
    padding: var(--ui-space-24, 24px);
    border: 0;
    border-radius: 15px;
  }

  .chat-profile-content--stable .chat-profile-content__avatar,
  .chat-profile-content--stable .chat-profile-content__avatar.is-framed {
    width: var(--profile-avatar-slot);
    height: var(--profile-avatar-slot);
    min-height: 0;
    flex: 0 0 var(--profile-avatar-slot);
  }

  .chat-profile-content--stable .chat-profile-content__identity-copy {
    grid-template-columns: minmax(0, 1fr);
    max-width: var(--ui-layout-260, 260px);
  }

  .chat-profile-content__avatar-image {
    overflow: hidden;
    border: 1px solid var(--surface-border-color);
    border-radius: 50%;
    background-color: var(--card-background);
  }

  .chat-profile-content__avatar-image img,
  .chat-profile-content__avatar-image .icon-base64,
  .chat-profile-content__avatar-image .icon-fixed-base64 {
    width: 100% !important;
    height: 100% !important;
    border-radius: inherit;
    object-fit: cover;
  }

  .chat-profile-content__identity-copy {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-7, 7px);
  }

  .chat-profile-content__identity-copy > strong {
    overflow: hidden;
    color: var(--text-color);
    font-size: var(--ui-font-18, 18px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chat-profile-content__identity-copy > small {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .chat-profile-content__identity-copy > .chat-profile-content__community-id {
    width: fit-content;
    padding: var(--ui-space-2, 2px) var(--ui-space-7, 7px);
    border: 1px solid var(--surface-border-color);
    border-radius: 999px;
    color: var(--primary-color);
    background: var(--card-background);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    letter-spacing: 0.02em;
  }

  .chat-profile-content__identity-tags {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px);
  }

  .chat-profile-content__level.growth-level-chip {
    min-height: var(--ui-layout-22, 22px);
    padding: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
    font-size: var(--ui-font-10, 10px);
  }

  .chat-profile-content__role,
  .chat-profile-content__rarity {
    min-height: var(--ui-layout-22, 22px);
    padding: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    border: 1px solid var(--primary-color);
    border-radius: 999px;
    color: var(--primary-color);
    background: var(--card-background);
    font-size: var(--ui-font-10, 10px);
    font-weight: 700;
  }

  .chat-profile-content__role {
    border-color: var(--surface-border-color);
    color: var(--desc-color);
  }

  .chat-profile-content__rarity.is-epic,
  .chat-profile-content__rarity.is-legendary {
    border-color: #ad6800;
    color: #874d00;
  }

  .chat-profile-content__bio,
  .chat-profile-content__achievements,
  .chat-profile-content__featured-editor,
  .chat-profile-content__subview {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-10, 10px);
  }

  .chat-profile-content__bio > p,
  .chat-profile-content__subview-description {
    margin: 0;
    color: var(--text-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1.7;
  }

  .chat-profile-content__bio > p.is-empty {
    color: var(--desc-color);
  }

  .chat-profile-content .chat-profile-content__tenure {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    color: var(--desc-color);
  }

  .chat-profile-content__section-heading,
  .chat-profile-content__section-heading > span {
    display: flex;
    align-items: center;
  }

  .chat-profile-content__section-heading {
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }

  .chat-profile-content__section-heading > span {
    gap: var(--ui-space-7, 7px);
    color: var(--primary-color);
  }

  .chat-profile-content__section-heading strong {
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
  }

  .chat-profile-content__section-heading small {
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
  }

  .chat-profile-content__achievement-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
  }

  .chat-profile-content__achievement-list--expanded {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .chat-profile-content__achievement {
    min-width: 0;
    min-height: var(--ui-layout-50, 50px);
    padding: var(--ui-space-7, 7px) var(--ui-space-9, 9px);
    box-sizing: border-box;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--ui-space-8, 8px);
    border: 1px solid var(--surface-border-color);
    border-radius: 12px;
    background: var(--card-background);
    cursor: pointer;
  }

  .chat-profile-content__achievement:focus-visible,
  .chat-profile-content__selected-item:focus-visible,
  .chat-profile-content__available-item:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }

  .chat-profile-content__achievement-icon {
    align-self: center;
  }

  .chat-profile-content__achievement-copy,
  .chat-profile-content__selected-item > span:nth-child(2),
  .chat-profile-content__available-item > span:nth-child(2) {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-2, 2px);
  }

  .chat-profile-content__achievement strong,
  .chat-profile-content__achievement small,
  .chat-profile-content__selected-item strong,
  .chat-profile-content__selected-item small,
  .chat-profile-content__available-item strong,
  .chat-profile-content__available-item small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chat-profile-content__achievement strong,
  .chat-profile-content__selected-item strong,
  .chat-profile-content__available-item strong {
    color: var(--text-color);
    font-size: var(--ui-font-11, 11px);
  }

  .chat-profile-content__achievement small,
  .chat-profile-content__selected-item small,
  .chat-profile-content__available-item small {
    color: var(--desc-color);
    font-size: var(--ui-font-9, 9px);
  }

  .chat-profile-content__empty,
  .chat-profile-content__selection-empty {
    min-height: var(--ui-layout-72, 72px);
    margin: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: var(--ui-space-6, 6px);
    border: 1px dashed var(--surface-border-color);
    border-radius: 12px;
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
    text-align: center;
  }

  .chat-profile-content__view-all.b_btn {
    width: auto;
    padding: var(--ui-space-6, 6px) 0;
    border: 0;
    font-size: var(--ui-font-13, 13px);
    min-height: var(--ui-layout-36, 36px);
    gap: var(--ui-space-5, 5px);
    color: var(--primary-color);
    background: transparent;
  }

  .chat-profile-content__actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
    gap: var(--ui-space-8, 8px);
  }

  .chat-profile-content__actions--own {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .chat-profile-content__actions--moderation {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .chat-profile-content__actions--moderation.is-single {
    grid-template-columns: minmax(0, 1fr);
  }

  .chat-profile-content__actions .b_btn {
    width: 100%;
    gap: var(--ui-space-5, 5px);
  }

  .chat-profile-content__visitor-action {
    padding: var(--ui-space-11, 11px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    border: 1px solid var(--primary-color);
    border-radius: 12px;
    background: var(--workspace-panel-bg-color);
  }

  .chat-profile-content__visitor-action > span {
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
    line-height: 1.5;
  }

  .chat-profile-content__privacy {
    margin: 0;
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-6, 6px);
    color: var(--desc-color);
    font-size: var(--ui-font-10, 10px);
    line-height: 1.6;
  }

  .chat-profile-content__privacy .svg-icon {
    flex: 0 0 auto;
    margin-top: var(--ui-space-1, 1px);
  }

  .chat-profile-content__subview-header {
    min-width: 0;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }

  .chat-profile-content__subview-header > strong {
    grid-column: 2;
    overflow: hidden;
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chat-profile-content__back {
    min-width: var(--ui-layout-78, 78px);
    padding-inline: var(--ui-space-8, 8px);
    gap: var(--ui-space-3, 3px);
    color: var(--desc-color);
    background: transparent;
  }

  .chat-profile-content__subview-description {
    color: var(--desc-color);
  }

  .chat-profile-content__achievement-detail {
    min-width: 0;
    padding: var(--ui-space-8, 8px) var(--ui-space-6, 6px) var(--ui-space-6, 6px);
    display: grid;
    justify-items: center;
    gap: var(--ui-space-12, 12px);
    text-align: center;
  }

  .chat-profile-content__achievement-detail-copy {
    min-width: 0;
    display: grid;
    gap: var(--ui-space-4, 4px);
  }

  .chat-profile-content__achievement-detail-copy strong {
    color: var(--text-color);
    font-size: var(--ui-font-18, 18px);
  }

  .chat-profile-content__achievement-detail-copy span,
  .chat-profile-content__achievement-detail p {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .chat-profile-content__achievement-detail p {
    margin: 0;
    line-height: 1.7;
  }

  .chat-profile-content--card {
    min-height: 0;
    gap: var(--ui-space-20, 20px);

    .chat-profile-content__identity {
      padding: 0;
      gap: var(--ui-space-16, 16px);
      align-items: flex-start;
      border: 0;
      border-radius: 0;
      background: transparent;
    }

    .profile-background-surface.is-decorated > .chat-profile-content__identity {
      min-height: var(--ui-layout-160, 160px);
      padding: var(--ui-space-16, 16px);
      align-items: center;
    }

    .chat-profile-content__avatar {
      width: var(--ui-layout-64, 64px);
      height: var(--ui-layout-64, 64px);
      flex: 0 0 var(--ui-layout-64, 64px);
    }

    .chat-profile-content__avatar.is-framed {
      width: auto;
      height: auto;
      min-height: 0;
      flex: 0 0 auto;
    }

    .chat-profile-content__identity-copy {
      flex: 1;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--ui-space-6, 6px);
    }

    .chat-profile-content__identity-title {
      min-width: 0;
      display: flex;
      align-items: flex-start;
      gap: var(--ui-space-12, 12px);
    }

    .chat-profile-content__identity-title > strong {
      min-width: 0;
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--ui-font-20, 20px);
    }

    .chat-profile-content__identity-actions {
      min-width: 0;
      margin-top: var(--ui-space-4, 4px);
    }

    .chat-profile-content__identity-copy > small {
      font-size: var(--ui-font-12, 12px);
    }

    .chat-profile-content__identity-copy > .chat-profile-content__community-id {
      max-width: 100%;
      padding: 0;
      border: 0;
      border-radius: 0;
      color: var(--desc-color);
      background: transparent;
      overflow-wrap: anywhere;
    }

    .chat-profile-content__identity-tags {
      min-width: 0;
      align-items: flex-start;
    }

    .chat-profile-content__identity-tags > * {
      max-width: 100%;
      white-space: nowrap;
    }

    .chat-profile-content__level.growth-level-chip,
    .chat-profile-content__role,
    .chat-profile-content__rarity {
      font-size: var(--ui-font-11, 11px);
    }

    .chat-profile-content__rarity {
      color: var(--warning-color);
      border-color: currentColor;
    }

    .profile-background-surface.is-decorated .chat-profile-content__rarity {
      color: var(--text-color);
      border-color: var(--desc-color);
    }

    .profile-background-surface.is-decorated .chat-profile-content__tenure {
      color: var(--text-color);
    }

    .chat-profile-content__tenure {
      align-items: flex-start;
      line-height: 1.5;
    }

    .chat-profile-content__tenure .svg-icon {
      flex-shrink: 0;
      margin-top: var(--ui-space-2, 2px);
    }

    .chat-profile-content__tenure > span {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .chat-profile-content__bio > p {
      font-size: var(--ui-font-13, 13px);
    }

    .chat-profile-content__section-heading {
      flex-wrap: wrap;
      gap: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
    }

    .chat-profile-content__achievements {
      padding-top: var(--ui-space-14, 14px);
      border-top: 1px solid var(--surface-border-color);
    }

    .chat-profile-content__section-heading strong {
      font-size: var(--ui-font-14, 14px);
    }

    .chat-profile-content__all-link {
      min-height: var(--ui-control-32, 32px);
      padding: 0;
      gap: var(--ui-space-4, 4px);
      font-size: var(--ui-font-12, 12px);
    }

    .chat-profile-content__achievement-list--three {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .chat-profile-content__achievement-list--single {
      grid-template-columns: minmax(0, 1fr);
    }

    .chat-profile-content__achievement.b_btn {
      display: grid;
      width: 100%;
      height: auto;
      min-height: var(--ui-layout-64, 64px);
      padding: var(--ui-space-10, 10px) var(--ui-space-8, 8px);
      grid-template-columns: auto minmax(0, 1fr) auto;
      border: 1px solid var(--surface-border-color);
      background: var(--card-background);
      text-align: left;
      line-height: 1.4;
      white-space: normal;
    }

    .chat-profile-content__achievement-list--single .chat-profile-content__achievement {
      border-color: transparent;
      background: var(--workspace-panel-bg-color);
    }

    .chat-profile-content__achievement-chevron {
      color: var(--desc-color);
    }

    .chat-profile-content__empty {
      min-height: 0;
      padding: var(--ui-space-12, 12px) 0;
      flex-direction: row;
      justify-content: flex-start;
      gap: var(--ui-space-12, 12px);
      border: 0;
      border-radius: 0;
      text-align: left;
    }

    .chat-profile-content__empty > .svg-icon {
      flex-shrink: 0;
    }

    .chat-profile-content__empty-copy {
      min-width: 0;
      display: grid;
      gap: var(--ui-space-4, 4px);
      font-size: var(--ui-font-12, 12px);
      line-height: 1.5;
    }

    .chat-profile-content__empty-copy > strong {
      color: var(--text-color);
      font-size: var(--ui-font-13, 13px);
      font-weight: 500;
    }

    .chat-profile-content__achievement strong {
      font-size: var(--ui-font-12, 12px);
    }

    .chat-profile-content__achievement small {
      font-size: var(--ui-font-11, 11px);
    }
  }

  .chat-profile-content__toolbar {
    min-width: 0;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-12, 12px);
  }

  .chat-profile-content--card .chat-profile-content__edit.b_btn {
    padding: 0;
    gap: var(--ui-space-5, 5px);
    font-size: var(--ui-font-13, 13px);
    flex-shrink: 0;
  }

  .chat-profile-content__more {
    margin-left: auto;
  }

  .chat-profile-content__more .b_btn {
    width: var(--ui-control-32, 32px);
    padding: 0;
    color: var(--desc-color);
  }

  .chat-profile-content__posts {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    padding-top: var(--ui-space-14, 14px);
    border-top: 1px solid var(--surface-border-color);
  }

  .chat-profile-content__post.b_btn {
    display: flex;
    justify-content: space-between;
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: var(--ui-control-48, 48px);
    padding: var(--ui-space-8, 8px) 0;
    gap: var(--ui-space-8, 8px);
    line-height: 1.5;
    text-align: start;
    color: var(--text-color);

    @media (hover: hover) and (pointer: fine) {
      &.text_btn:not(:disabled):hover {
        background: transparent;
        text-decoration: none;
      }
    }

    & + & { border-top: 1px solid var(--surface-border-color); }

    > span {
      flex: 1;
      min-width: 0;
    }

    strong,
    small {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    small {
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
    }

    .chat-profile-content__post-chevron {
      flex: none;
      color: var(--desc-color);
    }
  }

  .chat-profile-content--card.chat-profile-content--mobile {
    gap: var(--ui-space-16, 16px);

    .profile-skeleton__items {
      grid-template-columns: minmax(0, 1fr);
      grid-auto-rows: var(--ui-layout-56, 56px);
      height: auto;
    }

    .chat-profile-content__identity {
      gap: var(--ui-space-12, 12px);
    }

    .profile-background-surface.is-decorated > .chat-profile-content__identity {
      min-height: 0;
      padding: var(--ui-space-12, 12px);
    }

    .chat-profile-content__avatar {
      width: var(--ui-layout-52, 52px);
      height: var(--ui-layout-52, 52px);
      flex-basis: var(--ui-layout-52, 52px);
    }

    .chat-profile-content__avatar.is-framed {
      width: auto;
      height: auto;
      flex-basis: auto;
    }

    .chat-profile-content__identity-title > strong {
      font-size: var(--ui-font-18, 18px);
    }

    .chat-profile-content__achievement-list {
      grid-template-columns: minmax(0, 1fr);
    }

    .chat-profile-content__achievement.b_btn {
      min-height: var(--ui-layout-54, 54px);
      border-color: transparent;
      background: var(--workspace-panel-bg-color);
    }

    .chat-profile-content__more .b_btn {
      width: var(--ui-control-44, 44px);
      height: var(--ui-control-44, 44px);
    }
  }

  @media (max-width: 520px) {
    .chat-profile-content {
      min-height: 0;
      gap: 14px;
    }

    .chat-profile-content__identity {
      padding: 12px;
    }

    .chat-profile-content__achievement-list,
    .chat-profile-content__achievement-list--expanded {
      grid-template-columns: minmax(0, 1fr);
    }

    .chat-profile-content__visitor-action {
      align-items: stretch;
      flex-direction: column;
    }

    .chat-profile-content__visitor-action .b_btn {
      min-height: 44px;
    }
  }

  .chat-profile-content--public {
    min-height: 0;
    gap: var(--ui-space-12, 12px);

    .chat-profile-content__public-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--ui-space-12, 12px);
      flex-wrap: wrap;

      h1 {
        margin: 0;
        font-size: var(--ui-font-22, 22px);
      }
    }

    .chat-profile-content__public-hero {
      border: 1px solid var(--surface-border-color);
      border-radius: var(--ui-space-12, 12px);
    }

    .chat-profile-content__public-hero:not(.is-decorated) {
      background: var(--workspace-panel-bg-color);
    }

    .chat-profile-content__identity,
    .chat-profile-content__public-hero.is-decorated > .chat-profile-content__identity {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: start;
      gap: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
      padding: var(--ui-space-18, 18px);
      min-height: 0;
      border: 0;
      background: transparent;
    }

    .chat-profile-content__public-hero.is-decorated > .chat-profile-content__identity {
      min-height: var(--profile-art-height);
      align-content: center;
    }

    .chat-profile-content__avatar {
      grid-area: 1 / 1 / 3 / 2;
      align-self: center;
      width: var(--ui-layout-64, 64px);
      height: var(--ui-layout-64, 64px);
    }

    .chat-profile-content__avatar.is-framed {
      width: auto;
      height: auto;
      min-height: 0;
    }

    .chat-profile-content__identity-copy {
      grid-column: 2;
      gap: var(--ui-space-4, 4px);
      overflow-wrap: anywhere;
    }

    .chat-profile-content__identity-copy > strong {
      white-space: normal;
      font-size: var(--ui-font-22, 22px);
      line-height: 1.25;
    }

    .chat-profile-content__community-id {
      max-width: 100%;
      padding: 0;
      border: 0;
      color: var(--desc-color);
      background: transparent;
      font-size: var(--ui-font-12, 12px);
    }

    .chat-profile-content__level.growth-level-chip {
      border-radius: var(--ui-space-6, 6px);
      font-size: var(--ui-font-11, 11px);
    }

    .chat-profile-content__rarity {
      text-shadow: none;
      color: var(--chip-pending-fg);
      border-color: var(--chip-pending-border);
      background: var(--chip-pending-bg);
    }

    .chat-profile-content__public-description {
      grid-column: 2 / -1;
      min-width: 0;
      max-width: var(--ui-layout-580, 580px);
      display: grid;
      gap: var(--ui-space-4, 4px);
      overflow-wrap: anywhere;
    }

    .chat-profile-content__public-hero.is-decorated .chat-profile-content__public-description {
      max-width: min(var(--ui-layout-580, 580px), 60%);
    }

    .chat-profile-content__public-honors {
      display: grid;
      gap: var(--ui-space-6, 6px);
      min-width: 0;
      padding-bottom: var(--ui-space-14, 14px);
      border-bottom: 1px solid var(--workspace-divider);
    }

    .chat-profile-content__public-honors-heading {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0 var(--ui-space-10, 10px);

      h2 {
        margin: 0;
        font-size: var(--ui-font-16, 16px);
      }
    }

    .chat-profile-content__public-honors-body {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ui-space-10, 10px);
      min-width: 0;
    }

    .chat-profile-content__public-empty {
      margin: 0;
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
    }

    .chat-profile-content__achievement-list--public {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      flex: 1 1 var(--ui-layout-440, 440px);
      min-width: 0;
      gap: var(--ui-space-10, 10px);
    }
  }

  // 全部成就由弹窗传送到 body，和主页共用同一套徽章与文字排版。
  .chat-profile-content__achievement-list--gallery {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--ui-layout-200, 200px)), 1fr));
  }

  .chat-profile-content__achievement-list--gallery,
  .chat-profile-content__achievement-list--public {
    .chat-profile-content__achievement.b_btn {
      display: grid;
      width: 100%;
      height: auto;
      min-height: var(--ui-layout-64, 64px);
      padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
      gap: var(--ui-space-10, 10px);
      border: 1px solid var(--surface-border-color);
      border-radius: 10px;
      background: var(--card-background);
      text-align: start;
      line-height: 1.4;

      strong,
      small {
        white-space: normal;
        overflow-wrap: anywhere;
      }

      strong { font-size: var(--ui-font-14, 14px); }
      small {
        font-size: var(--ui-font-12, 12px);
        font-weight: 400;
      }

      @media (hover: hover) and (pointer: fine) {
        &:not(:disabled):hover {
          background: var(--surface-card-hover-bg);
          border-color: var(--primary-color);
        }
      }

      &:not(:disabled):active { background: var(--button-ghost-pressed); }
    }
  }

  @media (max-width: 767px) {
    .chat-profile-content--public {
      gap: var(--ui-space-8, 8px);

      .chat-profile-content__identity {
        gap: var(--ui-space-8, 8px);
        padding: var(--ui-space-12, 12px);
      }

      .chat-profile-content__avatar {
        width: var(--ui-layout-52, 52px);
        height: var(--ui-layout-52, 52px);
      }

      .chat-profile-content__identity-copy > strong {
        font-size: var(--ui-font-17, 17px);
      }

      .chat-profile-content__heading-actions {
        min-width: 0;
        grid-column: 2 / -1;
        justify-self: start;
        &:empty { display: none; }
      }
      .chat-profile-content__public-description { grid-column: 1 / -1; }
      .chat-profile-content__achievement-list--public {
        display: flex;
        gap: var(--ui-space-6, 6px);

        .chat-profile-content__achievement.b_btn {
          flex: 1 1 0;
          grid-template-columns: minmax(0, 1fr);
          justify-items: center;
          align-content: start;
          gap: var(--ui-space-4, 4px);
          padding: var(--ui-space-8, 8px) var(--ui-space-4, 4px);
          text-align: center;

          strong { font-size: var(--ui-font-12, 12px); }
        }
      }
    }
  }

  html.light-note-mobile-rendering .chat-profile-content__identity,
  html.light-note-mobile-rendering .chat-profile-content__achievement,
  html.light-note-mobile-rendering .chat-profile-content__level {
    box-shadow: none;
  }
</style>
