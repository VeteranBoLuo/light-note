<template>
  <div v-if="messages.length" class="co-build-conversation" :class="{ 'is-mobile': bookmark.isMobile }">
    <BButton
      v-if="earlierCount"
      type="text"
      class="co-build-fold-button co-build-conversation__earlier"
      :aria-expanded="earlierOpen"
      @click="earlierOpen = !earlierOpen"
      >{{ t('coBuild.detail.earlierReplies', { count: earlierCount }, earlierCount)
      }}<SvgIcon class="co-build-chevron" :src="icon.noteTree.chevron" size="16" aria-hidden="true"
    /></BButton>
    <div
      v-for="(group, part) in groups"
      :key="part"
      :class="part ? undefined : ['co-build-fold', { 'is-open': earlierOpen }]"
    >
      <div>
        <CoBuildMessage
          v-for="item in group"
          :key="item.id"
          class="co-build-conversation__item"
          v-bind="senderOf(item)"
          :content="item.content"
          :time="item.time"
        >
          <BButton
            v-if="removable && item.id !== LEGACY_REPLY_ID"
            type="ghost"
            size="inline"
            icon-only
            class="co-build-conversation__remove"
            :disabled="disabled"
            :aria-label="t('coBuild.admin.deleteReply')"
            @click="emit('remove', item.id)"
          >
            <SvgIcon :src="icon.table_delete" size="15" />
          </BButton>
        </CoBuildMessage>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { FeatureRequestDetail } from '@/api/featureRequestApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { bookmarkStore, useUserStore } from '@/store';
  import CoBuildMessage from './CoBuildMessage.vue';
  import { buildConversation, earlierMessageCount, LEGACY_REPLY_ID, type ConversationMessage } from './coBuildData';

  const props = defineProps<{
    detail: FeatureRequestDetail;
    /** 开发者可以删除写错的内容。 */
    removable: boolean;
    disabled: boolean;
  }>();
  const emit = defineEmits<{ remove: [updateId: string] }>();
  const { t } = useI18n();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const earlierOpen = ref(false);

  const messages = computed(() => buildConversation(props.detail));
  const earlierCount = computed(() => earlierMessageCount(messages.value));
  const groups = computed(() => [
    messages.value.slice(0, earlierCount.value),
    messages.value.slice(earlierCount.value),
  ]);
  watch(
    () => props.detail.id,
    () => (earlierOpen.value = false),
  );

  function senderOf(message: ConversationMessage) {
    if (message.from === 'developer') return { developer: true, name: t('coBuild.detail.developer') };
    return props.detail.viewerIsOwner
      ? { name: t('coBuild.detail.me'), avatar: user.headPicture }
      : { name: t('coBuild.detail.submitter'), avatar: props.detail.submitterAvatar };
  }
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  .co-build-conversation {
    margin-top: var(--ui-space-28, 28px);
  }
  .co-build-conversation__item + .co-build-conversation__item,
  .co-build-fold .co-build-conversation__item {
    margin-top: var(--ui-space-24, 24px);
  }
  .co-build-fold {
    .co-build-fold();
  }
  .co-build-fold .co-build-conversation__item:last-child {
    margin-bottom: var(--ui-space-24, 24px);
  }
  .co-build-fold-button.b_btn {
    .co-build-fold-button();
    gap: var(--ui-space-4, 4px);
    font-size: var(--ui-font-13, 13px);
    font-weight: var(--scene-strong);
  }
  // 与气泡左缘对齐。
  .co-build-conversation__earlier.b_btn {
    margin: calc(0px - var(--ui-space-8, 8px)) 0 var(--ui-space-8, 8px)
      calc(var(--ui-layout-38, 38px) + var(--ui-space-10, 10px));
  }
  .co-build-conversation__remove.b_btn {
    flex: none;
    margin-block: calc(0px - var(--ui-space-4, 4px));
    color: var(--workspace-muted);
  }
  // 桌面平时收起删除按钮，悬停或键盘移到时出现；触屏一直显示。
  @media (hover: hover) and (pointer: fine) {
    .co-build-conversation__remove.b_btn:not(:focus-visible) {
      opacity: 0;
    }
    .co-build-conversation__item:hover .co-build-conversation__remove.b_btn {
      opacity: 1;
    }
  }

  .co-build-conversation.is-mobile {
    margin-top: var(--ui-space-24, 24px);

    .co-build-conversation__earlier.b_btn {
      height: var(--ui-control-44, 44px);
      margin: calc(0px - var(--ui-space-12, 12px)) 0 var(--ui-space-2, 2px) var(--ui-space-38, 38px);
    }
    .co-build-conversation__remove.b_btn {
      margin-block: calc(0px - var(--ui-space-12, 12px));
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .co-build-fold,
    .co-build-chevron {
      transition: none;
    }
  }
</style>
