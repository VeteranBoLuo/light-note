<template>
  <BCard class="showcase services" as="section" padding="0" aria-labelledby="member-service-title">
    <header class="service-intro">
      <h2 id="member-service-title">{{ l('historyOffer') }}</h2>
      <p>{{ l('historyOfferHint') }}</p>
    </header>
    <div class="demos">
      <section v-for="item in items" :key="item.title" :class="item.kind">
        <span class="service-icon" aria-hidden="true">
          <SvgIcon :src="item.icon" color="var(--tone)" :size="23" />
        </span>
        <div>
          <h3>{{ item.title }}</h3>
          <p>{{ item.text }}</p>
        </div>
      </section>
    </div>
    <p class="cost-note">
      <SvgIcon :src="icon.organize.spark" color="var(--pass-gold)" :size="17" aria-hidden="true" />
      {{ l('historySafe') }}
    </p>
    <aside class="future">
      <h3>{{ l('futureLabel') }}<span>{{ l('futureUnavailable') }}</span></h3>
      <ul>
        <li>{{ l('futureBookmarks') }}</li>
        <li>{{ l('futureDuplicates') }}</li>
        <li>{{ l('futureIcons') }}</li>
        <li>{{ l('futureTags') }}</li>
        <li>{{ l('futureOrganizing') }}</li>
        <li>{{ l('futureBackup') }}</li>
      </ul>
    </aside>
  </BCard>
  <BCard
    as="section"
    class="showcase dress"
    :padding="device.isMobile ? '16px' : '22px 24px 23px'"
    radius="var(--ui-space-16, 16px)"
    aria-labelledby="member-showcase-dress"
  >
    <header>
      <div class="heading">
        <h2 id="member-showcase-dress">{{ t('membership.dressTitle') }}</h2>
        <span class="example">{{ t('membership.example') }}</span>
      </div>
      <p>{{ t('membership.dressIntro') }}</p>
    </header>
    <MembershipChatPreview :bubble-id="MEMBER_CHAT_BUBBLE_ID">
      <template #peer>
        <span class="peer">{{ t('membership.chatPeer') }}</span>
      </template>
      <template #own>
        <AvatarFramePreview
          class="own-avatar"
          :src="avatar || icon.communityChat.defaultAvatar"
          :size="dimension(device.isMobile ? 38 : 44, 'layout')"
          frame-id="frame_member_sail"
          pause-when-offscreen
        />
      </template>
    </MembershipChatPreview>
  </BCard>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useServiceText } from './serviceUi';
  import { useI18n } from 'vue-i18n';
  import { MEMBER_CHAT_BUBBLE_ID } from '@lightnote/shared';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { bookmarkStore } from '@/store';
  import icon from '@/config/icon';
  import MembershipChatPreview from './MembershipChatPreview.vue';

  defineProps<{ avatar?: string; personal: boolean }>();
  const { t } = useI18n();
  const { dimension } = useUiDensity();
  const device = bookmarkStore();

  const { l, label } = useServiceText();
  const items = computed(() => [
    { kind: 'tags', title: label('tags'), icon: icon.resource.tag, text: l('historyTagOffer') },
    { kind: 'archive', title: label('archive'), icon: icon.bookmarkManage.snapshot, text: l('saveReadableWebPages') },
    {
      kind: 'health',
      title: label('health'),
      icon: icon.bookmarkManage.healthCheck,
      text: l('checkForBrokenLinksAndRedirectsWeekly'),
    },
  ]);
