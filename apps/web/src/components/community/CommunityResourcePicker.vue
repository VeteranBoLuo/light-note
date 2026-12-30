<template>
  <BModal
    :visible="true"
    :title="t(prepared ? 'community.feed.publicPreview' : 'community.feed.addResources')"
    :width="
      prepared?.kind === 'bookmark'
        ? 'min(var(--ui-layout-520, 520px), 94vw)'
        : 'min(var(--ui-layout-720, 720px), 94vw)'
    "
    :show-footer="false"
    :close-disabled="busy"
    :mask-closable="false"
    @close="cancel"
  >
    <section class="snapshot-picker">
      <template v-if="!prepared">
        <p>{{ t('community.feed.resourceLimits') }}</p>
        <ResourcePickerPanel
          :allowed-types="['bookmark', 'note']"
          :filter-items="filterShareable"
          show-search
          :disabled="busy"
          @select="prepare"
          @close="cancel"
        />
        <div v-if="busy" role="status"><BLoading :loading="true" :title="t('community.feed.preparingResource')" /></div>
        <p v-if="error" role="alert" class="snapshot-error">{{ t('community.feed.' + error) }}</p>
        <BButton v-if="pending" :disabled="busy" @click="retry">{{ t('community.feed.retry') }}</BButton>
      </template>
      <template v-else>
        <article class="snapshot-preview">
          <div class="snapshot-label">
            <SvgIcon :src="icon.resource[prepared.kind]" size="16" aria-hidden="true" />
            {{ t(prepared.kind === 'note' ? 'community.feed.resourceNote' : 'community.feed.resourceBookmark') }}
            <span v-if="prepared.kind === 'note'"
              >· {{ t('community.feed.noteCharacters', { count: Array.from(prepared.body).length }) }}</span
            >
            <span v-if="moreBelow">· {{ t('community.feed.scrollPreview') }}</span>
            <strong>{{
              t(prepared.mode === 'public' ? 'community.feed.publicVersion' : 'community.feed.fixedVersion')
            }}</strong>
          </div>
          <h3>{{ prepared.title }}</h3>
          <div
            v-if="prepared.kind === 'note'"
            ref="noteText"
            class="snapshot-text"
            tabindex="0"
            @scroll="measureNote"
            >{{ prepared.body }}</div
          >
          <template v-else>
            <div class="snapshot-url">{{ prepared.url }}</div>
            <div v-if="prepared.description" class="snapshot-text">{{ prepared.description }}</div>
          </template>
        </article>
        <p v-if="prepared.mode === 'public'">{{ t('community.feed.referenceHint') }}</p>
        <p v-else
          >{{ t(props.forComment ? 'community.feed.commentSnapshotConfirm' : 'community.feed.snapshotConfirm') }}
          {{ t('community.feed.copyHint') }}</p
        >
        <div class="snapshot-actions"
          ><BButton @click="chooseAgain">{{ t('community.feed.chooseAgain') }}</BButton
          ><BButton type="primary" @click="add">{{
            t(props.forComment ? 'community.feed.addToComment' : 'community.feed.addSnapshot')
          }}</BButton></div
        >
      </template>
    </section>
  </BModal>
