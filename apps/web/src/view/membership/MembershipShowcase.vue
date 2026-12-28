<template>
  <BCard
    as="section"
    class="showcase"
    :padding="device.isMobile ? '18px 14px 16px' : '26px 30px 22px'"
    radius="var(--ui-space-18, 18px)"
    aria-labelledby="member-showcase-check"
  >
    <header>
      <div class="heading">
        <h2 id="member-showcase-check">{{ t('membership.autoCheck') }}</h2>
        <span class="exclusive">
          <SvgIcon :src="icon.growth.crown" size="15" aria-hidden="true" />{{ t('membership.exclusive') }}
        </span>
      </div>
      <p>{{ t('membership.autoCheckIntro') }}</p>
    </header>
    <ul class="steps">
      <li v-for="step in steps" :key="step.title">
        <figure class="demo" :class="{ 'is-archive': step.archive }" role="img" :aria-label="step.label">
          <div
            v-for="item in step.bookmarks"
            :key="item.name"
            class="bookmark"
            :class="{ 'is-broken': item.broken, 'is-open': step.archive }"
          >
            <div class="site">
              <em :style="{ background: item.color }">{{ item.name.slice(0, 1) }}</em>
              <div>
                <b>{{ item.name }}</b>
                <small>{{ item.broken ? t('bookmarkMg.broken') : item.site }}</small>
              </div>
            </div>
            <div v-if="!device.isMobile || step.archive" class="foot">
              <span v-if="!device.isMobile" class="tag">{{ item.tag }}</span>
              <span v-if="step.archive" class="saved">
                <SvgIcon :src="icon.bookmarkManage.snapshot" size="16" />
              </span>
            </div>
            <span v-if="!step.archive" class="mark">
              <SvgIcon :src="item.broken ? icon.organize.priority : icon.organize.check" size="16" />
            </span>
          </div>
          <template v-if="step.archive">
            <span class="arrow"><SvgIcon :src="icon.arrow_right" size="18" /></span>
            <div class="archive">
              <span class="archive-title">
                <SvgIcon :src="icon.bookmarkManage.snapshot" size="14" />{{ t('bookmarkMg.snapshot') }}
              </span>
              <b>{{ camera.name }}</b>
              <p>{{ t('membership.demoArchiveText') }}</p>
            </div>
          </template>
        </figure>
        <div class="step-copy">
          <h3>{{ step.title }}</h3>
          <p>{{ step.text }}</p>
        </div>
      </li>
    </ul>
    <p class="note">{{ t('membership.autoCheckNote') }}</p>
  </BCard>
  <BCard
    as="section"
    class="showcase dress"
    :padding="device.isMobile ? '18px 14px 14px' : '24px 30px'"
    radius="var(--ui-space-18, 18px)"
    aria-labelledby="member-showcase-dress"
  >
    <header>
      <div class="heading">
        <h2 id="member-showcase-dress">{{ t('membership.dressTitle') }}</h2>
        <span class="exclusive">
          <SvgIcon :src="icon.growth.crown" size="15" aria-hidden="true" />{{ t('membership.exclusive') }}
        </span>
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
  import { useI18n } from 'vue-i18n';
  import { MEMBER_CHAT_BUBBLE_ID } from '@lightnote/shared';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import AvatarFramePreview from '@/components/growth/AvatarFramePreview.vue';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { bookmarkStore } from '@/store';
  import icon from '@/config/icon';
  import MembershipChatPreview from './MembershipChatPreview.vue';

  defineProps<{ avatar?: string }>();
  const { t } = useI18n();
  const { dimension } = useUiDensity();
  const device = bookmarkStore();

  // 示例书签照着书签页的卡片画，页面上注明了是示例。
  const coffee = computed(() => ({
    name: t('membership.demoCoffee'),
    tag: t('membership.demoCoffeeTag'),
    site: 'coffee.example',
    color: '#2b7d5a',
    broken: false,
  }));
  const camera = computed(() => ({
    name: t('membership.demoCamera'),
    tag: t('membership.demoCameraTag'),
    site: 'camera.example',
    color: '#a8582c',
    broken: true,
  }));
  const steps = computed(() => [
    {
      title: t('membership.autoCheckEveryWeek'),
      text: t('membership.autoCheckEveryWeekHint'),
      label: t('membership.demoCheckLabel'),
      bookmarks: [coffee.value, camera.value],
      archive: false,
    },
    {
      title: t('membership.autoArchive'),
      text: t('membership.autoArchiveHint'),
      label: t('membership.demoArchiveLabel'),
      bookmarks: [camera.value],
      archive: true,
    },
  ]);
