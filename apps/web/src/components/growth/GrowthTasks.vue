<template>
  <div class="growth-tasks" :class="{ 'growth-tasks--route': fullRoute, 'growth-tasks--compact': compact, 'growth-tasks--mobile': bookmark.isMobile }">
    <header class="growth-tasks__header">
      <div>
        <h2><GrowthTaskIcon v-if="!fullRoute" task-key="onboarding" compact />{{ t(fullRoute ? 'growth.taskRoute.starter' : 'growth.tasksTitle') }}</h2>
        <p v-if="!compact && !fullRoute">{{ t('growth.tasksSubtitle') }}</p>
      </div>
      <span class="growth-tasks__progress">{{ t('growth.tasksProgress', progressLabel) }}</span>
    </header>

    <div v-if="!fullRoute" class="growth-tasks__bar" aria-hidden="true">
      <span :style="{ width: `${progress}%` }"></span>
    </div>
    <p v-if="!fullRoute && visibleTasks.length" class="growth-tasks__remaining">
      {{ remainingLabel }}
    </p>

    <InlineReceipt v-model="rewardResult" />
    <div v-if="visibleTasks.length" class="growth-tasks__list">
      <article
        v-for="task in visibleTasks"
        :key="task.taskKey"
        class="growth-task"
        :class="{
          'growth-task--completed': task.completed,
          'growth-task--claimable': task.claimable,
          'growth-task--claimed': task.claimed,
        }"
      >
        <GrowthTaskIcon :task-key="task.taskKey" :completed="task.completed" :compact="compact" />
        <div class="growth-task__body">
          <strong>{{ t(task.titleKey) }}</strong>
          <span v-if="!fullRoute || !task.completed">{{ t(task.descriptionKey) }}</span>
        </div>
        <strong class="growth-task__reward">+{{ task.rewardExp }} EXP</strong>
        <BButton
          v-if="task.claimable && !readOnly"
          class="growth-task__claim"
          size="small"
          type="primary"
          :loading="claimingTaskKey === task.taskKey"
          :disabled="Boolean(claimingTaskKey) || claimingRewards"
          @click="claimTask(task)"
        >
          {{ t('growth.tasksClaim') }}
        </BButton>
        <BButton
          v-else-if="!task.completed && !readOnly"
          class="growth-task__go"
          trailing-chevron
          type="text"
          size="small"
          v-click-log="{ module: '成长', operation: `前往新手任务-${task.taskKey}` }"
          @click="navigateToTask(task)"
        >
          {{ taskActionLabel(task.taskKey) }}
        </BButton>
        <span v-else-if="task.claimed" class="growth-task__completed">{{ t('growth.tasksClaimed') }}</span>
        <span v-else-if="readOnly" class="growth-task__readonly">{{ t('growth.tasksReadOnly') }}</span>
        <span v-else class="growth-task__completed">{{ t('growth.tasksCompleted') }}</span>
      </article>
    </div>

    <div v-else class="growth-tasks__empty">
      <SvgIcon class="growth-tasks__empty-icon" :src="icon.message.success" size="22" />
      <span class="growth-tasks__empty-message" role="status">{{ t('growth.tasksAllDone') }}</span>
      <BButton
        v-if="completedTasks.length"
        class="growth-tasks__completed-toggle"
        size="small"
        type="text"
        :aria-expanded="completedExpanded"
        @click="completedExpanded = !completedExpanded"
      >
        {{
          completedExpanded
            ? t('growth.tasksCollapseCompleted')
            : t('growth.tasksShowCompleted', { n: completedTasks.length })
        }}
      </BButton>
    </div>

    <div v-if="!fullRoute && completedExpanded && completedTasks.length" class="growth-tasks__list growth-tasks__list--completed">
      <article v-for="task in completedTasks" :key="task.taskKey" class="growth-task growth-task--claimed">
        <GrowthTaskIcon :task-key="task.taskKey" completed :compact="compact" />
        <div class="growth-task__body">
          <strong>{{ t(task.titleKey) }}</strong>
          <span>{{ t(task.descriptionKey) }}</span>
        </div>
        <span class="growth-task__completed">{{ t('growth.tasksClaimed') }}</span>
      </article>
    </div>

    <BButton type="text" size="small" tone="muted" trailing-chevron v-if="showViewAll" class="growth-tasks__action" @click="$emit('view')">
      {{ t('growth.tasksViewAll') }}
    </BButton>
  </div>
