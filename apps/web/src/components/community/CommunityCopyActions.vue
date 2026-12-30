<template>
  <div v-if="!item.isOwn" class="copy-actions" :class="{ 'is-detail': detail }">
    <template v-if="item.saved && !item.saved.inTrash && item.kind === 'bookmark' && actions.added === item.publicId">
      <BButton
        type="text"
        tone="muted"
        class="copy-confirmed"
        :title="t('publicResources.detail.openCopy')"
        @click="actions.save(item)"
      >
        <SvgIcon :src="icon.organize.check" size="16" />
        <span role="status">{{ t('community.feed.copySaved') }}</span>
      </BButton>
      <BButton type="text" @click="actions.tags(item.saved.id)">{{ t('community.feed.addTags') }}</BButton>
      <BButton type="text" @click="actions.edit(item.saved.id)">{{ t('community.feed.edit') }}</BButton>
    </template>
    <BButton
      v-else
      :type="item.saved ? (detail ? 'secondary' : 'text') : detail ? 'primary' : 'soft'"
      :tone="item.saved ? 'muted' : undefined"
      :loading="actions.saving === item.publicId"
      :disabled="Boolean(actions.saving && !item.saved)"
      :title="item.saved && !item.saved.inTrash ? t('publicResources.detail.openCopy') : undefined"
      @click="actions.save(item)"
    >
      <SvgIcon
        v-if="!item.saved?.inTrash"
        :src="item.saved ? icon.organize.check : item.kind === 'bookmark' ? icon.todoWorkspace.star : icon.common.plus"
        size="16"
      />
      {{ t(label) }}
    </BButton>
  </div>
  <span v-else class="copy-own">{{ t('community.feed.original') }}</span>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { FeedPublication } from '@/api/communityFeedApi';
  import type { CommunityDiscovery } from '@/composables/useCommunityDiscovery';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  const props = defineProps<{ item: FeedPublication; actions: CommunityDiscovery; detail?: boolean }>();
  const { t } = useI18n();
  const label = computed(() => {
    const { saved, kind } = props.item;
    if (saved?.inTrash) return 'publicResources.openTrash';
    if (kind === 'bookmark') return saved ? 'community.feed.collected' : 'community.feed.collect';
    return saved ? 'publicResources.saved' : 'community.feed.keepNote';
  });
</script>
<style scoped lang="less">
  .copy-actions,
  .copy-confirmed {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px);
  }
  .copy-actions .b_btn {
    font-size: var(--ui-font-13, 13px);
    padding-inline: var(--ui-space-10, 10px);
    gap: var(--ui-space-5, 5px);
  }
  .copy-actions.is-detail > .b_btn:only-child {
    padding-inline: var(--ui-space-16, 16px);
    font-size: var(--ui-font-14, 14px);
  }
  .copy-confirmed,
  .copy-own {
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
  }
  @media (max-width: 767px) {
    .copy-actions {
      gap: var(--ui-space-4, 4px);
    }
    .copy-actions .b_btn {
      padding-inline: var(--ui-space-8, 8px);
      min-height: var(--ui-control-44, 44px);
    }
  }
</style>
