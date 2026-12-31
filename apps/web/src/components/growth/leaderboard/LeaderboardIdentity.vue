<template>
  <div class="leaderboard-identity" :class="{ compact }">
    <component
      :is="entry.communityId ? BButton : 'div'"
      :type="entry.communityId ? 'text' : undefined"
      :aria-label="entry.communityId ? t('communityChat.profile.view', { name: displayName }) : undefined"
      :aria-describedby="entry.communityId ? honorDescription : undefined"
      :aria-haspopup="entry.communityId ? 'dialog' : undefined"
      class="identity-main"
      @click="openProfile"
    >
      <span class="identity-avatar" aria-hidden="true">
        <img
          v-if="entry.avatar && failedAvatar !== entry.avatar"
          :src="entry.avatar"
          alt=""
          loading="lazy"
          decoding="async"
          referrerpolicy="no-referrer"
          @error="failedAvatar = entry.avatar"
        />
        <SvgIcon v-else :src="icon.communityChat.defaultAvatar" size="32" />
      </span>
      <span class="identity-copy">
        <span class="identity-name" :class="{ 'has-previous-week-title': previousTitle }">
          <span class="identity-player">
            <strong :title="displayName">{{ displayName }}</strong>
            <BChip v-if="entry.isMe" tone="pin">{{ t('growth.leaderboard.you') }}</BChip>
          </span>
          <StreakChip
            v-if="hasStreak"
            :id="streakId"
            :streak="entry.streak"
            :podium-streak="entry.podiumStreak"
            :monthly="entry.previousMonthChampion"
          />
        </span>
        <span v-if="compact" class="identity-details"><slot name="days" /></span>
        <BChip
          v-if="previousTitle"
          :id="previousTitleId"
          class="previous-week-title"
          :data-rank="previousWeekRank"
          :tone="entry.previousMonthChampion || previousWeekRank === 1 ? 'pending' : 'neutral'"
          max-width="100%"
        >{{ previousTitle }}</BChip>
        <span v-if="compact" class="identity-status"><slot name="status" /></span>
        <span v-if="subtitle" class="identity-subtitle">{{ subtitle }}</span>
        <span v-else-if="!compact && entry.communityId" class="identity-id">@{{ entry.communityId }}</span>
        <span v-else-if="!compact" class="identity-id-placeholder">{{ t('growth.leaderboard.identityPending') }}</span>
      </span>
    </component>
  </div>
</template>

<script lang="ts" setup>
  import { computed, ref, useId } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { LeaderboardEntry } from '@/api/pointsLeaderboardApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import StreakChip from './StreakChip.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps<{ entry: LeaderboardEntry; subtitle?: string; compact?: boolean }>();
  const emit = defineEmits<{ profile: [communityId: string, trigger: HTMLElement] }>();
  const { t } = useI18n();
  const failedAvatar = ref<string | null>(null);
  const displayName = computed(() => props.entry.nickname || t('growth.leaderboard.member'));
  const previousWeekRank = computed(() => props.entry.previousWeekRank ?? (props.entry.champion ? 1 : null));
  const previousTitleId = useId();
  const previousTitles = {
    1: 'growth.leaderboard.champion',
    2: 'growth.leaderboard.runnerUp',
    3: 'growth.leaderboard.thirdPlace',
  } as const;
  const previousTitle = computed(() => {
    if (props.entry.previousMonthChampion) return t('growth.leaderboard.monthChampion');
    return previousWeekRank.value ? t(previousTitles[previousWeekRank.value]) : '';
  });
  const streakId = useId();
  const hasStreak = computed(() => Boolean(previousTitle.value && (props.entry.streak || props.entry.podiumStreak)));
  const honorDescription = computed(() => {
    if (!previousTitle.value) return undefined;
    return hasStreak.value ? previousTitleId + ' ' + streakId : previousTitleId;
  });

  function openProfile(event: MouseEvent) {
    if (props.entry.communityId && event.currentTarget instanceof HTMLElement) {
      emit('profile', props.entry.communityId, event.currentTarget);
    }
  }
</script>

<style scoped lang="less">
  .leaderboard-identity {
    width: 100%;
    min-width: 0;
  }

  .identity-main,
  .identity-main.b_btn {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--ui-space-8, 8px);
    max-width: 100%;
    min-width: 0;
    height: auto;
    padding: 0;
    line-height: 1.35;
    text-align: left;
    color: var(--text-color);
  }

  @media (hover: hover) and (pointer: fine) {
    .identity-main.b_btn:not(:disabled):hover {
      text-decoration: none;

      strong {
        color: var(--primary-color);
      }
    }
  }

  // 单元格会裁掉外扩的焦点框，键盘焦点改由昵称提示。Esc 收起浮层后沿用全局约定，不显示焦点。
  .identity-main.b_btn:focus-visible { outline: none; }
  html:not(.light-note-hide-escape-focus-ring) .identity-main.b_btn:focus-visible:not(:active) strong {
    color: var(--primary-color);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .identity-avatar {
    width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    flex: none;
    overflow: hidden;
    border-radius: 50%;
    background: var(--workspace-purple-selected);
    display: grid;
    place-items: center;

    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }

  .identity-copy {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    flex: 1;
    gap: var(--ui-space-2, 2px) var(--ui-space-6, 6px);
    min-width: 0;
    > * { max-width: 100%; }
    :deep(.b-chip) { border: 0; border-radius: 6px; line-height: 1.35; }
    .identity-id, .identity-id-placeholder, .identity-subtitle { width: 100%; overflow: hidden; text-overflow: ellipsis; }
    .streak-chip { order: 1; }
    .identity-name { display: contents; }
  }
  .compact .identity-copy {
    .identity-name { display: flex; width: 100%; }
    .identity-details, .identity-status, .previous-week-title { font-size: var(--ui-font-11, 11px); white-space: normal; }
    .previous-week-title { padding: 0; background: transparent; min-height: 0; }
    .identity-status::before, .previous-week-title::before { content: '·'; margin-right: var(--ui-space-5, 5px); color: var(--desc-color); }
    .identity-id { display: none; }
  }
  .identity-copy > .identity-id, .identity-copy > .identity-id-placeholder { order: 2; }
  .identity-copy .identity-player {
    min-width: 0;
    font-size: var(--ui-font-14, 14px);
  }

  .identity-name,
  .identity-player {
    display: flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    min-width: 0;
  }

  .identity-name.has-previous-week-title {
    flex-wrap: wrap;
    row-gap: var(--ui-space-2, 2px);
  }

  .identity-player {
    max-width: 100%;

    strong {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .previous-week-title[data-rank='2'] {
    --b-chip-fg: var(--leaderboard-silver-fg);
    --b-chip-bg: var(--leaderboard-silver-bg);
    --b-chip-border: var(--leaderboard-silver-border);
  }

  .previous-week-title[data-rank='3'] {
    --b-chip-fg: var(--leaderboard-bronze-fg);
    --b-chip-bg: var(--leaderboard-bronze-bg);
    --b-chip-border: var(--leaderboard-bronze-border);
  }

  .identity-id,
  .identity-id-placeholder,
  .identity-subtitle,
  .identity-details {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.35;
  }

  .identity-id { white-space: nowrap; }
  .identity-main.b_btn { min-height: var(--ui-control-44, 44px); }
</style>
