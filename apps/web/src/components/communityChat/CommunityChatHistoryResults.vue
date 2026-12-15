<template>
  <ul v-if="attachments.length" class="history-results" :class="{ 'history-results--images': kind === 'image' }">
    <li v-for="{ attachment, item } in attachments" :key="attachment.publicId" class="history-results__asset">
      <BButton
        class="history-results__asset-button"
        :class="{
          'history-results__asset-button--image': kind === 'image',
          'is-current': item.publicId === selectedId,
        }"
        :title="t('communityChat.history.locate')"
        :aria-label="t('communityChat.history.locateNamed', { name: attachment.fileName })"
        :aria-description="
          attachment.availability === 'expired' ? t('communityChat.attachment.resourceExpired') : undefined
        "
        :aria-current="item.publicId === selectedId ? 'true' : undefined"
        @click="$emit('locate', item.publicId)"
      >
        <span class="history-results__asset-body" :class="{ 'history-results__thumbnail': kind === 'image' }">
          <img
            v-if="kind === 'image' && attachment.availability === 'available' && attachment.url"
            :src="attachment.url"
            :alt="attachment.fileName"
            loading="lazy"
            decoding="async"
          />
          <template v-else>
            <SvgIcon :src="chatAttachmentIcon(attachment)" :size="kind === 'image' ? 28 : 26" aria-hidden="true" />
            <span class="history-results__copy">
              <strong :title="attachment.fileName">{{ attachment.fileName }}</strong>
              <span class="history-results__file-details">
                <small v-if="attachment.availability === 'expired'">{{
                  t('communityChat.attachment.resourceExpired')
                }}</small>
                <small v-else>{{ chatAttachmentMeta(attachment, t('cloudSpace.other')) }}</small>
                <span v-if="kind === 'file'" class="history-results__asset-meta">
                  <strong :title="author(item)">{{ author(item) }}</strong>
                  <time :datetime="item.createdAt">{{ formatTime(item.createdAt) }}</time>
                </span>
              </span>
            </span>
          </template>
        </span>
        <span class="history-results__asset-end">
          <span v-if="kind === 'image'" class="history-results__asset-meta">
            <strong :title="author(item)">{{ author(item) }}</strong>
            <time :datetime="item.createdAt">{{ formatTime(item.createdAt) }}</time>
          </span>
          <SvgIcon class="history-results__arrow" :src="icon.noteTree.chevron" size="14" aria-hidden="true" />
        </span>
      </BButton>
    </li>
  </ul>
  <ul v-else-if="items.length" class="history-results">
    <li v-for="{ item, link } in entries" :key="item.publicId + (link || '')" class="history-results__entry">
      <BButton
        class="history-results__message"
        :class="{ 'is-current': item.publicId === selectedId }"
        :title="t('communityChat.history.locate')"
        :aria-current="item.publicId === selectedId ? 'true' : undefined"
        @click="$emit('locate', item.publicId)"
      >
        <SvgIcon v-if="link" :src="icon.noteDetail.toolbar.link" size="19" aria-hidden="true" />
        <span class="history-results__copy">
          <span class="history-results__meta">
            <strong>{{ author(item) }}</strong>
            <time :datetime="item.createdAt">{{ formatTime(item.createdAt) }}</time>
          </span>
          <template v-if="link">
            <strong>{{ linkHost(link) }}</strong>
            <span class="history-results__url">{{ link }}</span>
          </template>
          <span v-else class="history-results__snippet">
            <template v-if="hasSnippet(item)"
              >{{ item.snippet.before }}<mark v-if="item.snippet.match">{{ item.snippet.match }}</mark
              >{{ item.snippet.after }}</template
            >
            <template v-else>{{ fallbackSnippet(item) }}</template>
          </span>
        </span>
        <SvgIcon class="history-results__arrow" :src="icon.noteTree.chevron" size="14" aria-hidden="true" />
      </BButton>
    </li>
  </ul>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { CommunityChatHistoryKind, CommunityChatSearchResult } from '@/api/communityChatApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { chatAttachmentIcon, chatAttachmentMeta } from './chatAttachmentPresentation';

  const props = defineProps<{
    items: CommunityChatSearchResult[];
    kind: CommunityChatHistoryKind;
    selectedId: string;
  }>();
  defineEmits<{ locate: [publicId: string] }>();
  const { t, locale } = useI18n();
  const attachments = computed(() => {
    if (props.kind !== 'image' && props.kind !== 'file') return [];
    return props.items.flatMap((item) => (item.attachments || []).map((attachment) => ({ attachment, item })));
  });
  const entries = computed(() =>
    props.items.flatMap<{ item: CommunityChatSearchResult; link?: string }>((item) =>
      props.kind === 'link' ? (item.links || []).map((link) => ({ item, link })) : [{ item }],
    ),
  );
  const formatter = computed(
    () =>
      new Intl.DateTimeFormat(locale.value, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
  );

  const author = (item: CommunityChatSearchResult) => item.authorName || t('communityChat.memberFallback');
  const hasSnippet = ({ snippet }: CommunityChatSearchResult) => snippet.before || snippet.match || snippet.after;

  function formatTime(value: string) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : formatter.value.format(date);
  }

  function linkHost(link: string) {
    return new URL(link).hostname;
  }

  function fallbackSnippet(item: CommunityChatSearchResult) {
    if (item.messageKind === 'sticker') return t('communityChat.history.stickerResult');
    if (item.messageKind === 'poll') return t('communityChat.history.pollResult');
    return item.attachments?.map((attachment) => attachment.fileName).join('、') || '';
  }
