<template>
  <section class="community-blocked-members">
    <header>
      <h2 v-if="sidebar">
        <BButton
          v-if="items.length && !error"
          type="text"
          class="blocked-members-toggle"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          <SvgIcon :src="icon.settings.privacy" size="17" aria-hidden="true" />
          {{ t('communityChat.blocks.title') }}
          <span class="blocked-count">{{ t('community.feed.blockedCount', { count: items.length }) }}</span>
          <SvgIcon class="blocked-chevron" :src="icon.noteTree.chevron" size="15" aria-hidden="true" />
        </BButton>
        <span v-else class="blocked-members-summary">
          <SvgIcon :src="icon.settings.privacy" size="17" aria-hidden="true" />
          {{ t('communityChat.blocks.title') }}
          <span v-if="empty" class="blocked-count">{{ t('community.feed.blockedCount', { count: 0 }) }}</span>
        </span>
      </h2>
      <h2 v-else>{{ t('communityChat.blocks.title') }}</h2>
    </header>
    <BLoading
      v-if="!sidebar || error || (loading && !returning) || (expanded && !empty)"
      class="community-section-loading"
      :loading="loading && !returning"
      :title="t('common.loading')"
    >
      <p v-if="error" role="alert"
        >{{ t('communityChat.blocks.loadFailed') }} <BButton @click="load()">{{ t('community.feed.retry') }}</BButton></p
      >
      <p v-else-if="empty">{{ t('communityChat.blocks.empty') }}</p>
      <div v-for="item in items" :key="item.id" class="blocked-member-row"
        ><span>{{ item.displayName }}</span
        ><BButton :disabled="loading || Boolean(busy)" @click="unblock(item.id)">{{
          t('communityChat.blocks.unblock')
        }}</BButton></div
      >
    </BLoading>
  </section>
</template>
<script lang="ts">
  import { createRecentPageRead, RESOURCE_ENTRY_MAX_AGE_MS } from '@/utils/recentPageRead';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  const blockEntry = createRecentPageRead<Awaited<ReturnType<typeof getCommunityChatBlocks>>>(RESOURCE_ENTRY_MAX_AGE_MS);
</script>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import {
    getCommunityChatBlocks,
    unblockCommunityChatUser,
    type CommunityChatBlockItem,
  } from '@/api/communityChatApi';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  const props = defineProps<{ revision?: number; sidebar?: boolean }>();
  const emit = defineEmits<{ unblocked: [] }>();
  const { t } = useI18n(),
    user = useUserStore();
  const items = ref<CommunityChatBlockItem[]>([]),
    loading = ref(false),
    error = ref(false),
    busy = ref('');
  const expanded = ref(false);
  watch(() => items.value.length, (count) => {
    if (!count) expanded.value = false;
  });
  let generation = 0;
  const returning = ref(false);
  const empty = computed(() => !error.value && (!loading.value || returning.value) && !items.value.length);
  let refreshAfterUnblock = false;
  async function load(entry = false) {
    const current = ++generation;
    loading.value = true;
    error.value = false;
    try {
      const key = resourceEntryKey(user);
      const recent = entry ? blockEntry.peek(key) : undefined;
      returning.value = Array.isArray(recent?.data?.items);
      if (recent && returning.value) items.value = recent.data.items;
      const result = await blockEntry.read(key, getCommunityChatBlocks, !entry);
      if (!Array.isArray(result.data?.items)) throw new Error('invalid blocks response');
      if (current === generation) items.value = result.data.items;
    } catch {
      if (current === generation) error.value = true;
    } finally {
      if (current === generation) loading.value = false;
    }
  }
  async function unblock(id: string) {
    if (loading.value || busy.value) return;
    const current = generation;
    busy.value = id;
    try {
      await unblockCommunityChatUser(id);
      blockEntry.clear();
      if (current === generation) {
        items.value = items.value.filter((x) => x.id !== id);
        emit('unblocked');
      }
    } catch {
      if (current === generation) error.value = true;
    } finally {
      if (current === generation) {
        busy.value = '';
        if (refreshAfterUnblock) {
          refreshAfterUnblock = false;
          void load();
        }
      }
    }
  }
  watch(
    () => `${user.id}|${user.role}|${user.adminContext?.id || ''}`,
    () => {
      generation++;
      refreshAfterUnblock = false;
      expanded.value = false;
      items.value = [];
      busy.value = '';
      if (user.id && user.role !== 'visitor' && !user.adminContext) void load(true);
    },
    { immediate: true },
  );
  watch(() => props.revision, () => {
    if (busy.value) refreshAfterUnblock = true;
    else void load();
  });
  onBeforeUnmount(() => generation++);
</script>
<style scoped>
  .community-blocked-members {
    padding: var(--ui-space-20, 20px) 0;
    border-top: 1px solid var(--workspace-divider);
  }
  h2 {
    font-size: var(--ui-font-16, 16px);
  }
  .blocked-members-summary,
  .blocked-members-toggle.b_btn {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    width: 100%;
    min-height: var(--ui-control-34, 34px);
    padding: 0;
    gap: var(--ui-space-8, 8px);
    font: inherit;
    color: var(--text-color);
    background: transparent;
  }
  .blocked-members-toggle.b_btn:not(:disabled):hover {
    color: var(--primary-color);
  }
  .blocked-count {
    margin-inline-start: auto;
    color: var(--desc-color);
    font-weight: 400;
    font-size: var(--ui-font-13, 13px);
  }
  .blocked-chevron {
    color: var(--desc-color);
    transform: rotate(-90deg);
  }
  [aria-expanded='true'] .blocked-chevron {
    transform: none;
  }
  .blocked-member-row > span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .blocked-member-row .b_btn {
    flex-shrink: 0;
  }
  .blocked-member-row {
    font-size: var(--ui-font-16, 16px);
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--ui-space-16, 16px);
    padding: var(--ui-space-10, 10px) 0;
  }
  p {
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
  }
</style>

<style scoped>
  .community-section-loading {
    height: auto;
    min-height: var(--ui-layout-100, 100px);
  }
  .community-section-loading[aria-busy='true'] :deep(.b-loading-content) {
    pointer-events: none;
  }
</style>
