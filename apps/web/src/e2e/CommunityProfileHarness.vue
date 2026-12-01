<template>
  <main class="community-profile-harness">
    <h1>社区名片 · 隔离验收</h1>
    <p>仅使用内存示例数据，所有操作均不连接真实后端。</p>
    <BButton @click="visible = true">重新打开名片</BButton>
    <output>{{ events.join(' | ') }}</output>
    <ChatUserProfileModal
      v-model:visible="visible"
      :profile="profile"
      :actions-profile="actionsProfile"
      :authenticated="state !== 'visitor'"
      :is-own="isOwn"
      :loading="loading"
      :error="error"
      :all-achievements="allAchievements"
      :all-achievements-loading="allLoading"
      :all-achievements-error="allError"
      :session-key="sessionKey"
      @retry="retry"
      @navigate="navigate"
      @profile-saved="refreshProfile"
      @login="finish('login')"
      @block="finish('block')"
      @report="finish('report')"
      @load-all-achievements="loadAll"
    />
  </main>
</template>

<script setup lang="ts">
  import { reactive, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import {
    getCommunityChatOwnProfile,
    type CommunityChatAuthorProfile,
    type CommunityChatPublicAchievement,
  } from '@/api/communityChatApi';
  import ChatUserProfileModal from '@/components/communityChat/ChatUserProfileModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { ACHIEVEMENT_VISUALS } from '@/config/achievements';

  const params = new URLSearchParams(location.search);
  const state = params.get('state') || 'member';
  const { locale } = useI18n();
  const english = locale.value === 'en-US';
  const isOwn = ['own', 'own-plain', 'own-empty'].includes(state);
  const decorated = ['own', 'decorated', 'background-only', 'full-moderator'].includes(state);
  const framed = state !== 'background-only' && (decorated || ['framed', 'long', 'moderator'].includes(state));
  const longName = state === 'long' || params.get('long') === '1';
  const novice = ['empty', 'own-empty', 'one'].includes(state);
  const level = framed || params.get('level') === '15' ? 15 : novice ? 1 : 2;
  const count = Math.min(
    3,
    Math.max(
      0,
      Number(
        params.get('count') ??
          (['empty', 'own-empty'].includes(state) ? 0 : state === 'one' ? 1 : framed || state === 'three' ? 3 : 2),
      ),
    ),
  );
  const total = Math.max(
    count,
    Number(params.get('total') ?? (novice || ['two', 'three'].includes(state) ? count : framed ? 34 : 10)),
  );
  const honors = params.get('honors');
  const actionsProfile = reactive({ isOwn, following: params.get('following') === '1' });
  const visible = ref(true);
  const loading = ref(state === 'loading');
  const error = ref(state === 'error');
  const events = ref<string[]>([]);
  const sessionKey = ref(1);
  const allAchievements = ref<CommunityChatPublicAchievement[] | null>(null);
  const allLoading = ref(false);
  const allError = ref(false);
  const featured =
    level === 15
      ? [
          { key: 'join_365', group: 'tenure' },
          { key: 'level_15', group: 'level' },
          { key: 'note_500', group: 'create' },
        ]
      : count === 1
        ? [{ key: 'streak_1', group: 'checkin' }]
        : [
            { key: 'bookmark_50', group: 'create' },
            { key: 'join_7', group: 'tenure' },
            { key: 'streak_1', group: 'checkin' },
          ];
  const achievements = [
    ...featured,
    ...Object.entries(ACHIEVEMENT_VISUALS)
      .filter(([key]) => !featured.some((item) => item.key === key))
      .map(([key, visual]) => ({ key, group: visual.group })),
  ];
  const profile = reactive<CommunityChatAuthorProfile>({
    leaderboardHonors: [
      ...(honors === 'week' || honors === 'both'
        ? [{ board: 'week' as const, rank: 2, range: { start: '2026-12-28', end: '2027-01-04' } }]
        : []),
      ...(honors === 'month' || honors === 'both'
        ? [{ board: 'month' as const, rank: 8, range: { start: '2026-12-01', end: '2027-01-01' } }]
        : []),
    ],
    name: longName
      ? english
        ? 'A very long community nickname for layout review'
        : '认真记录每天新想法与生活片段的社区成员'
      : isOwn
        ? novice
          ? '测试账号 1'
          : '菠萝'
        : '理可 LIKO',
    userPublicId: 'profile-fixture',
    communityId: isOwn ? 'ln_WC84UR' : 'ln_4NP592',
    role:
      state === 'own' || state === 'official'
        ? 'official'
        : ['moderator', 'full-moderator'].includes(state)
          ? 'moderator'
          : 'member',
    avatar: '',
    frameId: framed ? 'frame_celestial' : null,
    frameRarity: framed ? 'legendary' : null,
    level,
    levelName:
      level === 15
        ? english
          ? 'Literary Sage'
          : '文圣'
        : level === 1
          ? english
            ? 'Beginner'
            : '蒙童'
          : english
            ? 'Scholar'
            : '书生',
    title: null,
    backgroundId: decorated ? params.get('art') || 'background_coast' : null,
    bio:
      ['member', 'empty', 'own-empty', 'one', 'background-only'].includes(state) || params.get('bio') === 'empty'
        ? ''
        : english
          ? 'Building Light Note and improving its experience. Ideas and suggestions are welcome.'
          : '轻笺开发者，持续完善产品体验，欢迎交流问题、建议和新想法。',
    communityTenureLabel:
      level === 15
        ? english
          ? 'Joined Light Note about a year ago'
          : '加入轻笺约 1 年'
        : novice
          ? english
            ? 'Joined Light Note less than a month ago'
            : '加入轻笺未满 1 个月'
          : english
            ? 'Joined Light Note about 3 months ago'
            : '加入轻笺约 3 个月',
    achievements: featured.slice(0, count),
    achievementCount: total,
    hasMoreAchievements: total > count,
  });

  function finish(event: string) {
    events.value.push(event);
    visible.value = false;
  }
  function navigate(path: string) {
    finish(`navigate:${path}`);
  }
  async function refreshProfile() {
    const { data } = await getCommunityChatOwnProfile();
    profile.bio = data.bio;
  }
  function retry() {
    error.value = false;
    events.value.push('retry');
  }
  function loadAll() {
    events.value.push('achievements');
    allLoading.value = state === 'achievements-loading';
    allError.value = state === 'achievements-error';
    allAchievements.value = achievements.slice(0, total);
  }
  watch(visible, (open) => {
    if (open) sessionKey.value += 1;
  });
</script>

<style lang="less">
  html,
  body,
  #app {
    margin: 0;
    min-height: 100%;
  }
  body {
    background: var(--background-color);
    color: var(--text-color);
    font-family: var(--app-font-family);
  }
  .community-profile-harness {
    padding: var(--ui-space-24, 24px);
    display: grid;
    justify-items: start;
    gap: var(--ui-space-16, 16px);
  }
</style>
