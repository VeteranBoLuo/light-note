<template>
  <section
    v-if="showCard"
    class="daily-review"
    :class="{
      'daily-review--desk': desk,
      'daily-review--compact': !displayAll && !showCompletedDesktop && (isTerminal || compact),
      'daily-review--line': inline && !displayAll,
      'daily-review--summary': compact && !inline && !isTerminal,
      'daily-review--all': displayAll,
      'daily-review--completed-desktop': showCompletedDesktop,
    }"
    :aria-label="t('growth.dailyReviewTitle')"
    :aria-busy="loading || Boolean(actionKey) || undefined"
  >
    <div v-if="inline && !displayAll" class="daily-review__line">
      <span v-if="isCompleted && !error && !actionError" class="daily-review__line-completed" role="status">
        <SvgIcon :src="icon.message.success" size="17" aria-hidden="true" />
        {{ t(allAvailableItemsReviewed ? 'growth.dailyReviewDoneShort' : 'growth.dailyReviewHandledShort') }}
      </span>
      <template v-else>
        <span class="daily-review__line-label"
          >{{ t('growth.dailyReviewTitle') }}
          <span v-if="review && !isEmpty"> · {{ progress.done }}/{{ progress.total }}</span>
        </span>
        <BButton v-if="error && !review" size="small" :loading="loading" @click="retryLoad">
          {{ t('common.retry') }}
        </BButton>
        <BButton
          v-else
          class="daily-review__start"
          type="text"
          trailing-chevron
          size="small"
          :loading="loading || Boolean(actionKey)"
          :disabled="!review"
          @click="openDetails"
        >
          {{ t(error || actionError ? 'growth.dailyReviewCheckStatus' : 'growth.dailyReviewStart') }}
        </BButton>
      </template>
    </div>
    <template v-else-if="isTerminal && !displayAll && !showCompletedDesktop">
      <div class="daily-review__compact-state" :class="isSkipped ? 'is-skipped' : 'is-completed'" role="status">
        <span class="daily-review__state-icon" :class="isSkipped ? 'is-skipped' : 'is-success'" aria-hidden="true">
          <SvgIcon :src="isSkipped ? icon.noteTemplate.review : icon.message.success" size="19" />
        </span>
        <div class="daily-review__compact-copy">
          <div class="daily-review__title-row">
            <strong>{{
              isSkipped ? t('growth.dailyReviewSkippedTitle') : t('growth.dailyReviewCompletedTitle')
            }}</strong>
            <BChip v-if="readOnly" tone="neutral">{{ t('growth.dailyReviewReadOnly') }}</BChip>
            <BChip v-if="completionRewardExp > 0" class="daily-review__reward" tone="success">
              {{ t('growth.dailyReviewRewardGranted', { exp: completionRewardExp }) }}
            </BChip>
            <BChip v-else-if="completionRewardSettled" class="daily-review__reward" tone="neutral">
              {{ t('growth.dailyReviewRewardCapReached') }}
            </BChip>
          </div>
          <span>{{ terminalDescription }}</span>
        </div>
        <time class="daily-review__date" :datetime="review?.date || undefined">{{ reviewDateLabel }}</time>
        <BButton v-if="compact && orderedItems.length" size="small" @click="openDetails">
          {{ t('growth.dailyReviewViewDetails') }}
        </BButton>
        <BButton
          v-else-if="isSkipped && !readOnly && orderedItems.length"
          size="small"
          :loading="Boolean(actionKey)"
          @click="openDetails"
        >
          {{ t('growth.dailyReviewStart') }}
        </BButton>
      </div>
    </template>

    <template v-else>
      <header v-if="desk" class="desk-review-head">
        <SvgIcon :src="icon.noteTemplate.review" size="17" aria-hidden="true" />
        <strong>{{ t('growth.dailyReviewTitle') }}</strong>
        <span v-if="progress.total">{{ progress.done }} / {{ progress.total }}</span>
        <BButton
          v-if="pendingItems.length > 1"
          type="text"
          tone="muted"
          size="small"
          :disabled="Boolean(actionKey)"
          @click="showNext"
        >
          {{ t('growth.dailyReviewChange') }}
          <SvgIcon :src="icon.infrastructure.refresh" size="14" aria-hidden="true" />
        </BButton>
        <BButton
          v-if="currentItem"
          icon-only
          type="text"
          size="small"
          :aria-label="t('growth.dailyReviewViewDetails')"
          @click="openDetails"
        >
          <SvgIcon :src="icon.common.more" size="16" />
        </BButton>
      </header>
      <header v-else class="daily-review__header">
        <span v-if="!displayAll" class="daily-review__title-icon" aria-hidden="true">
          <SvgIcon :src="icon.noteTemplate.review" size="21" />
        </span>
        <div class="daily-review__heading">
          <div class="daily-review__title-row">
            <h2 v-if="!displayAll">{{ t('growth.dailyReviewTitle') }}</h2>
            <BChip v-if="readOnly" tone="neutral">{{ t('growth.dailyReviewReadOnly') }}</BChip>
            <BChip v-if="(displayAll || showCompletedDesktop) && completionRewardExp > 0" class="daily-review__reward" tone="success">
              {{ t('growth.dailyReviewRewardGranted', { exp: completionRewardExp }) }}
            </BChip>
            <BChip v-else-if="(displayAll || showCompletedDesktop) && completionRewardSettled" class="daily-review__reward" tone="neutral">
              {{ t('growth.dailyReviewRewardCapReached') }}
            </BChip>
            <BChip v-else-if="canEarnReward" class="daily-review__reward-preview" tone="neutral">
              {{ t('growth.dailyReviewRewardPreview', { exp: configuredRewardExp }) }}
            </BChip>
          </div>
          <p>{{ t('growth.dailyReviewSubtitle') }}</p>
        </div>
        <time class="daily-review__date" :datetime="review?.date || undefined">{{ reviewDateLabel }}</time>
      </header>
    </template>

    <div v-if="error && review && !inline" class="daily-review__notice is-stale" role="status">
      <span>{{ t('growth.dailyReviewStale') }}</span>
      <BButton size="small" :loading="loading" @click="retryLoad">{{ t('common.retry') }}</BButton>
    </div>

    <div v-if="actionError && review && !inline" class="daily-review__notice is-action-error" role="alert">
      <span>
        <strong>{{ t('growth.dailyReviewSyncFailedTitle') }}</strong>
        {{ syncFailureDesc }}
      </span>
      <BButton size="small" :loading="actionKey === 'retry'" :disabled="Boolean(actionKey)" @click="retryAction">
        {{ t('growth.dailyReviewRetrySync') }}
      </BButton>
    </div>

    <template v-if="displayAll || showCompletedDesktop">
      <div v-if="loading && !review" class="daily-review__loading">
        <BLoading delayed inline :loading="true" :title="t('growth.dailyReviewLoading')" />
      </div>

      <div v-else-if="error && !review" class="daily-review__state daily-review__state--error" role="alert">
        <span class="daily-review__state-icon is-error" aria-hidden="true">
          <SvgIcon :src="icon.message.error" size="19" />
        </span>
        <div>
          <strong>{{ t('growth.dailyReviewLoadFailedTitle') }}</strong>
          <span>{{ t('growth.dailyReviewLoadFailedDesc') }}</span>
        </div>
        <BButton class="daily-review__retry" size="small" :loading="loading" @click="retryLoad">
          {{ t('common.retry') }}
        </BButton>
      </div>

      <div v-else-if="isEmpty" class="daily-review__state daily-review__state--empty">
        <span class="daily-review__state-icon is-empty" aria-hidden="true">
          <SvgIcon :src="icon.noteDetail.history" size="21" />
        </span>
        <div>
          <strong>{{ t('growth.dailyReviewEmptyTitle') }}</strong>
          <span>{{ t('growth.dailyReviewEmptyDesc') }}</span>
        </div>
      </div>

      <template v-else>
        <div class="daily-review__progress-row daily-review__progress-row--all">
          <span>{{ t('growth.dailyReviewProgress', { done: progress.done, total: progress.total }) }}</span>
          <BProgress
            class="daily-review__progress"
            size="small"
            :percent="progressPercent"
            :aria-label="t('growth.dailyReviewProgress', { done: progress.done, total: progress.total })"
          />
        </div>

        <p v-if="showCompletedDesktop" class="daily-review__completion-summary" role="status">
          <strong>{{ t(allAvailableItemsReviewed ? 'growth.dailyReviewCompletedTitle' : 'growth.dailyReviewHandledShort') }}</strong>
          <span>{{ terminalDescription }}</span>
        </p>
        <div class="daily-review__all-list">
          <article
            v-for="item in orderedItems"
            :key="item.id"
            class="daily-review__all-item"
            :class="[`is-${item.resourceType}`, { 'is-reviewed': isItemReviewed(item) }]"
          >
            <span class="daily-review__resource-icon" aria-hidden="true">
              <SvgIcon :src="itemIcon(item)" size="20" />
            </span>
            <div class="daily-review__item-main">
              <div class="daily-review__item-meta">
                <BChip :tone="item.resourceType">{{ itemTypeLabel(item) }}</BChip>
                <time v-if="itemDateIso(item)" :datetime="itemDateIso(item)">{{ itemDateText(item) }}</time>
              </div>
              <h3>{{ item.title || t('growth.dailyReviewUntitled') }}</h3>
              <p class="daily-review__reason">{{ itemReason(item) }}</p>
            </div>
            <BButton
              v-if="item.action === 'pending'"
              class="daily-review__open"
              size="small"
              :loading="actionKey === actionId(item, 'open')"
              :disabled="!canOpen(item) || Boolean(actionKey)"
              :title="canOpen(item) ? '' : t('growth.dailyReviewUnavailable')"
              @click="openItem(item)"
            >
              {{ t('growth.dailyReviewOpen') }}
            </BButton>
            <BChip v-else :tone="isItemReviewed(item) ? 'success' : 'neutral'">
              {{ itemActionLabel(item) }}
            </BChip>
          </article>
        </div>
      </template>
    </template>

    <template v-else-if="compact && !inline && !isTerminal">
      <div v-if="desk && loading && !review" class="desk-review-item is-pending" role="status" :aria-label="t('growth.dailyReviewLoading')">
        <strong><i class="desk-bone"></i></strong><span><i class="desk-bone"></i></span>
      </div>
      <div v-else-if="loading && !review" class="daily-review__summary-state" role="status">
        <BLoading delayed inline :loading="true" :title="t('growth.dailyReviewLoading')" />
      </div>
      <div v-else-if="error && !review" class="daily-review__summary-state is-error" role="alert">
        <span>{{ t('growth.dailyReviewLoadFailedDesc') }}</span>
        <BButton size="small" :loading="loading" @click="retryLoad">{{ t('common.retry') }}</BButton>
      </div>
      <div v-else-if="isEmpty" class="daily-review__summary-state">
        <span>{{ t('growth.dailyReviewEmptyDesc') }}</span>
      </div>
      <div v-else-if="desk && currentItem" class="desk-review-item">
        <strong :title="currentItem.title">{{ currentItem.title || t('growth.dailyReviewUntitled') }}</strong>
        <span>{{ itemTypeLabel(currentItem) }} · {{ itemReason(currentItem) }}</span>
        <BButton
          type="text"
          size="small"
          trailing-chevron
          :loading="actionKey === actionId(currentItem, 'open')"
          :disabled="!canOpen(currentItem) || Boolean(actionKey)"
          :title="canOpen(currentItem) ? '' : t('growth.dailyReviewUnavailable')"
          @click="openItem(currentItem)"
        >
          {{ t('growth.dailyReviewOpen') }}
        </BButton>
      </div>
      <div v-else-if="currentItem" class="daily-review__summary-body">
        <div class="daily-review__summary-progress">
          <span>{{ t('growth.dailyReviewProgress', { done: progress.done, total: progress.total }) }}</span>
          <BProgress size="small" :percent="progressPercent"
            :aria-label="t('growth.dailyReviewProgress', { done: progress.done, total: progress.total })" />
        </div>
        <div class="daily-review__summary-action">
          <span>{{ t('growth.dailyReviewOpenDetailsHint') }}</span>
          <BButton type="primary" size="small" @click="openDetails">{{ t('growth.dailyReviewStart') }}</BButton>
        </div>
      </div>
    </template>

    <template v-else-if="!isTerminal && !compact">
      <div v-if="loading && !review" class="daily-review__loading">
        <BLoading delayed inline :loading="true" :title="t('growth.dailyReviewLoading')" />
      </div>

      <div v-else-if="error && !review" class="daily-review__state daily-review__state--error" role="alert">
        <span class="daily-review__state-icon is-error" aria-hidden="true">
          <SvgIcon :src="icon.message.error" size="19" />
        </span>
        <div>
          <strong>{{ t('growth.dailyReviewLoadFailedTitle') }}</strong>
          <span>{{ t('growth.dailyReviewLoadFailedDesc') }}</span>
        </div>
        <BButton class="daily-review__retry" size="small" :loading="loading" @click="retryLoad">
          {{ t('common.retry') }}
        </BButton>
      </div>

      <div v-else-if="isEmpty" class="daily-review__state daily-review__state--empty">
        <span class="daily-review__state-icon is-empty" aria-hidden="true">
          <SvgIcon :src="icon.noteDetail.history" size="21" />
        </span>
        <div>
          <strong>{{ t('growth.dailyReviewEmptyTitle') }}</strong>
          <span>{{ t('growth.dailyReviewEmptyDesc') }}</span>
        </div>
      </div>

      <template v-else-if="currentItem">
        <div class="daily-review__progress-row">
          <span>{{ t('growth.dailyReviewProgress', { done: progress.done, total: progress.total }) }}</span>
          <BProgress
            class="daily-review__progress"
            size="small"
            :percent="progressPercent"
            :aria-label="t('growth.dailyReviewProgress', { done: progress.done, total: progress.total })"
          />
        </div>

        <article
          :key="currentItem.id"
          class="daily-review__item"
          :class="`is-${currentItem.resourceType}`"
          aria-live="polite"
        >
          <span class="daily-review__resource-icon" aria-hidden="true">
            <SvgIcon :src="itemIcon(currentItem)" size="22" />
          </span>
          <div class="daily-review__item-main">
            <div class="daily-review__item-meta">
              <BChip :tone="currentItem.resourceType">{{ itemTypeLabel(currentItem) }}</BChip>
              <time v-if="currentItemDate" :datetime="currentItemDate.iso">{{ itemDateLabel(currentItemDate) }}</time>
            </div>
            <h3>{{ currentItem.title || t('growth.dailyReviewUntitled') }}</h3>
            <p class="daily-review__reason">{{ itemReason(currentItem) }}</p>
          </div>
          <div class="daily-review__primary-actions">
            <BButton
              type="primary"
              class="daily-review__open"
              :loading="actionKey === actionId(currentItem, 'open')"
              :disabled="!canOpen(currentItem) || Boolean(actionKey)"
              :title="canOpen(currentItem) ? '' : t('growth.dailyReviewUnavailable')"
              @click="openItem(currentItem)"
            >
              {{ t('growth.dailyReviewOpen') }}
              <SvgIcon :src="icon.arrow_right" size="15" aria-hidden="true" />
            </BButton>
          </div>
        </article>

        <footer class="daily-review__footer">
          <div class="daily-review__position" aria-live="polite">
            <span class="daily-review__position-dot" aria-hidden="true"></span>
            {{
              t('growth.dailyReviewPosition', {
                current: currentPosition,
                total: progress.total,
              })
            }}
          </div>
          <div class="daily-review__actions">
            <BButton
              v-if="pendingItems.length > 1"
              class="daily-review__next"
              size="small"
              :disabled="Boolean(actionKey)"
              @click="showNext"
            >
              <SvgIcon :src="icon.infrastructure.refresh" size="14" aria-hidden="true" />
              {{ t('growth.dailyReviewChange') }}
            </BButton>
            <BActionMenu
              v-if="!readOnly"
              :items="moreActions"
              placement="bottom-right"
              :disabled="Boolean(actionKey)"
              :aria-label="t('growth.dailyReviewMoreActions')"
              @select="handleMoreAction"
            >
              <BButton
                class="daily-review__more"
                size="small"
                :disabled="Boolean(actionKey)"
                :aria-label="t('growth.dailyReviewMoreActions')"
                :title="t('growth.dailyReviewMoreActions')"
              >
                <SvgIcon :src="icon.common.more" size="17" aria-hidden="true" />
              </BButton>
            </BActionMenu>
          </div>
        </footer>
      </template>
    </template>
  </section>

  <BModal
    v-if="compact"
    v-model:visible="detailsVisible"
    :title="t('growth.dailyReviewTitle')"
    :show-footer="false"
    width="var(--ui-layout-860, 860px)"
    content-class="daily-review-modal__content"
  >
    <DailyReviewCard v-if="detailsVisible" :read-only="readOnly" display-all />
  </BModal>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert.ts';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import type { BActionMenuItem } from '@/components/base/BasicComponents/actionMenu.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { recordOperation } from '@/api/commonApi.ts';
  import type {
    DailyReviewItem,
    DailyReviewItemWriteAction,
    DailyReviewMutationResponse,
  } from '@/api/dailyReviewApi.ts';
  import { useDailyReview } from '@/composables/useDailyReview.ts';
  import icon from '@/config/icon.ts';
  import { useUserStore } from '@/store';
  import { openBookmarkUrl } from '@/utils/openBookmark.ts';
  import { resolveResourceRoute } from '@/utils/resourceNavigation.ts';

  defineOptions({ name: 'DailyReviewCard' });

  const props = withDefaults(defineProps<{ desk?: boolean; readOnly?: boolean; compact?: boolean; inline?: boolean; displayAll?: boolean }>(), {
    readOnly: false,
    compact: false,
    inline: false,
    displayAll: false,
  });
  const { t, locale } = useI18n();
  const router = useRouter();
  const user = useUserStore();
  const readOnly = computed(() => props.readOnly || Boolean(user.adminContext));
  const {
    review,
    loading,
    error,
    actionError,
    failedAction,
    loadDailyReview,
    actOnItem,
    actOnToday,
    retryFailedAction,
  } = useDailyReview();
  const currentIndex = ref(0);
  const actionKey = ref('');
  const detailsVisible = ref(false);
  const inline = computed(() => props.inline);
  const compact = computed(() => props.compact);
  const displayAll = computed(() => props.displayAll);

  const identityKey = computed(() =>
    [
      user.id || 'visitor',
      user.role || 'visitor',
      user.adminContext?.id || '',
      user.adminContext?.subjectUserId || '',
      user.adminContext?.mode || '',
      readOnly.value ? 'readonly' : 'writable',
      String(user.preferences?.dailyReviewEnabled !== false),
    ].join('|'),
  );
  const isVisitor = computed(() => user.role === 'visitor' || Boolean(review.value?.isVisitor));
  const progress = computed(() => review.value?.progress || { done: 0, total: 0, pending: 0 });
  const orderedItems = computed(() => [...(review.value?.items || [])].sort((a, b) => a.slot - b.slot));
  const pendingItems = computed(() => orderedItems.value.filter((item) => item.action === 'pending'));
  const currentItem = computed(() => {
    const count = pendingItems.value.length;
    return count ? pendingItems.value[currentIndex.value % count] || null : null;
  });
  const currentItemDate = computed(() => (currentItem.value ? itemCalendarDate(currentItem.value) : null));
  const currentPosition = computed(() => {
    if (!currentItem.value || !progress.value.total) return 0;
    const index = orderedItems.value.findIndex((item) => item.id === currentItem.value?.id);
    return Math.min(Math.max(index + 1, 1), progress.value.total);
  });
  const isEmpty = computed(() => review.value?.session?.status === 'empty');
  const isCompleted = computed(() => review.value?.session?.status === 'completed');
  const showCompletedDesktop = computed(() => isCompleted.value && !compact.value && !inline.value && !displayAll.value);
  const isSkipped = computed(() => review.value?.session?.status === 'skipped');
  const isTerminal = computed(() => isCompleted.value || isSkipped.value);
  const configuredRewardExp = computed(() => Math.max(0, Number(review.value?.session?.reward?.rewardExp || 0)));
  const completionRewardSettled = computed(() => isCompleted.value && Boolean(review.value?.session?.reward?.settled));
  const completionRewardExp = computed(() =>
    completionRewardSettled.value ? Math.max(0, Number(review.value?.session?.reward?.grantedExp || 0)) : 0,
  );
  const allAvailableItemsReviewed = computed(
    () =>
      orderedItems.value.length > 0 &&
      orderedItems.value.every((item) => item.action === 'opened' || item.action === 'opened_tag_space'),
  );
  const canEarnReward = computed(
    () =>
      !isTerminal.value &&
      configuredRewardExp.value > 0 &&
      !review.value?.session?.reward?.settled &&
      orderedItems.value.length > 0 &&
      orderedItems.value.every(
        (item) => item.action === 'pending' || item.action === 'opened' || item.action === 'opened_tag_space',
      ),
  );
  const terminalDescription = computed(() => {
    if (isSkipped.value) return t('growth.dailyReviewSkippedDesc');
    return allAvailableItemsReviewed.value
      ? t('growth.dailyReviewCompletedDesc')
      : t('growth.dailyReviewProcessedDesc');
  });
  const showCard = computed(() => {
    if (isVisitor.value || user.preferences?.dailyReviewEnabled === false) return false;
    if (inline.value && isEmpty.value && !error.value && !actionError.value) return false;
    if ((loading.value && !review.value) || (error.value && !review.value)) return true;
    const status = review.value?.session?.status;
    return status === 'active' || status === 'empty' || status === 'completed' || status === 'skipped';
  });
  const progressPercent = computed(() =>
    progress.value.total ? (progress.value.done / progress.value.total) * 100 : 0,
  );
  const syncFailureDesc = computed(() => {
    const action = failedAction.value;
    return action?.kind === 'item' && (action.action === 'open' || action.action === 'open_tag_space')
      ? t('growth.dailyReviewSyncFailedDesc')
      : t('growth.dailyReviewActionSyncFailedDesc');
  });
  const reviewDateLabel = computed(() => formatStableDate(review.value?.date));
  const moreActions = computed<BActionMenuItem[]>(() => [
    { key: 'snooze_7d', label: t('growth.recapSnooze'), icon: icon.common.time },
    { key: 'preference-divider', divider: true },
    { key: 'dismiss', label: t('growth.dailyReviewDismissItem'), icon: icon.table_delete, danger: true },
  ]);

  watch(
    () => pendingItems.value.map((item) => item.id).join('|'),
    () => {
      if (!pendingItems.value.length || currentIndex.value >= pendingItems.value.length) currentIndex.value = 0;
    },
  );

  watch(
    identityKey,
    () => {
      currentIndex.value = 0;
      detailsVisible.value = false;
      if (user.role === 'visitor' || user.preferences?.dailyReviewEnabled === false) return;
      void loadDailyReview({ ensure: !readOnly.value });
    },
    { immediate: true },
  );

  interface CalendarDate {
    year: number;
    month: number;
    day: number;
    iso: string;
  }

  function parseCalendarDate(value?: string | null): CalendarDate | null {
    const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return { year, month, day, iso: `${match[1]}-${match[2]}-${match[3]}` };
  }

  function legacyTimeDate(value?: string | null) {
    const match = value?.match(/^(\d{4}-\d{2}-\d{2})/);
    return parseCalendarDate(match?.[1]);
  }

  function itemCalendarDate(item: DailyReviewItem) {
    // resourceDate 非空时是唯一事实源；只有旧条目明确缺失该字段时才从 time 的日期部分兼容回退。
    return item.resourceDate == null ? legacyTimeDate(item.time) : parseCalendarDate(item.resourceDate);
  }

  function calendarDateAsUtc(date: CalendarDate) {
    return new Date(Date.UTC(date.year, date.month - 1, date.day, 12));
  }

  function currentCalendarDate(): CalendarDate {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const day = now.getDate();
    return {
      year,
      month,
      day,
      iso: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    };
  }

  function formatStableDate(value?: string | null) {
    const calendarDate = parseCalendarDate(value) || currentCalendarDate();
    return new Intl.DateTimeFormat(locale.value, {
      month: 'short',
      day: 'numeric',
      weekday: 'short',
      timeZone: 'UTC',
    }).format(calendarDateAsUtc(calendarDate));
  }

  function itemDateLabel(date: CalendarDate) {
    return new Intl.DateTimeFormat(locale.value, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(calendarDateAsUtc(date));
  }

  function itemDateIso(item: DailyReviewItem) {
    return itemCalendarDate(item)?.iso || '';
  }

  function itemDateText(item: DailyReviewItem) {
    const date = itemCalendarDate(item);
    return date ? itemDateLabel(date) : '';
  }

  function isItemReviewed(item: DailyReviewItem) {
    return item.action === 'opened' || item.action === 'opened_tag_space';
  }

  function itemActionLabel(item: DailyReviewItem) {
    if (isItemReviewed(item)) return t('growth.dailyReviewReviewed');
    if (item.action === 'snoozed') return t('growth.dailyReviewSnoozedState');
    if (item.action === 'dismissed') return t('growth.dailyReviewDismissedState');
    return t('growth.dailyReviewPendingState');
  }

  function itemReason(item: DailyReviewItem) {
    const itemDate = itemCalendarDate(item);
    const today = parseCalendarDate(review.value?.date) || currentCalendarDate();
    if (item.reasonCode === 'on_this_day' && itemDate) {
      return t('growth.dailyReviewReasonOnThisDay', {
        years: Math.max(1, today.year - itemDate.year),
      });
    }
    if (item.reasonCode === 'active_tag' && item.reasonTag?.name) {
      return t('growth.dailyReviewReasonActiveTag', { tag: item.reasonTag.name });
    }
    if (item.reasonCode === 'buried' && itemDate) {
      const months = Math.max(1, (today.year - itemDate.year) * 12 + today.month - itemDate.month);
      return months >= 12
        ? t('growth.dailyReviewReasonBuriedYears', { years: Math.floor(months / 12) })
        : t('growth.dailyReviewReasonBuriedMonths', { months });
    }
    return t('growth.dailyReviewReasonFallback');
  }

  function itemIcon(item: DailyReviewItem) {
    if (item.resourceType === 'note') return icon.resource.note;
    if (item.resourceType === 'file') return icon.resource.file;
    return icon.resource.bookmark;
  }

  function itemTypeLabel(item: DailyReviewItem) {
    if (item.resourceType === 'note') return t('growth.dailyReviewResourceNote');
    if (item.resourceType === 'file') return t('growth.dailyReviewResourceFile');
    return t('growth.dailyReviewResourceBookmark');
  }

  function canOpen(item: DailyReviewItem) {
    return item.resourceType === 'bookmark' ? Boolean(item.url) : Boolean(item.resourceId);
  }

  function actionId(item: DailyReviewItem, action: DailyReviewItemWriteAction) {
    return `${action}:${item.id}`;
  }

  function handleSuccessfulAction(response: DailyReviewMutationResponse, action: DailyReviewItemWriteAction) {
    if (response?.status !== 200 || !response.data?.ok) return false;
    if (action === 'snooze_7d') message.success(t('growth.recapSnoozed'));
    if (action === 'dismiss') message.success(t('growth.recapDismissed'));
    return true;
  }

  function startItemAction(item: DailyReviewItem, action: DailyReviewItemWriteAction, keepalive = false) {
    if (readOnly.value || actionKey.value) return null;
    const key = actionId(item, action);
    actionKey.value = key;
    const request = actOnItem(item.id, action, { keepalive })
      .then((response) => {
        if (handleSuccessfulAction(response, action)) {
          recordOperation({
            module: '每日回顾',
            operation:
              action === 'open'
                ? '打开内容并完成回顾'
                : action === 'open_tag_space'
                  ? '进入标签空间并完成回顾'
                  : action === 'snooze_7d'
                    ? '七天后再看'
                    : '不再推荐当前内容',
          });
        }
        return response;
      })
      .catch((writeError) => {
        console.warn('同步每日回顾进度失败:', writeError);
        return null;
      })
      .finally(() => {
        if (actionKey.value === key) actionKey.value = '';
      });
    return request;
  }

  function openItem(item: DailyReviewItem) {
    if (!canOpen(item)) return;
    let syncRequest: ReturnType<typeof startItemAction> = null;
    if (item.resourceType === 'bookmark' && item.url) {
      const opened = openBookmarkUrl(item.url, {
        resourceId: item.resourceId,
        beforeNavigate: () => {
          syncRequest = startItemAction(item, 'open', true);
        },
      });
      if (!opened) return;
    } else if (item.resourceType === 'note') {
      syncRequest = startItemAction(item, 'open', true);
      void router.push({
        path: `/noteLibrary/${encodeURIComponent(item.resourceId)}`,
        query: { from: router.currentRoute.value.fullPath },
      });
    } else {
      syncRequest = startItemAction(item, 'open', true);
      const target = resolveResourceRoute({ type: item.resourceType, id: item.resourceId, title: item.title });
      if (target) void router.push(target);
    }
    recordOperation({ module: '每日回顾', operation: `打开回顾${itemTypeLabel(item)}` });
    void syncRequest;
  }

  function showNext() {
    if (pendingItems.value.length < 2 || actionKey.value) return;
    currentIndex.value = (currentIndex.value + 1) % pendingItems.value.length;
    recordOperation({ module: '每日回顾', operation: '切换下一条回顾' });
  }

  function updateItemPreference(action: 'snooze_7d' | 'dismiss') {
    const item = currentItem.value;
    if (!item || readOnly.value || actionKey.value) return;
    void startItemAction(item, action);
  }

  function confirmDismiss() {
    const target = currentItem.value;
    if (!target || readOnly.value || actionKey.value) return;
    Alert.alert({
      title: t('growth.dailyReviewDismissConfirmTitle'),
      content: t('growth.dailyReviewDismissConfirmDesc'),
      okText: t('growth.dailyReviewDismissConfirm'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: () => {
        if (readOnly.value || actionKey.value) return;
        void startItemAction(target, 'dismiss');
      },
    });
  }

  function handleMoreAction(key: string) {
    if (key === 'snooze_7d') updateItemPreference('snooze_7d');
    if (key === 'dismiss') confirmDismiss();
  }

  async function openDetails() {
    if (actionKey.value) return;
    const owner = identityKey.value;
    const date = review.value?.date;
    // 兼容旧客户端收起的会话；只有用户主动进入回顾时才恢复。
    if (isSkipped.value && !readOnly.value) {
      actionKey.value = 'today:resume_today';
      try {
        const response = await actOnToday('resume_today');
        if (response?.status !== 200 || !response.data?.ok) return;
      } catch {
        return;
      } finally {
        actionKey.value = '';
      }
    }
    if (compact.value && owner === identityKey.value && date === review.value?.date) detailsVisible.value = true;
  }

  async function retryAction() {
    if (actionKey.value) return;
    actionKey.value = 'retry';
    try {
      await retryFailedAction();
    } catch (writeError) {
      console.warn('重试同步每日回顾进度失败:', writeError);
    } finally {
      if (actionKey.value === 'retry') actionKey.value = '';
    }
  }

  function retryLoad() {
    void loadDailyReview({ force: true, ensure: !readOnly.value });
  }
</script>

<style scoped lang="less">
  .daily-review {
    position: relative;
    min-width: 0;
    overflow: hidden;
    padding: var(--ui-space-16, 16px);
    box-sizing: border-box;
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    border-radius: 16px;
    color: var(--text-color);
    background: var(--card-background);
    box-shadow: none;
  }

  .daily-review::before {
    position: absolute;
    inset: 0 0 auto;
    height: 3px;
    background: var(--primary-color);
    content: '';
  }

  .daily-review--compact {
    padding-top: var(--ui-space-13, 13px);
    padding-bottom: var(--ui-space-13, 13px);
  }

  .daily-review--summary {
    min-height: var(--ui-layout-118, 118px);
    display: flex;
    flex-direction: column;
  }
  .daily-review__summary-state {
    min-height: var(--ui-layout-52, 52px);
    flex: 1 1 auto;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-10, 10px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    text-align: center;
  }
  .daily-review__summary-state.is-error { color: var(--danger-color); }
  .daily-review__summary-body {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    justify-content: flex-end;
    gap: var(--ui-space-8, 8px);
    padding-top: var(--ui-space-8, 8px);
  }
  .daily-review__summary-progress {
    display: grid;
    grid-template-columns: auto minmax(var(--ui-layout-100, 100px), 1fr);
    align-items: center;
    gap: var(--ui-space-10, 10px);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }
  .daily-review__summary-action {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
  }
  .daily-review__summary-action > span {
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }

  .daily-review.daily-review--all {
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }

  .daily-review--all::before {
    display: none;
  }

  .daily-review--all .daily-review__header {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
  }

  .daily-review--all .daily-review__date {
    grid-column: auto;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
  }

  .daily-review--all .daily-review__heading p {
    margin-top: var(--ui-space-5, 5px);
  }

  :global(.daily-review-modal__content) {
    padding: var(--ui-space-16, 16px);
    overflow: auto;
  }

  :global(.daily-review-modal__content .daily-review) {
    border: 0;
    box-shadow: none;
  }

  .daily-review__compact-state {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto auto;
    align-items: center;
    gap: var(--ui-space-11, 11px);
    min-height: var(--ui-layout-40, 40px);
  }

  .daily-review__compact-state.is-completed {
    color: var(--success-color, #2d8a4b);
  }

  .daily-review__compact-state.is-skipped {
    color: var(--primary-color);
  }

  .daily-review__compact-copy {
    display: grid;
    gap: var(--ui-space-2, 2px);
    min-width: 0;
  }

  .daily-review__compact-copy strong {
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
  }

  .daily-review__compact-copy > span {
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-11_5, 11.5px);
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
  }


  .daily-review__header {
    display: grid;
    grid-template-columns: var(--ui-layout-40, 40px) minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-11, 11px);
  }

  .daily-review__title-icon,
  .daily-review__resource-icon,
  .daily-review__state-icon {
    display: inline-grid;
    place-items: center;
    flex: 0 0 auto;
    line-height: 0;
  }

  .daily-review__title-icon {
    width: var(--ui-layout-40, 40px);
    height: var(--ui-layout-40, 40px);
    border: 1px solid var(--primary-color);
    border-radius: 12px;
    color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 9%, var(--card-background));
  }

  .daily-review__heading,
  .daily-review__item-main {
    min-width: 0;
  }

  .daily-review__title-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    flex-wrap: wrap;
  }

  .daily-review__heading h2,
  .daily-review__item h3 {
    margin: 0;
    color: var(--text-color);
  }

  .daily-review__heading h2 {
    font-size: var(--ui-font-16, 16px);
    line-height: 1.35;
    font-weight: 700;
  }

  .daily-review__heading p,
  .daily-review__reason {
    margin: 0;
    color: var(--desc-color);
  }

  .daily-review__heading p {
    margin-top: var(--ui-space-2, 2px);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.45;
  }

  .daily-review__date {
    padding: var(--ui-space-5, 5px) var(--ui-space-9, 9px);
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    border-radius: 999px;
    color: var(--desc-color);
    background: var(--menu-body-bg-color, var(--card-background));
    font-size: var(--ui-font-11, 11px);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .daily-review__loading,
  .daily-review__state {
    min-height: var(--ui-layout-116, 116px);
    margin-top: var(--ui-space-14, 14px);
    box-sizing: border-box;
  }

  .daily-review__loading {
    display: grid;
    place-items: center;
    border: 1px dashed var(--surface-border-color, var(--card-border-color));
    border-radius: 13px;
  }

  .daily-review__state {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-16, 16px);
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    border-radius: 13px;
    background: var(--menu-body-bg-color, var(--card-background));
  }

  .daily-review__state--error {
    border-color: var(--error-color, #d14343);
  }

  .daily-review__state--completed {
    border-color: var(--success-color, #2d8a4b);
  }

  .daily-review__state-icon {
    width: var(--ui-layout-34, 34px);
    height: var(--ui-layout-34, 34px);
    border: 1px solid currentColor;
    border-radius: 10px;
  }

  .daily-review__state-icon.is-error {
    color: var(--error-color, #d14343);
  }

  .daily-review__state-icon.is-success {
    color: var(--success-color, #2d8a4b);
  }

  .daily-review__state-icon.is-skipped {
    color: var(--primary-color);
  }

  .daily-review__state-icon.is-empty {
    color: var(--desc-color);
  }

  .daily-review__state > div {
    display: grid;
    gap: var(--ui-space-3, 3px);
    min-width: 0;
  }

  .daily-review__state strong {
    font-size: var(--ui-font-13, 13px);
  }

  .daily-review__state span {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.45;
  }

  .daily-review__notice {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-10, 10px);
    margin-top: var(--ui-space-12, 12px);
    padding: var(--ui-space-8, 8px) var(--ui-space-10, 10px);
    border: 1px solid currentColor;
    border-radius: 10px;
    font-size: var(--ui-font-11_5, 11.5px);
    line-height: 1.4;
  }

  .daily-review__notice.is-stale {
    color: var(--warning-color, #ad6800);
  }

  .daily-review__notice.is-action-error {
    color: var(--error-color, #d14343);
  }

  .daily-review__notice strong {
    margin-right: var(--ui-space-4, 4px);
  }

  .daily-review__progress-row {
    display: grid;
    grid-template-columns: auto minmax(var(--ui-layout-90, 90px), var(--ui-layout-180, 180px));
    align-items: center;
    justify-content: end;
    gap: var(--ui-space-10, 10px);
    margin-top: var(--ui-space-13, 13px);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    font-variant-numeric: tabular-nums;
  }

  .daily-review__progress {
    width: var(--ui-layout-180, 180px);
    max-width: 100%;
  }

  .daily-review__progress-row--all {
    grid-template-columns: auto minmax(var(--ui-layout-120, 120px), var(--ui-layout-240, 240px));
    margin-top: var(--ui-space-12, 12px);
  }

  .daily-review__completion-summary {
    margin: var(--ui-space-10, 10px) 0 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-4, 4px) var(--ui-space-10, 10px);
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);

    span {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
  }

  .daily-review--completed-desktop .daily-review__all-item {
    grid-template-columns: var(--ui-layout-24, 24px) minmax(0, 1fr) auto;
    padding: var(--ui-space-11, 11px) 0;
  }

  .daily-review--completed-desktop .daily-review__all-item .daily-review__resource-icon {
    width: var(--ui-layout-24, 24px);
    height: var(--ui-layout-24, 24px);
  }

  .daily-review--completed-desktop .daily-review__all-item .daily-review__item-meta,
  .daily-review--completed-desktop .daily-review__all-item .daily-review__reason {
    display: none;
  }

  .daily-review__all-list {
    display: grid;
    margin-top: var(--ui-space-10, 10px);
    border-top: 1px solid var(--surface-border-color, var(--card-border-color));
  }

  .daily-review__all-item {
    --review-accent: var(--primary-color);

    min-width: 0;
    display: grid;
    grid-template-columns: var(--ui-layout-36, 36px) minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    padding: var(--ui-space-14, 14px) 0;
    border-bottom: 1px solid var(--surface-border-color, var(--card-border-color));
  }

  .daily-review__all-item.is-note {
    --review-accent: var(--resource-note-color, #00a884);
  }

  .daily-review__all-item.is-bookmark {
    --review-accent: var(--resource-bookmark-color, #615ced);
  }

  .daily-review__all-item.is-file {
    --review-accent: var(--resource-file-color, #ff8a00);
  }

  .daily-review__all-item .daily-review__resource-icon {
    width: var(--ui-layout-36, 36px);
    height: var(--ui-layout-36, 36px);
    border: 0;
    border-radius: 9px;
  }

  .daily-review__all-item > .daily-review__open {
    height: var(--ui-layout-32, 32px);
    min-height: var(--ui-layout-32, 32px);
    padding: 0 var(--ui-space-10, 10px);
    color: var(--primary-color);
  }

  .daily-review__all-item h3 {
    margin: var(--ui-space-3, 3px) 0 0;
    overflow: hidden;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.35;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .daily-review__all-item .daily-review__reason {
    margin-top: var(--ui-space-2, 2px);
    overflow: hidden;
    font-size: var(--ui-font-11, 11px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }


  .daily-review__item {
    --review-accent: var(--primary-color);

    display: grid;
    grid-template-columns: var(--ui-layout-46, 46px) minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--ui-space-13, 13px);
    margin-top: var(--ui-space-10, 10px);
    padding: var(--ui-space-14, 14px);
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    border-left: 3px solid var(--review-accent);
    border-radius: 13px;
    background: var(--menu-body-bg-color, var(--card-background));
  }

  .daily-review__item.is-note {
    --review-accent: var(--resource-note-color, #00a884);
  }

  .daily-review__item.is-bookmark {
    --review-accent: var(--resource-bookmark-color, #615ced);
  }

  .daily-review__item.is-file {
    --review-accent: var(--resource-file-color, #ff8a00);
  }

  .daily-review__resource-icon {
    width: var(--ui-layout-44, 44px);
    height: var(--ui-layout-44, 44px);
    border: 1px solid var(--review-accent);
    border-radius: 12px;
    color: var(--review-accent);
    background: color-mix(in srgb, var(--review-accent) 8%, var(--card-background));
  }

  .daily-review__item-meta {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    color: var(--desc-color);
    font-size: var(--ui-font-10_5, 10.5px);
  }

  .daily-review__item h3 {
    margin-top: var(--ui-space-5, 5px);
    overflow: hidden;
    font-size: var(--ui-font-15, 15px);
    line-height: 1.35;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .daily-review__reason {
    margin-top: var(--ui-space-3, 3px);
    overflow: hidden;
    font-size: var(--ui-font-11_5, 11.5px);
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .daily-review__primary-actions,
  .daily-review__actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--ui-space-6, 6px);
    flex-wrap: wrap;
  }

  .daily-review__open,
  .daily-review__next {
    gap: var(--ui-space-5, 5px);
  }

  .daily-review__next {
    color: var(--primary-color);
  }

  .daily-review__footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    margin-top: var(--ui-space-10, 10px);
  }

  .daily-review__position {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .daily-review__position-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--primary-color);
  }


  .daily-review__more {
    width: var(--ui-layout-32, 32px);
    padding: 0;
  }

  :global(html.light-note-mobile-rendering .daily-review:not(.daily-review--all):not(.daily-review--line)) {
    box-shadow: none;
  }

  :global(html.light-note-mobile-rendering .daily-review__title-icon),
  :global(html.light-note-mobile-rendering .daily-review__resource-icon) {
    background: var(--menu-body-bg-color, var(--card-background));
  }

  @media (max-width: 767px) {
    .daily-review {
      padding: var(--ui-space-14, 14px) var(--ui-space-12, 12px) var(--ui-space-12, 12px);
      border-radius: 16px;
    }

    .daily-review--compact {
      padding-top: var(--ui-space-12, 12px);
    }

    .daily-review__compact-state {
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: var(--ui-space-9, 9px);
    }

    .daily-review__compact-state .daily-review__date {
      grid-column: auto;
      width: auto;
      margin-top: 0;
    }



    .daily-review__header {
      grid-template-columns: var(--ui-layout-38, 38px) minmax(0, 1fr);
      gap: var(--ui-space-9, 9px);
    }

    .daily-review__title-icon {
      width: var(--ui-layout-38, 38px);
      height: var(--ui-layout-38, 38px);
    }

    .daily-review__date {
      grid-column: 2;
      width: fit-content;
      margin-top: -3px;
    }

    .daily-review__notice,
    .daily-review__footer {
      align-items: stretch;
      flex-direction: column;
    }

    .daily-review__progress-row {
      grid-template-columns: auto minmax(var(--ui-layout-80, 80px), 1fr);
    }

    .daily-review__progress {
      width: 100%;
    }

    .daily-review__item {
      grid-template-columns: var(--ui-layout-42, 42px) minmax(0, 1fr);
      gap: var(--ui-space-10, 10px);
      padding: var(--ui-space-12, 12px) var(--ui-space-10, 10px);
    }

    .daily-review__all-item h3 {
      display: -webkit-box;
      white-space: normal;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
    }

    .daily-review__all-item .daily-review__item-meta {
      flex-wrap: wrap;
      gap: var(--ui-space-4, 4px) var(--ui-space-6, 6px);
    }


    .daily-review__resource-icon {
      width: var(--ui-layout-40, 40px);
      height: var(--ui-layout-40, 40px);
    }

    .daily-review__item h3,
    .daily-review__reason {
      display: -webkit-box;
      white-space: normal;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
    }

    .daily-review__primary-actions {
      grid-column: 1 / -1;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      width: 100%;
    }

    .daily-review__primary-actions :deep(.b_btn) {
      width: 100%;
      min-height: var(--ui-layout-44, 44px);
    }

    .daily-review__open:only-child {
      grid-column: 1 / -1;
    }

    .daily-review__state {
      align-items: stretch;
      grid-template-columns: auto minmax(0, 1fr);
    }

    .daily-review__state .daily-review__retry {
      grid-column: 1 / -1;
      width: 100%;
      min-height: var(--ui-layout-44, 44px);
    }

    .daily-review__notice :deep(.b_btn) {
      width: 100%;
      min-height: var(--ui-layout-44, 44px);
    }

    .daily-review__actions {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) var(--ui-layout-44, 44px);
      width: 100%;
    }

    .daily-review__actions :deep(.b_btn) {
      width: 100%;
      min-height: var(--ui-layout-44, 44px);
    }

    .daily-review__actions :deep(.b-action-menu-anchor) {
      grid-column: 3;
      width: var(--ui-layout-44, 44px);
    }

    .daily-review__more {
      padding: 0;
    }
  }

  .daily-review.daily-review--line {
    padding: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    border-radius: 12px;
    box-shadow: none;
  }

  .daily-review--line::before {
    display: none;
  }

  .daily-review__line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    min-height: var(--ui-layout-32, 32px);
    font-size: var(--ui-font-13, 13px);
  }

  .daily-review__line-label {
    color: var(--text-color);
  }
  .daily-review__line-label > span {
    color: var(--desc-color);
  }
  .daily-review__line-completed {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-7, 7px);
    color: var(--success-color);
  }
  .daily-review__line :deep(.b_btn) {
    flex-shrink: 0;
    height: var(--ui-layout-32, 32px);
    min-height: var(--ui-layout-32, 32px);
  }
  .daily-review__line :deep(.b_btn:not(.text_btn)) {
    color: var(--primary-color);
  }

  @media (prefers-reduced-motion: reduce) {
    .daily-review * {
      scroll-behavior: auto !important;
    }
  }

  .daily-review.daily-review--desk {
    padding: var(--ui-space-14, 14px) var(--desk-pad);
    border: 1px solid var(--workspace-border);
    border-radius: var(--desk-radius);
    box-shadow: var(--desk-shadow);
    background: var(--card-background);
    background-image: linear-gradient(
      118deg,
      var(--card-background) 45%,
      color-mix(in srgb, var(--resource-note-color) 6%, var(--card-background))
    );
  }
  .daily-review--desk::before {
    display: none;
  }
  .desk-review-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px);
    font-size: var(--ui-font-16, 16px);
    line-height: 1.5;
  }
  .desk-review-head > :first-child {
    color: var(--workspace-note-text);
  }
  .desk-review-head button:first-of-type {
    margin-left: auto;
  }
  .desk-review-head > span,
  .desk-review-item span {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
  }
  .desk-review-item {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: start;
    gap: var(--ui-space-4, 4px);
    margin-top: var(--ui-space-10, 10px);
    padding-right: 25%;
    font-size: var(--ui-font-14, 14px);
    line-height: 1.5;
  }
  .desk-review-item::after {
    content: '';
    position: absolute;
    inset: 0 0 0 75%;
    background: url('@/assets/img/workbenches/review-book.svg') right bottom / contain no-repeat;
    pointer-events: none;
  }
  // 结果可能是空清单，等待时不先放配图。最低高度与空清单一致。
  .desk-review-item.is-pending {
    min-height: var(--ui-layout-52, 52px);
    justify-items: stretch;
    align-content: center;
    margin-top: 0;
  }
  .desk-review-item.is-pending::after {
    display: none;
  }
  .desk-review-item.is-pending span .desk-bone {
    width: 72%;
  }
  .desk-review-item strong {
    max-width: 100%;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }
  .desk-review-item span {
    overflow-wrap: anywhere;
  }
  .desk-review-item .b_btn {
    padding-inline: 0;
    color: var(--workspace-purple-text);
  }
</style>