</script>
<style scoped>
  .showcase {
    grid-column: 1/-1;
    display: grid;
    gap: var(--ui-space-16, 16px);
    overflow-wrap: anywhere;
    min-width: 0;
  }
  .heading,
  h3 {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .heading {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  h2,
  h3,
  p {
    margin: 0;
  }
  h2 {
    font-size: var(--ui-font-18, 18px);
  }
  h3 {
    font-size: var(--ui-font-16, 16px);
  }
  p {
    color: var(--sub-text-color);
    line-height: 1.65;
    font-size: var(--ui-font-13, 13px);
  }
  .services {
    --inset: var(--ui-space-24, 24px);
    gap: 0;
    overflow: hidden;
  }
  .service-intro {
    --paper: #fff9ef;
    padding: var(--ui-space-24, 24px) 42% var(--ui-space-24, 24px) var(--inset);
    background:
      linear-gradient(100deg, var(--paper) 0%, #f9f5fa 54%, transparent 73%),
      url('@/assets/tagSpace/landscape.webp') right center / 45% auto no-repeat, #f9f5fa;
  }
  html[data-theme='night'] .service-intro {
    --paper: #38283b;
    background:
      url('@/assets/tagSpace/directory.webp') right 6% center / 24% auto no-repeat,
      linear-gradient(105deg, var(--paper), #29243e);
  }
  .service-intro h2 {
    font-size: var(--ui-font-21, 21px);
    color: var(--highlight-title);
  }
  .service-intro p {
    margin-top: var(--ui-space-6, 6px);
    color: var(--highlight-hint);
    font-size: var(--ui-font-14, 14px);
  }
  .demos {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    margin-block: var(--ui-space-22, 22px) var(--ui-space-16, 16px);
  }
  .demos section {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-12, 12px);
    padding-inline: var(--inset);
  }
  .demos section + section {
    border-inline-start: 1px solid var(--surface-divider-color);
  }
  .tags {
    --tone: var(--pass-gold);
    --icon-bg: var(--pass-gold-bg);
  }
  .archive {
    --tone: var(--success-color);
    --icon-bg: rgb(30 160 109 / 11%);
  }
  .health {
    --tone: var(--workspace-purple-text);
    --icon-bg: rgb(116 93 231 / 12%);
  }
  .service-icon {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--ui-control-42, 42px);
    height: var(--ui-control-42, 42px);
    border-radius: var(--ui-space-12, 12px);
    background: var(--icon-bg);
  }
  .demos p {
    text-wrap: balance;
    margin-top: var(--ui-space-6, 6px);
    font-size: var(--ui-font-14, 14px);
  }
  .cost-note {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-8, 8px);
    padding: 0 var(--inset) var(--ui-space-18, 18px);
  }
  .cost-note > :first-child {
    margin-top: var(--ui-space-2, 2px);
    flex: none;
  }
  .future {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: var(--ui-space-10, 10px) var(--ui-space-24, 24px);
    background: var(--surface-panel-bg);
    border-top: 1px solid var(--surface-divider-color);
    padding: var(--ui-space-14, 14px) var(--inset);
  }
  .future h3 {
    font-size: var(--ui-font-14, 14px);
  }
  .future span {
    font-size: var(--ui-font-12, 12px);
    color: var(--pass-gold);
    background: var(--pass-gold-bg);
    font-weight: 500;
    padding: var(--ui-space-2, 2px) var(--ui-space-6, 6px);
    border-radius: var(--ui-space-4, 4px);
  }
  .future ul {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px) var(--ui-space-16, 16px);
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--sub-text-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }
  .future li {
    display: flex;
    align-items: baseline;
  }
  .future li::before {
    content: '';
    flex: none;
    position: relative;
    bottom: 0.22em;
    width: var(--ui-space-4, 4px);
    height: var(--ui-space-4, 4px);
    margin-inline-end: var(--ui-space-8, 8px);
    border-radius: 50%;
    background: var(--pass-ring);
  }
  .showcase .chat-preview {
    padding: var(--ui-space-16, 16px);
    border-radius: var(--ui-space-12, 12px);
    background: var(--surface-panel-bg);
  }
  .dress {
    align-items: center;
  }
  .peer {
    display: grid;
    place-items: center;
    width: var(--ui-control-40, 40px);
    height: var(--ui-control-40, 40px);
    border-radius: 50%;
    background: #6361a9;
    color: white;
  }
  .own-avatar {
    flex: none;
  }
  .dress p {
    margin-top: var(--ui-space-6, 6px);
  }
  @media (min-width: 820px) {
    .dress {
      grid-template-columns: 1fr 1.1fr;
    }
  }
  @media (max-width: 900px) {
    .services {
      --inset: var(--ui-space-16, 16px);
    }
    .service-intro h2 {
      font-size: var(--ui-font-18, 18px);
    }
  }
  @media (min-width: 768px) and (max-width: 1030px) {
    .service-intro {
      background-size: auto, auto 100%;
    }
    .future ul {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      flex: 1 1 65%;
    }
  }
  @media (max-width: 767px) {
    .demos {
      grid-template-columns: 1fr;
      gap: var(--ui-space-18, 18px);
      margin-block: var(--ui-space-18, 18px);
    }
    .demos section + section {
      border: 0;
    }
    .demos p {
      margin-top: var(--ui-space-2, 2px);
      font-size: var(--ui-font-13, 13px);
    }
    .service-intro,
    html[data-theme='night'] .service-intro {
      padding: var(--inset);
      background:
        url('@/assets/tagSpace/directory.webp') right top var(--ui-space-8, 8px) / min(40%, var(--ui-layout-132, 132px)) auto no-repeat,
        linear-gradient(110deg, var(--paper), var(--surface-panel-bg));
    }
    .service-intro h2 {
      padding-right: 39%;
    }
    .service-intro p {
      margin-top: var(--ui-space-14, 14px);
      font-size: var(--ui-font-13, 13px);
    }
    .future ul {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      width: 100%;
      column-gap: var(--ui-space-8, 8px);
    }
  }
</style>
