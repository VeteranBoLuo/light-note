<template>
  <BCard
    v-if="showcase"
    as="aside"
    class="member-showcase"
    padding="0"
    radius="18px"
    :aria-label="t('membership.lifetimeLabel')"
  >
    <div class="member-cover">
      <h2><SvgIcon :src="icon.growth.crown" size="21" aria-hidden="true" />{{ t('membership.title') }}</h2>
      <div v-if="active || amount != null" class="member-status">
        <strong>{{ active ? t('membership.active') : '¥' + amount?.toFixed(2) }}</strong>
        · {{ t(active ? 'membership.lifetime' : 'membership.joinOnce') }}
      </div>
    </div>
    <div class="member-details">
      <ul class="member-perks">
        <li>
          <SvgIcon :src="icon.growth.ai" size="18" aria-hidden="true" />
          <span>{{ t(active && aiClaimed != null ? 'membership.todayAi' : 'membership.storeDailyAi') }}</span>
          <strong v-if="active && aiClaimed != null" :class="{ 'is-claimed': aiClaimed }">
            <SvgIcon v-if="aiClaimed" :src="icon.organize.check" size="16" aria-hidden="true" />
            {{
              t(aiClaimed ? 'membership.aiCollected' : 'membership.aiToClaim', {
                amount: memberDailyTokens.toLocaleString(locale),
              })
            }}
          </strong>
          <strong v-else>{{ t('membership.aiReward', { amount: memberDailyTokens.toLocaleString(locale) }) }}</strong>
        </li>
        <li>
          <SvgIcon :src="icon.resource.bookmark" size="18" aria-hidden="true" />
          <span>{{
            t(active && bookmarkLeft != null ? 'membership.todayBookmarks' : 'membership.bookmarkHighlight')
          }}</span>
          <strong v-if="active && bookmarkLeft != null">
            {{ t('membership.bookmarksLeft', { count: bookmarkLeft, total: memberToolLimits.bookmark }) }}
          </strong>
          <strong v-else>{{ t('membership.uses', { count: memberToolLimits.bookmark }) }}</strong>
        </li>
        <li>
          <SvgIcon :src="icon.growth.storage" size="18" aria-hidden="true" />
          <span>{{ t(active ? 'membership.extraSpace' : 'membership.storeStorage') }}</span>
          <strong>{{ memberStorage }} MB</strong>
        </li>
      </ul>
      <RouterLink class="member-entry" to="/membership">
        {{ t(active ? 'membership.openCenter' : 'membership.seePerks') }}
        <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
      </RouterLink>
    </div>
  </BCard>
  <RouterLink v-else class="member-entry member-entry--compact" to="/membership">
    <SvgIcon :src="icon.growth.crown" size="16" aria-hidden="true" />
    {{ t(active ? 'membership.lifetimeLabel' : 'membership.seePerks') }}
    <SvgIcon :src="icon.arrow_right" size="14" aria-hidden="true" />
  </RouterLink>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { memberDailyTokens, memberStorage, memberToolLimits } from './membershipBenefits';

  defineProps<{
    showcase?: boolean;
    active?: boolean;
    amount?: number | null;
    aiClaimed?: boolean | null;
    bookmarkLeft?: number;
  }>();
  const { t, locale } = useI18n();
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .member-showcase {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    flex: auto;
  }
  .member-cover {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
    gap: .ui-space(9px) [];
    flex: none;
    aspect-ratio: 3.05;
    min-height: min-content;
    padding: .ui-space(14px) [] .ui-space(22px) [];
    box-sizing: border-box;
    color: #ffedcb;
    background:
      linear-gradient(90deg, #1e102536, transparent 85%),
      #261325 url('@/assets/profile-backgrounds/member-sail.webp') center / cover;
    h2 {
      display: flex;
      align-items: center;
      gap: .ui-space(8px) [];
      max-width: 75%;
      margin: 0;
      font:
        600 var(--ui-font-21, 21px)/1.4 'Songti SC',
        'Noto Serif SC',
        serif;
      > :first-child {
        flex: none;
      }
    }
  }
  .member-status {
    font-size: .ui-font(12px) [];
    line-height: 1.5;
  }
  .member-details {
    flex: auto;
    display: flex;
    flex-direction: column;
    padding-inline: .ui-space(22px) [];
  }
  .member-perks {
    flex: auto;
    display: grid;
    align-content: space-evenly;
    gap: .ui-space(10px) [];
    padding-block: .ui-space(13px) [];
    padding-inline: 0;
    margin: 0;
    border-bottom: 1px solid var(--surface-divider-color);
    list-style: none;
    font-size: .ui-font(14px) [];
    line-height: 1.5;
    min-height: .ui-layout(140px) [];
    box-sizing: border-box;
    li {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) fit-content(55%);
      align-items: center;
      gap: .ui-space(9px) [];
      > :first-child {
        color: var(--workspace-purple-text);
      }
    }
    .is-claimed {
      display: inline-flex;
      align-items: center;
      gap: .ui-space(3px) [];
      color: var(--success-color);
      font-size: .ui-font(13px) [];
    }
    strong {
      text-align: end;
      font-weight: 600;
    }
  }
  .member-showcase .member-entry {
    justify-content: flex-start;
    min-height: .ui-control(50px) [];
    margin-inline: calc(-1 * .ui-space(8px) []);
    padding-inline: .ui-space(8px) [];
    border: none;
    font-size: .ui-font(14px) [];
    background: transparent;
    > :last-child {
      flex: none;
    }
    &:focus-visible {
      outline: 2px solid var(--focus-ring-color);
      outline-offset: calc(-1 * .ui-space(3px) []);
    }
    @media (prefers-reduced-motion: no-preference) {
      transition: color 160ms ease;
      > :last-child {
        transition: transform 160ms ease;
      }
    }
    @media (hover: hover) and (pointer: fine) {
      &:hover {
        color: color-mix(in srgb, var(--workspace-purple-text) 72%, var(--text-color));
      }
      &:hover > :last-child {
        color: var(--workspace-purple-text);
        transform: translateX(.ui-space(3px) []);
      }
    }
    &:active {
      color: var(--text-color);
    }
  }
  @media (max-height: 680px) {
    .member-cover {
      aspect-ratio: 3.34;
    }
    .member-showcase .member-entry {
      min-height: .ui-control(44px) [];
    }
  }
  .is-tablet .member-showcase {
    flex-direction: row;
    .member-cover {
      flex: 0 0 42%;
      justify-content: flex-end;
      aspect-ratio: auto;
      background-position:
        center,
        82% center;
      background-image:
        linear-gradient(0deg, #1c0b24eb, transparent 85%), url('@/assets/profile-backgrounds/member-sail.webp');
      padding: .ui-space(12px) [];
      h2 {
        font-size: .ui-font(16px) [];
        max-width: 100%;
      }
    }
    .member-details {
      padding-inline: .ui-space(12px) [];
    }
    .member-perks {
      font-size: .ui-font(13px) [];
      min-height: .ui-layout(120px) [];
    }
  }
  .is-mobile .member-cover h2 {
    font-size: .ui-font(19px) [];
  }
  .is-mobile .member-showcase,
  .is-tablet .member-showcase {
    .member-entry {
      min-height: .ui-control(48px) [];
    }
  }
  .member-entry {
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-6, 6px);
    min-height: var(--ui-control-36, 36px);
    padding: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color);
    border-radius: var(--ui-space-8, 8px);
    color: var(--workspace-purple-text);
    background: var(--surface-card-bg);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
    text-decoration: none;
  }
  .member-entry--compact:hover {
    background: var(--workspace-purple-selected);
    border-color: var(--workspace-purple-stat);
  }
  @media (pointer: coarse) {
    .member-entry {
      min-height: var(--ui-control-44, 44px);
    }
  }
</style>
