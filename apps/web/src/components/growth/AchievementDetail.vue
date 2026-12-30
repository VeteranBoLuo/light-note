<template>
  <component
    :is="sheet ? BDrawer : BModal"
    :title="t('growth.achievementDetailTitle')"
    v-bind="
      sheet
        ? { open: detailVisible, placement: 'bottom', height: 'auto', showHandle: true, panelClass: shellClass }
        : {
            visible: detailVisible,
            showFooter: false,
            initialFocus: ':scope',
            maskClass: 'award-mask',
            modalClass: shellClass,
            width: 'var(--ui-layout-460, 460px)',
          }
    "
    @update:visible="detailVisible = $event"
    @close="detailVisible = false"
  >
    <template #title>
      <span class="awd-tier">
        <SvgIcon :src="icon.growth.medal" size="17" aria-hidden="true" />
        {{ t('growth.achGroup.' + visual.group) }}
        <span aria-hidden="true">·</span>
        {{ visual.apex ? t('growth.achievementApex') : t('growth.achievementTier', { n: visual.tier }) }}
      </span>
    </template>
    <div class="awd" :class="{ 'awd--sheet': sheet }">
      <AchievementLandscape :sheet="sheet" :violet="violet" />
      <div class="awd-hero">
        <AchievementEmblem
          :key="detail.key"
          class="awd-emblem"
          :animated="animated"
          :achievement-key="detail.key"
          :group="detail.group"
          :size="dimension(sheet ? 125 : 148, 'layout')"
          :locked="!detail.unlocked"
        />
        <h2>{{ t('growth.achName.' + detail.key) }}</h2>
        <div class="awd-desc">
          <span>{{ achievementCondition(detail, t) }}</span>
          <span v-if="unlockedOn" class="awd-date">{{ unlockedOn }}</span>
        </div>
        <p v-if="showSharingHint && visual.family === 'sharing'">{{ t('growth.publicContributionRule') }}</p>
      </div>

      <div v-if="detail.bestStreaks" class="awd-progress awd-streaks">
        <div v-for="{ period, label, target } in LEADERBOARD_STREAKS" :key="period">
          <div class="awd-row">
            {{ t(label) }}
            <span
              ><b>{{ detail.bestStreaks[period] }}</b> / {{ target }}
              {{ t(period === 'week' ? 'growth.achievementWeeks' : 'growth.achievementMonths') }}</span
            >
          </div>
          <BProgress
            size="small"
            :show-info="false"
            :aria-label="t(label)"
            :percent="(detail.bestStreaks[period] / target) * 100"
          />
        </div>
      </div>
      <div v-else-if="!detail.unlocked" class="awd-progress">
        <div class="awd-row">
          {{ t('growth.achievementProgress') }}
          <b class="awd-num" :class="{ remaining: meter.pending }">{{ meter.label }}</b>
        </div>
        <BProgress
          size="small"
          :percent="meter.percent"
          :show-info="false"
          :aria-label="meter.label"
          :stroke-color="meter.pending ? 'var(--warning-color)' : undefined"
        />
      </div>

      <template v-if="detail.reward || detail.frameId || detail.bubbleId || detail.bestStreaks">
        <div class="awd-row awd-reward-heading">
          {{ t('growth.achievementRewards') }}
          <span class="awd-status" :class="status.tone" role="status">
            <SvgIcon :src="status.icon" size="15" aria-hidden="true" />
            {{ status.text }}
          </span>
        </div>
        <div class="awd-rewards">
          <div v-if="detail.reward" class="awd-reward">
            <SvgIcon :src="icon.growth.rewardCoin" :size="sheet ? 38 : 42" aria-hidden="true" />
            <span class="awd-value">
              <b>{{ detail.reward }}</b>
              <small>{{ t('growth.leaderboard.pointsUnit') }}</small>
            </span>
          </div>
          <div v-if="detail.frameId" class="awd-reward">
            <AvatarFramePreview
              :frame-id="detail.frameId"
              :src="previewAvatar || icon.navigation.user"
              :size="dimension(36, 'layout')"
              :animated="animated"
              pause-when-offscreen
            />
            <span class="awd-value">
              {{ t('growth.shopItems.' + detail.frameId + '.name') }}
              <small>{{ t('growth.shopFramesShort') }}</small>
            </span>
          </div>
          <div v-else-if="detail.bubbleId || detail.bestStreaks" class="awd-reward">
            <SummitPreview
              role="img"
              :aria-label="t('growth.claimRewards.bubble')"
              :title="t('growth.leaderboard.permanentBubble')"
            />
          </div>
        </div>
      </template>
      <div v-if="detail.unlocked && !readOnly" class="awd-row awd-showcase">
        <SvgIcon :src="icon.growth.showcaseCard" size="18" aria-hidden="true" />
        <div class="awd-showcase-label">
          {{ t('growth.achievementShowCommunity') }}
          <small v-if="communityProfile && !communityLoading"
            >{{ communityFeaturedKeys.length }} / {{ featureLimit }}</small
          >
          <small v-if="full && !communityLoading">{{ t('growth.achievementCommunityFull') }}</small>
        </div>
        <BButton v-if="!communityProfile && !communityLoading" type="text" size="small" @click="loadCommunity">
          {{ t('common.retry') }}
        </BButton>
        <BSwitch
          v-else
          class="awd-community"
          controlled
          :aria-label="t('growth.achievementShowCommunity')"
          :checked="isFeatured"
          :disabled="communitySaving || communityLoading || full"
          @change="toggleCommunityFeatured(detail.key)"
        />
      </div>
      <BButton
        v-if="detail.claimable"
        class="awd-claim"
        type="primary"
        :disabled="readOnly || Boolean(claimingKey)"
        :loading="claimingKey === detail.key"
        :aria-label="detail.bubbleId ? t('growth.leaderboard.claimBubble', { n: detail.reward }) : undefined"
        :title="readOnly ? t('growth.adminContextActionUnavailable') : ''"
        @click="onClaim(detail)"
      >
        {{ t('growth.questClaim') }}
      </BButton>
      <InlineReceipt v-if="result?.key === detail.key" v-model="result" />
    </div>
  </component>
