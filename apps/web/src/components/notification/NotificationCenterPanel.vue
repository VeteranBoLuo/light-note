<template>
  <div class="nt-panel" :class="{ 'is-mobile': mobile, 'is-desktop-page': desktopPage, 'is-compact': compact }">
    <slot name="browser-push-prompt" />
    <div class="nt-toolbar">
      <NotificationCategories
        :tabs="tabs"
        :active-tab="activeTab"
        :compact="compact"
        :mobile="mobile"
        @change="emit('switch-tab', $event)"
      />
      <div v-if="desktopPage" class="nt-filter">
        {{ t('notification.unreadOnly') }}
        <BSwitch
          :aria-label="t('notification.unreadOnly')"
          controlled
          :checked="unreadOnly"
          @change="emit('filter-unread', $event)"
        />
      </div>
    </div>
    <div v-if="locateState !== 'idle'" class="nt-locate-state" role="status">
      <span>{{
        locateState === 'loading'
          ? t('notification.loading')
          : locateState === 'found'
            ? t('browserPush.located')
            : locateState === 'error'
              ? t('browserPush.locateFailed')
              : t('browserPush.unavailable')
      }}</span>
      <BButton v-if="locateState === 'error'" size="small" @click="emit('retry-locate')">{{
        t('browserPush.retry')
      }}</BButton>
    </div>
    <div
      class="nt-list"
      :class="{ 'is-waiting': waiting }"
      :aria-busy="loading"
      ref="list"
      v-auto-scrollbar
      @scroll.passive="checkEnd"
    >
      <div v-if="mobile" class="nt-mobile-heading">
        <h3 class="nt-group-label">{{
          groups[0]?.label ||
          (activeTab === 'all' ? t('notification.allNotices') : tabs.find((tab) => tab.key === activeTab)?.label)
        }}</h3>
        <div class="nt-filter">
          {{ t('notification.unreadOnly') }}
          <BSwitch
            :aria-label="t('notification.unreadOnly')"
            controlled
            :checked="unreadOnly"
            @change="emit('filter-unread', $event)"
          />
        </div>
      </div>
      <div v-if="waiting" class="nt-skeleton" role="status" :aria-label="t('notification.loading')">
        <div v-for="index in 12" :key="index" class="nt-placeholder" aria-hidden="true">
          <span></span>
          <span></span>
        </div>
      </div>
      <div v-else-if="!items.length && !loadFailed && locateState === 'idle'" class="nt-state" role="status">
        <img :src="emptyArt" alt="" />
        <strong>{{ t(unreadOnly ? 'notification.noUnread' : 'notification.empty') }}</strong>
        <BButton
          v-if="!compact && (unreadOnly || activeTab !== 'all')"
          type="text"
          trailing-chevron
          @click="emit('clear-filters')"
          >{{ t('notification.viewAll') }}</BButton
        >
      </div>
      <section v-for="(group, index) in rowsByGroup" :key="group.key" class="nt-group">
        <h3 v-if="!mobile || index > 0" class="nt-group-label">{{ group.label }}</h3>
        <div class="nt-group-surface">
          <article
            v-for="row in group.rows"
            :key="row.item.id"
            class="nt-item"
            :class="{ unread: !row.item.isRead, 'is-target': row.item.id === targetId }"
            :data-notification-id="row.item.id"
            @click="emit('item-click', row.item)"
            v-click-log="{ module: '通知中心', operation: '查看通知' }"
          >
            <span class="nt-dot" aria-hidden="true"></span>
            <span v-if="!mobile" class="nt-type-icon" :class="iconTone(row)" aria-hidden="true">
              <template v-if="row.meta.annualReport && desktopPage">🎉</template>
              <SvgIcon v-else :src="notificationIcon(row)" :size="compact ? 17 : 19" />
            </span>
            <div class="nt-item-main">
              <BButton
                class="nt-open"
                :aria-label="
                  row.item.isRead ? row.title : t('notification.unreadTitle', { title: row.title })
                "
              >
                <span class="nt-item-title">{{
                  row.meta.annualReport && desktopPage ? row.title.replace(/^🎉\s*/u, '') : row.title
                }}</span>
              </BButton>
              <div class="nt-summary">
                <div
                  v-if="row.content"
                  class="nt-item-content"
                  :class="{ 'has-book-title': row.content.startsWith('《') }"
                >
                  {{ row.content }}
                </div>
                <div v-if="mobile || row.hasTotal || row.state" class="nt-item-meta">
                  <time v-if="mobile" class="nt-item-time">{{ formatTime(row.item.createTime) }}</time>
                  <span v-if="row.hasTotal" class="nt-save-total">{{
                    t(
                      row.saved === 'note'
                        ? 'publicResources.workspace.lifetimeNoteSaves'
                        : 'publicResources.workspace.lifetimeBookmarkSaves',
                      row.meta.total,
                    )
                  }}</span>
                  <span v-if="row.state" class="nt-todo-state" :class="{ 'is-done': row.state === 'completed' }">
                    <SvgIcon v-if="row.state === 'completed'" :src="icon.growth.action" size="16" aria-hidden="true" />
                    {{ t(row.state === 'completed' ? 'notification.todoCompletedState' : 'notification.todoUnavailable') }}
                  </span>
                </div>
              </div>
            </div>
            <div class="nt-item-actions" @click.stop>
              <template v-if="!mobile">
                <time class="nt-item-time">{{ formatTime(row.item.createTime) }}</time>
                <span v-if="desktopPage" class="nt-complete-slot">
                  <BTooltip v-if="row.pending" :title="t('notification.todoComplete')" keyboard always>
                    <BButton
                      class="nt-item-action nt-todo-action"
                      type="ghost"
                      icon-only
                      :aria-label="t('notification.todoComplete') + ' · ' + row.title"
                      :loading="completingTodoId === row.meta.todoId"
                      :disabled="loading || readStateDisabled"
                      @click="emit('complete-todo', row.item)"
                    >
                      <SvgIcon :src="icon.growth.action" size="19" aria-hidden="true" />
                    </BButton>
                  </BTooltip>
                </span>
                <BTooltip :title="readStateLabel(row.item)">
                  <BButton
                    class="nt-item-action nt-read-state"
                    type="ghost"
                    icon-only
                    :aria-label="readStateLabel(row.item) + ' · ' + row.title"
                    :loading="readStatePendingId === row.item.id"
                    :disabled="loading || readStateDisabled"
                    @click="emit('toggle-read', row.item)"
                  >
                    <SvgIcon :src="readStateIcon(row.item)" size="16" aria-hidden="true" />
                  </BButton>
                </BTooltip>
                <BActionMenu
                  :items="itemActions(row.item)"
                  placement="bottom-right"
                  :disabled="readStateDisabled"
                  :aria-label="row.title"
                  @select="(key) => selectAction(key, row.item)"
                >
                  <BButton
                    class="nt-item-action nt-item-more"
                    type="ghost"
                    icon-only
                    :aria-label="t('common.more') + ' · ' + row.title"
                    :disabled="readStateDisabled"
                  >
                    <SvgIcon :src="icon.common.more" size="18" aria-hidden="true" />
                  </BButton>
                </BActionMenu>
              </template>
              <BButton
                v-else
                class="nt-item-action nt-item-more"
                type="ghost"
                icon-only
                :aria-label="t('common.more') + ' · ' + row.title"
                :disabled="readStateDisabled"
                @click="emit('more', row.item)"
              >
                <SvgIcon :src="icon.common.more" size="18" aria-hidden="true" />
              </BButton>
            </div>
          </article>
        </div>
      </section>
      <div v-if="loadFailed" class="nt-state" role="alert">
        {{ t('notification.loadFailed') }}
        <BButton type="text" @click="emit('load-more')">{{ t('browserPush.retry') }}</BButton>
      </div>
      <BButton
        v-else-if="items.length < total"
        class="nt-more"
        type="text"
        :disabled="loading || validating || readStateDisabled"
        @click="emit('load-more')"
      >
        {{ loading ? t('notification.loading') : t('notification.loadMore') }}
      </BButton>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import NotificationCategories from './NotificationCategories.vue';
  import BSwitch from '@/components/base/BasicComponents/BSwitch.vue';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import emptyArt from '@/assets/img/notifications-read.webp';
  import { useI18n } from 'vue-i18n';
  import type { NotificationItem } from '@/composables/useNotification';
  import { notificationRow, reminderAction, reminderState } from './notificationRow';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  interface NotificationTab {
    key: string;
    count: number;
    label: string;
  }
  interface NotificationGroup {
    key: string;
    label: string;
    items: NotificationItem[];
  }

  const props = withDefaults(
    defineProps<{
      targetId?: string;
      locateState?: 'idle' | 'loading' | 'found' | 'unavailable' | 'error';
      items: NotificationItem[];
      groups: NotificationGroup[];
      tabs: NotificationTab[];
      activeTab: string;
      unreadOnly: boolean;
      loadFailed: boolean;
      total: number;
      loading: boolean;
      validating?: boolean;
      completingTodoId: string;
      readStatePendingId?: string;
      readStateDisabled?: boolean;
      mobile?: boolean;
      desktopPage?: boolean;
      formatTime: (value: string) => string;
    }>(),
    {
      targetId: '',
      locateState: 'idle',
      mobile: false,
      desktopPage: false,
      readStatePendingId: '',
      readStateDisabled: false,
    },
  );
  const emit = defineEmits<{
    'retry-locate': [];
    'filter-unread': [value: boolean];
    'clear-filters': [];
    'switch-tab': [value: string];
    'item-click': [item: NotificationItem];
    'complete-todo': [item: NotificationItem];
    'toggle-read': [item: NotificationItem];
    more: [item: NotificationItem];
    delete: [item: NotificationItem];
    'load-more': [];
  }>();
  const { t, locale } = useI18n();
  const rowsByGroup = computed(() =>
    props.groups.map((group) => ({
      ...group,
      rows: group.items.map((item) => {
        const row = notificationRow(item, locale.value, t);
        const state = item.type === 'todo_reminder' ? reminderState(item) : null;
        return {
          ...row,
          pending: state === 'pending',
          state: state === 'pending' ? null : state,
          hasTotal: Boolean(row.saved) && Number.isSafeInteger(row.meta.total) && row.meta.total > 0,
        };
      }),
    })),
  );
  const readStateLabel = (item: NotificationItem) =>
    t(item.isRead ? 'notification.markUnread' : 'notification.markRead');

  const waiting = computed(() => props.loading && !props.items.length && props.locateState !== 'loading');
  const compact = computed(() => !props.mobile && !props.desktopPage);
  const list = ref<HTMLElement | null>(null);
  defineExpose({ list });
  useDensityScrollAnchor(list);
  watch([() => props.activeTab, () => props.unreadOnly], () => {
    if (list.value) list.value.scrollTop = 0;
  });
  function checkEnd() {
    const el = list.value;
    if (
      !el ||
      !el.clientHeight ||
      props.loading ||
      props.validating ||
      props.readStateDisabled ||
      props.loadFailed ||
      props.items.length >= props.total
    )
      return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - el.clientHeight / 5) emit('load-more');
  }
  watch(
    [() => props.items.length, () => props.loading, () => props.validating, () => props.readStateDisabled],
    checkEnd,
    { flush: 'post' },
  );
  const readStateIcon = (item: NotificationItem) =>
    item.isRead ? icon.settings.notificationMarkUnread : icon.settings.notificationMarkRead;
  function itemActions(item: NotificationItem) {
    return [
      ...(compact.value ? reminderAction(item, t('notification.todoComplete'), props.loading) : []),
      { key: 'toggle-read', label: readStateLabel(item), icon: readStateIcon(item), disabled: props.loading },
      { key: 'separator', divider: true },
      { key: 'delete', label: t('notification.deleteNotice'), icon: icon.noteDetail.delete, danger: true },
    ];
  }
  function selectAction(key: string, item: NotificationItem) {
    if (key === 'complete-todo') emit('complete-todo', item);
    if (key === 'toggle-read') emit('toggle-read', item);
    if (key === 'delete') emit('delete', item);
  }
  type Row = ReturnType<typeof notificationRow>;
  function iconTone({ item, meta, review, saved }: Row) {
    if (saved === 'note') return 'is-note';
    if (saved === 'bookmark') return 'is-bookmark';
    if (item.type === 'todo_reminder') return 'is-todo';
    if (meta.weeklyReport) return 'is-report';
    if (meta.annualReport || item.type === 'streak_risk' || review === 'reject' || review === 'remove') return 'is-warm';
    if (review === 'approve' || review === 'unlock' || approvedPost(item, meta)) return 'is-success';
    if (item.type === 'community_feed' || item.type === 'community_chat') return 'is-info';
    return '';
  }

  const approvedPost = (item: NotificationItem, meta: Row['meta']) =>
    item.type === 'community_feed' && meta.kind === 'result' && meta.action === 'approve';

  function notificationIcon({ item, meta, review, saved }: Row) {
    if (saved === 'note') return icon.resource.note;
    if (saved === 'bookmark') return icon.resource.bookmark;
    if (review === 'approve' || review === 'unlock') return icon.growth.action;
    if (review === 'reject' || review === 'remove') return icon.message.warning;
    if (meta.weeklyReport) return icon.growth.rank;
    if (item.type === 'todo_reminder') return icon.todoWorkspace.clock;
    if (item.type === 'level_up') return icon.growth.level;
    if (item.type === 'collection_form_reward') return icon.growth.coin;
    if (item.type === 'streak_risk') return icon.growth.checkin;
    if (item.type === 'manor_digest' || item.type === 'manor_water_expiring') return icon.manor.entry;
    if (item.type === 'daily_brief' || item.type === 'ai_routine') return icon.ai.summary;
    if (item.type === 'opinion_reply' || item.type === 'opinion_received' || item.type === 'feature_request') {
      return icon.userCenter.menu.feedback;
    }
    if (approvedPost(item, meta)) return icon.todoWorkspace.checkSquare;
    if (item.type === 'community_chat' || item.type === 'community_feed') return icon.ai.conversations;
    return icon.settings.notification;
  }
