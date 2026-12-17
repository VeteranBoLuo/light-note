<template>
  <section class="review-card" :aria-label="t('assistant.reviewTitle')">
    <div class="review-heading">
      <strong>{{
        t(
          card.choice
            ? 'assistant.whichItem'
            : choosingList ? 'assistant.changeList' : editing
              ? 'assistant.editDraft'
              : retry
                ? 'assistant.remaining'
                : card.previewOnly
                  ? 'assistant.previewDraft'
                  : 'assistant.reviewTitle',
        )
      }}</strong>
      <span
        v-if="!replying && !card.choice && !editing && !choosingList && !retry && multiple && !card.previewOnly"
        class="count"
      >
        {{ t('assistant.reviewCount', { n: form.selected.length, total: eligible.length }) }}
      </span>
    </div>
    <template v-if="expired">
      <p role="status">{{ t('assistant.cardExpired') }}</p>
      <BButton type="soft" :disabled="busy" @click="emit('refresh')">{{ t('assistant.check') }}</BButton>
    </template>
    <template v-else-if="card.choice">
      <p role="status">{{
        card.choice.title === null
          ? t('assistant.whichRemove')
          : t('assistant.whichRename', { title: card.choice.title })
      }}</p>
      <div v-for="item in candidates" :key="item.id" class="item">
        <div class="info">
          <span class="kind">{{ candidateLabel(item) }}</span>
          <strong
            ><bdi>{{ item.title }}</bdi></strong
          >
          <small v-if="item.kind === 'todo' && item.list"
            ><bdi>{{ item.list.name }}</bdi> · {{ item.list.id }}</small
          >
          <small v-if="item.kind === 'bookmark' && item.title !== item.url">{{ item.url }}</small>
        </div>
        <small v-if="saved(item)">{{ t('assistant.saveStatus.duplicate') }}</small>
        <small v-else-if="item.title === card.choice.title">{{ t('assistant.sameTitle') }}</small>
        <BButton
          v-else
          type="soft"
          size="small"
          :disabled="busy"
          :aria-label="t('assistant.chooseItem') + ' ' + candidateLabel(item) + ' ' + item.title"
          @click="choose({ action: 'revise', targetId: item.id })"
          >{{ t('assistant.chooseItem') }}</BButton
        >
      </div>
      <footer>
        <BButton type="text" :disabled="busy" @click="choose({ action: 'revise', targetId: 'cancel' })">{{
          t('assistant.discardRevision')
        }}</BButton>
      </footer>
    </template>
    <template v-else-if="choosingList && choosingList.kind === 'todo'">
      <strong
        >#{{ choosingList.position }} · <bdi>{{ choosingList.title }}</bdi></strong
      >
      <AssistantSources
        lists-only
        :policy-revision="policyRevision"
        :selected="[]"
        :allow-file="false"
        :destination="{ id: choosingList.list?.id, busy }"
        @picked="(source) => source.kind === 'list' && setDestination(source.id)"
        @close="listItem = ''"
      />
      <BButton v-if="choosingList.list" type="text" :disabled="busy" @click="setDestination(null)">{{
        t('assistant.clearList')
      }}</BButton>
    </template>
    <template v-else-if="reminder && (reschedule || form.newTime !== undefined)">
      <p>{{ card.items[0].title }}</p>
      <p class="meta">{{
        t('assistant.originalReminder', {
          time: reminder.local.slice(0, 16),
          zone: reminder.timezone,
          offset: reminder.offset,
        })
      }}</p>
      <BInput
        v-model:value="form.newTime"
        :aria-label="t('assistant.changeTime')"
        :placeholder="t('assistant.timeExample')"
        :disabled="busy"
        autocomplete="off"
      />
      <p class="meta">{{ t('assistant.timeHint', { date: reminder.local.slice(0, 10) }) }}</p>
      <footer>
        <BButton v-if="!reschedule" type="text" :disabled="busy" @click="form.newTime = undefined">{{
          t('assistant.discard')
        }}</BButton>
        <BButton
          type="primary"
          :disabled="busy || !timeInput"
          @click="choose({ action: 'revise', itemId: card.items[0].id, reminderQuote: timeInput })"
          >{{ t('assistant.updateDraft') }}</BButton
        >
      </footer>
    </template>
    <template v-else-if="editing">
      <p>{{ t('assistant.' + editing.kind) }} · {{ editing.title }}</p>
      <BInput
        v-model:value="form.title"
        :aria-label="t('assistant.draftTitle')"
        :aria-invalid="titleExcess > 0"
        :disabled="busy"
        autocomplete="off"
      />
      <div v-if="titleExcess > 0" role="alert" class="length-error">{{
        t('assistant.overLimit', { n: titleExcess })
      }}</div>
      <div v-if="editing.shortenLimit && editing.title === form.title" class="shorten">
        <small>{{ t('assistant.shortenCost', { n: editing.shortenLimit }) }}</small>
        <BButton
          size="small"
          type="soft"
          :disabled="busy"
          @click="choose({ action: 'revise_ai', itemId: editing.id, personalTokenLimit: editing.shortenLimit })"
          >{{ t('assistant.shortenTitle') }}</BButton
        >
      </div>
      <p class="meta">{{ t('assistant.editHint') }}</p>
      <footer>
        <BButton type="text" :disabled="busy" @click="form.editing = ''">{{ t('assistant.discard') }}</BButton>
        <BButton
          type="primary"
          :disabled="busy || titleExcess > 0 || !form.title.trim() || form.title.trim() === editing.title"
          @click="choose({ action: 'revise', itemId: editing.id, title: form.title.trim() })"
          >{{ t('assistant.updateDraft') }}</BButton
        >
      </footer>
    </template>
    <template v-else>
      <small v-if="replying">{{ t('assistant.editHint') }}</small>
      <small v-if="card.emptyGroup">{{
        t(card.emptyGroup === 'todos' ? 'assistant.noMyTodos' : 'assistant.noNewLinks')
      }}</small>
      <small v-if="card.previewOnly">{{ t('assistant.previewHint') }}</small>
      <small v-else-if="inferred">{{ t('assistant.extractedHint') }}</small>
      <small v-if="card.items.length > 1 && !retry && !replying && !card.previewOnly">{{
        t('assistant.partialHint')
      }}</small>
      <div v-for="item in card.items" :key="item.id" class="item">
        <BCheckbox
          v-if="!replying && !retry && multiple && !card.previewOnly"
          controlled
          :checked="form.selected.includes(item.id)"
          :aria-label="item.position + ' · ' + t('assistant.' + item.kind) + ' ' + item.title"
          :disabled="busy || saved(item)"
          @update:checked="toggle(item, $event)"
        />
        <div class="info">
          <span class="kind">#{{ item.position }} · {{ t('assistant.' + item.kind) }}</span>
          <strong
            ><bdi>{{ item.title }}</bdi></strong
          >
          <small v-if="item.beforeTitle" class="evidence" role="status">
            <template v-if="item.beforeTitle === item.title">{{ t('assistant.titleUnchanged') }}</template>
            <template v-else>
              {{ t('assistant.titleBefore', { title: item.beforeTitle }) }}
              <BButton
                v-if="!retry && !replying"
                type="text"
                size="small"
                :disabled="busy"
                @click="choose({ action: 'revise', itemId: item.id, title: item.beforeTitle })"
                >{{ t('assistant.restoreTitle') }}</BButton
              >
            </template>
          </small>
          <template v-if="item.kind === 'bookmark'">
            <small v-if="item.source === 'file'">{{ t('assistant.fileLink') }}</small>
            <small v-else-if="item.source">{{ t('assistant.noteLink', { n: item.source }) }}</small>
            <small v-if="item.title !== item.url">{{ item.url }}</small>
            <small v-if="item.count > 1">{{ t('assistant.repeated', { n: item.count }) }}</small>
            <small v-if="item.similar">{{ t('assistant.similar') }}</small>
          </template>
          <template v-else-if="item.reminder">
            <small>{{
              t('assistant.originalReminder', {
                time: item.reminder.local.slice(0, 16),
                zone: item.reminder.timezone,
                offset: item.reminder.offset,
              })
            }}</small>
            <BButton v-if="!retry && !replying" type="text" size="small" :disabled="busy" @click="edit(item)">{{
              t('assistant.changeTitle')
            }}</BButton>
            <BButton v-if="!retry && !replying" type="text" size="small" :disabled="busy" @click="form.newTime = ''">{{
              t('assistant.changeTime')
            }}</BButton>
          </template>
          <small v-else-if="item.evidence" class="evidence"
            >{{ t('assistant.assigneeSelf') }} ·
            {{
              item.evidence.source ? t('assistant.noteQuote', { n: item.evidence.source }) : t('assistant.messageQuote')
            }}
            · <bdi>{{ item.evidence.quote }}</bdi></small
          >
          <small v-else-if="item.dueAt">
            {{ t('assistant.draftDeadline', { time: item.dueAt.slice(0, 16), zone: item.timezone }) }}
          </small>
          <small v-else>{{ t('assistant.noTime') }}</small>
          <small v-if="item.kind === 'todo'" class="destination">
            <span
              >{{ t('assistant.lists') }} · <bdi>{{ item.list?.name ?? t('assistant.unassigned') }}</bdi></span
            >
            <BButton
              v-if="!retry && !replying"
              size="small"
              type="text"
              :disabled="busy"
              :aria-label="t('assistant.changeList') + ' #' + item.position"
              @click="listItem = item.id"
              >{{ t('assistant.changeList') }}</BButton
            >
            <small v-if="item.list" :title="item.list.id">{{
              item.list.id.length > 12 ? item.list.id.slice(0, 4) + '…' + item.list.id.slice(-6) : item.list.id
            }}</small>
          </small>
        </div>
        <small v-if="saved(item)">{{ t('assistant.saveStatus.duplicate') }}</small>
        <BButton
          v-else-if="!replying && !retry && (item.kind === 'bookmark' || !item.reminder)"
          type="text"
          size="small"
          :disabled="busy"
          :aria-label="t('assistant.changeTitle') + ' ' + item.title"
          @click="edit(item)"
          >{{ t('assistant.changeTitle') }}</BButton
        >
      </div>
      <footer v-if="!replying">
        <BButton v-if="!retry" type="text" :disabled="busy" @click="form.instruction = ''">{{
          t('assistant.replyDraft')
        }}</BButton>
        <BButton v-if="!retry" type="text" :disabled="busy" @click="choose({ action: 'reject' })">{{
          t('assistant.cancelDraft')
        }}</BButton>
        <BButton v-if="retry" type="primary" :disabled="busy" @click="choose({ action: 'retry_save' })">{{
          t('assistant.continueSaving', { n: card.items.length })
        }}</BButton>
        <BButton
          v-else-if="card.previewOnly"
          type="soft"
          :disabled="busy"
          @click="choose({ action: 'revise', enableSelection: true })"
          >{{ t('assistant.startSelection') }}</BButton
        >
        <BButton
          v-else
          type="primary"
          :disabled="busy || !selection.length"
          @click="choose({ action: 'approve', selectedIds: selection })"
          >{{
            t(
              !multiple
                ? 'assistant.createOne'
                : selection.length
                  ? 'assistant.approveSelected'
                  : 'assistant.selectFirst',
              { n: selection.length },
            )
          }}</BButton
        >
      </footer>
    </template>
  </section>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import AssistantSources from './AssistantSources.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import {
    assistantTextLimits,
    type Review,
    type ReviewAction,
    type ReviewForm,
    type ReviewItem,
  } from '@/api/assistantStatus';
  const { t } = useI18n();
  const props = defineProps<{
    card: Review;
    policyRevision: number;
    retry: boolean;
    busy: boolean;
    reschedule: boolean;
  }>();
  const form = defineModel<ReviewForm>({ required: true });
  const titleExcess = computed(() => form.value.title.length - assistantTextLimits.title);
  const emit = defineEmits<{ decide: [action: ReviewAction, decisionId: string]; refresh: [] }>();
  const replying = computed(() => form.value.instruction !== undefined);
  const candidates = computed(() => props.card.items.filter((item) => props.card.choice?.targetIds.includes(item.id)));
  function candidateLabel(item: ReviewItem) {
    const n = props.card.items.slice(0, item.position).filter((i) => i.kind === item.kind).length;
    return t('assistant.groupPosition', { position: item.position, kind: t('assistant.' + item.kind), n });
  }
  const reminder = computed(() => {
    const item = props.card.items[0];
    return item?.kind === 'todo' ? item.reminder : undefined;
  });
  const timeInput = computed(() => {
    const text = form.value.newTime?.trim() ?? '';
    return /^(?:\d{4}-\d{2}-\d{2} )?(?:[01]?\d|2[0-3]):[0-5]\d(?: ?[+-]\d{2}:[0-5]\d)?$/.test(text) ? text : '';
  });
  const saved = (item: ReviewItem) => item.kind === 'bookmark' && item.saved;
  const eligible = computed(() => props.card.items.filter((i) => !saved(i)));
  const inferred = computed(() => props.card.items.some((i) => i.kind === 'todo' && i.evidence));
  const multiple = computed(
    () =>
      props.card.requireSelection ||
      inferred.value ||
      props.card.items.length > 1 ||
      props.card.items.some((i) => i.kind === 'bookmark' && (i.count > 1 || i.source)),
  );
  const selection = computed(() =>
    eligible.value.filter((i) => !multiple.value || form.value.selected.includes(i.id)).map((i) => i.id),
  );
  const editing = computed(() => !props.retry && eligible.value.find((i) => i.id === form.value.editing));
  const listItem = ref('');
  const choosingList = computed(() =>
    props.retry ? undefined : eligible.value.find((item) => item.id === listItem.value && item.kind === 'todo'),
  );
  function setDestination(listId: string | null) {
    const item = choosingList.value;
    if (item && item.kind === 'todo' && (item.list?.id ?? null) !== listId)
      choose({ action: 'revise', itemId: item.id, listId });
  }
  const expired = ref(false);
  watch(expired, (value) => {
    if (value && replying.value) form.value.instruction = undefined;
  });
  watch(
    () => props.card.expiresAt,
    (end, _, cleanup) => {
      const left = end - Date.now();
      expired.value = left <= 0;
      if (left > 0) {
        const timer = setTimeout(() => {
          expired.value = true;
        }, left);
        cleanup(() => clearTimeout(timer));
      }
    },
    { immediate: true },
  );
  function toggle(item: ReviewItem, checked: boolean) {
    if (props.busy || saved(item)) return;
    const next = new Set(form.value.selected);
    if (checked) next.add(item.id);
    else next.delete(item.id);
    form.value = { ...form.value, selected: [...next] };
  }
  function edit(item: ReviewItem) {
    form.value = { ...form.value, editing: item.id, title: item.title };
  }
  function choose(action: ReviewAction) {
    if (props.busy) return;
    if (Date.now() >= props.card.expiresAt) {
      expired.value = true;
      return;
    }
    emit('decide', action, props.card.decisionId);
  }
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .review-card {
    margin-top: .ui-space(12px) [];
    background: var(--surface-card-bg);
    border: 1px solid var(--surface-border-color);
    border-radius: 14px;
    padding: .ui-space(14px) [];
    line-height: 1.55;
    overflow-wrap: anywhere;
  }
  .shorten,
  .review-heading,
  .item,
  footer {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
  }
  .review-heading,
  footer {
    flex-wrap: wrap;
    justify-content: space-between;
  }
  .review-heading {
    padding-bottom: .ui-space(10px) [];
  }
  .count,
  .kind {
    color: var(--button-soft-fg);
    font-size: .ui-font(12px) [];
  }
  .count {
    background: var(--button-soft-bg);
    padding: .ui-space(4px) [] .ui-space(8px) [];
    border-radius: 8px;
  }
  .kind {
    margin-right: .ui-space(8px) [];
  }
  .item,
  footer {
    border-top: 1px solid var(--surface-divider-color);
  }
  .item {
    padding: .ui-space(12px) [] 0;
    :deep(.b_btn) {
      flex-shrink: 0;
    }
  }
  .item :deep(.b-checkbox) {
    flex: none;
    align-self: stretch;
    padding-right: .ui-space(4px) [];
  }
  .item :deep(.b-checkbox:focus-visible) {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }
  .info {
    flex: 1;
    min-width: 0;
  }
  .evidence {
    margin-top: .ui-space(6px) [];
    padding-left: .ui-space(8px) [];
    border-left: 2px solid var(--surface-divider-color);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .shorten {
    margin-top: .ui-space(8px) [];
    small {
      flex: 1;
      margin: 0;
    }
    :deep(.b_btn) {
      flex-shrink: 0;
    }
  }
  .destination,
  .review-card > strong,
  .info {
    overflow-wrap: anywhere;
  }
  .review-card :deep(.choices) {
    height: auto;
    max-height: .ui-layout(320px) [];
  }
  .info strong {
    font-weight: 600;
  }
  small,
  .meta {
    display: block;
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
  }
  p {
    margin: 0 0 .ui-space(10px) [];
  }
  .meta,
  small {
    margin-top: .ui-space(4px) [];
  }
  footer {
    padding-top: .ui-space(12px) [];
  }
  footer .b_btn:last-child {
    margin-left: auto;
    max-width: 100%;
    height: auto;
    min-height: .ui-control(36px) [];
    white-space: normal;
  }
</style>
