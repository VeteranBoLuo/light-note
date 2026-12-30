<template>
  <aside class="streak-reward" :aria-label="t('growth.leaderboard.streakTitle')">
    <header v-if="mobile">
      <SvgIcon :src="icon.growth.crown" size="19" aria-hidden="true" />
      <strong>{{ t('growth.leaderboard.streakTitle') }}</strong>
    </header>
    <section v-for="item in items" :key="item.key">
      <div class="goal">
        <AchievementEmblem :achievement-key="item.key" :size="dimension(32, 'layout')" :animated="animated" />
        <strong>{{ t('growth.achName.' + item.key) }}</strong>
        <BButton
          type="text" size="inline" trailing-chevron aria-haspopup="dialog"
          :aria-label="t('growth.leaderboard.viewStreak') + ' · ' + t('growth.achName.' + item.key)"
          @click="selected = item.key; open = true"
        >
          {{ t('growth.leaderboard.viewStreak') }}
        </BButton>
      </div>
      <div class="condition">
        <span>{{ item.frameId ? t('growth.achDesc.' + item.key) : t('growth.leaderboard.streakGoal') }}</span>
        <span v-if="item.frameId && !item.unlocked">{{ t('growth.leaderboard.bestPodiumRun', { n: item.cur, target: item.target }) }}</span>
      </div>
      <div class="reward">
        <AvatarFramePreview
          v-if="item.frameId"
          :frame-id="item.frameId"
          :size="dimension(mobile ? 36 : 32, 'layout')"
          :src="portrait"
          :animated="animated"
          pause-when-offscreen
        />
        <SummitPreview v-else />
        <div>
          <strong>{{ t('growth.leaderboard.streakReward', { n: item.reward }) }}</strong>
          <span v-if="item.frameId">{{ t('growth.leaderboard.epicFrame') }} · {{ t('growth.shopItems.' + item.frameId + '.name') }}</span>
          <span v-else>{{ t('growth.leaderboard.permanentBubble') }}</span>
        </div>
      </div>
      <BButton
        v-if="item.claimable" size="inline" type="primary"
        :loading="claimingKey === item.key" :disabled="readOnly || !!claimingKey"
        @click="emit('claim', item.key)"
      >
        {{ t('growth.leaderboard.receive') }}
      </BButton>
      <BChip v-else-if="item.claimed" tone="success">{{ t('growth.leaderboard.received') }}</BChip>
      <InlineReceipt v-if="!open && result?.key === item.key" v-model="result" />
    </section>
    <AchievementDetail
      v-if="detail"
      v-model:visible="open"
      v-model:result="result"
      :sheet="mobile"
      :detail="detail"
      :animated="animated"
      :claiming-key="claimingKey"
      :read-only="readOnly"
      @claim="emit('claim', $event)"
    />
  </aside>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { renderBuiltinAvatar } from '@/config/builtinAvatars';
  import AchievementDetail from '../AchievementDetail.vue';
  import InlineReceipt, { type Receipt } from '@/components/base/InlineReceipt.vue';
  import { useI18n } from 'vue-i18n';
  import type { Achievement } from '@/composables/useGrowth';
  import AchievementEmblem from '../AchievementEmblem.vue';
  import AvatarFramePreview from '../AvatarFramePreview.vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import SummitPreview from '../SummitPreview.vue';
  const props = defineProps<{
    items: Achievement[];
    avatar?: string;
    claimingKey: string | null;
    mobile: boolean;
    animated: boolean;
    readOnly: boolean;
  }>();
  const result = defineModel<(Receipt & { key: string }) | null>('result', { default: null });
  const fallback = ref(icon.navigation.user);
  const portrait = computed(() => props.avatar && props.avatar !== icon.navigation.user ? props.avatar : fallback.value);
  watch(() => props.avatar, async avatar => {
    if (!avatar || avatar === icon.navigation.user) {
      fallback.value = await renderBuiltinAvatar('moon-reader').catch(() => icon.navigation.user);
    }
  }, { immediate: true });
  const open = ref(false);
  const selected = ref('');
  const detail = computed(() => props.items.find(item => item.key === selected.value));
  const emit = defineEmits<{ claim: [key: string] }>();
  const { dimension } = useUiDensity();
  const { t } = useI18n();
</script>
<style scoped lang="less">
  @import (reference) '../mobile.less';
  .streak-reward {
    display: flex;
    flex-direction: column;
    gap: .ui-space(12px)[];
    margin-top: .ui-space(12px)[];
    padding-top: .ui-space(10px)[];
    border-top: 1px solid var(--workspace-border);
    font-size: .ui-font(12px)[];
    color: var(--desc-color);
    header, .reward, .goal, .condition {
      display: flex;
      width: 100%;
      align-items: center;
      gap: .ui-space(8px)[];
      flex-wrap: wrap;
    }
    header {
      color: var(--workspace-purple-text);
      strong { font-size: .ui-font(16px)[]; }
    }
    section {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: .ui-space(4px)[];
    }
    section + section {
      border-top: 1px solid var(--workspace-border);
      padding-top: .ui-space(12px)[];
    }
    .condition {
      justify-content: space-between;
      row-gap: .ui-space(2px)[];
      span + span { color: var(--workspace-purple-text); }
    }
    .goal .b_btn { padding: 0; margin-inline-start: auto; font-size: .ui-font(12px)[]; }
    .reward { gap: .ui-space(12px)[]; padding-top: .ui-space(4px)[]; }
    .reward > div:last-child { flex: 1 1 .ui-layout(112px)[]; display: grid; gap: .ui-space(4px)[]; }
    strong { color: var(--text-color); font-size: .ui-font(14px)[]; }
    .summit-preview { font-size: .ui-font(14px)[]; padding-block: .ui-space(7px)[]; }
  }
  .is-mobile .streak-reward {
    .mobile-card();
    margin-top: 0;
    section { gap: .ui-space(8px)[]; }
    .b_btn { min-height: .ui-control(32px)[]; }
  }
</style>