</template>

<script setup lang="ts">
  import InlineReceipt, { type Receipt } from '@/components/base/InlineReceipt.vue';
  import { computed, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import { useGrowth, type GrowthTask, type GrowthTasksData } from '@/composables/useGrowth.ts';
  import { bookmarkStore, useUserStore } from '@/store';
  import inboxStore from '@/store/inbox';
  import { recordOperation } from '@/api/commonApi.ts';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import GrowthTaskIcon from './GrowthTaskIcon.vue';
  import { resolvePendingResourcesRoute } from '@/utils/resourceNavigation';

  const user = useUserStore();
  const rewardResult = ref<Receipt | null>(null);
  watch([() => user.id, () => user.adminContext], () => { rewardResult.value = null; });
  const props = withDefaults(
    defineProps<{
      data: GrowthTasksData | null;
      compact?: boolean;
      maxVisible?: number;
      showViewAll?: boolean;
      showCompleted?: boolean;
      readOnly?: boolean;
      lowPressure?: boolean;
    }>(),
    { compact: false, maxVisible: 99, showViewAll: false, showCompleted: false, readOnly: false, lowPressure: false },
  );
  defineEmits<{ (event: 'view'): void }>();
  const { t } = useI18n();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const inbox = inboxStore();
  const { claimGrowthTask, claimingRewards } = useGrowth();
  const claimingTaskKey = ref<string | null>(null);
  const completedExpanded = ref(false);

  const allTasks = computed<GrowthTask[]>(() => props.data?.allTasks || props.data?.tasks || []);
  const completedTasks = computed<GrowthTask[]>(
    () => props.data?.completedTasks || allTasks.value.filter((task) => task.claimed),
  );
  const pendingTasks = computed<GrowthTask[]>(() => allTasks.value.filter((task) => !task.completed));
  const activeTasks = computed<GrowthTask[]>(() =>
    (props.data?.tasks || allTasks.value).filter((task) => !task.claimed),
  );
  const fullRoute = computed(() => props.showCompleted && !props.compact && !bookmark.isMobile);
  const visibleTasks = computed(() => {
    if (fullRoute.value) return allTasks.value;
    const firstResourceKeys = ['first_bookmark', 'first_note', 'first_file'];
    const firstResourceTasks = firstResourceKeys.map((key) => allTasks.value.find((task) => task.taskKey === key));
    const prioritizeFirstSave =
      props.compact &&
      !props.readOnly &&
      firstResourceTasks.every((task) => task && task.completed === false && task.claimed === false);
    if (!prioritizeFirstSave) return activeTasks.value.slice(0, Math.max(0, props.maxVisible));

    const tasks = allTasks.value.filter((task) => !task.claimed);
    const claimable = tasks.filter((task) => task.claimable);
    const firstSave = ['first_bookmark', 'first_note'].flatMap((key) =>
      tasks.filter((task) => task.taskKey === key && !task.claimable),
    );
    const prioritized = new Set([...claimable, ...firstSave]);
    return [...claimable, ...firstSave, ...tasks.filter((task) => !prioritized.has(task))].slice(
      0,
      Math.max(0, props.maxVisible),
    );
  });
  const totalCount = computed(() => Number(props.data?.totalCount || 0));
  const completedCount = computed(() => Number(props.data?.completedCount || 0));
  const remainingCount = computed(() => Number(props.data?.remainingCount ?? pendingTasks.value.length));
  const claimableCount = computed(() =>
    Number(props.data?.claimableCount ?? allTasks.value.filter((task) => task.claimable).length),
  );
  const progress = computed(() => (totalCount.value ? Math.round((completedCount.value / totalCount.value) * 100) : 0));
  const progressLabel = computed(() => ({ completed: completedCount.value, total: totalCount.value }));
  const remainingLabel = computed(() => {
    if (props.lowPressure && (claimableCount.value > 0 || remainingCount.value > 0)) {
      return t('growth.tasksLowPressureHint');
    }
    if (claimableCount.value > 0) return t('growth.tasksClaimable', { n: claimableCount.value });
    if (remainingCount.value > 0) return t('growth.tasksRemaining', { n: remainingCount.value });
    return t('growth.tasksAllDone');
  });

  async function claimTask(task: GrowthTask) {
    if (props.readOnly || claimingTaskKey.value || claimingRewards.value || !task.claimable) return;
    claimingTaskKey.value = task.taskKey;
    try {
      const owner = user.id;
      const res = await claimGrowthTask(task.taskKey);
      if (owner !== user.id || props.readOnly) return;
      if (res?.status === 200 && res.data?.ok) {
        if (res.data.already) {
          rewardResult.value = { text: t('growth.tasksClaimedAlready'), tone: 'info' };
        } else {
          rewardResult.value = {
            text: t(task.titleKey) + ' · ' + (res.data.expGained > 0
              ? t('growth.tasksClaimOk', { n: res.data.expGained })
              : t('growth.rewardClaimed')),
          };
          recordOperation({
            module: '成长',
            operation: `领取成长任务 ${task.taskKey}（经验+${res.data.expGained || 0}）`,
          });
        }
      } else if (res?.data?.reason === 'incomplete') {
        rewardResult.value = { text: t('growth.tasksClaimIncomplete'), tone: 'info' };
      }
    } catch (error) {
      console.error('领取成长任务失败:', error);
    } finally {
      claimingTaskKey.value = null;
    }
  }

  function taskActionLabel(taskKey: string) {
    if (taskKey === 'first_bookmark') return t('growth.tasksAddBookmark');
    if (taskKey === 'first_note') return t('growth.tasksCreateNote');
    if (taskKey === 'first_file') return t('growth.tasksUploadFile');
    if (taskKey === 'first_todo') return t('growth.tasksCreateTodo');
    if (taskKey === 'first_organize') return t('growth.wrGoOrganize');
    return t('growth.tasksGoTo');
  }

  defineExpose({ navigateToTask });

  function navigateToTask(task: GrowthTask) {
    if (props.readOnly || task.completed || task.claimed) return;
    switch (task.taskKey) {
      case 'profile_avatar':
        if (bookmark.isMobile) {
          void router.push('/myInfo');
        } else {
          // 桌面端个人资料是头像菜单里的弹窗，没有独立页面路由。
          window.dispatchEvent(new CustomEvent('light-note:open-profile'));
        }
        break;
      case 'first_note':
        void router.push({
          path: '/noteLibrary',
          query: { create: 'growth-task', from: router.currentRoute.value.fullPath },
        });
        break;
      case 'first_bookmark':
        void router.push('/manage/editBookmark/add');
        break;
      case 'first_todo':
        void router.push({ path: '/inbox', query: { tab: 'todo' } });
        break;
      case 'first_file':
        if (!inbox.quickCaptureVisible) inbox.openQuickCapture('file');
        break;
      case 'first_organize':
        void router.push(resolvePendingResourcesRoute(bookmark.isMobile));
        break;
      default:
        break;
    }
  }
</script>

<style scoped lang="less">
  .growth-tasks {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
  }

  .growth-tasks__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }

  h2 {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    margin: 0;
    color: var(--text-color);
    font-size: var(--ui-font-16, 16px);
    font-weight: 700;
    line-height: 1.5;
  }

  .growth-tasks__header p,
  .growth-tasks__remaining {
    margin: var(--ui-space-4, 4px) 0 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }

  .growth-tasks__progress {
    flex: 0 0 auto;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 700;
    white-space: nowrap;
  }

  .growth-tasks__bar {
    height: 6px;
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in srgb, var(--primary-color) 12%, var(--workbench-subcard-bg));
  }

  .growth-tasks__bar span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--primary-color);
    transition: width 0.2s ease;
  }

  .growth-tasks__list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-8, 8px);
  }

  .growth-tasks__list--completed {
    opacity: 0.78;
  }

  .growth-task {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    min-width: 0;
    padding: var(--ui-space-10, 10px) var(--ui-space-12, 12px);
    border: 1px solid color-mix(in srgb, var(--card-border-color) 40%, transparent);
    border-radius: 10px;
    background: var(--background-color);
  }

  .growth-task--completed {
    border-color: color-mix(in srgb, var(--primary-color) 30%, var(--card-border-color));
    background: color-mix(in srgb, var(--primary-color) 5%, var(--background-color));
  }

  .growth-task--claimed {
    border-color: color-mix(in srgb, #34d399 30%, var(--card-border-color));
    background: color-mix(in srgb, #34d399 6%, var(--background-color));
  }

  .growth-task__body {
    display: flex;
    flex: 1 1 auto;
    min-width: 0;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
  }

  .growth-task__body strong {
    overflow: hidden;
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .growth-task__body span {
    overflow: hidden;
    color: var(--desc-color);
    font-size: var(--ui-font-11_5, 11.5px);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .growth-task__reward {
    flex: 0 0 auto;
    color: #d97706;
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
    white-space: nowrap;
  }

  .growth-task__claim {
    flex: 0 0 auto;
    min-width: var(--ui-layout-54, 54px);
  }

  .growth-task__completed,
  .growth-task__readonly {
    flex: 0 0 auto;
    font-size: var(--ui-font-11_5, 11.5px);
    white-space: nowrap;
  }

  .growth-task__completed {
    color: #10b981;
    font-weight: 600;
  }

  .growth-task__readonly {
    color: var(--desc-color);
  }

  .growth-tasks__empty {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-8, 8px) var(--ui-space-12, 12px);
    padding: var(--ui-space-16, 16px);
    border: 1px solid var(--card-border-color);
    border-radius: 10px;
    background: var(--workbench-subcard-bg);
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.6;
  }

  .growth-tasks__empty-icon {
    flex: 0 0 auto;
    color: var(--success-color);
  }

  .growth-tasks__empty-message {
    flex: 1 1 var(--ui-layout-180, 180px);
    min-width: 0;
  }

  .growth-tasks__completed-toggle {
    flex: 0 0 auto;
    margin-left: auto;
  }

  .growth-tasks__action {
    align-self: flex-start;
  }

  .growth-tasks--compact {
    gap: var(--ui-space-9, 9px);
  }

  .growth-tasks--compact .growth-task {
    padding: var(--ui-space-9, 9px) var(--ui-space-10, 10px);
  }

  .growth-tasks--mobile {
    .growth-task__go,
    .growth-task__claim,
    .growth-tasks__completed-toggle,
    .growth-tasks__action {
      min-height: var(--ui-control-32, 32px);
    }
    .growth-task {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      column-gap: var(--ui-space-10, 10px);
      row-gap: var(--ui-space-4, 4px);
    }

    .growth-task > .growth-task-icon,
    .growth-task__body {
      grid-row: 1 / span 2;
    }

    .growth-task__body strong {
      white-space: normal;
      overflow-wrap: anywhere;
    }

    .growth-task__reward {
      grid-column: 3;
      grid-row: 1;
      text-align: right;
    }

    .growth-task__go,
    .growth-task__claim,
    .growth-task__completed,
    .growth-task__readonly {
      grid-column: 3;
      grid-row: 2;
      justify-self: end;
    }
  }
  .growth-tasks--route {
    .growth-tasks__header h2 {
      font-size: var(--ui-font-18, 18px);
    }
    .growth-tasks__list {
      gap: 0;
    }
    .growth-task {
      padding: var(--ui-space-14, 14px) 0;
      background: none;
      border: 0;
      border-radius: 0;
      & + .growth-task {
        border-top: 1px solid var(--surface-divider-color);
      }
    }
    .growth-task__body strong {
      font-size: var(--ui-font-14, 14px);
    }
    .growth-task__body span {
      white-space: normal;
      font-size: var(--ui-font-12, 12px);
    }
    .growth-task__reward {
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
    }
    .growth-task__completed,
    .growth-tasks__progress {
      padding: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
      border-radius: 6px;
      font-size: var(--ui-font-12, 12px);
      color: var(--success-color);
      background: color-mix(in srgb, var(--success-color) 10%, transparent);
    }
  }
</style>
