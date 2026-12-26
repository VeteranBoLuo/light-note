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
    <div class="nt-list" ref="list" v-auto-scrollbar @scroll.passive="checkEnd">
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
      <div v-if="loading && !items.length && locateState !== 'loading'" class="nt-state"
        ><BLoading inline :loading="true" :title="t('notification.loading')"
      /></div>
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
      <section v-for="(group, index) in groups" :key="group.key" class="nt-group">
        <h3 v-if="!mobile || index > 0" class="nt-group-label">{{ group.label }}</h3>
        <div class="nt-group-surface">
          <article
            v-for="item in group.items"
            :key="item.id"
            class="nt-item"
            :class="{ unread: !item.isRead, 'is-target': item.id === targetId }"
            :data-notification-id="item.id"
            @click="emit('item-click', item)"
            v-click-log="{ module: '通知中心', operation: '查看通知' }"
          >
            <span class="nt-dot" aria-hidden="true"></span>
            <span v-if="desktopPage" class="nt-type-icon" :class="iconTone(item)" aria-hidden="true">
              <template v-if="annual(item)">🎉</template>
              <SvgIcon v-else :src="notificationIcon(item)" size="18" />
            </span>
            <div class="nt-item-main">
              <BButton
                class="nt-open"
                :aria-label="
                  item.isRead ? renderTitle(item) : t('notification.unreadTitle', { title: renderTitle(item) })
                "
              >
                <span class="nt-item-title">{{
                  annual(item) ? renderTitle(item).replace(/^🎉\s*/u, '') : renderTitle(item)
                }}</span>
              </BButton>
              <div class="nt-summary">
                <div v-if="renderContent(item)" class="nt-item-content">{{ renderContent(item) }}</div>
                <div v-if="mobile || item.type === 'todo_reminder'" class="nt-item-meta">
                  <time v-if="mobile" class="nt-item-time">{{ formatTime(item.createTime) }}</time>
                  <template v-if="item.type === 'todo_reminder'">
                    <BButton
                      v-if="todoActionState(item) === 'pending'"
                      size="small"
                      type="soft"
                      class="nt-todo-action"
                      :leading-icon="icon.settings.notificationReadAll"
                      :loading="completingTodoId === todoId(item)"
                      :disabled="readStateDisabled"
                      @click.stop="emit('complete-todo', item)"
                    >
                      {{ t('notification.todoComplete') }}
                    </BButton>
                    <BChip
                      v-else
                      class="nt-todo-state"
                      :tone="todoActionState(item) === 'completed' ? 'success' : 'neutral'"
                    >
                      {{
                        t(
                          todoActionState(item) === 'completed'
                            ? 'notification.todoCompletedState'
                            : 'notification.todoUnavailable',
                        )
                      }}
                    </BChip>
                  </template>
                </div>
              </div>
            </div>
            <div class="nt-item-actions" @click.stop>
              <template v-if="!mobile">
                <time class="nt-item-time">{{ formatTime(item.createTime) }}</time>
                <BTooltip :title="readStateLabel(item)">
                  <BButton
                    class="nt-item-action nt-read-state"
                    type="ghost"
                    icon-only
                    :aria-label="readStateLabel(item) + ' · ' + renderTitle(item)"
                    :loading="readStatePendingId === item.id"
                    :disabled="loading || readStateDisabled"
                    @click="emit('toggle-read', item)"
                  >
                    <SvgIcon :src="readStateIcon(item)" size="16" aria-hidden="true" />
                  </BButton>
                </BTooltip>
                <BActionMenu
                  :items="itemActions(item)"
                  placement="bottom-right"
                  :disabled="readStateDisabled"
                  :aria-label="renderTitle(item)"
                  @select="(key) => selectAction(key, item)"
                >
                  <BButton
                    class="nt-item-action nt-item-more"
                    type="ghost"
                    icon-only
                    :aria-label="t('common.more') + ' · ' + renderTitle(item)"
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
                :aria-label="t('common.more')"
                :disabled="readStateDisabled"
                @click="emit('more', item)"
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
        :disabled="loading || readStateDisabled"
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
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import emptyArt from '@/assets/img/notifications-read.webp';
  import { useI18n } from 'vue-i18n';
  import type { NotificationItem } from '@/composables/useNotification';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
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
      completingTodoId: string;
      readStatePendingId?: string;
      readStateDisabled?: boolean;
      mobile?: boolean;
      desktopPage?: boolean;
      renderTitle: (item: NotificationItem) => string;
      renderContent: (item: NotificationItem) => string;
      formatTime: (value: string) => string;
      todoId: (item: NotificationItem) => string;
      todoActionState: (item: NotificationItem) => 'pending' | 'completed' | 'unavailable';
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
  const { t } = useI18n();
  const readStateLabel = (item: NotificationItem) =>
    t(item.isRead ? 'notification.markUnread' : 'notification.markRead');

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
      props.readStateDisabled ||
      props.loadFailed ||
      props.items.length >= props.total
    )
      return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - el.clientHeight / 5) emit('load-more');
  }
  watch([() => props.items.length, () => props.loading, () => props.readStateDisabled], checkEnd, { flush: 'post' });
  const readStateIcon = (item: NotificationItem) =>
    item.isRead ? icon.settings.notificationMarkUnread : icon.settings.notificationMarkRead;
  function itemActions(item: NotificationItem) {
    return [
      { key: 'toggle-read', label: readStateLabel(item), icon: readStateIcon(item), disabled: props.loading },
      { key: 'separator', divider: true },
      { key: 'delete', label: t('notification.deleteNotice'), icon: icon.noteDetail.delete, danger: true },
    ];
  }
  function selectAction(key: string, item: NotificationItem) {
    if (key === 'toggle-read') emit('toggle-read', item);
    if (key === 'delete') emit('delete', item);
  }
  const annual = (item: NotificationItem) => props.desktopPage && Boolean(item.meta?.annualReport);
  const approved = (item: NotificationItem) =>
    item.type === 'community_feed' && item.meta?.kind === 'result' && item.meta.action === 'approve';
  function iconTone(item: NotificationItem) {
    if (annual(item) || item.type === 'streak_risk') return 'is-warm';
    if (approved(item)) return 'is-success';
    if (item.type === 'community_feed' || item.type === 'community_chat') return 'is-info';
    return '';
  }

  function notificationIcon(item: NotificationItem) {
    if (item.type === 'todo_reminder') return icon.growth.action;
    if (item.type === 'level_up') return icon.growth.level;
    if (item.type === 'collection_form_reward') return icon.growth.coin;
    if (item.type === 'streak_risk') return icon.growth.checkin;
    if (item.type === 'manor_digest' || item.type === 'manor_water_expiring') return icon.manor.entry;
    if (item.type === 'daily_brief' || item.type === 'ai_routine') return icon.ai.summary;
    if (item.type === 'opinion_reply' || item.type === 'opinion_received' || item.type === 'feature_request') {
      return icon.userCenter.menu.feedback;
    }
    if (approved(item)) return icon.todoWorkspace.checkSquare;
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
    --nt-indent: var(--ui-space-19, 19px);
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
    padding: var(--ui-space-12, 12px) var(--ui-space-20, 20px);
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
  }
  .nt-item {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-12, 12px);
    cursor: pointer;
    padding: var(--ui-space-14, 14px) var(--nt-row-padding);
    border-radius: var(--ui-space-10, 10px);
    & + .nt-item:before {
      content: '';
      position: absolute;
      left: calc(var(--nt-row-padding) + var(--nt-indent));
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
    width: var(--ui-space-36, 36px);
    height: var(--ui-space-36, 36px);
    border-radius: var(--ui-space-11, 11px);
    display: grid;
    place-items: center;
    font-size: var(--ui-font-20, 20px);
    color: var(--button-soft-fg);
    background: var(--button-soft-bg);
    align-self: center;
    &.is-info {
      color: var(--info-color);
    }
    &.is-warm {
      color: var(--warning-color);
    }
    &.is-success {
      color: var(--success-color);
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
    font-weight: 500;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .unread .nt-item-title {
    font-weight: 650;
  }
  .nt-summary {
    margin-top: var(--ui-space-3, 3px);
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
  }
  .nt-item-content {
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
    flex: none;
    gap: var(--ui-space-10, 10px);
  }
  .nt-item-time {
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
    color: var(--nt-muted);
    white-space: nowrap;
  }
  .nt-item-meta .nt-todo-action {
    font-size: var(--ui-font-12, 12px);
    gap: var(--ui-space-4, 4px);
    padding: 0 var(--ui-space-8, 8px);
  }
  .nt-item-meta .nt-todo-state {
    font-size: var(--ui-font-11, 11px);
    line-height: 1.4;
    white-space: nowrap;
  }
  .nt-item-actions {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--ui-space-2, 2px);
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
    --nt-indent: var(--ui-space-67, 67px);
    --nt-row-padding: var(--ui-space-12, 12px);
    .nt-list {
      padding: 0 var(--ui-space-14, 14px) var(--ui-space-16, 16px);
    }
    .nt-group-label {
      min-height: var(--ui-space-44, 44px);
      &:after {
        content: '';
        flex: 1;
        border-top: 1px solid var(--surface-divider-color);
      }
    }
    .nt-item-main {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      column-gap: var(--ui-space-16, 16px);
    }
    .nt-open {
      font-size: var(--ui-font-15, 15px);
    }
    .nt-summary {
      display: contents;
    }
    .nt-item-content {
      grid-column: 1;
      margin-top: var(--ui-space-3, 3px);
    }
    .nt-item-meta {
      grid-column: 2;
      grid-row: 1 / span 2;
      align-self: start;
    }
    .nt-item-time {
      min-width: var(--ui-space-70, 70px);
      text-align: right;
    }
  }
  .nt-panel.is-compact {
    --nt-row-padding: var(--ui-space-10, 10px);
    .nt-toolbar {
      padding: var(--ui-space-4, 4px) var(--ui-space-14, 14px) var(--ui-space-10, 10px);
    }
    .nt-group-label {
      min-height: var(--ui-space-34, 34px);
      font-size: var(--ui-font-12, 12px);
    }
    .nt-item {
      padding-block: var(--ui-space-10, 10px);
      column-gap: var(--ui-space-10, 10px);
    }
    .nt-item-main .nt-open {
      font-size: var(--ui-font-13, 13px);
    }
    .nt-summary {
      flex-wrap: wrap;
      gap: var(--ui-space-3, 3px) var(--ui-space-8, 8px);
    }
    .nt-item-content {
      -webkit-line-clamp: 1;
    }
    .nt-item-actions {
      gap: 0;
      margin-right: calc(-1 * var(--ui-space-5, 5px));
    }
    .nt-item-time {
      font-size: var(--ui-font-11, 11px);
    }
    .nt-item-action {
      width: var(--ui-space-30, 30px);
      min-width: var(--ui-space-30, 30px);
    }
  }
  .nt-panel.is-mobile {
    --nt-indent: var(--ui-space-15, 15px);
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
      min-height: var(--ui-space-40, 40px);
      font-size: var(--ui-font-14, 14px);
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
      padding-block: var(--ui-space-8, 8px);
      min-height: var(--ui-space-44, 44px);
    }
    .nt-item-main .nt-open {
      display: block;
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
      flex-wrap: wrap;
      min-height: var(--ui-space-20, 20px);
      max-width: 100%;
    }
    .nt-item-actions {
      margin: calc(-1 * var(--ui-space-12, 12px)) calc(-1 * var(--ui-space-10, 10px)) 0 0;
    }
    .nt-item-action {
      min-width: var(--ui-space-44, 44px);
      min-height: var(--ui-space-44, 44px);
    }
    .nt-todo-action {
      position: relative;
      min-height: var(--ui-space-44, 44px);
      margin-block: calc(-1 * var(--ui-space-10, 10px));
      background: transparent;
      &:before {
        content: '';
        position: absolute;
        inset: var(--ui-space-10, 10px) 0;
        z-index: -1;
        border-radius: 6px;
        background: var(--button-soft-bg);
      }
      isolation: isolate;
    }
    .nt-more {
      min-height: var(--ui-space-44, 44px);
    }
  }
</style>