</script>

<style scoped>
  .history-results {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .history-results--images {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ui-space-8, 8px);
  }

  .history-results__entry {
    padding-block: var(--ui-space-4, 4px);
    border-bottom: 1px solid var(--workspace-divider);
  }

  .history-results__message.b_btn {
    display: flex;
    width: 100%;
    height: auto;
    min-height: var(--ui-control-40, 40px);
    justify-content: flex-start;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
    border: 1px solid transparent;
    background: transparent;
    color: var(--text-color);
    text-align: start;
    white-space: normal;
    line-height: 1.4;
  }

  .history-results__message.b_btn:hover,
  .history-results__message.b_btn:focus-visible,
  .history-results__asset-button.b_btn:hover,
  .history-results__asset-button.b_btn:focus-visible {
    background: var(--workspace-hover);
  }

  .history-results__asset-button--image.b_btn:hover,
  .history-results__asset-button--image.b_btn:focus-visible {
    background: transparent;
  }

  @media (hover: hover) and (pointer: fine) {
    .history-results__asset-button--image.b_btn:hover {
      border-color: var(--workspace-border);
    }
  }

  .history-results__message.b_btn.is-current,
  .history-results__asset-button.b_btn.is-current {
    border-color: var(--primary-color);
    background: var(--workspace-purple-selected);
  }

  .history-results__arrow {
    margin-inline-start: auto;
    flex: none;
    transform: rotate(-90deg);
  }

  .history-results__copy {
    display: grid;
    min-width: 0;
    gap: var(--ui-space-4, 4px);
  }

  .history-results__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
    overflow-wrap: anywhere;
  }

  .history-results__meta time,
  .history-results__url,
  .history-results__asset-meta,
  .history-results__copy small {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .history-results__snippet,
  .history-results__url {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    overflow: hidden;
    overflow-wrap: anywhere;
    line-height: 1.5;
  }

  .history-results__url {
    -webkit-line-clamp: 2;
  }

  .history-results__snippet mark {
    color: var(--workspace-purple-text);
    background: transparent;
    font-weight: 700;
  }

  .history-results__asset {
    min-width: 0;
    border-bottom: 1px solid var(--workspace-divider);
  }

  .history-results--images .history-results__asset {
    border: none;
  }

  .history-results__asset-button.b_btn {
    display: flex;
    width: 100%;
    height: auto;
    min-height: var(--ui-control-52, 52px);
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-8, 8px);
    border: 1px solid transparent;
    border-radius: var(--ui-space-8, 8px);
    background: transparent;
    text-align: start;
    line-height: 1.35;
  }

  .history-results__asset-button--image.b_btn {
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    gap: 0;
    padding: 0;
    border-color: var(--workspace-divider);
    overflow: hidden;
  }

  .history-results__file-details {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--ui-space-2, 2px) var(--ui-space-8, 8px);
    min-width: 0;
  }

  .history-results__file-details .history-results__asset-meta {
    padding: 0;
  }

  .history-results__asset-body {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    min-width: 0;
  }

  .history-results__thumbnail {
    aspect-ratio: 4 / 3;
    min-height: var(--ui-layout-80, 80px);
    flex-direction: column;
    justify-content: center;
    background: var(--workspace-canvas);
  }

  .history-results__thumbnail .history-results__copy {
    box-sizing: border-box;
    width: 100%;
    padding-inline: var(--ui-space-8, 8px);
    text-align: center;
  }

  .history-results__thumbnail .history-results__file-details {
    justify-content: center;
  }

  .history-results__thumbnail img {
    width: 100%;
    height: 100%;
    min-width: 0;
    object-fit: cover;
  }

  .history-results__asset-end {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-4, 4px);
    color: var(--desc-color);
  }

  .history-results__asset-button--image .history-results__asset-end {
    min-height: var(--ui-control-32, 32px);
    padding-inline: var(--ui-space-8, 8px);
  }

  .history-results__asset-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--ui-space-2, 2px) var(--ui-space-6, 6px);
    min-width: 0;
    padding-block: var(--ui-space-4, 4px);
  }

  .history-results__asset-meta strong,
  .history-results__asset-body strong {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-color);
  }
</style>