</template>
<script setup lang="ts">
  import AchievementLandscape from './AchievementLandscape.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import { renderBuiltinAvatar } from '@/config/builtinAvatars';
  import SummitPreview from './SummitPreview.vue';
  import InlineReceipt, { type Receipt } from '@/components/base/InlineReceipt.vue';
  import { achievementCondition, achievementMeter } from '@/utils/growthOverview';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { Achievement } from '@/composables/useGrowth.ts';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import AchievementEmblem from '@/components/growth/AchievementEmblem.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import { achievementVisualFor, LEADERBOARD_STREAKS } from '@/config/achievements.ts';
  import icon from '@/config/icon.ts';
  import {
    getCommunityChatOwnProfile,
    updateCommunityChatOwnProfile,
    type CommunityChatOwnProfile,
  } from '@/api/communityChatApi.ts';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import { recordOperation } from '@/api/commonApi.ts';

  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';

  const props = defineProps<{
    detail: Achievement;
    claimingKey?: string | null;
    readOnly?: boolean;
    animated?: boolean;
    showSharingHint?: boolean;
    sheet?: boolean;
  }>();
  const detailVisible = defineModel<boolean>('visible', { required: true });
  const result = defineModel<(Receipt & { key: string }) | null>('result', { default: null });
  const emit = defineEmits<{ claim: [key: string] }>();
  const { t, locale } = useI18n();
  const { dimension } = useUiDensity();
  const meter = computed(() => achievementMeter(props.detail, t));
  const visual = computed(() => achievementVisualFor(props.detail.key, props.detail.group));
  const violet = computed(() => visual.value.group === 'leaderboard');
  const shellClass = computed(() => (violet.value ? 'award-dialog award-dialog--violet' : 'award-dialog'));
  const unlockedOn = computed(() => {
    const { unlocked, unlockedAt } = props.detail;
    if (!unlocked || !unlockedAt || !Number.isFinite(Date.parse(unlockedAt))) return '';
    const date = new Date(unlockedAt).toLocaleDateString(locale.value, { month: 'short', day: 'numeric' });
    return t('growth.overview.unlockedOn', { date });
  });
  const status = computed(() => {
    if (!props.detail.unlocked) return { tone: 'locked', icon: icon.growth.lock, text: t('growth.achievementLocked') };
    if (props.detail.claimable)
      return { tone: 'pending', icon: icon.growth.reward, text: t('growth.achFilterClaimable') };
    return { tone: 'claimed', icon: icon.growth.claimedCheck, text: t('growth.achClaimed') };
  });
  const previewAvatar = ref('');
  watch(
    () => detailVisible.value && props.detail.frameId,
    async (show) => {
      if (show && !previewAvatar.value) {
        previewAvatar.value = await renderBuiltinAvatar('moon-reader').catch(() => icon.navigation.user);
      }
    },
    { immediate: true },
  );

  function onClaim(a: Achievement) {
    if (props.readOnly || props.claimingKey || !a.unlocked || !a.claimable) return;
    emit('claim', a.key);
  }
  const communityProfile = ref<CommunityChatOwnProfile | null>(null);
  const communitySaving = ref(false);
  const communityLoading = ref(false);
  const communityFeaturedKeys = computed(() => communityProfile.value?.featuredAchievementKeys || []);
  const featureLimit = 3;
  const isFeatured = computed(() => communityFeaturedKeys.value.includes(props.detail.key));
  const full = computed(() => !isFeatured.value && communityFeaturedKeys.value.length >= featureLimit);

  async function loadCommunity() {
    if (communityLoading.value || communitySaving.value) return;
    communityLoading.value = true;
    try {
      const response = await getCommunityChatOwnProfile();
      if (response?.status !== 200 || !response.data) throw new Error('COMMUNITY_PROFILE_LOAD_FAILED');
      communityProfile.value = response.data as CommunityChatOwnProfile;
    } catch {
      communityProfile.value = null;
      message.info(t('growth.achievementCommunityUnavailable'));
    } finally {
      communityLoading.value = false;
    }
  }

  async function toggleCommunityFeatured(key: string) {
    const current = communityProfile.value;
    if (
      !current ||
      communityLoading.value ||
      communitySaving.value ||
      full.value ||
      props.readOnly ||
      props.detail.key !== key ||
      !props.detail.unlocked
    )
      return;
    communitySaving.value = true;
    try {
      const featured = isFeatured.value
        ? current.featuredAchievementKeys.filter((item) => item !== key)
        : [...current.featuredAchievementKeys, key];
      const response = await updateCommunityChatOwnProfile({
        bio: current.bio,
        showCommunityTenure: current.showCommunityTenure,
        featuredAchievementKeys: featured,
        baseRevision: current.revision,
      });
      if (response?.status !== 200 || !response.data) throw new Error('COMMUNITY_PROFILE_UPDATE_FAILED');
      communityProfile.value = response.data as CommunityChatOwnProfile;
      message.success(t('growth.achievementCommunitySaved'));
      recordOperation({ module: '成长', operation: '更新社区展示成就成功' });
    } catch (error) {
      console.warn('更新社区精选成就失败:', error);
      message.info(t('growth.achievementCommunityUnavailable'));
      communityProfile.value = null;
    } finally {
      communitySaving.value = false;
    }
  }

  watch(
    [detailVisible, () => props.detail.key, () => props.detail.unlocked, () => props.readOnly],
    ([open]) => {
      if (open && props.detail.unlocked && !props.readOnly) void loadCommunity();
    },
    { immediate: true },
  );