</script>

<style scoped lang="less">
  .showcase {
    // 移动端构建会把 color-mix 换成卡片底色，示例底板用实色才不会和卡片融在一起。
    --demo-from: #d6d5fa;
    --demo-to: #e9e8fc;
    --demo-shadow: 0 6px 18px rgb(40 30 90 / 12%);
    grid-column: 1 / -1;
  }
  html[data-theme='night'] .showcase {
    --demo-from: #3b3e6c;
    --demo-to: #353956;
    --demo-shadow: 0 6px 18px rgb(0 0 0 / 24%);
  }
  p,
  figure {
    margin: 0;
  }
  // 中文只在标点处换行，不把词拆开。
  header p,
  .step-copy p,
  .note {
    color: var(--sub-text-color);
    word-break: keep-all;
    overflow-wrap: anywhere;
  }
  header p {
    margin-top: var(--ui-space-6, 6px);
    font-size: var(--ui-font-14, 14px);
    line-height: 1.7;
  }
  .heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-6, 6px) var(--ui-space-12, 12px);
  }
  h2 {
    margin: 0;
    font-size: var(--ui-font-20, 20px);
    line-height: 1.4;
  }
  .exclusive {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    padding: var(--ui-space-3, 3px) var(--ui-space-10, 10px) var(--ui-space-3, 3px) var(--ui-space-8, 8px);
    border-radius: 99px;
    background: var(--pass-gold-bg);
    color: var(--pass-gold);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
    line-height: 1.5;
  }

  .steps {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-24, 24px);
    margin: var(--ui-space-20, 20px) 0 0;
    padding: 0;
    list-style: none;

    li {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
  }
  .step-copy {
    margin-top: var(--ui-space-14, 14px);

    h3 {
      margin: 0;
      font-size: var(--ui-font-16, 16px);
      line-height: 1.5;
    }
    p {
      margin-top: var(--ui-space-2, 2px);
      font-size: var(--ui-font-13, 13px);
      line-height: 1.65;
    }
  }
  .note {
    margin-top: var(--ui-space-18, 18px);
    padding-top: var(--ui-space-14, 14px);
    border-top: 1px solid var(--surface-divider-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.6;
  }

  .demo {
    display: grid;
    flex: 1 0 auto;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: center;
    gap: var(--ui-space-18, 18px);
    box-sizing: border-box;
    min-height: var(--ui-layout-176, 176px);
    padding: var(--ui-space-24, 24px);
    border-radius: var(--ui-space-14, 14px);
    background: linear-gradient(135deg, var(--demo-from), var(--demo-to));

    &.is-archive {
      grid-template-columns: minmax(0, 1fr) var(--ui-layout-20, 20px) minmax(0, 1.12fr);
      gap: var(--ui-space-10, 10px);
    }
  }
  .bookmark,
  .archive {
    box-sizing: border-box;
    min-width: 0;
    border: 1px solid var(--workspace-border);
    border-radius: var(--ui-space-13, 13px);
    background: var(--card-background);
    box-shadow: var(--demo-shadow);
  }
  .bookmark {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-20, 20px);
    padding: var(--ui-space-14, 14px);

    &.is-broken small {
      color: var(--warning-color);
      font-weight: 600;
    }
    &.is-broken:not(.is-open) {
      border-color: var(--warning-color);
    }
  }
  .site {
    display: flex;
    align-items: center;
    gap: var(--ui-space-9, 9px);
    min-width: 0;

    > div {
      min-width: 0;
    }
    em {
      display: grid;
      flex: none;
      place-items: center;
      width: var(--ui-layout-28, 28px);
      height: var(--ui-layout-28, 28px);
      border-radius: var(--ui-space-8, 8px);
      color: #fff;
      font-size: var(--ui-font-14, 14px);
      font-style: normal;
      font-weight: 700;
    }
    b,
    small {
      display: block;
      line-height: 1.5;
    }
    b {
      font-size: var(--ui-font-14, 14px);
    }
    small {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--sub-text-color);
      font-size: var(--ui-font-12, 12px);
    }
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: var(--ui-layout-25, 25px);
  }
  .tag {
    padding: var(--ui-space-1, 1px) var(--ui-space-8, 8px);
    border: 1px solid var(--chip-tag-border);
    border-radius: 99px;
    background: var(--chip-tag-bg);
    color: var(--chip-tag-fg);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
    line-height: 1.5;
  }
  .saved {
    display: grid;
    place-items: center;
    width: var(--ui-layout-25, 25px);
    height: var(--ui-layout-25, 25px);
    border-radius: var(--ui-space-8, 8px);
    background: var(--workspace-purple-text);
    box-shadow: 0 0 0 4px var(--demo-to);
    color: var(--card-background);
  }
  // 检测结果压在卡片右上角，书签页里没有这个角标。
  .mark {
    position: absolute;
    top: calc(-1 * var(--ui-space-9, 9px));
    right: calc(-1 * var(--ui-space-9, 9px));
    display: grid;
    place-items: center;
    width: var(--ui-layout-24, 24px);
    height: var(--ui-layout-24, 24px);
    box-sizing: border-box;
    border: 2px solid var(--card-background);
    border-radius: 50%;
    background: var(--success-color);
    color: var(--card-background);

    .is-broken > & {
      background: var(--warning-color);
    }
  }
  .arrow {
    display: grid;
    place-items: center;
    color: var(--workspace-purple-text);
  }
  .archive {
    padding: var(--ui-space-11, 11px) var(--ui-space-14, 14px) var(--ui-space-13, 13px);

    b {
      display: block;
      font-size: var(--ui-font-14, 14px);
      line-height: 1.5;
    }
    p {
      margin-top: var(--ui-space-2, 2px);
      color: var(--sub-text-color);
      font-size: var(--ui-font-12, 12px);
      line-height: 1.7;
    }
  }
  .archive-title {
    display: flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    margin-bottom: var(--ui-space-8, 8px);
    padding-bottom: var(--ui-space-7, 7px);
    border-bottom: 1px solid var(--surface-divider-color);
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
  }

  .dress {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
    align-items: center;
    gap: var(--ui-space-32, 32px);
  }
  .peer {
    display: grid;
    flex: none;
    place-items: center;
    width: var(--ui-layout-40, 40px);
    height: var(--ui-layout-40, 40px);
    border-radius: 50%;
    background: #2b7d5a;
    color: #fff;
    font-size: var(--ui-font-15, 15px);
    font-weight: 600;
  }
  .own-avatar {
    flex: none;
  }

  // 宽度不够两张示例并排时，示例在左、说明在右。
  @media (max-width: 1099px) {
    .steps {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--ui-space-16, 16px);

      li {
        display: grid;
        grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
        align-items: center;
        gap: var(--ui-space-24, 24px);
      }
    }
    .step-copy {
      margin-top: 0;
    }
    .demo {
      gap: var(--ui-space-14, 14px);
      padding: var(--ui-space-20, 20px) var(--ui-space-18, 18px);

      &.is-archive {
        grid-template-columns: minmax(0, 1fr) var(--ui-layout-16, 16px) minmax(0, 1fr);
        gap: var(--ui-space-4, 4px);
      }
    }
    .bookmark {
      padding: var(--ui-space-12, 12px);
    }
    .site {
      gap: var(--ui-space-8, 8px);

      em {
        width: var(--ui-layout-24, 24px);
        height: var(--ui-layout-24, 24px);
        font-size: var(--ui-font-12, 12px);
      }
    }
    .dress {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr);
      gap: var(--ui-space-20, 20px);
    }
  }

  .is-mobile .showcase {
    header p {
      font-size: var(--ui-font-13, 13px);
    }
    .steps {
      gap: var(--ui-space-22, 22px);
      margin-top: var(--ui-space-16, 16px);

      li {
        display: block;
      }
    }
    .step-copy {
      margin-top: var(--ui-space-11, 11px);

      h3 {
        font-size: var(--ui-font-15, 15px);
      }
    }
    .note {
      margin-top: var(--ui-space-16, 16px);
      padding-top: var(--ui-space-12, 12px);
    }
    .demo,
    .demo.is-archive {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--ui-space-8, 8px);
      min-height: 0;
      padding: var(--ui-space-12, 12px);
    }
    .bookmark {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      gap: var(--ui-space-8, 8px);
      padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    }
    .mark {
      position: static;
      flex: none;
      border: 0;
    }
    .arrow {
      height: var(--ui-layout-14, 14px);
      transform: rotate(90deg);
    }
    &.dress {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--ui-space-14, 14px);
    }
    .peer {
      width: var(--ui-layout-34, 34px);
      height: var(--ui-layout-34, 34px);
    }
  }
</style>
