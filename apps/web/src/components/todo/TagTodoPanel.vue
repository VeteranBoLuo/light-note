<template>
  <section
    ref="viewport"
    v-auto-scrollbar
    class="tag-todo-panel"
    :class="{ side }"
    :aria-label="t('todoWorkspace.taggedTasks')"
    :aria-busy="busy"
  >
    <BCard padding="0 16px" class="task-card">
      <header>
        <SvgIcon :src="icon.todoWorkspace.checkSquare" size="18" />
        <h3>{{ t(side ? 'todoWorkspace.taggedTasks' : allDone ? 'inbox.todoCompleted' : 'inbox.todoPending') }}</h3>
        <BChip v-if="totals.pending || (!side && totals.completed)" tone="pin">{{ totals.pending || totals.completed }}</BChip>
        <span class="actions">
          <BButton
            v-if="!user.adminContext"
            type="text" size="small" tone="muted" icon-only
            :aria-label="t('inbox.createTodo')" :title="t('inbox.createTodo')"
            @click="emit('create')"
          ><SvgIcon :src="icon.common.plus" size="18" /></BButton>
          <BButton
            v-if="side" ref="collapseButton"
            type="text" size="small" tone="muted" icon-only
            :aria-label="t('todoWorkspace.collapseTasks')" :title="t('todoWorkspace.collapseTasks')"
            :aria-expanded="true" @click="emit('collapse')"
          ><SvgIcon :src="icon.noteTree.panelRightClose" size="18" /></BButton>
        </span>
      </header>
      <div v-if="empty" class="tag-todo-panel__empty" role="status">
        {{ t('todoWorkspace.noTaggedTasks') }}
        <small>{{ t('todoWorkspace.tagTasksHint') }}</small>
      </div>
      <template v-for="page in pages" :key="page.status">
        <div v-if="page === history && side && allDone" class="tag-todo-panel__empty success">
          <span class="success-icon"><SvgIcon :src="icon.message.success" size="22" /></span>
          <span role="status">{{ t('todoWorkspace.taggedTasksDone', { count: totals.completed }, totals.completed) }}</span>
          <BButton type="text" size="small" :aria-expanded="expanded" @click="toggleHistory">
            {{ t(expanded ? 'todoWorkspace.hideHistory' : 'todoWorkspace.viewHistory') }}
            <SvgIcon :src="icon.noteTree.chevron" size="14" :class="{ up: expanded }" />
          </BButton>
        </div>
        <BButton
          v-else-if="page === history && !allDone" type="text" tone="muted" class="history-toggle"
          :aria-expanded="expanded" @click="toggleHistory"
        >
          <SvgIcon :src="icon.noteTree.chevron" size="16" :class="{ right: !expanded }" />
          {{ t('inbox.todoCompleted') }} {{ totals.completed }}
        </BButton>
        <template v-if="page === pending || showHistory">
          <TagTodoRow
            v-for="item in page.items" :key="item.id" :item="item"
            :disabled="busy || page.failed" @toggle="toggle(item)"
          />
          <div v-if="page.failed" role="alert" class="load-error">
            {{ t('todoWorkspace.loadFailed') }}
            <BButton size="small" @click="load(page)">{{ t('common.retry') }}</BButton>
          </div>
          <BButton
            v-else-if="page.cursor && !page.loading" v-more="page" type="text" block
            @click="load(page)"
          >{{ t('todoWorkspace.more') }}</BButton>
        </template>
      </template>
      <BLoading v-if="hint" loading inline :title="hint" />
    </BCard>
  </section>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, watch, type ObjectDirective } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { getTodoWorkspace, type TodoItem } from '@/api/todoApi';
  import type { TagSpaceSummary } from '@/api/tagSpace';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import icon from '@/config/icon';
  import { inboxStore, useUserStore } from '@/store';
  import useTodoStore from '@/store/todo';
  import TagTodoRow from './TagTodoRow.vue';

  const props = defineProps<{ tagId: string; side?: boolean; counts?: TagSpaceSummary['todoCounts'] }>();
  const emit = defineEmits<{ create: []; collapse: []; counts: [counts: NonNullable<TagSpaceSummary['todoCounts']>] }>();
  const { t } = useI18n();
  const user = useUserStore();
  const store = useTodoStore();
  const inbox = inboxStore();
  const viewport = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(viewport);
  const collapseButton = ref<InstanceType<typeof BButton>>();
  defineExpose({ focusCollapse: () => collapseButton.value?.$el.focus() });

  function makePage(status: 'pending' | 'completed') {
    return reactive({ status, items: [] as TodoItem[], cursor: null as string | null, loading: false, failed: false, loaded: false });
  }
  const pending = makePage('pending');
  const history = makePage('completed');
  const expanded = ref(false);
  const saving = ref(false);
  const totals = ref({ all: 0, pending: 0, completed: 0 });
  const empty = computed(() => pending.loaded && !totals.value.all);
  const allDone = computed(() => !totals.value.pending && totals.value.completed > 0);
  const pages = computed(() => pending.loaded && totals.value.completed ? [pending, history] : [pending]);
  const showHistory = computed(() => expanded.value || (!props.side && allDone.value));
  const busy = computed(() => saving.value || pending.loading || history.loading);
  const hint = useLoadingHint(() => busy.value);

  // 两组各自续页，展开完成记录不会替换未完成列表或重置它的游标。
  let generation = 0;
  async function load(page: typeof pending) {
    if (page.loading) return;
    const current = generation;
    page.loading = true;
    page.failed = false;
    try {
      const res = await getTodoWorkspace({ tagIds: [props.tagId], status: page.status, limit: 20, cursor: page.cursor });
      if (current !== generation) return;
      if (res.status !== 200) throw new Error('load');
      const { items, nextCursor, statusTotals } = res.data;
      page.items = page.cursor ? [...page.items, ...items] : items;
      page.cursor = nextCursor;
      if (page === pending) {
        totals.value = statusTotals;
        emit('counts', { total: statusTotals.all, pending: statusTotals.pending });
      }
      page.loaded = true;
    } catch {
      if (current === generation) page.failed = true;
    } finally {
      if (current === generation) page.loading = false;
    }
  }
  function toggleHistory() {
    expanded.value = !expanded.value;
  }
  watch(() => pending.loaded && !!totals.value.completed && showHistory.value, (visible) => {
    if (visible && !history.loaded && !history.failed) void load(history);
  }, { flush: 'sync' });

  watch(
    [() => props.tagId, () => user.id, () => store.organizationEpoch, () => props.counts?.total === 0],
    ([id, owner, epoch, zero], previous) => {
      const reset = !previous || previous[0] !== id || previous[1] !== owner;
      // 子组件回传的计数已经对应当前请求，不重复取第一页。
      if (!reset && previous[2] === epoch && zero === empty.value) return;
      generation++;
      if (reset) expanded.value = false;
      const knownEmpty = zero && (reset || previous[2] === epoch);
      Object.assign(pending, makePage('pending'), { loaded: knownEmpty });
      Object.assign(history, makePage('completed'));
      const { pending: count = 0, total = 0 } = props.counts ?? {};
      totals.value = { pending: count, completed: total - count, all: total };
      if (!knownEmpty) void load(pending);
    },
    { immediate: true },
  );

  const observers = new WeakMap<HTMLElement, IntersectionObserver>();
  const vMore: ObjectDirective<HTMLElement, typeof pending> = {
    mounted(el, { value }) {
      if (typeof IntersectionObserver === 'undefined') return;
      const observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting && el.isConnected && value.cursor && !value.failed) void load(value);
      }, { root: viewport.value });
      observers.set(el, observer);
      observer.observe(el);
    },
    beforeUnmount(el) { observers.get(el)?.disconnect(); },
  };

  async function toggle(item: TodoItem) {
    if (busy.value || user.adminContext || blockGuestWrite('todo-complete', t('inbox.guestPrompt'))) return;
    const owner = user.id;
    saving.value = true;
    try {
      const result = await store.setCompleted(item, item.status !== 'completed', { refreshWorkspace: false });
      if (user.id !== owner || result === 'preview') return;
      if (!result) throw new Error('toggle');
      void inbox.refreshCount();
    } catch {
      if (user.id === owner) message.error(t('inbox.todoSaveFailed'));
    } finally {
      saving.value = false;
    }
  }
  onBeforeUnmount(() => generation++);
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  .tag-todo-panel {
    min-height: 0;
    overflow: auto;
    margin-top: var(--ui-space-14, 14px);
  }
  .task-card {
    .workspace-content-surface();
    box-shadow: var(--surface-card-shadow);
    header, .actions, .success, .load-error {
      display: flex;
      align-items: center;
      gap: var(--ui-space-8, 8px);
    }
    header {
      min-height: var(--ui-control-52, 52px);
      color: var(--workspace-purple-text);
      border-bottom: 1px solid var(--workspace-divider);
    }
    h3 { margin: 0; font-size: var(--ui-font-16, 16px); color: var(--workspace-text); }
    .actions {
      margin-inline-start: auto;
      gap: var(--ui-space-8, 8px);
      @media (max-width: 1199px) {
        .b_btn { width: var(--ui-control-44, 44px); height: var(--ui-control-44, 44px); }
      }
      .b_btn + .b_btn::before {
        content: '';
        position: absolute;
        inset-inline-start: calc(-1 * var(--ui-space-4, 4px));
        height: 45%;
        border-left: 1px solid var(--workspace-divider);
      }
      .b_btn { position: relative; }
    }
    .history-toggle {
      gap: var(--ui-space-6, 6px);
      width: 100%;
      height: var(--ui-control-44, 44px);
      padding: 0;
      justify-content: flex-start;
      font-size: var(--ui-font-13, 13px);
    }
    .up { transform: rotate(180deg); }
    .right { transform: rotate(-90deg); }
    .tag-todo-panel__empty, .load-error {
      padding-block: var(--ui-space-16, 16px);
      color: var(--workspace-muted);
      font-size: var(--ui-font-13, 13px);
      small { display: block; }
    }
    .success {
      min-height: var(--ui-layout-70, 70px);
      box-sizing: border-box;
      color: var(--workspace-text);
      font-weight: 500;
      .success-icon {
        display: inline-flex;
        flex: none;
        padding: var(--ui-space-6, 6px);
        color: var(--success-color);
        border-radius: 50%;
        background: var(--chip-success-bg);
      }
      .b_btn { flex: none; margin-inline-start: auto; padding: 0; font-size: inherit; }
    }
  }
</style>
