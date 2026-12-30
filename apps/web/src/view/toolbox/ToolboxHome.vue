<template>
  <main ref="pageRef" class="toolbox-home" data-mobile-resource-scroll>
    <div class="workshop-shell">
      <section class="toolbox-overview" aria-labelledby="toolbox-title">
        <h1 id="toolbox-title">{{ t('toolbox.title') }}</h1>
        <nav class="workshop-view-switch" :aria-label="t('toolbox.title')">
          <BTabs
            v-model:active-tab="homeView"
            variant="line"
            :options="[
              { key: 'work', label: t('toolbox.project.overview') },
              { key: 'catalog', label: t('toolbox.home.allToolsTitle') },
            ]"
          />
        </nav>
        <div v-if="!isGuest" class="toolbox-home__balances">
          <MemberToolAllowanceLink v-if="workshopRemaining !== null" tool="workshop" :remaining="workshopRemaining" />
          <BButton type="text" tone="muted" trailing-chevron @click="router.push({ name: 'aiUsage' })">
            {{ t('toolbox.aiQuotaBalance') }} <strong>{{ aiQuotaBalanceLabel }}</strong>
          </BButton>
          <BButton type="text" tone="muted" trailing-chevron @click="router.push({ name: 'pointsUsage' })">
            <span class="desktop-hint">{{ t('toolbox.pointsBalance') }}</span
            ><span class="mobile-hint">{{ t('toolbox.pointsLabel') }}</span>
            <strong>{{ pointsBalanceLabel }}</strong>
          </BButton>
        </div>
      </section>

      <section
        v-if="!user.id || user.role === 'visitor'"
        class="toolbox-guest-guide"
        aria-labelledby="toolbox-guest-title"
      >
        <div>
          <h2 id="toolbox-guest-title">{{ t('toolbox.home.guestTitle') }}</h2>
          <p>{{ t('toolbox.home.guestDescription') }}</p>
        </div>
        <BButton type="primary" @click="router.push({ name: 'login' })">{{ t('toolbox.home.guestAction') }}</BButton>
      </section>

      <div v-if="catalogDegraded" class="toolbox-catalog__notice" role="status">
        <SvgIcon :src="icon.toolbox.audit" size="16" />
        <p>{{ t('toolbox.home.catalogFallback') }}</p>
        <BButton size="small" @click="loadCatalog">{{ t('common.retry') }}</BButton>
      </div>
      <div v-if="homeView === 'work'" class="workshop-overview" :class="{ 'has-tasks': showTasks }">
        <BButton
          v-if="showTasks && attentionJob"
          type="ghost"
          class="workshop-attention"
          :class="{ 'is-error': hasFailedJobs }"
          trailing-chevron
          @click="taskSection?.scrollIntoView({ block: 'start' })"
        >
          <span>{{ taskAttentionSummary }}</span
          >{{ t('toolbox.presentation.viewTasks') }}
        </BButton>
        <section
          v-if="canReadProjects"
          class="toolbox-section toolbox-continue"
          :class="{ 'is-start': startProject }"
          aria-labelledby="toolbox-continue-title"
        >
          <header class="toolbox-section__head">
            <h2 id="toolbox-continue-title">{{
              t(
                startProject
                  ? 'toolbox.presentation.emptyProject'
                  : isGuest
                    ? 'toolbox.project.examples'
                    : 'toolbox.project.continueTitle',
              )
            }}</h2>
            <p v-if="startProject">
              <span class="desktop-hint">{{ t('toolbox.presentation.emptyProjectHint') }}</span>
              <span class="mobile-hint">{{ t('toolbox.presentation.mobileProjectHint') }}</span>
            </p>
            <div class="workshop-project-actions">
              <BButton
                v-if="!isGuest"
                class="toolbox-home__create"
                type="primary"
                :leading-icon="icon.common.plus"
                @click="openProjects(true)"
              >
                {{ t('toolbox.project.newProject') }}
              </BButton>
              <BButton type="text" tone="muted" trailing-chevron @click="openProjects(false)">{{
                t('toolbox.project.allProjects')
              }}</BButton>
              <BButton
                v-if="!isGuest && !showTasks"
                type="text"
                tone="muted"
                trailing-chevron
                :aria-label="t('toolbox.taskList.allTasks')"
                @click="openAllTasks"
                >{{ t('toolbox.presentation.allTasks') }}</BButton
              >
            </div>
          </header>
          <div v-if="overviewLoading" class="toolbox-home__state">
            <BLoading delayed inline loading :title="t('common.loading')" />
          </div>
          <div v-else-if="overviewFailed" class="toolbox-home__state is-error" role="alert">
            <SvgIcon :src="icon.toolbox.audit" size="20" />
            <span>
              <strong>{{ t('toolbox.home.loadFailed') }}</strong>
              <small>{{ t('toolbox.home.loadFailedHint') }}</small>
            </span>
            <BButton size="small" @click="loadOverview">{{ t('common.retry') }}</BButton>
          </div>
          <div v-else-if="!continueWorkspaces.length && isGuest" class="toolbox-home__state">{{
            t('toolbox.presentation.noExamples')
          }}</div>
          <div v-else-if="continueWorkspaces.length" class="toolbox-activity-grid">
            <BButton
              v-for="workspace in continueWorkspaces"
              :key="workspace.id"
              class="workshop-project"
              type="ghost"
              :class="`is-${presentation(toolboxWorkspaceToolId(workspace.kind)).accent}`"
              @click="openWorkspace(workspace)"
            >
              <span class="workshop-icon">
                <SvgIcon
                  :src="presentation(toolboxWorkspaceToolId(workspace.kind)).icon"
                  size="22"
                  aria-hidden="true"
                />
              </span>
              <span class="workshop-project__identity">
                <strong :title="workspace.title">{{ workspace.title }}</strong>
                <span class="toolbox-activity-card__type">{{ toolName(toolboxWorkspaceToolId(workspace.kind)) }}</span>
              </span>
              <span class="workshop-project__next" :title="workspace.nextStep || undefined">
                <template v-if="workspace.nextStep"
                  >{{ t('toolbox.workspace.nextStep') }} · {{ workspace.nextStep }}</template
                >
                <template v-else>{{ t('toolbox.workspace.noNextStep') }}</template>
              </span>
              <span class="workshop-project__meta">
                {{
                  t('toolbox.home.workspaceMeta', { resources: workspace.resourceCount, open: workspace.openItemCount })
                }}
                <small>{{
                  formatRelativeDate(Math.max(dateValue(workspace.lastOpenedAt), dateValue(workspace.updatedAt)))
                }}</small>
              </span>
              <SvgIcon class="workshop-project__arrow" :src="icon.ai.sourceArrow" size="15" aria-hidden="true" />
            </BButton>
          </div>
        </section>

        <section v-if="showTasks" ref="taskSection" class="toolbox-section toolbox-tasks">
          <header class="toolbox-section__head">
            <h2>{{ t('toolbox.presentation.tasks') }}</h2>
            <BButton
              type="text"
              tone="muted"
              trailing-chevron
              :aria-label="t('toolbox.taskList.allTasks')"
              @click="openAllTasks"
              >{{ t('toolbox.presentation.allTasks') }}</BButton
            >
          </header>
          <div class="toolbox-task-list" :class="{ 'is-single': continueJobs.length === 1 }">
            <div v-for="job in continueJobs" :key="job.id" class="toolbox-task-row">
              <BButton
                class="toolbox-activity-card"
                :class="[`is-${presentation(job.toolId).accent}`, { 'can-dismiss': canDismissTask(job) }]"
                type="ghost"
                :title="taskContinueDescription(job)"
                @click="openTask(job)"
              >
                <span class="workshop-icon"
                  ><SvgIcon :src="presentation(job.toolId).icon" size="21" aria-hidden="true"
                /></span>
                <span class="toolbox-activity-card__topline">
                  <strong :title="taskTitle(job)">{{ taskTitle(job) }}</strong>
                  <BChip :tone="taskTone(job)">{{ taskStateLabel(job) }}</BChip>
                </span>
                <small>{{ toolName(job.toolId) }} · {{ formatRelativeDate(job.updatedAt) }}</small>
                <span class="toolbox-activity-card__action">
                  {{
                    t(
                      isReadyTask(job)
                        ? 'toolbox.home.viewResultAction'
                        : isFailedTask(job)
                          ? 'toolbox.presentation.viewDetails'
                          : 'toolbox.home.viewProgressAction',
                    )
                  }}
                  <SvgIcon v-if="continueJobs.length === 1" :src="icon.ai.sourceArrow" size="15" aria-hidden="true" />
                </span>
              </BButton>
              <BTooltip v-if="canDismissTask(job)" :title="t('toolbox.home.dismissTask')" class="toolbox-task-dismiss">
                <BButton
                  type="ghost"
                  icon-only
                  :loading="dismissingJobs.has(job.id)"
                  :aria-label="t('toolbox.home.dismissTaskLabel', { title: taskTitle(job) })"
                  @click="confirmDismissTask(job)"
                >
                  <SvgIcon :src="icon.common.close" size="17" />
                </BButton>
              </BTooltip>
            </div>
          </div>
        </section>

        <section class="toolbox-section toolbox-quick" aria-labelledby="toolbox-quick-title">
          <header class="toolbox-section__head">
            <h2 id="toolbox-quick-title">{{ t('toolbox.presentation.commonTools') }}</h2>
            <BButton type="text" tone="muted" trailing-chevron @click="homeView = 'catalog'">{{
              t('toolbox.home.allToolsTitle')
            }}</BButton>
          </header>
          <div v-if="catalogLoading" class="toolbox-home__state">
            <BLoading delayed inline loading :title="t('common.loading')" />
          </div>
          <div v-else-if="catalogFailed" class="toolbox-home__state is-error" role="alert">
            <span
              ><strong>{{ t('toolbox.home.loadFailed') }}</strong
              ><small>{{ t('toolbox.home.loadFailedHint') }}</small></span
            >
            <BButton size="small" @click="loadCatalog">{{ t('common.retry') }}</BButton>
          </div>
          <div v-else-if="quickTools.length" class="toolbox-quick-grid">
            <ToolboxToolCard
              v-for="tool in quickTools.slice(0, 4)"
              :key="tool.id"
              class="toolbox-quick-card"
              variant="featured"
              :pinned="isPinned(tool.id)"
              v-bind="cardProps(tool)"
              @open="openTool(tool)"
            />
          </div>
          <div v-else class="toolbox-home__state">
            <span
              ><strong>{{ t('toolbox.home.quickEmpty') }}</strong
              ><small>{{ t('toolbox.home.quickEmptyHint') }}</small></span
            >
          </div>
        </section>
        <div class="toolbox-more">
          <ToolboxToolCard
            v-for="tool in moreTools"
            :key="tool.id"
            variant="compact"
            v-bind="cardProps(tool)"
            @open="openTool(tool)"
          />
          <BButton class="toolbox-external-link" type="text" tone="muted" @click="openDeveloperToolbox">
            {{ t('toolbox.home.developerToolbox')
            }}<SvgIcon :src="icon.ai.sourceExternal" size="15" aria-hidden="true" />
          </BButton>
        </div>
      </div>
      <section v-else class="toolbox-section toolbox-catalog" aria-labelledby="toolbox-catalog-title">
        <header class="toolbox-section__head toolbox-catalog__head sr-only">
          <h2 id="toolbox-catalog-title">{{ t('toolbox.home.allToolsTitle') }}</h2>
          <p>{{ t('toolbox.home.allToolsDescription') }}</p>
        </header>
        <div class="toolbox-catalog__layout">
          <div
            ref="groupNavRef"
            class="toolbox-group-filter"
            role="navigation"
            :aria-label="t('toolbox.home.toolCategoryLabel')"
          >
            <BChip
              v-for="group in groupOptions"
              :key="group.value"
              tone="neutral"
              size="medium"
              interactive
              :selected="activeToolGroup === group.value"
              :data-group="group.value"
              :disabled="!group.count && group.value !== 'all'"
              :aria-current="activeToolGroup === group.value ? 'location' : undefined"
              @click="navigateToToolGroup(group.value)"
            >
              <SvgIcon :src="group.glyph" size="18" aria-hidden="true" />{{ group.label }}<span>{{ group.count }}</span>
            </BChip>
          </div>
          <div class="toolbox-catalog__content">
            <div class="toolbox-catalog__controls" ref="catalogControlsRef">
              <div class="toolbox-catalog__search">
                <BInput
                  ref="searchInput"
                  v-model:value="keyword"
                  :aria-label="t('toolbox.searchPlaceholder')"
                  clearable
                  :placeholder="t('toolbox.searchPlaceholder')"
                  height="var(--ui-layout-42, 42px)"
                >
                  <template #prefix><SvgIcon :src="icon.navigation.search" size="18" /></template>
                </BInput>
                <span v-if="!keyword" aria-hidden="true">⌘ K</span>
              </div>
              <div class="toolbox-mobile-filters">
                <BSelect
                  variant="compact"
                  :leading-icon="icon.cloudSpace.filter"
                  :highlighted="activeToolGroup !== 'all'"
                  :value="activeToolGroup"
                  :options="mobileGroupOptions"
                  :aria-label="t('toolbox.home.toolCategoryLabel')"
                  @update:value="navigateToToolGroup(String($event) as ToolboxHomeGroupId | 'all')"
                />
                <BSelect
                  variant="compact"
                  :leading-icon="icon.cloudSpace.filter"
                  :highlighted="activeCategory !== 'all'"
                  v-model:value="activeCategory"
                  :options="mobileCategoryOptions"
                  :aria-label="t('toolbox.presentation.allFees')"
                />
              </div>
              <div class="toolbox-category-filter" :aria-label="t('toolbox.presentation.allFees')">
                <BChip
                  v-for="category in categoryOptions"
                  :key="category.value"
                  tone="neutral"
                  size="medium"
                  interactive
                  :selected="activeCategory === category.value"
                  @click="activeCategory = category.value"
                >
                  {{ category.label }}
                </BChip>
              </div>
            </div>

            <div v-if="catalogLoading" class="toolbox-home__state">
              <BLoading delayed inline loading :title="t('common.loading')" />
            </div>
            <div v-else-if="catalogFailed" class="toolbox-home__state is-error" role="alert">
              <span>{{ t('common.requestFailedDescription') }}</span>
              <BButton size="small" @click="loadCatalog">{{ t('common.retry') }}</BButton>
            </div>
            <div v-else-if="!visibleGroups.length" class="toolbox-home__state is-empty">
              <SvgIcon :src="icon.navigation.search" size="24" />
              <strong>{{ t('toolbox.emptySearch') }}</strong>
              <p>{{ t('toolbox.presentation.searchHint') }}</p>
              <BButton type="text" @click="clearFilters">{{
                t(activeCategory === 'all' ? 'toolbox.clearSearch' : 'toolbox.presentation.resetFilters')
              }}</BButton>
            </div>
            <div v-else class="toolbox-home-groups">
              <section
                v-for="group in visibleGroups"
                :key="group.id"
                :id="`toolbox-home-group-${group.id}`"
                class="toolbox-home-group"
                :class="`is-${group.id}`"
                :aria-labelledby="`toolbox-group-${group.id}`"
              >
                <header class="toolbox-home-group__head">
                  <h3 :id="`toolbox-group-${group.id}`">{{ t(`toolbox.homeGroup.${group.id}.title`) }}</h3>
                  <span>{{ t('toolbox.home.toolCount', group.tools.length + Number(group.showCutoutPreview)) }}</span>
                  <BButton
                    v-if="group === visibleGroups[0] && (keyword.trim() || activeCategory !== 'all')"
                    type="text"
                    size="small"
                    @click="clearFilters"
                  >
                    {{ t('toolbox.presentation.resetFilters') }}
                  </BButton>
                </header>
                <div class="toolbox-grid">
                  <div v-for="tool in group.tools" :key="tool.id" class="toolbox-card-wrap">
                    <ToolboxToolCard
                      class="toolbox-card"
                      :variant="group.id === 'prepare' ? 'file' : 'catalog'"
                      :pinned="isPinned(tool.id)"
                      v-bind="cardProps(tool)"
                      @open="openTool(tool)"
                    >
                      <BButton
                        v-if="!isGuest && tool.id === 'research_workspace'"
                        type="text"
                        :leading-icon="icon.common.plus"
                        size="small"
                        @click="openProjects(true)"
                      >
                        {{ t('toolbox.project.newProject') }}
                      </BButton>
                    </ToolboxToolCard>
                    <BTooltip
                      v-if="!user.adminContext"
                      class="toolbox-card__pin-wrap"
                      :title="t(isPinned(tool.id) ? 'toolbox.home.unpinTool' : 'toolbox.home.pinTool')"
                    >
                      <BButton
                        class="toolbox-card__pin"
                        :disabled="pinsLoading || savingToolId === tool.id"
                        :aria-disabled="!!savingToolId || pinsLoading"
                        :aria-busy="savingToolId === tool.id || undefined"
                        type="text"
                        :class="{ 'is-pinned': isPinned(tool.id) }"
                        :aria-label="t(isPinned(tool.id) ? 'toolbox.home.unpinTool' : 'toolbox.home.pinTool')"
                        :aria-pressed="isPinned(tool.id)"
                        @click.stop="togglePinnedTool(tool.id)"
                      >
                        <SvgIcon
                          class="toolbox-card__pin-icon"
                          :src="icon.contextMenu.pin"
                          size="16"
                          aria-hidden="true"
                        />
                        <span v-if="isPinned(tool.id)">{{ t('toolbox.home.pinnedState') }}</span>
                      </BButton>
                    </BTooltip>
                  </div>
                  <div v-if="group.showCutoutPreview" class="toolbox-card-wrap">
                    <ToolboxToolCard
                      class="toolbox-card"
                      tool-id="local_cutout_preview"
                      variant="file"
                      :icon-src="icon.toolbox.image"
                      :name="t('toolbox.presentation.cutoutPreview.name')"
                      :description="t('toolbox.presentation.cutoutPreview.description')"
                      :billing="t('toolbox.localFreeLabel')"
                      billing-tone="success"
                      @open="openCutoutPreview"
                    />
                  </div>
                </div>
              </section>
            </div>
            <aside class="toolbox-external-card" :aria-label="t('toolbox.home.developerToolbox')">
              <SvgIcon :src="icon.toolbox.home" size="21" aria-hidden="true" /><div class="toolbox-external-card__copy">
                <h3>{{ t('toolbox.home.developerToolbox') }}</h3>
                <p>{{ t('toolbox.home.developerToolboxDescription') }}</p>
              </div>
              <BButton class="toolbox-external-link" type="text" @click="openDeveloperToolbox">
                {{ t('toolbox.home.openDeveloperToolbox') }}
                <SvgIcon :src="icon.ai.sourceExternal" size="16" aria-hidden="true" />
              </BButton>
            </aside>
          </div>
        </div>
      </section>
    </div>
  </main>