</template>
<script setup lang="ts">
  import { onBeforeUnmount, ref, watch } from 'vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useI18n } from 'vue-i18n';
  import { useUserStore } from '@/store';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import ResourcePickerPanel from '@/components/resourcePicker/ResourcePickerPanel.vue';
  import {
    feedGet,
    feedOperation,
    discardFeedResource,
    type FeedResource,
    type FeedResourceContent,
  } from '@/api/communityFeedApi';
  import { type ResourcePickerItem, resourceItemKey } from '@/composables/useResourcePickerSearch';
  async function filterShareable(items: ResourcePickerItem[]) {
    if (!items.length) return items;
    const result = await feedGet<{ keys: string[] }>('resources/eligible', {
      items: JSON.stringify(items.map(({ type, id }) => ({ type, id }))),
    });
    const keys = new Set(result.keys);
    return items.filter((item) => keys.has(resourceItemKey(item)));
  }
  const props = defineProps<{ forComment?: boolean }>();
  const emit = defineEmits<{ close: []; add: [resource: FeedResource] }>();
  const { t } = useI18n(),
    user = useUserStore();
  const busy = ref(false),
    error = ref(''),
    prepared = ref<FeedResourceContent | null>(null);
  const noteText = ref<HTMLElement | null>(null);
  const moreBelow = ref(false);
  function measureNote() {
    const el = noteText.value;
    moreBelow.value = Boolean(el && el.scrollHeight - el.scrollTop > el.clientHeight + 1);
  }
  watch(
    noteText,
    (el, _, cleanup) => {
      measureNote();
      if (!el || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(measureNote);
      observer.observe(el);
      cleanup(() => observer.disconnect());
    },
    { flush: 'post' },
  );
  const pending = ref<{ type: string; id: string } | null>(null);
  let operation: (() => Promise<FeedResource>) | null = null,
    generation = 0,
    stagedId = '';
  async function prepare(item: { type: string; id: string }) {
    if (busy.value) return;
    discard();
    pending.value = item;
    operation = feedOperation('resources/prepare', { type: item.type, id: item.id });
    await retry();
  }
  async function retry() {
    if (!operation || busy.value) return;
    const current = ++generation;
    busy.value = true;
    error.value = '';
    try {
      const result = await operation();
      if (current !== generation) return;
      stagedId = result.publicId;
      const content = await feedGet<FeedResourceContent>('resources/' + result.publicId);
      if (current === generation) prepared.value = content;
    } catch (e: any) {
      if (current === generation)
        error.value =
          (
            {
              COMMUNITY_RESOURCE_TEXT_ONLY: 'resourceTextOnly',
              COMMUNITY_RESOURCE_TOO_LARGE: 'resourceTooLarge',
              COMMUNITY_RESOURCE_LIMIT: 'resourceLimitReached',
              COMMUNITY_RESOURCE_INVALID_URL: 'resourceInvalidUrl',
              COMMUNITY_RESOURCE_UNAVAILABLE: 'resourceUnavailable',
              COMMUNITY_RESOURCE_EMPTY: 'resourceEmpty',
            } as Record<string, string>
          )[e.code || e.response?.data?.data?.code] || 'resourceAddFailed';
    } finally {
      if (current === generation) busy.value = false;
    }
  }
  function discard() {
    if (stagedId) void discardFeedResource(stagedId).catch(() => {});
    stagedId = '';
  }
  function chooseAgain() {
    discard();
    prepared.value = null;
    pending.value = null;
    operation = null;
    error.value = '';
  }
  function add() {
    if (!prepared.value) return;
    const { body, url, description, ...metadata } = prepared.value;
    stagedId = ''; // Ownership of this staged snapshot passes to the editor draft.
    emit('add', metadata);
    emit('close');
  }
  function cancel() {
    if (!busy.value) emit('close');
  }
  watch(
    () => [user.id, user.role, user.adminContext?.id],
    () => {
      generation++;
      stagedId = '';
      emit('close');
    },
  );
  onBeforeUnmount(() => {
    generation++;
    discard();
  });
</script>
<style scoped>
  .snapshot-picker {
    display: grid;
    gap: var(--ui-space-16, 16px);
  }
  .snapshot-picker > p {
    margin: 0;
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
    line-height: 1.8;
  }
  .snapshot-preview {
    min-width: 0;
    padding-bottom: var(--ui-space-16, 16px);
    border-bottom: 1px solid var(--workspace-border);
  }
  .snapshot-label {
    display: flex;
    gap: var(--ui-space-6, 6px);
    align-items: center;
    flex-wrap: wrap;
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
  }
  .snapshot-label strong {
    margin-inline-start: auto;
    font-weight: 500;
    font-size: var(--ui-font-12, 12px);
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
    border-radius: 6px;
    padding: var(--ui-space-3, 3px) var(--ui-space-8, 8px);
  }
  .snapshot-preview h3 {
    font-size: var(--ui-font-18, 18px);
    line-height: 1.5;
    margin: var(--ui-space-12, 12px) 0 var(--ui-space-8, 8px);
    overflow-wrap: anywhere;
  }
  .snapshot-text,
  .snapshot-url {
    max-height: 38vh;
    overflow: auto;
    overscroll-behavior: contain;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.75;
    font-size: var(--ui-font-14, 14px);
    padding-inline-end: var(--ui-space-8, 8px);
  }
  .snapshot-url {
    color: var(--desc-color);
    max-height: 16vh;
  }
  .snapshot-url + .snapshot-text {
    margin-top: var(--ui-space-8, 8px);
  }
  .snapshot-actions {
    display: flex;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }
  .snapshot-picker .snapshot-error {
    color: var(--danger-color);
  }
</style>