</script>
<style lang="less">
  .mask-container.award-mask {
    background-color: rgb(24 25 44 / 42%);
    backdrop-filter: blur(3px);
    html[data-theme='night'] & {
      background-color: rgb(5 6 15 / 63%);
    }
  }
  // 两种浮层沿用组件原生标题、关闭和历史返回；短屏让标题与插画一起滚动。
  .award-dialog.modal-view,
  .award-dialog.b-drawer-panel {
    --award-header: var(--ui-control-52, 52px);
    --award-pad: var(--ui-space-28, 28px);
    --horizon: #ffecd2;
    --sky: #fff7e9;
    --mist: #fffdfa;
    --gold: #dc942b;
    --land: #d7893a;
    --meta: #97531c;
    --line: #e3b25f;
    --shade: #ab4d1633;
    --award-panel: #f7f8fb;
    --award-success: #16785c;
    --award-pending: #9d530e;
    --award-lid: #ffffff9c;
    overflow: auto;
    overscroll-behavior: contain;
    border-radius: 23px;
    &:focus {
      outline: none;
    }

    html[data-theme='night'] & {
      --horizon: #6b3825;
      --sky: #35272a;
      --mist: #25202b;
      --gold: #ffbf5d;
      --land: #eb9951;
      --meta: #ffd394;
      --line: #f8bd65;
      --shade: #14080499;
      --award-panel: #ffffff0e;
      --award-success: #73d6b0;
      --award-pending: #ffcd80;
      --award-lid: #ffffff14;
    }

    &.award-dialog--violet {
      --sky: #f4f1ff;
      --horizon: #e6deff;
      --gold: #9e6edb;
      --line: #b29aea;
      --land: #8561c4;
      --meta: #7950c0;
      --shade: #59259633;
      --mist: #fdfcff;
      html[data-theme='night'] & {
        --sky: #2e2845;
        --horizon: #523f84;
        --gold: #b494f9;
        --line: #c1a6ff;
        --land: #a683f0;
        --meta: #d1baff;
        --shade: #12083080;
        --mist: #262338;
      }
    }
    &.b-drawer-panel {
      --award-header: var(--ui-control-60, 60px);
      --award-pad: var(--ui-space-20, 20px);
      border-radius: 23px 23px 0 0;
      min-height: 0;
      min-width: 0;
      .b-drawer-handle {
        background: var(--desc-color);
        opacity: 0.35;
      }
    }
    .modal-header,
    .b-drawer-header {
      z-index: 1;
      box-sizing: border-box;
      height: var(--award-header);
      padding: 0 var(--ui-space-14, 14px) 0 var(--ui-space-20, 20px);
      border: none;
    }
    .b-drawer-header {
      padding: var(--ui-space-10, 10px) var(--ui-space-10, 10px) 0 var(--ui-space-16, 16px);
    }
    .modal-close,
    .b-drawer-close {
      width: var(--ui-control-44, 44px);
      height: var(--ui-control-44, 44px);
      border-radius: 50%;
      color: var(--desc-color);
      background: radial-gradient(circle closest-side, var(--award-lid) 68%, transparent 72%);
      &:hover {
        color: var(--text-color);
        background-color: var(--award-lid);
      }
    }
    .modal-content,
    .b-drawer-body {
      flex: none;
      overflow: visible;
      padding: 0;
    }
  }