</template>

<script lang="ts">
  import { createRecentPageRead } from '@/utils/recentPageRead';
  import type { ToolboxCatalogItem, ToolboxHomeOverview } from '@/api/toolbox';

  const catalogRead = createRecentPageRead<ToolboxCatalogItem[]>(30_000);
  const overviewRead = createRecentPageRead<ToolboxHomeOverview>(15_000);
</script>

<script setup lang="ts">
  import { findScrollContainer } from '@/utils/scrollContainer';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import { TOOLBOX_TOOL_CATALOG, type ToolboxToolId } from '@lightnote/shared/toolbox-protocol';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BChip from '@/components/base/BasicComponents/BChip.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import ToolboxToolCard from './components/ToolboxToolCard.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import {
    fetchToolboxCatalog,
    fetchToolboxHome,
    dismissToolboxJob,
    type ToolboxHomeWorkspaceSummary,
    type ToolboxJob,
  } from '@/api/toolbox';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { formatAiQuotaTokens, useAiQuotaStatus } from '@/composables/useAiQuotaStatus';
  import { useGrowth } from '@/composables/useGrowth';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import icon from '@/config/icon';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { useDensityScrollAnchor } from '@/composables/useDensityScrollAnchor';
  import {
    TOOLBOX_HOME_GROUPS,
    TOOLBOX_DEFAULT_QUICK_TOOL_IDS,
    TOOLBOX_PRESENTATION,
    toolboxJobStatusTone,
    resolveToolboxQuickToolIds,
    toolboxToolPath,
    toolboxWorkspaceToolId,
  } from '@/config/toolbox';
  import { useUserStore } from '@/store';
  import { recordToolboxRecentUse, toolboxRecentUseIdentityKey } from '@/utils/toolboxRecentUse';
  import { restoreToolboxScrollSnapshot, saveToolboxScrollSnapshot } from '@/utils/toolboxNavigation';
  import MemberToolAllowanceLink from '@/view/membership/MemberToolAllowanceLink.vue';
  import { useMemberToolRemaining } from '@/composables/useMemberToolRemaining';
  import { useToolboxPinnedTools } from '@/composables/useToolboxPinnedTools';
  import { TOOLBOX_PINNED_TOOL_LIMIT } from '@/utils/toolboxPinnedTools';

  import {
    toolboxTaskTitle,
    toolboxTaskStateLabel,
    toolboxTaskReady,
    toolboxTaskCanDismiss,
  } from '@/utils/toolboxTaskPresentation';
  import { toolboxProjectRevision } from '@/utils/toolboxProjectState';
  import { notifyToolboxTaskChange, toolboxTaskChange } from '@/utils/toolboxTaskState';
  function taskTitle(job: ToolboxJob) {
    return toolboxTaskTitle(job, t, locale.value);
  }
  function openAllTasks() {
    rememberHomeScroll();
    void router.push('/toolbox/tasks');
  }
  type CategoryFilter = 'all' | 'free' | 'ai_quota' | 'points';
  type ToolboxHomeGroupId = (typeof TOOLBOX_HOME_GROUPS)[number]['id'];

  function openCutoutPreview() {
    rememberHomeScroll();
    void router.push({ name: 'localCutoutPreview' });
  }

  function openDeveloperToolbox() {
    window.open('https://boluo66.top/toolkit/', '_blank', 'noopener,noreferrer');
  }

  const { t, te, locale } = useI18n();
  const { dimension } = useUiDensity();
  const router = useRouter();
  const route = useRoute();
  const user = useUserStore();
  const { remaining: workshopRemaining } = useMemberToolRemaining('workshop');
  const { growth, load: loadGrowth } = useGrowth();
  const { status: aiQuotaStatus, load: loadAiQuota } = useAiQuotaStatus({ autoLoad: false });
  const tools = ref<ToolboxCatalogItem[]>([]);
  const overview = ref<ToolboxHomeOverview | null>(null);
  const viewScrollOffsets = new Map<string, number>();
  const homeView = computed({
    get: () => (route.query.view === 'catalog' ? 'catalog' : 'work'),
    set: (view: string) => {
      viewScrollOffsets.set(homeView.value, pageRef.value?.scrollTop || 0);
      rememberHomeScroll();
      void router.replace({ query: { ...route.query, view } });
    },
  });
  const catalogLoading = ref(true);
  const catalogFailed = ref(false);
  const catalogDegraded = ref(false);
  const overviewLoading = ref(false);
  const overviewFailed = ref(false);
  const keyword = ref('');
  const activeCategory = ref<CategoryFilter>('all');
  const activeToolGroup = ref<ToolboxHomeGroupId | 'all'>('all');
  const catalogControlsRef = ref<HTMLElement | null>(null);
  const searchInput = ref<InstanceType<typeof BInput> | null>(null);
  const pageRef = ref<HTMLElement | null>(null);
  useDensityScrollAnchor(pageRef);
  let overviewRequestVersion = 0;

  useMobileTopBar(['toolboxHome'], { searchMode: 'icon' });

  const canReadProjects = computed(() => !user.adminContext && !user.visitorWorkspace);
  const isGuest = computed(() => !user.id || user.role === 'visitor' || !!user.adminContext || !!user.visitorWorkspace);
  const identityKey = computed(() => toolboxRecentUseIdentityKey(user));
  const readOwner = computed(() => JSON.stringify([identityKey.value, user.adminContext?.id, user.visitorWorkspace]));
  const overviewKey = computed(() => JSON.stringify([
    readOwner.value, toolboxProjectRevision.value, toolboxTaskChange.value?.revision,
  ]));
  let catalogRequestVersion = 0;
  const aiQuotaBalanceLabel = computed(() =>
    aiQuotaStatus.value?.exempt
      ? t('toolbox.aiQuotaUnlimited')
      : formatAiQuotaTokens(aiQuotaStatus.value?.availableRemaining ?? aiQuotaStatus.value?.remaining, locale.value),
  );
  const pointsBalanceLabel = computed(() => {
    const points = growth.value?.points;
    if (points == null) return '—';
    return new Intl.NumberFormat(locale.value, {
      notation: points >= 10_000 ? 'compact' : 'standard',
      maximumFractionDigits: 1,
    }).format(points);
  });
  const categoryOptions = computed(() => [
    { value: 'all' as const, label: t('toolbox.home.allBillingFilter') },
    { value: 'free' as const, label: t('toolbox.free') },
    { value: 'ai_quota' as const, label: t('translation.quota') },
    ...(tools.value.some((tool) => tool.billingMedium === 'points')
      ? [{ value: 'points' as const, label: t('toolbox.pointsLabel') }]
      : []),
  ]);
  const mobileCategoryOptions = computed(() =>
    categoryOptions.value.map((option) => ({
      ...option,
      label: option.value === 'all' ? t('toolbox.presentation.allFees') : option.label,
    })),
  );
  const continueWorkspaces = computed(() =>
    (overview.value?.workspaces?.continue || [])
      .filter((item) => item.status === 'active')
      .sort(
        (a, b) =>
          Math.max(dateValue(b.lastOpenedAt) || 0, dateValue(b.updatedAt) || 0) -
          Math.max(dateValue(a.lastOpenedAt) || 0, dateValue(a.updatedAt) || 0),
      )
      .slice(0, 4),
  );
  const continueJobs = computed(() => {
    const tasks = overview.value?.tasks;
    const attention =
      tasks?.attention ||
      (tasks?.recent || []).filter((job) => job.status === 'failed' || job.save.status === 'save_failed');
    const active = tasks?.active || [],
      ready = tasks?.ready || [];
    // Keep a failure, an available result and an active task discoverable independently.
    const candidates = [attention[0], ready[0], active[0], ...attention, ...ready, ...active];
    const seen = new Set<string>();
    return candidates
      .filter((job): job is ToolboxJob => {
        if (!job) return false;
        if (seen.has(job.id)) return false;
        seen.add(job.id);
        return true;
      })
      .slice(0, 3);
  });
  const startProject = computed(
    () => !isGuest.value && !overviewLoading.value && !overviewFailed.value && !continueWorkspaces.value.length,
  );
  const showTasks = computed(
    () => !isGuest.value && !overviewLoading.value && !overviewFailed.value && continueJobs.value.length > 0,
  );
  const hasFailedJobs = computed(() => continueJobs.value.some(isFailedTask));
  const dismissingJobs = ref(new Set<string>());
  function canDismissTask(job: ToolboxJob) {
    return toolboxTaskCanDismiss(job);
  }
  function confirmDismissTask(job: ToolboxJob) {
    if (!canDismissTask(job) || dismissingJobs.value.has(job.id)) return;
    const identity = identityKey.value;
    Alert.alert({
      title: t('toolbox.home.dismissTask'),
      content: t('toolbox.home.dismissTaskHint'),
      okText: t('toolbox.home.dismissTask'),
      cancelText: t('common.cancel'),
      onOk: () => void runDismissTask(job.id, identity),
    });
  }
  async function runDismissTask(jobId: string, identity: string) {
    if (identity !== identityKey.value || dismissingJobs.value.has(jobId)) return;
    dismissingJobs.value.add(jobId);
    try {
      await dismissToolboxJob(jobId);
      if (identity !== identityKey.value) return;
      ++overviewRequestVersion;
      overviewLoading.value = false;
      const tasks = overview.value?.tasks;
      if (tasks) {
        tasks.active = tasks.active.filter((job) => job.id !== jobId);
        tasks.ready = tasks.ready.filter((job) => job.id !== jobId);
        tasks.recent = tasks.recent.filter((job) => job.id !== jobId);
        tasks.attention = tasks.attention?.filter((job) => job.id !== jobId);
      }
      notifyToolboxTaskChange(user.id, jobId);
    } catch {
      if (identity === identityKey.value) message.error(t('toolbox.home.dismissTaskFailed'));
    } finally {
      dismissingJobs.value.delete(jobId);
    }
  }
  const attentionJob = computed(() => continueJobs.value.find(needsAttention));
  const taskSection = ref<HTMLElement | null>(null);
  const taskAttentionSummary = computed(() => {
    const failed = continueJobs.value.filter(isFailedTask).length;
    const ready = continueJobs.value.filter(needsAttention).length - failed;
    return [
      ready ? t('toolbox.home.readyTaskCount', { count: ready }, ready) : '',
      failed ? t('toolbox.home.failedTaskCount', { count: failed }, failed) : '',
    ]
      .filter(Boolean)
      .join(' · ');
  });
  function needsAttention(job: ToolboxJob) {
    return isReadyTask(job) || isFailedTask(job);
  }
  function isFailedTask(job: ToolboxJob) {
    return job.status === 'failed' || job.save.status === 'save_failed';
  }
  const enabledToolIds = computed(() => new Set(tools.value.map((tool) => tool.id)));
  const quickTools = computed(() => {
    const byId = new Map(tools.value.map((tool) => [tool.id, tool]));
    const candidates = resolveToolboxQuickToolIds(pinnedToolIds.value);
    if (catalogDegraded.value) candidates.push(...byId.keys());
    const seen = new Set<string>();
    return candidates
      .map((toolId) => byId.get(toolId as ToolboxToolId))
      .filter((tool): tool is ToolboxCatalogItem => {
        if (!tool || seen.has(tool.id)) return false;
        if (
          isGuest.value &&
          tool.id !== TOOLBOX_DEFAULT_QUICK_TOOL_IDS[0] &&
          (tool.billingMedium !== 'free' || tool.executionMode !== 'browser')
        )
          return false;
        seen.add(tool.id);
        return true;
      })
      .slice(0, TOOLBOX_PINNED_TOOL_LIMIT);
  });
  const moreTools = computed(() => {
    const featuredIds = new Set(quickTools.value.slice(0, 4).map((tool) => tool.id));
    const ids = new Set([...quickTools.value.slice(4).map((tool) => tool.id), 'forms', 'ocr_to_text']);
    return tools.value.filter(
      (tool) =>
        ids.has(tool.id) &&
        !featuredIds.has(tool.id) &&
        (!isGuest.value || (tool.executionMode === 'browser' && tool.billingMedium === 'free')),
    );
  });
  const visibleTools = computed(() => {
    const query = keyword.value.trim().toLocaleLowerCase(locale.value);
    return tools.value.filter((tool) => {
      if (activeCategory.value !== 'all' && !tool.billingMedia.includes(activeCategory.value)) return false;
      if (!query) return true;
      return [
        displayToolName(tool.id),
        toolName(tool.id),
        toolDescription(tool.id),
        shortDescription(tool.id),
        t('toolbox.tool.' + tool.id + '.output'),
      ]
        .join(' ')
        .toLocaleLowerCase(locale.value)
        .includes(query);
    });
  });
  const showCutoutPreview = computed(() => {
    if (!import.meta.env.DEV || !['all', 'free'].includes(activeCategory.value)) return false;
    const query = keyword.value.trim().toLocaleLowerCase(locale.value);
    return [t('toolbox.presentation.cutoutPreview.name'), t('toolbox.presentation.cutoutPreview.description')]
      .join(' ')
      .toLocaleLowerCase(locale.value)
      .includes(query);
  });
  const visibleGroups = computed(() => {
    const byId = new Map(visibleTools.value.map((tool) => [tool.id, tool]));
    return TOOLBOX_HOME_GROUPS.map((group) => ({
      ...group,
      showCutoutPreview: group.id === 'prepare' && showCutoutPreview.value,
      tools: (group.id === 'workspace'
        ? group.toolIds.filter((id) => !['learning_workspace', 'writing_workspace'].includes(id))
        : group.toolIds
      )
        .map((id) => byId.get(id))
        .filter((tool): tool is ToolboxCatalogItem => Boolean(tool)),
    })).filter((group) => group.tools.length > 0 || group.showCutoutPreview);
  });

  const groupOptions = computed(() => {
    const counts = new Map(
      visibleGroups.value.map((group) => [group.id, group.tools.length + Number(group.showCutoutPreview)]),
    );
    return [
      {
        value: 'all' as const,
        label: t('toolbox.home.allCategories'),
        glyph: icon.infrastructure.overview,
        count: [...counts.values()].reduce((a, b) => a + b, 0),
      },
      ...TOOLBOX_HOME_GROUPS.map((group) => ({
        value: group.id,
        label: t(`toolbox.homeGroup.${group.id}.title`),
        glyph: group.icon,
        count: counts.get(group.id) ?? 0,
      })),
    ];
  });
  const mobileGroupOptions = computed(() => groupOptions.value.filter((group) => group.value === 'all' || group.count));

  const groupNavRef = ref<HTMLElement | null>(null);
  let groupScrollFrame = 0;
  let preferredToolGroup: ToolboxHomeGroupId | 'all' = 'all';
  function groupScrollContext() {
    const rail = groupNavRef.value;
    if (!rail) return null;
    const isMobile = getComputedStyle(rail).display === 'none';
    const nav = isMobile ? catalogControlsRef.value : rail;
    if (!nav) return null;
    const owner = findScrollContainer(nav);
    const documentOwner = owner === document.scrollingElement;
    const top = documentOwner ? 0 : owner.getBoundingClientRect().top;
    const inset = isMobile ? nav.offsetHeight + dimension(8) : dimension(20);
    return { owner, top, inset };
  }
  function syncToolGroup() {
    groupScrollFrame = 0;
    if (homeView.value !== 'catalog') return;
    const context = groupScrollContext();
    if (!context) return;
    const { owner, top, inset } = context;
    const sections = visibleGroups.value.map((group) => ({
      id: group.id,
      top: document.getElementById(`toolbox-home-group-${group.id}`)?.getBoundingClientRect().top ?? Infinity,
    }));
    // A short directory can put several anchors at the same maximum scroll offset.
    const atEnd = owner.scrollTop + owner.clientHeight >= owner.scrollHeight - 1;
    const requested = sections.find((section) => section.id === preferredToolGroup);
    if (atEnd && requested && requested.top >= top + inset - dimension(4)) {
      activeToolGroup.value = requested.id;
      return;
    }
    const current =
      atEnd && owner.scrollTop > 0
        ? sections.at(-1)
        : sections.filter((section) => section.top <= top + inset + dimension(4)).at(-1);
    activeToolGroup.value = current?.id ?? 'all';
  }
  function onToolGroupScroll(event?: Event) {
    if (event?.target === groupNavRef.value) return;
    if (!groupScrollFrame) groupScrollFrame = requestAnimationFrame(syncToolGroup);
  }
  function navigateToToolGroup(groupId: ToolboxHomeGroupId | 'all') {
    preferredToolGroup = groupId;
    const context = groupScrollContext();
    const section = groupId === 'all' ? pageRef.value : document.getElementById(`toolbox-home-group-${groupId}`);
    if (!context || !section) return;
    const { owner, top, inset } = context;
    activeToolGroup.value = groupId;
    owner.scrollTo({
      top: groupId === 'all' ? 0 : Math.max(0, owner.scrollTop + section.getBoundingClientRect().top - top - inset),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
    onToolGroupScroll();
  }
  watch([keyword, activeCategory], () => {
    preferredToolGroup = 'all';
    activeToolGroup.value = 'all';
    if (pageRef.value) pageRef.value.scrollTop = 0;
  });
  watch([homeView, visibleGroups], () => nextTick(onToolGroupScroll));
  watch(homeView, async (view) => {
    await nextTick();
    if (viewScrollOffsets.has(view) && pageRef.value) {
      pageRef.value.scrollTop = viewScrollOffsets.get(view)!;
      return;
    }
    const restored = restoreToolboxScrollSnapshot({
      routeFullPath: route.fullPath,
      identityKey: identityKey.value,
      element: pageRef.value,
    });
    if (!restored && pageRef.value) pageRef.value.scrollTop = 0;
  });

  function presentation(toolId: string) {
    return TOOLBOX_PRESENTATION[toolId as ToolboxToolId] || TOOLBOX_PRESENTATION.material_to_note;
  }
  const displayToolName = (toolId: string) =>
    toolId === 'research_workspace' ? t('toolbox.workspace.myProjects') : toolName(toolId);
  const toolName = (toolId: string) => t('toolbox.tool.' + toolId + '.name');
  const toolDescription = (toolId: string) => t('toolbox.tool.' + toolId + '.description');
  function shortDescription(toolId: string) {
    const key = `toolbox.presentation.shortDescription.${toolId}`;
    return te(key) ? t(key) : toolDescription(toolId);
  }
  function cardProps(tool: ToolboxCatalogItem) {
    return {
      toolId: tool.id,
      name: displayToolName(tool.id),
      description: shortDescription(tool.id),
      detail: toolDescription(tool.id),
      billing: billingLabel(tool),
      billingTone: billingTone(tool),
    };
  }
  function billingTone(tool: ToolboxCatalogItem): 'success' | 'pin' {
    return tool.price.kind === 'free' ? 'success' : 'pin';
  }
  function billingLabel(tool: ToolboxCatalogItem) {
    if (tool.price.kind === 'fixed') return t('toolbox.fixedPoints', { points: tool.price.min }, tool.price.min);
    if (tool.id === 'ocr_to_text') return t('toolbox.ocrBillingLabel');
    if (tool.price.kind !== 'free') {
      return tool.billingMedia.includes('ai_quota') ? t('translation.quota') : t('toolbox.pointsLabel');
    }
    return tool.executionMode === 'service' ? t('toolbox.accountFreeLabel') : t('toolbox.localFreeLabel');
  }
  function isReadyTask(job: ToolboxJob) {
    return toolboxTaskReady(job);
  }
  function taskTone(job: ToolboxJob) {
    if (isFailedTask(job)) return 'danger';
    if (isReadyTask(job)) return 'success';
    if (job.status === 'processing' || job.status === 'queued') return 'todo';
    return toolboxJobStatusTone(job.status);
  }
  function taskStateLabel(job: ToolboxJob) {
    if (isReadyTask(job) && job.save.status !== 'save_failed') return t('toolbox.taskList.filters.ready');
    return toolboxTaskStateLabel(job, t);
  }
  function taskContinueDescription(job: ToolboxJob) {
    if (job.save.status === 'save_failed') return t('toolbox.task.saveFailed');
    if (isReadyTask(job)) return t('toolbox.home.resultReadyDescription');
    if (job.status === 'failed') return t('toolbox.task.processingFailed');
    if (job.status === 'queued' && job.stage === 'retrying') return t('toolbox.task.retryingTitle');
    if (job.status !== 'processing') return t(`toolbox.task.${job.status}`);
    return t('toolbox.home.processingDescription');
  }
  function dateValue(value: string | number) {
    return typeof value === 'number' ? value : new Date(value).getTime();
  }
  function formatRelativeDate(value: string | number) {
    const timestamp = dateValue(value);
    if (!Number.isFinite(timestamp)) return '';
    const diff = timestamp - Date.now();
    const abs = Math.abs(diff);
    const formatter = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' });
    if (abs < 60_000) return formatter.format(0, 'second');
    if (abs < 3_600_000) return formatter.format(Math.round(diff / 60_000), 'minute');
    if (abs < 86_400_000) return formatter.format(Math.round(diff / 3_600_000), 'hour');
    if (abs < 604_800_000) return formatter.format(Math.round(diff / 86_400_000), 'day');
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(timestamp));
  }
  function clearFilters() {
    keyword.value = '';
    activeCategory.value = 'all';
    void nextTick(() => searchInput.value?.focus());
  }
  function rememberHomeScroll() {
    saveToolboxScrollSnapshot({
      routeFullPath: route.fullPath,
      identityKey: identityKey.value,
      element: pageRef.value,
    });
  }
  function openProjects(create: boolean) {
    rememberHomeScroll();
    void router.push({
      path: '/toolbox/research_workspace',
      query: create ? { create: '1', entry: 'workshop' } : { entry: 'workshop' },
    });
  }
  function openTool(tool: ToolboxCatalogItem) {
    if (
      tool.executionMode === 'service' &&
      !['research_workspace', 'learning_workspace', 'writing_workspace'].includes(tool.id) &&
      isGuest.value &&
      blockGuestWrite('toolbox-account')
    )
      return;
    if (tool.billingMedium !== 'free' && isGuest.value && blockGuestWrite('toolbox-paid')) return;
    recordToolboxRecentUse(user, tool.id);
    rememberHomeScroll();
    void router.push(toolboxToolPath(tool.id));
  }
  function openWorkspace(workspace: ToolboxHomeWorkspaceSummary) {
    recordToolboxRecentUse(user, toolboxWorkspaceToolId(workspace.kind));
    rememberHomeScroll();
    void router.push({
      path: toolboxToolPath(toolboxWorkspaceToolId(workspace.kind)),
      query: { workspace: workspace.id, entry: 'workshop' },
    });
  }
  function openTask(job: ToolboxJob) {
    recordToolboxRecentUse(user, job.toolId);
    rememberHomeScroll();
    void router.push(`/toolbox/task/${job.id}`);
  }
  const {
    toolIds: pinnedToolIds,
    savingToolId,
    loading: pinsLoading,
    refresh: refreshPinnedTools,
    toggle: togglePinnedTool,
  } = useToolboxPinnedTools(user, enabledToolIds, (kind) => {
    if (kind === 'limit') message.warning(t('toolbox.home.pinLimit', { count: TOOLBOX_PINNED_TOOL_LIMIT }));
    else message.error(t(kind === 'load' ? 'toolbox.home.pinLoadFailed' : 'toolbox.home.pinSaveFailed'));
  });
  function isPinned(toolId: string) {
    return pinnedToolIds.value.includes(toolId);
  }
  async function loadCatalog() {
    const version = ++catalogRequestVersion;
    const key = readOwner.value;
    const cached = catalogRead.peek(key);
    catalogLoading.value = !cached && !tools.value.length;
    catalogFailed.value = false;
    catalogDegraded.value = false;
    try {
      const result = cached ?? await catalogRead.read(key, async () =>
        (await fetchToolboxCatalog()).tools.filter((tool) => tool.availability.enabled),
      );
      if (version !== catalogRequestVersion) return;
      tools.value = result;
    } catch {
      if (version !== catalogRequestVersion) return;
      tools.value = TOOLBOX_TOOL_CATALOG.filter(
        (tool) => tool.availability.enabled && tool.executionMode === 'browser' && tool.billingMedium === 'free',
      ).map((tool) => ({
        ...tool,
        price: { kind: 'free' as const, currency: null, min: 0, max: 0 },
      }));
      catalogDegraded.value = true;
      catalogFailed.value = tools.value.length === 0;
    } finally {
      if (version === catalogRequestVersion) {
        catalogLoading.value = false;
        void refreshPinnedTools();
      }
    }
  }
  async function loadOverview(): Promise<void> {
    const version = ++overviewRequestVersion;
    if (!canReadProjects.value) {
      overviewLoading.value = false;
      overviewFailed.value = false;
      return;
    }
    // 项目与任务随时会变化。回访保留同一账号的内容，后台始终校准，写入后使用新版本。
    const key = overviewKey.value;
    overview.value ??= overviewRead.peek(key) ?? null;
    overviewLoading.value = !overview.value;
    overviewFailed.value = false;
    try {
      const result = await overviewRead.read(key, fetchToolboxHome);
      if (version !== overviewRequestVersion) return;
      if (key !== overviewKey.value) return loadOverview();
      overview.value = result;
    } catch {
      if (version === overviewRequestVersion) overviewFailed.value = true;
    } finally {
      if (version === overviewRequestVersion) overviewLoading.value = false;
    }
  }
  function handleSearchShortcut(event: KeyboardEvent) {
    if (homeView.value === 'catalog' && (event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === 'k') {
      event.preventDefault();
      searchInput.value?.focus();
    }
  }

  watch(readOwner, () => {
    viewScrollOffsets.clear();
    tools.value = [];
    void loadCatalog();
    overview.value = null;
    void loadOverview();
    if (!isGuest.value) void Promise.all([loadGrowth(), loadAiQuota()]);
  });
  async function initializeHome() {
    window.addEventListener('keydown', handleSearchShortcut);
    await Promise.all([
      loadCatalog(),
      loadOverview(),
      isGuest.value ? Promise.resolve() : loadGrowth(),
      isGuest.value ? Promise.resolve() : loadAiQuota(),
    ]);
    await nextTick();
    window.requestAnimationFrame(() => {
      restoreToolboxScrollSnapshot({
        routeFullPath: route.fullPath,
        identityKey: identityKey.value,
        element: pageRef.value,
      });
    });
  }
  onMounted(() => {
    document.addEventListener('scroll', onToolGroupScroll, { capture: true, passive: true });
    window.addEventListener('resize', onToolGroupScroll, { passive: true });
    void initializeHome();
  });
  onBeforeUnmount(() => {
    document.removeEventListener('scroll', onToolGroupScroll, true);
    window.removeEventListener('resize', onToolGroupScroll);
    cancelAnimationFrame(groupScrollFrame);
    overviewRequestVersion += 1;
    catalogRequestVersion += 1;
    window.removeEventListener('keydown', handleSearchShortcut);
  });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  @import (reference) '@/assets/css/ui-density.less';
  @import (reference) './toolboxPresentation.less';
  @import './toolboxPageScroll.less';

  .toolbox-home {
    .toolbox-page-scroll();
    .workspace-open-surface();
    padding: 0 clamp(.ui-space(20px) [], 3vw, .ui-space(48px) []) .ui-space(12px) [];
    color: var(--workspace-text);
    line-height: 1.5;
    h1,
    h2,
    h3,
    p {
      margin: 0;
    }
    h2,
    h3 {
      font-size: .ui-font(18px) [];
      font-weight: 700;
    }
  }
  .workshop-shell {
    max-width: .ui-layout(1260px) [];
    margin-inline: auto;
  }
  .toolbox-overview {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    column-gap: .ui-space(32px) [];
    border-bottom: 1px solid var(--workspace-border);
    margin-bottom: .ui-space(28px) [];
    h1 {
      font-size: .ui-font(28px) [];
      line-height: 1.3;
      font-weight: 700;
      display: flex;
      align-items: center;
      min-height: .ui-layout(60px) [];
      &::after {
        content: '';
        height: .ui-layout(20px) [];
        margin-left: .ui-space(32px) [];
        border-right: 1px solid var(--workspace-border);
      }
    }
  }
  .workshop-view-switch {
    padding-inline: .ui-space(10px) [];
    :deep(.tab-container) {
      padding: 0;
      margin: 0;
      gap: .ui-space(44px) [];
      min-height: .ui-layout(84px) [];
      border: none;
      align-items: stretch;
    }
    :deep(.tab) {
      font-size: .ui-font(15px) [];
      color: var(--workspace-muted);
      font-weight: 550;
    }
    :deep(.tab.is-active) {
      font-weight: 700;
    }
    :deep(.tab.is-active),
    :deep(.tab:hover) {
      color: var(--workspace-purple-text);
    }
    :deep(.tab:focus-visible) {
      outline: 2px solid var(--workspace-purple-text);
      outline-offset: -2px;
    }
    :deep(.underline) {
      height: .ui-layout(3px) [];
      bottom: -1px;
      border-radius: 2px;
    }
  }
  .toolbox-home__balances {
    margin-left: auto;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    column-gap: .ui-space(20px) [];
    min-height: .ui-control(42px) [];
    font-variant-numeric: tabular-nums;
    > * + *::before {
      content: '';
      height: .ui-layout(14px) [];
      border-left: 1px solid var(--workspace-border);
      margin-right: .ui-space(12px) [];
    }
    strong {
      color: var(--workspace-text);
      font-weight: 700;
    }
    .member-allowance {
      font-weight: 600;
      font-size: .ui-font(13px) [];
    }
  }
  .toolbox-section__head,
  .toolbox-home__balances,
  .toolbox-more {
    .text_btn {
      padding-inline: 0;
      gap: .ui-space(6px) [];
      font-weight: 550;
      font-size: .ui-font(13px) [];
    }
  }
  .toolbox-guest-guide,
  .toolbox-catalog__notice,
  .toolbox-home__state {
    display: flex;
    align-items: center;
    gap: .ui-space(12px) [];
    flex-wrap: wrap;
    padding: .ui-space(16px) [];
    border-radius: 12px;
    font-size: .ui-font(13px) [];
    color: var(--workspace-muted);
    strong {
      color: var(--workspace-text);
      font-size: .ui-font(14px) [];
    }
    small {
      display: block;
      font-size: .ui-font(12px) [];
    }
  }
  .toolbox-guest-guide,
  .toolbox-catalog__notice {
    .workspace-canvas-surface();
    margin-bottom: .ui-space(16px) [];
    h2 {
      font-size: .ui-font(16px) [];
      color: var(--workspace-text);
    }
  }
  .toolbox-guest-guide > div,
  .toolbox-catalog__notice > p {
    flex: 1 1 .ui-layout(210px) [];
  }
  .toolbox-home__state {
    justify-content: center;
    min-height: .ui-layout(140px) [];
    &.is-empty {
      .workspace-canvas-surface();
      flex-direction: column;
      flex-wrap: nowrap;
      box-sizing: border-box;
      text-align: center;
      strong {
        font-size: .ui-font(18px) [];
      }
      min-height: .ui-layout(228px) [];
    }
  }

  .workshop-overview {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    column-gap: .ui-space(20px) [];
  }
  .toolbox-section {
    min-width: 0;
  }
  .toolbox-section__head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: .ui-space(6px) [] .ui-space(12px) [];
    min-height: .ui-layout(62px) [];
    border-bottom: 1px solid var(--workspace-divider);
  }
  .toolbox-continue,
  .toolbox-tasks {
    .workspace-content-surface();
    padding: 0 .ui-space(24px) [] .ui-space(8px) [];
    border: 1px solid var(--workspace-border);
    box-shadow: var(--surface-card-shadow);
    border-radius: 16px;
  }
  .workshop-project-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .ui-space(6px) [] .ui-space(20px) [];
  }
  .toolbox-home__create.b_btn {
    font-size: .ui-font(13px) [];
    font-weight: 700;
    box-shadow: var(--surface-card-shadow);
  }
  .toolbox-continue:not(.is-start) .toolbox-home__create {
    order: 1;
  }
  .mobile-hint {
    display: none;
  }
  .toolbox-continue.is-start {
    .workspace-canvas-surface();
    position: relative;
    isolation: isolate;
    display: flex;
    align-items: center;
    padding: .ui-space(24px) [] .ui-space(36px) [];
    min-height: .ui-layout(210px) [];
    box-sizing: border-box;
    &::after {
      content: '';
      position: absolute;
      z-index: -1;
      right: 4%;
      width: 46%;
      max-width: .ui-layout(400px) [];
      height: 94%;
      top: 3%;
      background: url('@/assets/workshop/book.webp') center / contain no-repeat;
      mix-blend-mode: multiply;
    }
    .toolbox-section__head {
      display: block;
      border: none;
      width: 50%;
      h2 {
        font-size: .ui-font(24px) [];
      }
      p {
        font-size: .ui-font(14px) [];
        line-height: 1.65;
        margin: .ui-space(10px) [] 0 .ui-space(24px) [];
        color: var(--workspace-muted);
      }
    }
    .toolbox-home__create {
      height: .ui-control(38px) [];
      font-size: .ui-font(14px) [];
      padding-inline: .ui-space(18px) [];
    }
  }
  html[data-theme='night'] .toolbox-continue.is-start::after {
    background-image: url('@/assets/workshop/book-night.webp');
    mix-blend-mode: normal;
  }

  .workshop-project.b_btn,
  .toolbox-activity-card.b_btn {
    .toolbox-tool-accent();
    width: 100%;
    min-width: 0;
    height: auto;
    min-height: .ui-layout(76px) [];
    display: grid;
    align-content: center;
    justify-content: stretch;
    padding: .ui-space(12px) [] 0;
    gap: .ui-space(3px) [] .ui-space(14px) [];
    font-weight: 400;
    color: var(--workspace-muted);
    line-height: 1.5;
    text-align: left;
    white-space: normal;
    font-size: .ui-font(13px) [];
    small {
      font-size: .ui-font(12px) [];
    }
    strong {
      font-size: .ui-font(16px) [];
      color: var(--workspace-text);
      font-weight: 700;
    }
    strong,
    .workshop-project__next {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      min-width: 0;
    }
    &:hover {
      background: var(--workspace-canvas);
    }
  }
  .workshop-icon {
    grid-area: art;
    display: grid;
    place-items: center;
    width: .ui-layout(40px) [];
    height: .ui-layout(40px) [];
    color: var(--tool-accent);
    background: var(--tool-tint);
    border-radius: 10px;
  }
  .workshop-project.b_btn {
    grid-template-areas: 'art title meta arrow' 'art next meta arrow';
    grid-template-columns: auto minmax(0, 1fr) auto auto;
  }
  .workshop-project + .workshop-project,
  .toolbox-task-row + .toolbox-task-row {
    border-top: 1px solid var(--workspace-divider);
    border-radius: 0;
  }
  .workshop-project__identity,
  .toolbox-activity-card__topline {
    grid-area: title;
    display: flex;
    align-items: center;
    min-width: 0;
    gap: .ui-space(12px) [];
  }
  .toolbox-activity-card__type {
    font-size: .ui-font(12px) [];
    font-weight: 550;
    color: var(--tool-accent);
    flex: none;
  }
  .workshop-project__next {
    grid-area: next;
  }
  .workshop-project__meta {
    grid-area: meta;
    text-align: right;
    font-weight: 500;
    small {
      display: block;
      margin-top: .ui-space(5px) [];
      font-weight: 400;
    }
  }
  .workshop-project__arrow {
    grid-area: arrow;
  }
  .workshop-attention.b_btn {
    display: none;
  }
  .toolbox-task-row {
    position: relative;
    min-width: 0;
  }
  .toolbox-activity-card.b_btn {
    grid-template-areas: 'art title title' 'art time action';
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: .ui-space(3px) [] .ui-space(10px) [];
    strong {
      font-size: .ui-font(15px) [];
    }
    small {
      grid-area: time;
      overflow-wrap: anywhere;
    }
    &.can-dismiss .toolbox-activity-card__topline {
      padding-right: .ui-control(32px) [];
    }
    .workshop-icon {
      width: .ui-layout(34px) [];
      height: .ui-layout(34px) [];
    }
    .b-chip {
      border: none;
      font-size: .ui-font(11px) [];
      gap: .ui-space(6px) [];
      border-radius: 999px;
      padding-inline: .ui-space(8px) [];
      &::before {
        content: '';
        width: .ui-layout(6px) [];
        height: .ui-layout(6px) [];
        background: currentColor;
        border-radius: 50%;
      }
    }
  }
  .toolbox-activity-card__action {
    grid-area: action;
    display: flex;
    align-items: center;
    gap: .ui-space(6px) [];
    font-size: .ui-font(12px) [];
    color: var(--workspace-purple-text);
    font-weight: 550;
  }
  .toolbox-task-dismiss {
    position: absolute;
    right: calc(-1 * .ui-space(6px) []);
    top: .ui-space(8px) [];
    .b_btn {
      color: var(--workspace-muted);
    }
  }
  .is-single {
    .toolbox-activity-card.b_btn {
      grid-template-areas: 'art title' 'art time' '. action';
      grid-template-columns: auto minmax(0, 1fr);
      gap: .ui-space(4px) [] .ui-space(14px) [];
      padding-block: .ui-space(24px) [];
      strong {
        font-size: .ui-font(16px) [];
      }
      .workshop-icon {
        width: .ui-layout(40px) [];
        height: .ui-layout(40px) [];
      }
    }
    .toolbox-activity-card__action {
      margin-top: .ui-space(16px) [];
      font-size: .ui-font(14px) [];
    }
    .toolbox-task-dismiss {
      top: .ui-space(18px) [];
    }
  }
  .toolbox-quick,
  .toolbox-more {
    grid-column: 1/-1;
  }
  .toolbox-quick .toolbox-section__head {
    margin: .ui-space(30px) [] 0 .ui-space(14px) [];
    min-height: .ui-control(36px) [];
    border: none;
    h2 {
      font-size: .ui-font(20px) [];
    }
  }
  .toolbox-quick-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: .ui-space(16px) [];
  }
  .toolbox-more {
    margin-top: .ui-space(16px) [];
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .ui-space(10px) [] .ui-space(24px) [];
    .toolbox-external-link {
      margin-left: auto;
    }
  }

  .toolbox-catalog__layout {
    display: grid;
    grid-template-columns: .ui-layout(176px) [] minmax(0, 1fr);
    align-items: start;
    gap: .ui-space(24px) [];
  }
  .toolbox-group-filter {
    .workspace-navigation-colors();
    position: sticky;
    top: .ui-space(20px) [];
    display: grid;
    gap: .ui-space(6px) [];
    .b-chip {
      position: relative;
      width: 100%;
      min-height: .ui-control(42px) [];
      border: none;
      border-radius: 10px;
      padding-inline: .ui-space(14px) [];
      font-size: .ui-font(14px) [];
    }
    :deep(.b-chip__content) {
      flex: 1;
      display: flex;
      align-items: center;
      gap: .ui-space(12px) [];
      > span {
        margin-left: auto;
        font-size: .ui-font(13px) [];
      }
    }
    .b-chip:not(.b-chip--selected) {
      .workspace-navigation-default();
      color: var(--workspace-text);
      :deep(.b-chip__content > *) {
        color: var(--workspace-muted);
      }
      &:not(:disabled):hover {
        .workspace-navigation-hover();
      }
    }
    .b-chip.b-chip--selected {
      .workspace-navigation-selected();
      &::before {
        content: '';
        position: absolute;
        left: 0;
        height: .ui-layout(20px) [];
        width: .ui-layout(3px) [];
        border-radius: 2px;
        background: currentColor;
      }
    }
  }
  .toolbox-catalog__content {
    min-width: 0;
    padding-left: .ui-space(26px) [];
    border-left: 1px solid var(--workspace-divider);
  }
  .toolbox-catalog__controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: .ui-space(24px) [];
    margin-bottom: .ui-space(16px) [];
  }
  .toolbox-catalog__search {
    position: relative;
    min-width: 0;
    > span {
      position: absolute;
      top: 50%;
      right: .ui-space(12px) [];
      transform: translateY(-50%);
      color: var(--workspace-muted);
      font-size: .ui-font(12px) [];
      pointer-events: none;
      padding: .ui-space(2px) [] .ui-space(8px) [];
      border: 1px solid var(--workspace-divider);
      background: var(--workspace-canvas);
      border-radius: 6px;
    }
  }
  .toolbox-category-filter {
    display: flex;
    gap: .ui-space(4px) [];
    padding: .ui-space(4px) [];
    border-radius: 11px;
    background: var(--workspace-canvas);
    .b-chip {
      font-size: .ui-font(13px) [];
      padding-inline: .ui-space(18px) [];
      min-height: .ui-control(32px) [];
      border-radius: 8px;
      color: var(--workspace-muted);
      border: 1px solid transparent;
      background: transparent;
      &:hover {
        color: var(--workspace-text);
      }
      &.b-chip--selected {
        .workspace-content-surface();
        color: var(--workspace-purple-text);
        box-shadow: var(--surface-card-shadow);
      }
    }
  }
  .toolbox-mobile-filters {
    display: none;
  }
  .toolbox-home-group + .toolbox-home-group {
    margin-top: .ui-space(18px) [];
  }
  .toolbox-home-group__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    .b_btn {
      margin-left: auto;
      padding-inline: 0;
    }
    gap: .ui-space(12px) [];
    margin-bottom: .ui-space(10px) [];
    span {
      font-size: .ui-font(13px) [];
      color: var(--workspace-muted);
    }
  }
  .toolbox-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: .ui-space(16px) [];
  }
  .is-prepare .toolbox-grid {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, .ui-layout(164px) []), 1fr));
    gap: .ui-space(14px) [];
  }
  @media (min-width: 768px) {
    .is-prepare .toolbox-card-wrap:only-child {
      max-width: .ui-layout(400px) [];
    }
  }
  .toolbox-card-wrap {
    position: relative;
    min-width: 0;
  }
  .toolbox-card__pin-wrap {
    position: absolute;
    top: .ui-space(8px) [];
    right: .ui-space(8px) [];
  }
  .toolbox-card__pin.b_btn {
    width: var(--ui-control-32, 32px);
    height: var(--ui-control-32, 32px);
    padding: 0;
    color: var(--workspace-muted);
  }
  .toolbox-card__pin.b_btn.is-pinned {
    width: auto;
    padding-inline: var(--ui-space-8, 8px);
    gap: var(--ui-space-4, 4px);
    font-size: var(--ui-font-12, 12px);
    font-weight: 600;
    background-color: var(--chip-pin-bg);
    color: var(--workspace-purple-text);
  }
  .toolbox-card__pin-icon {
    transform: rotate(32deg);
    transition: transform 160ms ease-out;
  }
  .toolbox-card__pin.is-pinned .toolbox-card__pin-icon {
    transform: rotate(0deg);
  }
  @media (hover: hover) and (pointer: fine) {
    .toolbox-card__pin.b_btn:hover {
      color: var(--workspace-purple-text);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .toolbox-card__pin-icon {
      transition: none;
    }
  }

  .toolbox-external-card {
    .workspace-canvas-surface();
    display: flex;
    align-items: center;
    gap: .ui-space(12px) [];
    margin-top: .ui-space(20px) [];
    padding: .ui-space(14px) [] .ui-space(18px) [];
    color: var(--workspace-muted);
    border-radius: 12px;
    .toolbox-external-card__copy {
      display: flex;
      align-items: center;
      gap: .ui-space(20px) [];
      flex: 1;
    }
    h3 {
      font-size: .ui-font(14px) [];
      color: var(--workspace-text);
      flex: none;
    }
    p {
      font-size: .ui-font(13px) [];
    }
    .b_btn {
      font-size: .ui-font(13px) [];
      gap: .ui-space(6px) [];
      padding-inline: 0;
    }
  }
  .sr-only {
    position: absolute;
    /* ui-density-fixed: Screen-reader-only clipping box, not a visible interface dimension. */
    width: 1px;
    /* ui-density-fixed: Screen-reader-only clipping box, not a visible interface dimension. */
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @media (min-width: 1200px) {
    .workshop-overview.has-tasks {
      grid-template-columns: minmax(0, 1.87fr) minmax(.ui-layout(380px) [], 1fr);
    }
  }
  @media (min-width: 768px) and (max-width: 1199px) {
    .toolbox-overview {
      column-gap: .ui-space(18px) [];
      h1::after {
        margin-left: .ui-space(18px) [];
      }
    }
    .workshop-view-switch {
      padding: 0;
      :deep(.tab-container) {
        gap: .ui-space(24px) [];
        min-height: .ui-layout(68px) [];
      }
    }
    .toolbox-home__balances {
      column-gap: .ui-space(10px) [];
      > * + *::before {
        margin-right: .ui-space(4px) [];
      }
    }
    .workshop-overview.has-tasks {
      grid-template-columns: minmax(0, 1.5fr) minmax(.ui-layout(320px) [], 1fr);
      gap: .ui-space(14px) [];
    }
    .toolbox-continue,
    .toolbox-tasks {
      padding-inline: .ui-space(14px) [];
    }
    .toolbox-continue.is-start {
      padding: .ui-space(20px) [];
      .toolbox-section__head {
        width: 60%;
        h2 {
          font-size: .ui-font(21px) [];
        }
      }
      &::after {
        right: 1%;
        width: 40%;
      }
    }
    .toolbox-quick .toolbox-section__head {
      margin-top: .ui-space(12px) [];
    }
    .toolbox-quick-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .toolbox-catalog__layout {
      grid-template-columns: .ui-layout(154px) [] minmax(0, 1fr);
      gap: .ui-space(14px) [];
    }
    .toolbox-catalog__content {
      padding-left: .ui-space(14px) [];
    }
    .toolbox-catalog__controls {
      gap: .ui-space(12px) [];
    }
    .toolbox-category-filter .b-chip {
      padding-inline: .ui-space(10px) [];
    }
    .toolbox-catalog__search > span {
      display: none;
    }
    .toolbox-grid {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, .ui-layout(300px) []), 1fr));
    }
  }
  @media (max-width: 1199px) {
    .workshop-project.b_btn {
      grid-template-areas: 'art title arrow' 'art next arrow' '. meta arrow';
      grid-template-columns: auto minmax(0, 1fr) auto;
      column-gap: .ui-space(8px) [];
      .workshop-project__next,
      strong {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        white-space: normal;
        overflow-wrap: anywhere;
      }
    }
    .workshop-project__meta {
      text-align: left;
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: .ui-space(8px) [];
      font-size: .ui-font(12px) [];
      small {
        margin-top: 0;
      }
    }
    .workshop-icon {
      width: .ui-layout(34px) [];
      height: .ui-layout(34px) [];
    }
    .toolbox-section__head {
      padding-block: .ui-space(8px) [];
      min-height: .ui-control(52px) [];
      box-sizing: border-box;
    }
    .workshop-project-actions {
      column-gap: .ui-space(10px) [];
    }
    .toolbox-external-card .toolbox-external-card__copy {
      display: block;
    }
  }
  @media (max-width: 767px) {
    .toolbox-home {
      padding: 0 .ui-space(16px) [] .ui-space(24px) [];
    }
    .toolbox-overview {
      border: none;
      margin-bottom: .ui-space(6px) [];
      gap: 0 .ui-space(16px) [];
      position: relative;
      h1 {
        font-size: .ui-font(22px) [];
        min-height: .ui-layout(58px) [];
        &::after {
          margin-left: .ui-space(16px) [];
        }
      }
    }
    .workshop-view-switch {
      flex: 1 1 auto;
      padding: 0;
      :deep(.tab-container) {
        justify-content: space-around;
        min-height: .ui-layout(58px) [];
        gap: .ui-space(10px) [];
      }
      :deep(.tab) {
        font-size: .ui-font(14px) [];
      }
    }
    .toolbox-overview:lang(en) .member-allowance {
      flex-basis: 100%;
      justify-content: center;
    }
    .toolbox-overview:lang(en) .member-allowance + .b_btn::before {
      display: none;
    }
    .toolbox-overview:lang(en) h1::after {
      display: none;
    }
    .toolbox-overview:lang(en) h1 {
      font-size: .ui-font(20px) [];
      min-height: .ui-layout(44px) [];
    }
    .toolbox-overview:lang(en) .workshop-view-switch :deep(.tab-container) {
      min-height: .ui-layout(44px) [];
    }
    .toolbox-home__balances {
      margin: 0;
      width: 100%;
      min-height: .ui-control(42px) [];
      border-top: 1px solid var(--workspace-border);
      justify-content: center;
      column-gap: clamp(.ui-space(4px) [], 2vw, .ui-space(12px) []);
      > * + *::before {
        margin-right: .ui-space(2px) [];
      }
      .member-allowance,
      .text_btn {
        font-size: .ui-font(11.5px) [];
        gap: .ui-space(4px) [];
      }
      :deep(.member-allowance__arrow),
      :deep(.btn-chevron) {
        display: none;
      }
    }
    .toolbox-section__head {
      gap: .ui-space(4px) [];
      h2 {
        font-size: .ui-font(16px) [];
      }
      .text_btn {
        font-size: .ui-font(12px) [];
        gap: .ui-space(4px) [];
      }
    }
    .toolbox-home__create.b_btn {
      font-size: .ui-font(12px) [];
      padding-inline: .ui-space(10px) [];
    }
    .workshop-attention.b_btn {
      display: flex;
      align-items: center;
      gap: .ui-space(8px) [];
      width: 100%;
      min-height: .ui-control(40px) [];
      height: auto;
      line-height: 1.5;
      padding: .ui-space(8px) [] .ui-space(14px) [];
      margin-bottom: .ui-space(12px) [];
      border-radius: 11px;
      font-size: .ui-font(12px) [];
      font-weight: 550;
      background: var(--workspace-note-selected);
      color: var(--workspace-note-text);
      &.is-error {
        background: var(--chip-danger-bg);
        color: var(--chip-danger-fg);
      }
      &::before {
        content: '';
        width: .ui-layout(7px) [];
        height: .ui-layout(7px) [];
        background: currentColor;
        border-radius: 50%;
      }
      > span {
        flex: 1;
        text-align: left;
        white-space: normal;
      }
    }
    .toolbox-continue,
    .toolbox-tasks {
      padding: 0 .ui-space(15px) [] .ui-space(4px) [];
    }
    .desktop-hint {
      display: none;
    }
    .mobile-hint {
      display: inline;
    }
    .toolbox-continue.is-start {
      padding: .ui-space(14px) [] .ui-space(16px) [];
      min-height: .ui-layout(150px) [];
      &::after {
        width: 42%;
        right: 3%;
        top: 1%;
        height: 85%;
      }
      .toolbox-section__head {
        width: 100%;
        padding: 0;
        h2 {
          font-size: .ui-font(18px) [];
          max-width: 56%;
        }
        p {
          max-width: 48%;
          margin: .ui-space(6px) [] 0 .ui-space(14px) [];
          font-size: .ui-font(12px) [];
        }
      }
      .toolbox-home__create {
        height: .ui-control(32px) [];
        padding-inline: .ui-space(12px) [];
        font-size: .ui-font(12px) [];
      }
    }
    .workshop-project.b_btn {
      column-gap: .ui-space(8px) [];
      font-size: .ui-font(12px) [];
      strong {
        font-size: .ui-font(15px) [];
      }
      .workshop-icon {
        align-self: start;
      }
    }
    .workshop-project__identity {
      flex-wrap: wrap;
      gap: .ui-space(3px) [] .ui-space(10px) [];
    }
    .toolbox-quick .toolbox-section__head {
      margin: .ui-space(18px) [] 0 .ui-space(8px) [];
      min-height: .ui-control(34px) [];
      padding: 0;
      h2 {
        font-size: .ui-font(18px) [];
      }
    }
    .toolbox-quick-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: .ui-space(12px) [];
    }
    .toolbox-tasks {
      order: 1;
      margin-top: .ui-space(24px) [];
      scroll-margin-top: .ui-space(8px) [];
    }
    .toolbox-activity-card.b_btn,
    .is-single .toolbox-activity-card.b_btn {
      gap: .ui-space(4px) [] .ui-space(10px) [];
      padding-block: .ui-space(14px) [];
      strong {
        font-size: .ui-font(15px) [];
        white-space: normal;
        overflow-wrap: anywhere;
      }
      .workshop-icon {
        width: .ui-layout(32px) [];
        height: .ui-layout(32px) [];
        align-self: start;
      }
      &.can-dismiss .toolbox-activity-card__topline {
        padding-right: .ui-control(36px) [];
      }
    }
    .toolbox-activity-card__topline {
      flex-wrap: wrap;
      gap: .ui-space(4px) [] .ui-space(8px) [];
    }
    .is-single .toolbox-activity-card__action {
      margin-top: .ui-space(8px) [];
      font-size: .ui-font(13px) [];
    }
    .toolbox-task-dismiss,
    .is-single .toolbox-task-dismiss {
      right: calc(-1 * .ui-space(12px) []);
      top: .ui-space(2px) [];
    }
    .toolbox-task-dismiss .b_btn,
    .toolbox-card__pin.b_btn {
      width: .ui-control(44px) [];
      height: .ui-control(44px) [];
    }
    .toolbox-more {
      order: 2;
      gap: .ui-space(6px) [];
      .toolbox-external-link {
        margin: 0;
      }
    }
    .toolbox-catalog__layout {
      display: block;
    }
    .toolbox-catalog__content {
      border: none;
      padding: 0;
    }
    .toolbox-catalog__controls {
      .workspace-open-surface();
      position: sticky;
      top: 0;
      z-index: 3;
      grid-template-columns: minmax(0, 1fr);
      gap: .ui-space(10px) [];
      margin-bottom: .ui-space(12px) [];
      padding-bottom: .ui-space(10px) [];
    }
    .toolbox-mobile-filters {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: .ui-space(12px) [];
    }
    .toolbox-group-filter,
    .toolbox-category-filter,
    .toolbox-catalog__search > span {
      display: none;
    }
    .toolbox-home-group__head {
      margin-bottom: .ui-space(12px) [];
      h3 {
        font-size: .ui-font(16px) [];
      }
      span {
        font-size: .ui-font(12px) [];
      }
    }
    .toolbox-home-group + .toolbox-home-group {
      margin-top: .ui-space(22px) [];
    }
    .toolbox-grid,
    .is-prepare .toolbox-grid {
      .workspace-content-surface();
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
      border-radius: 14px;
      border: 1px solid var(--workspace-border);
      overflow: hidden;
    }
    .toolbox-card-wrap + .toolbox-card-wrap::before {
      content: '';
      position: absolute;
      inset: 0 .ui-space(16px) [] auto;
      border-top: 1px solid var(--workspace-divider);
      z-index: 1;
    }
    .toolbox-card__pin-wrap {
      top: .ui-space(2px) [];
      right: .ui-space(2px) [];
    }
    .toolbox-card__pin.b_btn.is-pinned {
      font-size: .ui-font(11px) [];
      background: transparent;
      &::before {
        position: absolute;
        inset: .ui-space(8px) [] 0;
        content: '';
        background: var(--workspace-purple-selected);
        border-radius: 8px;
        z-index: -1;
      }
      isolation: isolate;
    }
    .toolbox-external-card {
      padding: .ui-space(12px) [] .ui-space(16px) [];
      > :first-child {
        display: none;
      }
      p {
        font-size: .ui-font(12px) [];
      }
      .toolbox-external-link {
        font-size: 0;
      }
    }
  }
</style>