</script>
<style scoped lang="less">
  .nt-panel {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    width: 100%;
    overflow: hidden;
    --nt-indent: var(--ui-space-42, 42px);
    --nt-row-padding: var(--ui-space-12, 12px);
    --nt-line: var(--surface-border-color);
    --nt-muted: var(--desc-color);
  }
  .nt-toolbar,
  .nt-mobile-heading,
  .nt-filter,
  .nt-locate-state {
    display: flex;
    align-items: center;
  }
  .nt-toolbar {
    flex: none;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-10, 10px) var(--ui-space-20, 20px);
    border-bottom: 1px solid var(--nt-line);
  }
  .nt-filter {
    gap: var(--ui-space-8, 8px);
    flex: none;
    font-size: var(--ui-font-13, 13px);
    color: var(--nt-muted);
    margin-left: auto;
    :deep(.b-switch__track) {
      transition:
        background-color 250ms ease,
        opacity 160ms ease-out;
    }
    @media (hover: none), (pointer: coarse) {
      :deep(.b-switch:hover .b-switch__track) {
        opacity: 1;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      :deep(.b-switch__track),
      :deep(.b-switch__thumb) {
        transition: none;
      }
    }
    .b-switch:focus-visible {
      outline: var(--ui-space-2, 2px) solid var(--primary-color);
      outline-offset: var(--ui-space-2, 2px);
      border-radius: var(--ui-space-12, 12px);
    }
  }
  .nt-locate-state {
    padding: var(--ui-space-8, 8px) var(--ui-space-16, 16px);
    gap: var(--ui-space-8, 8px);
    font-size: var(--ui-font-13, 13px);
    background: var(--button-soft-bg);
    color: var(--button-soft-fg);
  }
  .nt-list {
    min-height: 0;
    flex: 1;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0 var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    scrollbar-width: thin;
  }
  // 首帧就预留列表空间。普通请求直接显示结果，慢请求才显出骨架。
  .nt-list.is-waiting {
    overflow: hidden;
  }
  .nt-skeleton {
    animation: nt-reveal 100ms ease-out 150ms backwards;
    padding: var(--ui-space-12, 12px) var(--nt-row-padding);
  }
  @keyframes nt-reveal {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
  .nt-placeholder {
    display: grid;
    grid-template-columns: var(--ui-space-16, 16px) 1fr;
    gap: var(--ui-space-8, 8px);
    padding-block: var(--ui-space-16, 16px);
    &::before,
    span {
      background: var(--note-detail-skeleton-bg);
      border-radius: var(--ui-space-4, 4px);
    }
    &::before {
      content: '';
      grid-row: span 2;
      height: var(--ui-space-16, 16px);
      border-radius: 50%;
    }
    span {
      width: 42%;
      height: var(--ui-space-12, 12px);
    }
    span + span {
      width: 68%;
    }
    &:nth-child(even) span {
      width: 55%;
    }
    &:nth-child(even) span + span {
      width: 36%;
    }
  }
  .nt-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    min-height: 86%;
    gap: var(--ui-space-8, 8px);
    color: var(--nt-muted);
    font-size: var(--ui-font-14, 14px);
    img {
      width: var(--ui-layout-160, 160px);
      max-width: 45%;
    }
    strong {
      color: var(--text-color);
      font-size: var(--ui-font-15, 15px);
    }
  }
  .nt-list .nt-more {
    width: 100%;
    min-height: var(--ui-space-40, 40px);
  }
  .nt-group-label {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    margin: 0;
    min-height: var(--ui-space-36, 36px);
    color: var(--nt-muted);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
    line-height: 1.45;
    padding: 0 var(--nt-row-padding);
    &::after {
      content: '';
      flex: 1;
      border-top: 1px solid var(--surface-divider-color);
    }
  }
  .nt-item {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-10, 10px);
    cursor: pointer;
    padding: var(--ui-space-13, 13px) var(--nt-row-padding);
    border-radius: var(--ui-space-10, 10px);
    & + .nt-item:before {
      content: '';
      position: absolute;
      left: var(--nt-indent);
      right: var(--nt-row-padding);
      top: 0;
      border-top: 1px solid var(--surface-divider-color);
    }
    &.is-target {
      outline: 1px solid var(--primary-color);
      outline-offset: -1px;
      background: var(--button-soft-bg);
    }
  }
  .nt-dot {
    flex: none;
    width: var(--ui-space-7, 7px);
    height: var(--ui-space-7, 7px);
    margin-top: var(--ui-space-7, 7px);
    border-radius: 50%;
  }
  .unread .nt-dot {
    background: var(--primary-color);
  }
  .nt-type-icon {
    flex: none;
    width: var(--ui-space-34, 34px);
    height: var(--ui-space-34, 34px);
    border-radius: var(--ui-space-11, 11px);
    display: grid;
    place-items: center;
    font-size: var(--ui-font-20, 20px);
    color: var(--button-soft-fg);
    background: var(--button-soft-bg);
    margin-top: calc(-1 * var(--ui-space-5, 5px));
    &.is-todo {
      color: var(--chip-todo-fg);
      background: var(--chip-todo-bg);
    }
    &.is-report {
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
    }
    &.is-info {
      color: var(--info-color);
    }
    &.is-warm {
      color: var(--warning-color);
    }
    &.is-note {
      color: var(--workspace-note-text);
      background: var(--workspace-note-selected);
    }
    &.is-bookmark {
      color: var(--workspace-purple-text);
      background: var(--workspace-purple-selected);
    }
    &.is-success {
      color: var(--workspace-note-text);
    }
    &.is-info,
    &.is-warm,
    &.is-success {
      background: color-mix(in srgb, currentColor 10%, var(--card-background));
    }
  }
  .nt-item-main {
    min-width: 0;
    flex: 1;
  }
  .nt-item-main .nt-open {
    padding: 0;
    line-height: 1.5;
    height: auto;
    min-height: 0;
    width: 100%;
    font-size: var(--ui-font-14, 14px);
    color: var(--text-color);
    text-align: start;
    background: none;
    border: none;
    justify-content: flex-start;
  }
  .nt-item-title {
    display: block;
    font-weight: 400;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .unread .nt-item-title {
    font-weight: 600;
  }
  .nt-summary {
    margin-top: var(--ui-space-2, 2px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .nt-item-content {
    min-width: 0;
    &.has-book-title {
      margin-inline-start: calc(-0.4 * var(--ui-font-13, 13px));
    }
    font-size: var(--ui-font-13, 13px);
    line-height: 1.55;
    color: var(--nt-muted);
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
  }
  .nt-item-meta {
    display: flex;
    align-items: center;
    max-width: 100%;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }
  .nt-panel:not(.is-mobile) .nt-item-meta {
    flex-shrink: 0;
    max-width: 65%;
  }
  .nt-panel:not(.is-mobile) .nt-item-content + .nt-item-meta::before,
  .nt-item-meta > * + *::before {
    content: '·';
    color: var(--nt-muted);
  }
  .nt-item-meta > * + *::before {
    margin-inline-end: var(--ui-space-6, 6px);
  }
  .nt-save-total {
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
    color: var(--nt-muted);
    line-height: 1.5;
  }
  .nt-item-time {
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
    color: var(--nt-muted);
    white-space: nowrap;
  }
  .nt-todo-state {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-3, 3px);
    color: var(--nt-muted);
    font-size: var(--ui-font-12, 12px);
    &.is-done {
      color: var(--success-color);
      font-weight: 500;
    }
  }
  .nt-complete-slot {
    display: flex;
    width: var(--ui-space-32, 32px);
  }
  .nt-item-actions {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--ui-space-4, 4px);
    margin-top: calc(-1 * var(--ui-space-5, 5px));
    .nt-item-time {
      margin-right: var(--ui-space-6, 6px);
    }
    .nt-item-action {
      color: var(--nt-muted);
      width: var(--ui-space-32, 32px);
      min-width: var(--ui-space-32, 32px);
      height: var(--ui-space-32, 32px);
      min-height: var(--ui-space-32, 32px);
    }
  }
  .is-menu-open .nt-item-more,
  .nt-item-actions .nt-item-action:focus-visible {
    background: var(--button-soft-bg);
    color: var(--button-soft-fg);
  }
  @media (hover: hover) and (pointer: fine) {
    .nt-item:not(.is-target) {
      @media (prefers-reduced-motion: no-preference) {
        transition: background-color 160ms ease-out;
      }
      &:hover {
        background-color: color-mix(in srgb, var(--button-soft-bg) 42%, transparent);
      }
    }
    .nt-item-actions .nt-item-action:not(:disabled):hover {
      background: var(--button-soft-bg);
      color: var(--button-soft-fg);
    }
  }
  .nt-panel.is-desktop-page {
    border: 1px solid var(--nt-line);
    border-radius: var(--ui-space-16, 16px);
    background: var(--card-background);
    box-sizing: border-box;
    --nt-indent: var(--ui-space-71, 71px);
    --nt-row-padding: var(--ui-space-10, 10px);
    .nt-list {
      padding: 0 var(--ui-space-10, 10px) var(--ui-space-6, 6px);
    }
    .nt-group-label {
      min-height: var(--ui-space-36, 36px);
      padding-inline: var(--ui-space-14, 14px);
    }
    .nt-item-main .nt-open {
      font-size: var(--ui-font-15, 15px);
    }
    .nt-item-time {
      min-width: var(--ui-space-70, 70px);
      text-align: right;
    }
  }
  .nt-panel.is-compact {
    --nt-row-padding: var(--ui-space-5, 5px);
    &,
    .nt-list {
      flex: 0 1 auto;
    }
    .nt-list {
      padding-bottom: var(--ui-space-4, 4px);
    }
    .nt-state {
      min-height: var(--ui-layout-100, 100px);
      padding-block: var(--ui-space-12, 12px);
    }
    .nt-toolbar {
      padding: 0 var(--ui-space-14, 14px) var(--ui-space-8, 8px);
    }
    .nt-group-label {
      min-height: var(--ui-space-30, 30px);
      padding-inline: var(--ui-space-10, 10px);
    }
    .nt-item {
      padding-block: var(--ui-space-8, 8px);
      column-gap: var(--ui-space-6, 6px);
    }
    .nt-type-icon {
      margin-top: var(--ui-space-2, 2px);
      width: var(--ui-space-17, 17px);
      height: var(--ui-space-17, 17px);
      background: transparent;
    }
    .nt-item-content {
      -webkit-line-clamp: 1;
    }
    .nt-item-actions {
      gap: 0;
    }
    .nt-item-action {
      width: var(--ui-space-30, 30px);
      min-width: var(--ui-space-30, 30px);
    }
    @media not all and (min-width: 1800px) {
      .nt-toolbar {
        padding-inline: var(--ui-space-9, 9px);
      }
      // 标题与操作分列，摘要用满第二行，给资源名和累计人数留出空间。
      .nt-item {
        display: grid;
        grid-template-columns: auto auto minmax(0, 1fr) auto;
        row-gap: 0;
      }
      .nt-item-main {
        display: contents;
      }
      .nt-open {
        min-width: 0;
      }
      .nt-item-actions {
        grid-area: 1 / 4;
        align-self: center;
        margin-top: 0;
        height: var(--ui-space-20, 20px);
      }
      .nt-summary {
        grid-column: 3 / -1;
      }
    }
  }
  .nt-panel.is-mobile {
    --nt-indent: var(--ui-space-25, 25px);
    --nt-row-padding: var(--ui-space-10, 10px);
    .nt-toolbar {
      padding: 0 var(--ui-space-2, 2px) var(--ui-space-6, 6px) var(--ui-space-14, 14px);
    }
    .nt-list {
      padding: 0 var(--ui-space-14, 14px) var(--ui-space-20, 20px);
    }
    .nt-mobile-heading {
      min-height: var(--ui-space-44, 44px);
    }
    .nt-group-label {
      padding: 0 var(--ui-space-2, 2px);
      min-height: var(--ui-space-44, 44px);
      font-size: var(--ui-font-14, 14px);
      &::after {
        content: none;
      }
    }
    .nt-filter {
      font-size: var(--ui-font-12, 12px);
      .b-switch {
        min-height: var(--ui-space-44, 44px);
        min-width: var(--ui-space-44, 44px);
        justify-content: center;
      }
    }
    .nt-group-surface {
      border: 1px solid var(--nt-line);
      border-radius: var(--ui-space-14, 14px);
      background: var(--card-background);
    }
    .nt-item {
      gap: var(--ui-space-8, 8px);
      padding-block: var(--ui-space-12, 12px);
      min-height: var(--ui-space-44, 44px);
    }
    .nt-item-main .nt-open {
      display: block;
      font-size: var(--ui-font-15, 15px);
    }
    .unread .nt-item-title {
      font-weight: 700;
    }
    .nt-item-title {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .nt-summary {
      margin-top: var(--ui-space-2, 2px);
      flex-direction: column;
      align-items: flex-start;
      gap: var(--ui-space-4, 4px);
    }
    .nt-item-meta {
      min-height: var(--ui-space-20, 20px);
    }
    .nt-item-actions {
      margin: calc(-1 * var(--ui-space-10, 10px)) calc(-1 * var(--ui-space-10, 10px)) 0 0;
    }
    .nt-item-action {
      min-width: var(--ui-space-44, 44px);
      min-height: var(--ui-space-44, 44px);
    }
    .nt-more {
      min-height: var(--ui-space-44, 44px);
    }
  }
</style>