</style>
<style scoped lang="less">
  .awd-tier,
  .awd-row,
  .awd-status,
  .awd-reward,
  .awd-showcase-label {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .awd-tier {
    color: var(--meta);
    font-size: var(--ui-font-13, 13px);
    font-weight: 550;
    gap: var(--ui-space-6, 6px);
    white-space: normal;
    line-height: 1.3;
  }
  .awd {
    position: relative;
    display: flow-root;
    isolation: isolate;
    padding: 0 var(--award-pad) var(--ui-space-26, 26px);
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
    line-height: 1.5;
    .award-landscape {
      top: calc(-1 * var(--award-header));
      z-index: -1;
    }
  }
  .awd-hero {
    text-align: center;
    color: var(--desc-color);
    h2 {
      margin: var(--ui-space-13, 13px) 0 var(--ui-space-6, 6px);
      font-size: var(--ui-font-26, 26px);
      font-weight: 700;
      line-height: 1.34;
      letter-spacing: 0.04em;
      color: var(--text-color);
    }
    p {
      font-size: var(--ui-font-12, 12px);
      margin: var(--ui-space-6, 6px) 0 0;
    }
  }
  .awd-emblem {
    display: block;
    margin: calc(-1 * var(--ui-space-11, 11px)) auto 0;
    filter: drop-shadow(0 8px 8px var(--shade));
    &.achievement-emblem--locked {
      filter: saturate(0.22) drop-shadow(0 7px 7px var(--shade));
      opacity: 0.86;
    }
  }
  .awd-desc {
    display: flex;
    justify-content: center;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-2, 2px) var(--ui-space-10, 10px);
    text-wrap: balance;
    line-height: 1.6;
  }
  .awd-date::before {
    content: '·';
    margin-right: var(--ui-space-10, 10px);
  }
  .awd-row {
    justify-content: space-between;
  }
  .awd-progress {
    margin-top: var(--ui-space-20, 20px);
    &.awd-streaks {
      display: grid;
      gap: var(--ui-space-13, 13px);
    }
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
    .awd-row {
      margin-bottom: var(--ui-space-7, 7px);
    }
    b {
      color: var(--text-color);
      font-weight: 600;
    }
    .remaining {
      color: var(--award-pending);
    }
  }
  .awd-reward-heading {
    margin: var(--ui-space-24, 24px) 0 var(--ui-space-11, 11px);
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;
  }
  .awd-status {
    gap: var(--ui-space-5, 5px);
    font-size: var(--ui-font-13, 13px);
    font-weight: 500;
    color: var(--desc-color);
    &.claimed {
      color: var(--award-success);
    }
    &.pending {
      color: var(--award-pending);
    }
  }
  .awd-rewards {
    display: grid;
    grid-template-columns: 42% 58%;
    align-items: center;
    min-height: var(--ui-layout-80, 80px);
    background: var(--award-panel);
    border-radius: 14px;
  }
  .awd-reward {
    position: relative;
    justify-content: center;
    min-width: 0;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-12, 12px);
    &:only-child {
      grid-column: 1 / -1;
    }
    & + &::before {
      content: '';
      position: absolute;
      left: 0;
      height: var(--ui-layout-34, 34px);
      border-inline-start: 1px solid var(--surface-divider-color);
    }
    .summit-preview {
      --scene-width: var(--ui-layout-64, 64px);
      padding: var(--ui-space-8, 8px) var(--ui-space-56, 56px) var(--ui-space-8, 8px) var(--ui-space-10, 10px);
      font-size: var(--ui-font-13, 13px);
    }
  }
  .awd-value {
    display: grid;
    gap: var(--ui-space-2, 2px);
    line-height: 1.4;
    font-weight: 600;
    font-size: var(--ui-font-16, 16px);
    b {
      font-size: var(--ui-font-19, 19px);
    }
  }
  small {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    font-weight: 400;
  }
  .awd-showcase {
    margin-top: var(--ui-space-16, 16px);
    color: var(--desc-color);
    min-height: var(--ui-control-44, 44px);
  }
  .awd-showcase-label {
    flex: 1;
    flex-wrap: wrap;
    row-gap: 0;
    color: var(--text-color);
    font-weight: 500;
  }
  .awd-community {
    min-height: var(--ui-control-44, 44px);
  }
  .awd-claim {
    width: 100%;
    min-height: var(--ui-control-44, 44px);
    margin-top: var(--ui-space-14, 14px);
    font-size: var(--ui-font-15, 15px);
    border-radius: 11px;
  }
  .awd--sheet {
    padding-bottom: max(var(--ui-space-22, 22px), env(safe-area-inset-bottom));
    .award-landscape {
      height: var(--ui-layout-200, 200px);
    }
    .awd-emblem {
      margin-top: calc(-1 * var(--ui-space-9, 9px));
    }
    h2 {
      font-size: var(--ui-font-23, 23px);
    }
    .awd-desc {
      font-size: var(--ui-font-13, 13px);
    }
    .awd-reward-heading {
      margin-top: var(--ui-space-20, 20px);
      font-size: var(--ui-font-14, 14px);
    }
    .awd-reward {
      gap: var(--ui-space-9, 9px);
      padding-inline: var(--ui-space-8, 8px);
    }
    .awd-value {
      font-size: var(--ui-font-15, 15px);
    }
  }
  @media (max-width: 360px) {
    .awd {
      padding-inline: var(--ui-space-16, 16px);
    }
    .awd-reward .summit-preview {
      --scene-width: var(--ui-layout-48, 48px);
      padding-inline-end: var(--ui-space-42, 42px);
    }
  }
</style>
