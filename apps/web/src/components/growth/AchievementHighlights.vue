<template>
  <section v-if="item" class="showcase">
    <div class="copy">
      <span class="caption">{{
        t(
          item.claimable
            ? 'growth.achFilterClaimable'
            : item.unlocked
              ? 'growth.recentUnlockedTitle'
              : 'growth.nearestAchievementTitle',
        )
      }}</span>
      <h2>{{ t('growth.achName.' + item.key) }}</h2>
      <p>{{ achievementCondition(item, t) }}</p>
      <p v-if="!item.unlocked">{{ Math.min(item.cur, item.target) }} / {{ item.target }}</p>
      <p v-else-if="item.unlockedAt">{{ formatDate(item.unlockedAt) }}</p>
      <footer>
        <BButton
          size="small"
          v-if="item.claimable && item.unlocked"
          :loading="claimingKey === item.key"
          :disabled="readOnly || !!claimingKey"
          @click="emit('claim', item.key)"
          >{{ t(item.frameId ? 'growth.achClaimWithFrame' : 'growth.achClaim', { n: item.reward }) }}</BButton
        >
        <BButton size="small" type="text" trailing-chevron @click="emit('select', item)">{{
          t('growth.guide.details')
        }}</BButton>
      </footer>
    </div>
    <div class="scene">
      <BButton
        size="small"
        v-if="selection.length > 1"
        icon-only
        :aria-label="t('growth.guide.previous')"
        @click="move(-1)"
        ><SvgIcon :src="icon.arrow_left" size="16"
      /></BButton>
      <BButton type="text" class="medal" :aria-label="t('growth.achName.' + item.key)" @click="emit('select', item)">
        <AchievementEmblem
          :key="item.key"
          :achievement-key="item.key"
          :group="item.group"
          :size="dimension(100, 'layout')"
          :animated="animated && item.unlocked"
        />
      </BButton>
      <BButton size="small" v-if="selection.length > 1" icon-only :aria-label="t('growth.guide.next')" @click="move(1)"
        ><SvgIcon :src="icon.arrow_right" size="16"
      /></BButton>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { achievementCondition, rankAchievements } from '@/utils/growthOverview';
  import type { Achievement } from '@/composables/useGrowth';
  import AchievementEmblem from './AchievementEmblem.vue';
  const props = defineProps<{
    achievements: Achievement[];
    animated?: boolean;
    readOnly?: boolean;
    claimingKey?: string | null;
  }>();
  const emit = defineEmits<{ select: [achievement: Achievement]; claim: [key: string] }>();
  const { t, locale } = useI18n();
  const { dimension } = useUiDensity();
  const selectedKey = ref('');
  const selection = computed(() => {
    const { recent, near } = rankAchievements(props.achievements);
    const candidates = [...props.achievements.filter((a) => a.claimable && a.unlocked), ...recent, ...near];
    return [...new Map(candidates.map((item) => [item.key, item])).values()];
  });
  const item = computed(() => selection.value.find((a) => a.key === selectedKey.value) || selection.value[0]);
  function move(delta: number) {
    const list = selection.value;
    selectedKey.value = list[(list.indexOf(item.value) + delta + list.length) % list.length].key;
  }
  function formatDate(value: string) {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleDateString(locale.value) : '';
  }
</script>
<style scoped lang="less">
  .showcase {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(var(--ui-layout-174, 174px), 42%);
    align-items: center;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-14, 14px) var(--ui-space-20, 20px);
    border-radius: 16px;
    box-sizing: border-box;
    min-height: var(--ui-layout-168, 168px);
    color: #fff;
    background:
      linear-gradient(100deg, #242047 0%, rgba(53, 42, 111, 0.88) 45%, rgba(46, 32, 92, 0.52)),
      url('@/assets/profile-backgrounds/fountain.webp') center/cover;
    .copy {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .caption {
      display: inline-block;
      padding: var(--ui-space-3, 3px) var(--ui-space-8, 8px);
      background: #ffdb8426;
      color: #ffe1a1;
      border-radius: 8px;
      font-size: var(--ui-font-13, 13px);
    }
    h2 {
      font-size: var(--ui-font-21, 21px);
      margin: var(--ui-space-4, 4px) 0;
    }
    p {
      display: inline;
      margin: 0;
      margin-right: var(--ui-space-8, 8px);
      font-size: var(--ui-font-13, 13px);
      color: #eeeaff;
    }
    footer {
      display: flex;
      align-items: center;
      gap: var(--ui-space-12, 12px);
      flex-wrap: wrap;
      margin-top: var(--ui-space-8, 8px);
    }
    footer .b_btn {
      background: #ffdc99;
      border-color: transparent;
      color: #422c24;
    }
    footer .b_btn.text_btn {
      background: transparent;
      color: #fff;
    }
  }
  .scene {
    display: flex;
    position: relative;
    align-items: center;
    justify-content: space-evenly;
    background: radial-gradient(ellipse closest-side, #ffce7890, transparent);
    &:before {
      content: '';
      position: absolute;
      bottom: 0;
      width: 52%;
      height: 18%;
      border: 2px solid #ffdd95;
      border-radius: 50%;
      background: #ffc3714d;
      box-shadow: 0 0 22px #ffce78;
      pointer-events: none;
    }
    .b_btn {
      color: white;
      background: #ffffff22;
      border-color: #ffffff44;
    }
    .b_btn:hover {
      background: #ffffff44;
    }
    .medal.b_btn {
      height: auto;
      background: transparent;
      border: 0;
      padding: 0;
      position: relative;
      filter: drop-shadow(0 6px 14px #26174166);
    }
  }
</style>
