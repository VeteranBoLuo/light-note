<template>
  <div class="co-build-release-line">
    <RouterLink class="co-build-done" :class="{ 'is-mobile': bookmark.isMobile }" :to="`/co-build/${item.id}`">
      <span class="co-build-done__mark" :class="{ 'is-stopped': item.progressStatus === 'declined' }">
        <SvgIcon :src="item.progressStatus === 'declined' ? icon.coBuild.stopped : icon.filterPanel.check" size="13" />
      </span>
      <span class="co-build-done__title" :class="{ 'has-match': item.matchText }">
        <CoBuildText :text="item.title" />
        <small v-if="item.matchText"
          ><strong v-if="item.matchReply">{{ t('coBuild.replyMatch') }} · </strong
          ><CoBuildText :text="plainText(item.matchText)"
        /></small>
      </span>
      <span v-if="item.sourceType === 'user'" class="co-build-chip" :class="{ 'is-mine': item.viewerIsOwner }">{{
        t(item.viewerIsOwner ? 'coBuild.fromMe' : 'coBuild.fromUser')
      }}</span>
      <span v-if="item.voteCount" class="co-build-done__count" :class="{ 'is-mine': item.viewerVoted }">{{
        item.viewerVoted
          ? t('coBuild.supportedByMe')
          : t('coBuild.supporters', { count: item.voteCount }, item.voteCount)
      }}</span>
    </RouterLink>
    <BButton
      v-if="bookmark.isDesktop && item.progressStatus === 'released' && item.releaseUrl"
      type="text"
      size="inline"
      trailing-chevron
      @click="openRelease(router, item.releaseUrl)"
      >{{ t('coBuild.releaseNotes') }}</BButton
    >
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import CoBuildText from './CoBuildText.vue';
  import { plainText } from './coBuildData';
  import { openRelease } from './coBuildActions';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { RouterLink, useRouter } from 'vue-router';
  import type { FeatureBoardItem } from '@/api/featureRequestApi';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { bookmarkStore } from '@/store';

  defineProps<{ item: FeatureBoardItem }>();
  const { t } = useI18n();
  const router = useRouter();
  const bookmark = bookmarkStore();
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  .co-build-release-line {
    display: flex;
    align-items: center;
    gap: var(--ui-space-16, 16px);
    .b_btn {
      flex: none;
      font-size: var(--ui-font-13, 13px);
    }
  }
  .co-build-done__title.has-match {
    white-space: normal;
    overflow-wrap: anywhere;
    padding-block: var(--ui-space-6, 6px);
    small {
      display: block;
      color: var(--workspace-muted);
      font-size: var(--ui-font-13, 13px);
      font-weight: 400;
    }
  }
  .co-build-done {
    flex: 1;
    min-width: 0;
    .co-build-row-hover(1px calc(0px - var(--ui-space-12, 12px)), 10px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-11, 11px);
    min-height: var(--ui-layout-42, 42px);
    color: var(--workspace-text);
    text-decoration: none;
  }
  .co-build-done:focus-visible {
    outline: none;

    &::before {
      .co-build-focus-ring();
      opacity: 1;
    }
  }
  .co-build-done__mark {
    display: grid;
    flex: none;
    place-items: center;
    width: var(--ui-layout-18, 18px);
    height: var(--ui-layout-18, 18px);
    border-radius: 50%;
    color: #fff;
    background: var(--co-build-released);
  }
  .co-build-done__mark.is-stopped {
    background: var(--co-build-stopped);
  }
  .co-build-done__title {
    min-width: 0;
    overflow: hidden;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .co-build-chip {
    .co-build-chip();
  }
  .co-build-done__count {
    flex: none;
    margin-left: auto;
    padding-left: var(--ui-space-12, 12px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
  }
  .co-build-done__count.is-mine {
    color: var(--workspace-purple-text);
    font-weight: 500;
  }

  // 手机放不下整行标题，改为换行显示；标记、胶囊和人数对齐第一行。
  .co-build-done.is-mobile {
    align-items: flex-start;
    min-height: var(--ui-layout-44, 44px);
    padding: var(--ui-space-9, 9px) 0;
    box-sizing: border-box;
    line-height: var(--ui-layout-22, 22px);

    .co-build-done__mark {
      margin-top: var(--ui-space-2, 2px);
    }
    .co-build-done__title {
      flex: 1;
      overflow-wrap: anywhere;
      white-space: normal;
    }
    .co-build-chip {
      margin-top: var(--ui-space-1, 1px);
    }
    .co-build-done__count {
      padding-left: 0;
    }
  }
</style>
