<template>
  <div
    ref="growthPageRef"
    class="growth-page"
    :class="{
      'growth-page--wide': useWideDesktopLayout,
      'growth-page--mobile': bookmark.isMobile,
      'growth-page--inventory': inventoryPage && !bookmark.isMobile,
      'growth-page--leaderboard': activeSection === 'leaderboard',
      'growth-page--achievements': activeSection === 'achievements',
    }"
  >
    <div class="growth-container" :class="{ 'growth-container--wide': useWideDesktopLayout }">
      <MobilePageHeader
        v-if="bookmark.isMobile"
        class="growth-mobile-header"
        :title="mobileInventoryDetail ? detailTitle(inventoryTab) : t('growth.pageTitle')"
        @back="backFromHeader"
      >
        <BButton
          v-if="!mobileInventoryDetail"
          type="text"
          class="growth-mobile-report"
          :aria-label="t('growth.weeklyReportEntry')"
          v-click-log="{ module: '成长', operation: '打开成长周报' }"
          @click="openWeeklyReport"
        >
          <span class="report-full">{{ t('growth.weeklyReportEntry') }}</span>
          <span class="report-short">{{ t('growth.mobileGrowth.report') }}</span>
        </BButton>
      </MobilePageHeader>
      <header v-else-if="!useWideDesktopLayout" class="growth-hero">
        <BButton class="growth-back" :aria-label="t('common.back')" v-click-log="{ module: '成长', operation: '返回上一页' }" @click="goBack">
          <svg-icon :src="icon.arrow_left" size="16" />
        </BButton>
        <h1 class="growth-title">{{ t('growth.pageTitle') }}</h1>
        <BTabs
          class="growth-compact-tabs"
          variant="pill"
          :active-tab="compactOptions.find(isDesktopNavigationActive)?.key"
          :options="compactOptions"
          v-click-log="{ module: '成长', operation: '切换成长模块' }"
          @select="selectCompactTab"
        />
        <div class="growth-report-actions">
          <BButton
            class="growth-report-btn"
            v-click-log="{ module: '成长', operation: '打开成长周报' }"
            @click="openWeeklyReport"
          >
            <SvgIcon :src="icon.growth.rank" size="15" /> {{ t('growth.weeklyReportEntry') }}
          </BButton>
          <BButton
            v-if="annualVisible"
            class="growth-report-btn growth-annual-btn"
            :class="{ 'has-dot': annualUnseen }"
            v-click-log="{ module: '成长', operation: '打开年度报告' }"
            @click="openAnnualReport"
          >
            <SvgIcon :src="icon.todoWorkspace.star" size="15" />
            {{ t('annualReport.entry.button', { year: annualYear }) }}
          </BButton>
          <BButton
            v-if="growthV2Enabled"
            class="growth-report-btn"
            v-click-log="{ module: '成长', operation: '打开成长偏好' }"
            @click="preferencesVisible = true"
          >
            <SvgIcon :src="icon.userCenter.settingsGear" size="15" /> {{ t('growth.preferencesTitle') }}
          </BButton>
        </div>
      </header>

      <AnnualReportEntry
        v-if="bookmark.isMobile && !mobileInventoryDetail"
        class="growth-mobile-annual"
        :dismissible="false"
        source="成长中心"
      />

      <div v-if="isAdminContext" class="growth-admin-notice" role="status">
        <strong>{{ t('growth.adminContextTitle') }}</strong>
        <span>{{ t('growth.adminContextNotice') }}</span>
      </div>

      <div class="growth-workspace" :class="{ 'growth-workspace--wide': useWideDesktopLayout }">
        <aside v-if="useWideDesktopLayout" class="growth-desktop-sidebar">
          <header class="growth-sidebar-head">
            <BButton
              icon-only
              class="growth-sidebar-back"
              :aria-label="t('common.back')"
              v-click-log="{ module: '成长', operation: '返回上一页' }"
              @click="goBack"
            >
              <SvgIcon :src="icon.arrow_left" size="16" />
            </BButton>
            <h1 class="growth-sidebar-title">{{ t('growth.pageTitle') }}</h1>
          </header>

          <nav class="growth-side-nav" :aria-label="t('growth.pageTitle')">
            <template v-for="group in desktopNavigationGroups" :key="group.key">
              <span class="growth-side-group">{{ group.label }}</span>
              <BButton
                v-for="option in group.options"
                :key="option.key"
                class="growth-side-nav-item"
                :disabled="option.disabled"
                :aria-hidden="option.disabled || undefined"
                :class="{ 'is-active': isDesktopNavigationActive(option) }"
                :aria-current="isDesktopNavigationActive(option) ? 'page' : undefined"
                v-click-log="{ module: '成长', operation: `切换成长模块-${option.key}` }"
                @click="selectDesktopNavigation(option)"
              >
                <span class="growth-side-nav-icon" aria-hidden="true">
                  <SvgIcon :src="option.icon" size="17" />
                </span>
                <span class="growth-side-nav-label">{{ option.label }}</span>
                <span v-if="option.badge !== undefined" class="growth-side-nav-badge">{{ option.badge }}</span>
                <span v-else-if="option.hint" class="growth-side-nav-hint">{{ option.hint }}</span>
                <span
                  v-else-if="option.meta"
                  class="growth-side-nav-meta"
                  :class="{ 'growth-side-nav-meta--rank': option.key === 'leaderboard' && weeklyRank != null }"
                >{{ option.meta }}</span>
              </BButton>
            </template>
          </nav>

          <div class="growth-side-links">
            <BButton
              class="growth-side-link"
              v-click-log="{ module: '成长', operation: '打开成长周报' }"
              @click="openWeeklyReport"
            >
              <SvgIcon :src="icon.growth.rank" size="15" />
              <span>{{ t('growth.weeklyReportEntry') }}</span>
            </BButton>
            <BButton
              v-if="annualVisible"
              class="growth-side-link growth-annual-btn"
              :class="{ 'has-dot': annualUnseen }"
              v-click-log="{ module: '成长', operation: '打开年度报告' }"
              @click="openAnnualReport"
            >
              <SvgIcon :src="icon.todoWorkspace.star" size="15" />
              <span>{{ t('annualReport.entry.button', { year: annualYear }) }}</span>
            </BButton>
            <BButton
              v-if="growthV2Enabled"
              class="growth-side-link"
              v-click-log="{ module: '成长', operation: '打开成长偏好' }"
              @click="preferencesVisible = true"
            >
              <SvgIcon :src="icon.userCenter.settingsGear" size="15" />
              <span>{{ t('growth.preferencesTitle') }}</span>
            </BButton>
          </div>
        </aside>

        <main ref="growthMainRef" class="growth-main">
          <BTabs
            v-if="bookmark.isMobile && !mobileInventoryDetail"
            v-model:active-tab="activeSection"
            class="growth-section-tabs"
            variant="line"
            :options="sectionOptions"
            v-click-log="{ module: '成长', operation: '切换成长模块' }"
            @select="handleSectionTabSelect"
          />

          <template v-if="activeSection === 'overview'">
            <GrowthLevelBanner
              v-if="!bookmark.isMobile && (growth || growthPending)"
              :growth="growth"
              :stats="stats"
              :stats-pending="!dashboard"
              @levels="ranksVisible = true"
              @rules="rulesVisible = true"
            />
            <section class="growth-panel growth-panel--today">
              <GrowthTodayPanel
                :growth="growth"
                :quests="quests"
                :bonus="questBonus"
                :checkin-days="stats.checkinDays || []"
                :total-checkins="stats.totalCheckins"
                :max-streak="stats.maxStreak"
                :milestones="streakMilestones"
                :claimable-count="claimableCount"
                :achievement-claimable-count="achievementClaimableCount"
                :claim-sources="claimSources"
                :show-claim-all="growthV2Enabled"
                :next-step="growthV2Enabled ? overviewNextStep : null"
                :manor="dailyQuestManor"
                :loading="dashboardPending || (!bookmark.isMobile && growthPending)"
                :error="!dashboard && dashboardError"
                :read-only="isAdminContext"
                :low-pressure="lowPressureMode"
                :claiming="claimingRewards"
                :checking="checking"
                :stacked="bookmark.isMobile"
                v-model:checkin-result="checkinResult"
                @checkin="checkin"
                :receipt="receipt"
                @claim-all="onClaimAll"
                @claim-stage="onClaim('overview')"
                @dismiss-receipt="clearReceipt"
                @quest="handleQuestAction"
                @tasks="openTaskView"
                @next-step="handleOverviewNextStep"
                @open-calendar="openCalendar"
                :using-protect-card="usingProtectCard"
                @makeup="onUseProtectCard"
                @manor="handleQuestAction('manor')"
                @retry="loadDashboard"
              >
                <div class="growth-overview-row">
                  <section class="growth-panel growth-panel--rank">
                    <GrowthOverviewSkeleton v-if="!bookmark.isMobile && growthPending" kind="benefits" />
                    <div v-else-if="growthPending" class="growth-state"
                      ><BLoading delayed inline loading
                    /></div>
                    <div v-else-if="growthError && !growth" class="growth-state growth-state--error">
                      <span>{{ t('growth.growthLoadFailed') }}</span>
                      <BButton size="small" @click="load(true)">{{ t('common.retry') }}</BButton>
                    </div>
                    <GrowthRankPanel
                      v-else-if="growth"
                      :growth="growth"
                      :ranks="ranks"
                      :stats="stats"
                      :ai-balance="inventory?.assets?.aiBonusTokens ?? null"
                      :stacked="bookmark.isMobile"
                      @open-ranks="ranksVisible = true"
                      @open-shop="selectRewardSection('shop')"
                      @open-tasks="selectSection('tasks')"
                    />
                  </section>

                  <GrowthNextStep v-if="bookmark.isMobile && dashboard && !dailyComplete"
                    stacked :next-step="growthV2Enabled ? overviewNextStep : null" :manor="dailyQuestManor"
                    :read-only="isAdminContext" :low-pressure="lowPressureMode"
                    @next-step="handleOverviewNextStep" @manor="handleQuestAction('manor')" @tasks="openTaskView" />
                  <section class="growth-panel growth-panel--achievements">
                    <GrowthOverviewSkeleton v-if="!bookmark.isMobile && dashboardPending" kind="medals" />
                    <div v-else-if="dashboardPending" class="growth-state"
                      ><BLoading delayed inline loading
                    /></div>
                    <div v-else-if="dashboardError && !dashboard" class="growth-state growth-state--error">
                      <span>{{ t('growth.dashboardLoadFailed') }}</span>
                      <BButton size="small" @click="loadDashboard">{{ t('common.retry') }}</BButton>
                    </div>
                    <GrowthAchievementPanel
                      v-else
                      :key="`${user.id}:${user.adminContext?.id || ''}`"
                      v-model:result="achievementResult"
                      :achievements="achievements"
                      :unlocked-count="dashboard?.unlockedCount || 0"
                      :total-count="dashboard?.totalAchievements || achievements.length"
                      :claimable-count="achievementClaimableCount"
                      :stacked="bookmark.isMobile"
                      :claiming-key="achievementClaimingKey"
                      :read-only="isAdminContext"
                      :animated="preferences?.celebrationEnabled !== false"
                      @open="selectSection('achievements')"
                      @claim="onClaimAchievement"
                    />
                  </section>
                </div>
              </GrowthTodayPanel>
            </section>

            <section class="growth-panel growth-panel--footprint">
              <GrowthFootprintPanel ref="heatmapRef" :timeline="timeline" :week-exp="stats.weekExp"
                :daily-exp="growth?.dailyExp" :growth="growth" :stacked="bookmark.isMobile" @levels="ranksVisible = true" />
            </section>

            <BButton
              v-if="bookmark.isMobile && growthV2Enabled"
              class="growth-preferences-entry"
              v-click-log="{ module: '成长', operation: '打开成长偏好' }"
              @click="preferencesVisible = true"
            >
              <SvgIcon :src="icon.userCenter.settingsGear" size="17" />
              <span>{{ t('growth.preferencesTitle') }}</span>
              <SvgIcon :src="icon.arrow_right" size="14" />
            </BButton>
          </template>

          <template v-if="activeSection === 'tasks'">
            <header v-if="growthV2Enabled && !bookmark.isMobile" class="growth-section-heading">
              <div>
                <h2><span class="task-heading-icon"><SvgIcon :src="icon.growth.action" size="22" /></span> {{ t('growth.taskCenterTitle') }}</h2>
              </div>
              <GrowthClaimReceipt v-if="receipt" :receipt="receipt" @dismiss="clearReceipt" />
              <span v-if="!receipt && claimableCount && claimSources" class="task-sources">{{ claimSources }}</span>
              <BTooltip v-if="claimableCount > 0" :title="claimAllTooltip" :disabled="!bookmark.isDesktop" :delay="160">
                <BButton
                  class="growth-claim-all"
                  type="primary"
                  :loading="claimingRewards"
                  :disabled="isAdminContext || claimingRewards"
                  @click="onClaimAll"
                >
                  <SvgIcon :src="icon.growth.reward" size="15" />
                  {{ t('growth.claimAllCount', { n: claimableCount }) }}
                </BButton>
              </BTooltip>
            </header>

            <section class="growth-panel growth-task-center">
              <div ref="taskTabsScrollRef" class="growth-task-tabs-scroll">
                <BTabs
                  v-model:active-tab="taskView"
                  class="growth-task-tabs"
                  :variant="bookmark.isMobile ? 'pill' : 'line'"
                  :options="taskViewOptions"
                  @select="handleTaskViewSelect"
                />
              </div>

              <div class="growth-task-workspace" :class="{ 'is-daily': taskView === 'daily' }">
                <div class="growth-task-workspace__main">
                  <section v-if="taskView === 'daily'" class="task-daily">
                    <GrowthOverviewSkeleton v-if="!bookmark.isMobile && dashboardPending" kind="tasks" />
                    <div v-else-if="dashboardPending" class="growth-state">
                      <BLoading delayed inline loading />
                    </div>
                    <div v-else-if="dashboardError && !dashboard" class="growth-state growth-state--error">
                      <span>{{ t('growth.dashboardLoadFailed') }}</span>
                      <BButton size="small" @click="loadDashboard">{{ t('common.retry') }}</BButton>
                    </div>
                    <template v-else>
                      <InlineReceipt v-if="!bookmark.isMobile" v-model="checkinResult">
                        <template #suffix>
                          <GrowthRewardChips v-if="checkinResult?.rewards.length" :rewards="checkinResult.rewards"/>
                      </template>
                    </InlineReceipt>
                    <DailyQuests
                      :today="growth?.today"
                      :checking="checking"
                      :checkin-failed="checkinFailed"
                      :checkin-result="bookmark.isMobile ? checkinResult : null"
                      :streak="growth?.streak"
                      :total-checkins="stats.totalCheckins"
                      :quests="quests"
                      :mobile="bookmark.isMobile"
                      :manor="bookmark.isMobile ? null : dailyQuestManor"
                      :bonus="questBonus"
                      :claiming="claimingRewards"
                      :read-only="isAdminContext"
                      :daily-exp="growth?.dailyExp || 0"
                      :daily-cap="growth?.dailyCap || 0"
                      :daily-cap-reached="Boolean(growth?.dailyCapReached)"
                      @claim="onClaim('tasks')"
                      @go="handleQuestAction"
                    />
                    </template>
                  </section>

                  <section v-else-if="taskView === 'weekly'" id="growth-weekly">
                    <WeeklyChallenge :read-only="isAdminContext" @loaded="handleWeeklyLoaded" />
                  </section>

                  <section v-else id="growth-tasks">
                    <div v-if="!growthTasks && (growthTasksLoading || !growthTasksError)" class="growth-state"
                      ><BLoading :delayed="bookmark.isMobile" inline loading
                    /></div>
                    <div v-else-if="growthTasksError && !growthTasks" class="growth-state growth-state--error">
                      <span>{{ t('growth.tasksLoadFailed') }}</span>
                      <BButton size="small" @click="loadGrowthTasks(true)">{{ t('common.retry') }}</BButton>
                    </div>
                    <GrowthTasks
                      v-else
                      ref="starterPanel"
                      :data="growthTasks"
                      :show-completed="true"
                      :read-only="isAdminContext"
                      :low-pressure="lowPressureMode"
                    />
                  </section>
                </div>

                <MobileGrowthClaim v-if="bookmark.isMobile && growthV2Enabled"
                  :count="claimableCount" :sources="claimSources" :read-only="isAdminContext"
                  :claiming="claimingRewards" :receipt="receipt" @claim="onClaimAll" @dismiss="clearReceipt" />
                <div class="task-aside">
                  <aside class="growth-task-summary" :aria-label="t('growth.taskTodayExperience')">
                    <header v-if="bookmark.isMobile" class="mobile-exp">
                      <h3>{{ t('growth.taskTodayExperience') }}</h3>
                      <span>{{ growth?.dailyExp ?? '—' }} / {{ growth?.dailyCap || '—' }}</span>
                      <BButton type="text" size="small" :aria-expanded="rulesExpanded" @click="rulesExpanded = !rulesExpanded">
                        {{ t('growth.mobileGrowth.rules') }}<SvgIcon :src="icon.arrow_right" size="14" />
                      </BButton>
                    </header>
                    <header v-else>
                      <h3>{{ t('growth.taskTodayExperience') }}</h3>
                      <BButton v-if="growth" type="text" size="small" trailing-chevron @click="rulesVisible = true">{{ t('growth.guide.short') }}</BButton>
                    </header>
                    <div v-if="!bookmark.isMobile" class="growth-task-summary__progress">
                      <strong>{{ growth?.dailyExp ?? '—' }}</strong>
                      <span>/ {{ growth?.dailyCap || '—' }} EXP</span>
                    </div>
                    <BProgress v-if="bookmark.isMobile" size="small" :percent="dailyExperiencePercent"
                      :show-info="false" :aria-label="t('growth.taskTodayExperience')" />
                    <div v-else class="growth-task-summary__track" aria-hidden="true">
                      <span :style="{ width: `${dailyExperiencePercent}%` }"></span>
                    </div>
                    <p>{{ t(bookmark.isMobile ? 'growth.taskTodayExperienceSubtitle' : 'growth.taskRoute.experience') }}</p>
                    <dl v-if="bookmark.isMobile && rulesExpanded" class="growth-task-summary__sources">
                      <div
                        ><dt>{{ t('growth.earnCheckin') }}</dt
                        ><dd>{{ t('growth.earnCheckinValue') }}</dd></div
                      >
                      <div
                        ><dt>{{ t('growth.earnCreate') }}</dt
                        ><dd>{{ t('growth.earnCreateValue') }}</dd></div
                      >
                      <div
                        ><dt>{{ t('growth.earnDailyQuest') }}</dt
                        ><dd>{{ t('growth.earnDailyQuestValue') }}</dd></div
                      >
                    </dl>
                    <div v-if="bookmark.isMobile && rulesExpanded" class="growth-task-summary__points">
                      <strong>{{ t('growth.taskPointsSummary') }}</strong>
                      <span>{{ t('growth.taskDailyPoints') }}</span>
                      <span v-if="weekly">{{ t('growth.taskWeeklyPoints', { n: weekly.totalPoints }) }}</span>
                      <BButton v-if="growth" type="text" size="small" trailing-chevron @click="rulesVisible = true">
                        {{ t('growth.guide.title') }}
                      </BButton>
                    </div>
                  </aside>
                  <section v-if="!bookmark.isMobile && taskView === 'daily' && weekly && weekPreview.length" class="task-week-preview">
                    <header>
                      <h3>{{ t('growth.taskRoute.week') }}</h3>
                      <BButton size="small" type="text" tone="muted" trailing-chevron @click="showWeeklyTasks">{{ t('growth.taskRoute.all') }}</BButton>
                    </header>
                    <small>{{ t('growth.weeklyResetTime') }}</small>
                    <div v-for="item in weekPreview" :key="item.key" class="week-item">
                      <GrowthTaskIcon :task-key="item.key" :completed="item.done" compact />
                      <div>
                        <strong>{{ weeklyName(item.key) }}</strong>
                        <span>{{ item.claimed ? t('growth.weeklyClaimed') : t('growth.weeklyReward', { n: item.reward }) }}</span>
                        <BProgress size="small" :percent="item.target ? Math.min(100, item.cur * 100 / item.target) : 0"
                          :show-info="false" :aria-label="weeklyName(item.key)" />
                        <small>{{ item.cur }} / {{ item.target }}</small>
                      </div>
                    </div>
                    <footer>
                      <small>{{ t('growth.weeklyPointsProgress', { current: weekly.earnedPoints, total: weekly.totalPoints }) }}</small>
                      <img src="@/assets/images/growth/today.webp" alt="" />
                    </footer>
                  </section>
                  <aside v-else-if="!bookmark.isMobile && taskView === 'weekly' && weekly" class="goal-preview goal-preview--week">
                    <header>
                      <h3>{{ t('growth.taskRoute.weekGoal') }}</h3>
                      <img src="@/assets/images/growth/today.webp" alt="" />
                      <p>{{ t('growth.weeklyPointsProgress', { current: weekly.earnedPoints, total: weekly.totalPoints }) }}</p>
                    </header>
                    <BProgress size="small" :percent="weekly.totalPoints ? 100 * weekly.earnedPoints / weekly.totalPoints : 0"
                      :show-info="false" :aria-label="t('growth.taskRoute.weekGoal')" />
                    <div v-if="taskGoal && growthV2Enabled" class="week-goal">
                      <strong>{{ taskGoal.title }}</strong>
                      <BButton v-if="taskGoal.go && !isAdminContext" type="text" size="small" trailing-chevron
                        @click="taskGoal.go()">{{ taskGoal.label }}</BButton>
                      <p>{{ taskGoal.hint }}</p>
                    </div>
                  </aside>
                  <aside v-else-if="!bookmark.isMobile && taskGoal && growthV2Enabled" class="goal-preview">
                    <h3>{{ taskGoal.heading }}</h3>
                    <img src="@/assets/images/growth/today.webp" alt="" />
                    <strong>{{ taskGoal.title }}</strong>
                    <p>{{ taskGoal.hint }}</p>
                    <BButton v-if="taskGoal.go && !isAdminContext" type="text" size="small" trailing-chevron
                      :disabled="taskGoal.checkin && checking" @click="taskGoal.go()">{{ taskGoal.label }}</BButton>
                  </aside>
                </div>
              </div>
            </section>
          </template>

          <template v-if="activeSection === 'achievements'">
            <section v-if="!dashboard && (dashboardLoading || !dashboardError)" class="growth-panel growth-state">
              <BLoading delayed inline loading />
            </section>
            <section v-else-if="dashboardError && !dashboard" class="growth-panel growth-state growth-state--error">
              <span>{{ t('growth.dashboardLoadFailed') }}</span>
              <BButton size="small" @click="loadDashboard">{{ t('common.retry') }}</BButton>
            </section>
            <template v-else>
              <AchievementCollection
                v-model:result="achievementResult"
                :mobile="bookmark.isMobile"
                :achievements="achievements"
                :milestones="streakMilestones"
                :current-streak="currentStreak"
                :unlocked-count="dashboard?.unlockedCount || 0"
                :total-achievements="dashboard?.totalAchievements || achievements.length"
                :claimable-count="dashboard?.claimableCount || 0"
                :claiming-key="achievementClaimingKey"
                :read-only="isAdminContext"
                :animated="preferences?.celebrationEnabled !== false"
                :show-highlights="growthV2Enabled"
                @claim="onClaimAchievement"
              />
              <template v-if="!growthV2Enabled">
                <section id="growth-recap" class="growth-panel"><GrowthTimeline :items="timeline" :mobile="bookmark.isMobile" /></section>
              </template>
            </template>
          </template>

          <PointsLeaderboard v-if="activeSection === 'leaderboard'" :mobile="bookmark.isMobile" @weekly-rank="acceptWeeklyRank" @tasks="selectSection('tasks')">
            <template #achievement>
              <StreakReward
                v-if="streakAchievements.length"
                v-model:result="achievementResult"
                :items="streakAchievements"
                :avatar="isAdminContext ? '' : user.headPicture"
                :read-only="isAdminContext"
                :mobile="bookmark.isMobile"
                :animated="preferences?.celebrationEnabled !== false"
                :claiming-key="achievementClaimingKey"
                @claim="onClaimAchievement"
              />
            </template>
          </PointsLeaderboard>

          <template v-if="activeSection === 'rewards'">
            <section v-if="bookmark.isMobile && !mobileInventoryDetail" class="reward-summary">
              <header>
                <h2><img src="@/assets/growth/coin.svg" alt="" />{{ t('growth.mobileGrowth.balance') }}</h2>
                <BButton type="text" size="small" trailing-chevron @click="assetDetail = 'points'">
                  {{ t('growth.pointsLogTitle') }}
                </BButton>
                <strong class="reward-summary__balance">{{ rewardBalance == null ? '—' : n(rewardBalance) }}</strong>
              </header>
              <MobileGrowthClaim
                v-if="growthV2Enabled"
                inline
                :count="claimableCount"
                :sources="claimSources"
                :claiming="claimingRewards"
                :read-only="isAdminContext"
                :receipt="receipt"
                @claim="onClaimAll"
                @dismiss="clearReceipt"
              />
            </section>
            <BTabs
              v-if="bookmark.isMobile && !mobileInventoryDetail"
              v-model:active-tab="activeRewardSection"
              class="growth-reward-tabs"
              variant="pill"
              :options="rewardSectionOptions"
              v-click-log="{ module: '成长', operation: '切换资产与奖励子页' }"
              @select="handleRewardTabSelect"
            />
            <section
              class="growth-panel"
              :class="{
                'growth-inventory-panel': ['lottery', 'inventory'].includes(activeRewardSection),
                'growth-shop-panel': activeRewardSection === 'shop',
              }"
            >
              <MyInventory
                v-if="renderAsset('inventory')"
                v-show="activeRewardSection === 'inventory'"
                v-model:active-tab="inventoryTab"
                :read-only="isAdminContext"
                :show-points-summary="pointsCenterEnabled"
                :show-heading="!bookmark.isMobile"
                @acquire="openAcquire"
                @reward="selectRewardSection"
                @open-calendar="openCalendar"
              />
              <PointsShop
                v-if="renderAsset('shop')"
                v-show="activeRewardSection === 'shop'"
                :embedded="bookmark.isMobile"
                :read-only="isAdminContext"
                :scroll-target="activeRewardSection === 'shop' && route.hash.startsWith('#shop-') ? route.hash.slice(6) : ''"
                :show-goal="pointsCenterEnabled"
                @backpack="selectRewardSection('inventory')"
              />
              <LotteryDraw
                v-if="renderAsset('lottery')"
                v-show="activeRewardSection === 'lottery'"
                ref="drawPanel"
                v-model:pool="selectedPool"
                :read-only="isAdminContext"
                :embedded="bookmark.isMobile"
                @backpack="selectRewardSection('inventory')"
                @tasks="activeSection = 'tasks'"
                @focus-draw="scrollLotteryToPreferredPosition()"
              />
            </section>
          </template>
        </main>
      </div>
    </div>

    <BDrawer
      v-if="bookmark.isMobile"
      :open="Boolean(assetDetail)"
      :title="assetDetail ? detailTitle(assetDetail) : ''"
      mobile-full-screen
      mobile-page-header
      @close="assetDetail = undefined"
    >
      <MyInventory
        v-if="assetDetail"
        :active-tab="assetDetail"
        :show-heading="false"
        :show-points-summary="pointsCenterEnabled"
        :read-only="isAdminContext"
        @acquire="openAcquire"
      />
    </BDrawer>
    <EntitlementAcquireModal
      v-model:visible="acquireVisible"
      asset="ai"
      :open-points="bookmark.isMobile ? openAiShop : undefined"
    />
    <BModal v-model:visible="rulesVisible" :title="t('growth.guide.title')" :show-footer="false" width="var(--ui-layout-760, 760px)" fullscreen-mobile>
      <GrowthRules v-if="growth" :growth="growth" :bonus="questBonus"
        @levels="leaveRules('levels')" @ledger="leaveRules('ledger')" />
    </BModal>
    <WeeklyReportModal v-model:visible="wrVisible" />

    <BModal
      v-model:visible="calendarVisible"
      :title="t('growth.calTitle')"
      :show-footer="false"
      width="400px"
    >
      <SigninCalendar
        :today="growth?.today"
        :show-title="false"
        :checkin-days="stats.checkinDays || []"
        :checked-in-today="Boolean(growth?.checkedInToday)"
        :streak="growth?.streak || 0"
        :makeup-days="growth?.makeupDays || []"
        :using-protect-card="usingProtectCard"
        :read-only="isAdminContext"
        @makeup="onUseProtectCard"
      />
    </BModal>

    <BModal v-model:visible="ranksVisible" :title="t('growth.rankModalTitle')" :show-footer="false" width="var(--ui-layout-820, 820px)" fullscreen-mobile>
      <RankLadder :preview="!bookmark.isMobile" />
    </BModal>

    <BModal
      v-if="growthV2Enabled"
      v-model:visible="preferencesVisible"
      :title="t('growth.preferencesTitle')"
      :show-footer="false"
      width="var(--ui-layout-520, 520px)"
      :close-disabled="preferencesSaving"
    >
      <GrowthPreferencesCard
        :show-header="false"
        :preferences="preferences"
        :loading="!preferences && (preferencesLoading || !preferencesError)"
        :error="preferencesError"
        :saving="preferencesSaving"
        :save-failed="preferencesSaveFailed"
        @edit="preferencesSaveFailed = false"
        @cancel="preferencesVisible = false"
        :read-only="isAdminContext"
        @save="onSavePreferences"
        @retry="loadPreferences"
      />
    </BModal>

    <LevelUpOverlay
      v-if="levelUp"
      :level="levelUp.level"
      :name="levelUp.name"
      :ai-gift-tokens="levelUp.aiGiftTokens"
      :gift-pending="levelUp.giftPending"
      @close="levelUp = null"
    />
  </div>
</template>

<script setup lang="ts">
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import GrowthRewardChips from '@/components/growth/GrowthRewardChips.vue';
  import InlineReceipt, { type Receipt } from '@/components/base/InlineReceipt.vue';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute, useRouter } from 'vue-router';
  import GrowthTasks from '@/components/growth/GrowthTasks.vue';
  import SigninCalendar from '@/components/growth/SigninCalendar.vue';
  import DailyQuests from '@/components/growth/DailyQuests.vue';
  import RankLadder from '@/components/growth/RankLadder.vue';
  import LevelUpOverlay from '@/components/growth/LevelUpOverlay.vue';
  import GrowthNextStep from '@/components/growth/overview/GrowthNextStep.vue';
  import GrowthOverviewSkeleton from '@/components/growth/overview/GrowthOverviewSkeleton.vue';
  import GrowthLevelBanner from '@/components/growth/overview/GrowthLevelBanner.vue';
  import GrowthRules from '@/components/growth/GrowthRules.vue';
  import GrowthTodayPanel from '@/components/growth/overview/GrowthTodayPanel.vue';
  import GrowthClaimReceipt from '@/components/growth/GrowthClaimReceipt.vue';
  import GrowthRankPanel from '@/components/growth/overview/GrowthRankPanel.vue';
  import GrowthAchievementPanel from '@/components/growth/overview/GrowthAchievementPanel.vue';
  import GrowthFootprintPanel from '@/components/growth/overview/GrowthFootprintPanel.vue';
  import AchievementCollection from '@/components/growth/AchievementCollection.vue';
  import GrowthTimeline from '@/components/growth/GrowthTimeline.vue';
  import PointsShop from '@/components/growth/PointsShop.vue';
  import LotteryDraw from '@/components/growth/LotteryDraw.vue';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import EntitlementAcquireModal from '@/components/support/EntitlementAcquireModal.vue';
  import MyInventory from '@/components/growth/MyInventory.vue';
  import GrowthTaskIcon from '@/components/growth/GrowthTaskIcon.vue';
  import WeeklyChallenge from '@/components/growth/WeeklyChallenge.vue';
  import StreakReward from '@/components/growth/leaderboard/StreakReward.vue';
  import PointsLeaderboard from '@/components/growth/leaderboard/PointsLeaderboard.vue';
  import GrowthPreferencesCard from '@/components/growth/GrowthPreferencesCard.vue';
  import BProgress from '@/components/base/BasicComponents/BProgress.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import MobileGrowthClaim from '@/components/growth/MobileGrowthClaim.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon.ts';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import { recordOperation } from '@/api/commonApi.ts';
  import { getWeeklyLeaderboardRank } from '@/api/pointsLeaderboardApi';
  import { useGrowth } from '@/composables/useGrowth.ts';
  import { useGrowthClaimFeedback, useTransientClaimReceipt } from '@/composables/useGrowthClaimFeedback';
  import { useGrowthCheckin } from '@/composables/useGrowthCheckin';
  import WeeklyReportModal from '@/components/growth/WeeklyReportModal.vue';
  import AnnualReportEntry from '@/components/growth/annualReport/AnnualReportEntry.vue';
  import { useAnnualReportEntry } from '@/composables/useAnnualReportEntry';
  import { bookmarkStore, useUserStore } from '@/store';
  import { resetMobileScrollElement } from '@/composables/useMobileNavigationState';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import { useUiDensity } from '@/composables/useUiDensity';
  import { resolveDailyQuestClaimFeedback } from '@/utils/dailyQuestClaim';
  import {
    resolveDailyQuestRoute,
    resolveGrowthActionRoute,
    resolveWeeklyChallengeRoute,
  } from '@/utils/growthNavigation';
  import { hasFinishedDailyQuests, pickOverviewNextStep } from '@/utils/growthOverview';
  import { useManorAttention } from '@/composables/useManorAttention';
  import {
    findVerticalScrollContainer,
    scrollIntoContainer,
    scrollNearestHorizontallyIntoContainer,
  } from '@/utils/scrolling';
  import {
    inventoryRoute,
    inventoryTabFromQuery,
    rewardSectionFromQuery,
    type InventoryTab,
    type RewardSection,
  } from '@/utils/inventoryNavigation';

  type GrowthSection = 'overview' | 'tasks' | 'achievements' | 'leaderboard' | 'rewards';
  type TaskView = 'daily' | 'weekly' | 'onboarding';
  type GrowthNavOption<T extends string> = { key: T; label: string; icon: string; badge?: number | string; disabled?: boolean };
  type DesktopGrowthNavOption = {
    key: string;
    label: string;
    icon: string;
    badge?: number | string;
    disabled?: boolean;
    /** 次要状态（如今日任务进度），以普通文字显示。 */
    meta?: string;
    /** 需要提醒但不计入角标的状态（如今日免费抽奖）。 */
    hint?: string;
    section: GrowthSection;
    reward?: RewardSection;
  };

  const { t, n, te } = useI18n();
  const { visibleAttention: dailyQuestManor, entryVisible: manorEnabled, refresh: refreshManor } = useManorAttention();
  const route = useRoute();
  const router = useRouter();
  const user = useUserStore();
  const bookmark = bookmarkStore();
  const { dimension } = useUiDensity();
  const activeSection = computed<GrowthSection>({
    get: () => {
      const section = String(route.query.section || '');
      if (section === 'leaderboard' && leaderboardEnabled.value) return 'leaderboard';
      return ['overview', 'tasks', 'achievements', 'rewards'].includes(section)
        ? (section as GrowthSection)
        : 'overview';
    },
    set: (section) => {
      if (bookmark.isMobile && section === 'rewards') {
        void navigateGrowth(section, 'inventory');
        return;
      }
      void navigateGrowth(section);
    },
  });
  const activeRewardSection = computed<RewardSection>({
    get: () => rewardSectionFromQuery(route.query, !bookmark.isMobile && !growthV2Enabled.value ? 'shop' : 'inventory'),
    set: (reward) => {
      void navigateGrowth('rewards', reward);
    },
  });
  const inventoryTab = computed<InventoryTab>({
    get: () => inventoryTabFromQuery(route.query),
    set: (tab) => {
      if (bookmark.isMobile && tab !== 'overview') assetDetail.value = tab;
      else void router.replace(inventoryRoute(tab, route.query));
    },
  });
  const inventoryPage = computed(() => activeSection.value === 'rewards' && activeRewardSection.value === 'inventory');
  // 个人中心和旧链接直达明细。资产页内打开明细时，抽屉自己管理唯一的返回占位。
  const mobileInventoryDetail = computed(() => bookmark.isMobile && inventoryPage.value && inventoryTab.value !== 'overview');
  const assetDetail = ref<Exclude<InventoryTab, 'overview'>>();
  const acquireVisible = ref(false);
  function detailTitle(tab: InventoryTab) {
    return t(tab === 'ai' ? 'growth.inventoryAiUsage' : 'growth.pointsLogTitle');
  }
  function openAcquire() {
    if (!assetDetail.value) {
      acquireVisible.value = true;
      return;
    }
    void closeCurrentMobileOverlayThen(
      () => { assetDetail.value = undefined; },
      () => { acquireVisible.value = true; },
    );
  }
  function openAiShop() {
    void navigateGrowth('rewards', 'shop', '#shop-ai');
  }
  const rulesExpanded = ref(false);
  const taskView = ref<TaskView>(
    route.hash === '#growth-weekly' ? 'weekly' : route.hash === '#growth-tasks' ? 'onboarding' : 'daily',
  );
  const growthPageRef = ref<HTMLElement | null>(null);
  // 只挂载访问过的资产页。切换时保留筛选、抽奖回执和内容高度，离开资产区后释放。
  const assetPositions = new Map<RewardSection, number>();
  const visitedAssets = ref(new Set<RewardSection>());
  const mobileAsset = computed(() =>
    bookmark.isMobile && activeSection.value === 'rewards' && !mobileInventoryDetail.value
      ? activeRewardSection.value
      : undefined,
  );
  function renderAsset(key: RewardSection) {
    return activeRewardSection.value === key || (Boolean(mobileAsset.value) && visitedAssets.value.has(key));
  }
  const growthMainRef = ref<HTMLElement | null>(null);
  const taskTabsScrollRef = ref<HTMLElement | null>(null);
  let taskTabsRevealFrame = 0;
  let taskTabsResizeObserver: ResizeObserver | undefined;
  const useWideDesktopLayout = computed(() => bookmark.isDesktop && !bookmark.isCompactLayout);
  const sectionOptions = computed<GrowthNavOption<GrowthSection>[]>(() => {
    const achievementBadge = achievementClaimableCount.value;
    const entries: GrowthNavOption<GrowthSection>[] = [
      { key: 'overview', label: t('growth.mobileTabOverview'), icon: icon.growth.rank },
      { key: 'tasks', label: t('growth.mobileTabTasks'), icon: icon.growth.action },
      {
        key: 'achievements',
        label: t('growth.mobileTabAchievements'),
        icon: icon.growth.level,
        badge: achievementBadge > 0 ? achievementBadge : undefined,
      },
    ];
    // 仅占位，能否进入及是否请求排行仍由服务端返回的功能开关决定。
    const pendingRank = growthPending.value && !isAdminContext.value && user.role !== 'visitor' && user.role !== 'test';
    if (leaderboardEnabled.value || pendingRank) {
      entries.push({
        key: 'leaderboard',
        disabled: pendingRank,
        label: t(bookmark.isMobile ? 'growth.leaderboard.mobileTab' : 'growth.leaderboard.tab'),
        icon: icon.growth.rank,
      });
    }
    if (bookmark.isMobile) {
      entries.push({ key: 'rewards', label: t('growth.mobileGrowth.assets'), icon: icon.growth.reward });
    }
    return entries;
  });
  const rewardSectionOptions = computed<GrowthNavOption<RewardSection>[]>(() => {
    const options: GrowthNavOption<RewardSection>[] = [
      { key: 'inventory', label: t('growth.rewardTabInventory'), icon: icon.growth.backpack },
      { key: 'shop', label: t('growth.rewardTabShop'), icon: icon.growth.coin },
      {
        key: 'lottery',
        label: t('growth.rewardTabLottery'),
        icon: icon.growth.reward,
        badge: !useWideDesktopLayout.value && showFreeDrawHint.value
          ? t('growth.overview.freeDraws', { n: freeLotteryRemaining.value })
          : undefined,
      },
    ];
    if (bookmark.isMobile) {
      return [
        options[0],
        { key: 'shop', label: t('growth.mobileGrowth.redeem'), icon: icon.growth.coin },
        { key: 'lottery', label: t('growth.mobileGrowth.draw'), icon: icon.growth.reward },
      ];
    }
    if (growthV2Enabled.value) return options;
    return [options[1], options[2], options[0]];
  });
  // 宽屏侧栏按「成长 / 奖励」分组；任务进度与免费抽奖挂在对应入口，替代概览顶部的统计条。
  const desktopNavigationGroups = computed<Array<{ key: string; label: string; options: DesktopGrowthNavOption[] }>>(
    () => [
      {
        key: 'growth',
        label: t('growth.overview.navGrowth'),
        options: sectionOptions.value
          .filter((option) => option.key !== 'rewards')
          .map((option) => ({
            ...option,
            section: option.key,
            meta:
              option.key === 'leaderboard'
                ? weeklyRankLabel.value
                : option.key === 'tasks' && quests.value.length
                  ? `${dailyQuestDoneCount.value}/${quests.value.length}`
                  : undefined,
          })),
      },
      {
        key: 'rewards',
        label: t('growth.overview.navRewards'),
        options: rewardSectionOptions.value.map((option) => ({
          ...option,
          key: `reward-${option.key}`,
          section: 'rewards' as const,
          reward: option.key,
          // 低打扰模式隐藏抽奖提示；偏好加载前不显示，避免提示一闪而过。
          hint:
            option.key === 'lottery' && preferences.value && !lowPressureMode.value && freeLotteryRemaining.value > 0
              ? t('growth.overview.freeDraws', { n: freeLotteryRemaining.value })
              : undefined,
        })),
      },
    ],
  );
  const compactOptions = computed(() => desktopNavigationGroups.value.flatMap(group =>
    group.options.map(option => option.key === 'achievements' ? { ...option, badge: option.badge ?? '' } : option),
  ));

  function selectCompactTab(key: string) {
    const option = compactOptions.value.find(entry => entry.key === key);
    if (!option) return;
    if (!isDesktopNavigationActive(option)) selectDesktopNavigation(option);
    else handleSectionTabSelect(option.section);
  }

  const isAdminContext = computed(() => Boolean(user.adminContext));
  const {
    growth,
    dashboard,
    growthTasks,
    shop,
    lottery,
    weekly,
    claimable,
    preferences,
    loading: growthLoading,
    growthError,
    dashboardLoading,
    dashboardError,
    growthTasksLoading,
    growthTasksError,
    preferencesLoading,
    preferencesError,
    claimingRewards,
    load,
    loadDashboard,
    loadGrowthTasks,
    loadWeekly,
    loadLottery,
    loadClaimable,
    claimAllRewards,
    loadPreferences,
    savePreferences,
    claimDailyBonus,
    claimAchievement,
    useProtectCard,
    ranks,
    loadRanks,
    inventory,
    loadInventory,
    loadShop,
  } = useGrowth();
  // 成长中心 V2 已全量开放：只有服务端明确下发 false（应急回退）才显示旧版，加载期间不先闪旧版。
  const growthV2Enabled = computed(() => growth.value?.features?.growthCenterV2 !== false);
  const pointsCenterEnabled = computed(() => growth.value?.features?.pointsCenter ?? import.meta.env.DEV);
  const growthPending = computed(() => !growth.value && (growthLoading.value || !growthError.value));
  const leaderboardEnabled = computed(() => Boolean(growth.value?.features?.leaderboard) && !isAdminContext.value);
  const weeklyRankOwner = computed(() => leaderboardEnabled.value ? user.id : null);
  const viewingCurrentWeek = computed(() =>
    activeSection.value === 'leaderboard' && route.query.board !== 'month' &&
    route.query.board !== 'total' && route.query.period !== 'previous',
  );
  const weeklyRank = ref<number | null>();
  const weeklyRankLabel = computed(() => {
    if (weeklyRank.value === undefined) return undefined;
    if (weeklyRank.value === null) return t('growth.leaderboard.weeklyUnranked');
    return t('growth.leaderboard.weeklyPlaceValue', { n: n(weeklyRank.value) });
  });
  let weeklyRankRequest: AbortController | undefined;

  function acceptWeeklyRank(rank: number | null | undefined) {
    weeklyRankRequest?.abort();
    weeklyRankRequest = undefined;
    weeklyRank.value = rank;
  }

  async function loadWeeklyRank() {
    const owner = weeklyRankOwner.value;
    if (!owner || !useWideDesktopLayout.value) return;
    // 实时周榜会直接同步本人的完整名次，不另发侧栏查询与它竞争。
    if (viewingCurrentWeek.value) return;
    weeklyRankRequest?.abort();
    const request = new AbortController();
    weeklyRankRequest = request;
    try {
      const result = await getWeeklyLeaderboardRank(request.signal);
      if (!request.signal.aborted && owner === weeklyRankOwner.value) {
        weeklyRank.value = result.canParticipate ? result.rank : undefined;
      }
    } catch {
      if (!request.signal.aborted && owner === weeklyRankOwner.value) weeklyRank.value = undefined;
    } finally {
      if (weeklyRankRequest === request) weeklyRankRequest = undefined;
    }
  }

  watch(viewingCurrentWeek, (current) => {
    // 直达周榜后立即切走时，榜单请求会被取消，侧栏还没有名次。
    if (!current && weeklyRank.value === undefined && !weeklyRankRequest) void loadWeeklyRank();
  });
  watch([weeklyRankOwner, useWideDesktopLayout], ([owner], [previous]) => {
    if (owner !== previous) acceptWeeklyRank(undefined);
    void loadWeeklyRank();
  }, { immediate: true });
  watch(() => growth.value?.points, (points, previous) => {
    if (points != null && previous != null && points > previous) void loadWeeklyRank();
  });
  onBeforeUnmount(() => weeklyRankRequest?.abort());
  const claimableCount = computed(() => Number(claimable.value?.count || 0));
  const { achievementClaimableCount, claimSources, claimAllTooltip, snapshotClaimableBreakdown, claimReceipt } =
    useGrowthClaimFeedback(claimable);
  const { receipt, show: showReceipt, clear: clearReceipt, checkinResult, showCheckin } = useTransientClaimReceipt();
  const lowPressureMode = computed(() => Boolean(preferences.value?.lowPressureMode));
  const freeLotteryRemaining = computed(() => Number(lottery.value?.free?.remaining ?? lottery.value?.freeRemaining ?? 0));
  const showFreeDrawHint = computed(
    () => growthV2Enabled.value && Boolean(preferences.value) && !lowPressureMode.value && freeLotteryRemaining.value > 0,
  );
  const selectedPool = ref<'free' | 'paid'>();
  const starterPanel = ref<InstanceType<typeof GrowthTasks> | null>(null);
  const drawPanel = ref<InstanceType<typeof LotteryDraw> | null>(null);
  const rewardBalance = computed(() => {
    // 抽奖动画结束前沿用抽取前的余额，避免提前透露抽取结果。
    if (activeRewardSection.value === 'lottery' && lottery.value) {
      return drawPanel.value?.displayedPoints ?? lottery.value.points;
    }
    return growth.value?.points ?? shop.value?.points ?? inventory.value?.assets?.points ?? lottery.value?.points;
  });
  const calendarVisible = ref(false);
  const ranksVisible = ref(false);
  const rulesVisible = ref(false);
  function leaveRules(target: 'levels' | 'ledger') {
    void closeCurrentMobileOverlayThen(
      () => { rulesVisible.value = false; },
      () => {
        if (target === 'levels') ranksVisible.value = true;
        else inventoryTab.value = 'points';
      },
    );
  }
  const preferencesVisible = ref(false);
  const preferencesSaveFailed = ref(false);
  watch(preferencesVisible, () => { preferencesSaveFailed.value = false; });
  const achievementResult = ref<(Receipt & { key: string }) | null>(null);
  watch([activeSection, mobileInventoryDetail, () => user.id, isAdminContext], () => {
    clearReceipt();
    rulesExpanded.value = false;
    achievementResult.value = null;
  });
  watch([taskView, () => growth.value?.today], () => {
    checkinResult.value = null;
  });
  const { checking, checkinFailed, levelUp, checkin, announceUnreadLevelUp } = useGrowthCheckin({
    readOnly: isAdminContext,
    onReceipt: (result) => {
      if (activeSection.value === 'overview') showCheckin(result);
      else if (activeSection.value === 'tasks' && taskView.value === 'daily') showCheckin(result, bookmark.isMobile);
    },
    onChanged: () => {
      void heatmapRef.value?.reload();
      if (useWideDesktopLayout.value) void loadLottery();
    },
  });
  const preferencesSaving = ref(false);
  const usingProtectCard = ref(false);
  const heatmapRef = ref<{ reload: () => void | Promise<void> } | null>(null);

  const dailyComplete = computed(() => hasFinishedDailyQuests(quests.value, growth.value?.checkedInToday));
  const dailyQuestDoneCount = computed(() => quests.value.filter((quest) => quest.done).length);
  const weeklyChallengeDoneCount = computed(
    () => weekly.value?.challenges?.filter((challenge) => challenge.done).length || 0,
  );
  const weeklyChallengeCount = computed(() => weekly.value?.challenges?.length || 0);
  const onboardingDoneCount = computed(() => Number(growthTasks.value?.completedCount || 0));
  const onboardingTaskCount = computed(() => Number(growthTasks.value?.totalCount || 0));
  const taskViewOptions = computed<GrowthNavOption<TaskView>[]>(() => [
    {
      key: 'daily',
      label: t(bookmark.isMobile ? 'growth.mobileGrowth.daily' : 'growth.taskTabDaily', {
        done: dashboard.value ? dailyQuestDoneCount.value : '—',
        total: dashboard.value ? quests.value.length : '—',
      }),
      icon: icon.growth.action,
    },
    {
      key: 'weekly',
      label: t(bookmark.isMobile ? 'growth.mobileGrowth.weekly' : 'growth.taskTabWeekly', {
        done: weekly.value ? weeklyChallengeDoneCount.value : '—',
        total: weekly.value ? weeklyChallengeCount.value : '—',
      }),
      icon: icon.common.calendar,
    },
    {
      key: 'onboarding',
      label: t(bookmark.isMobile ? 'growth.mobileGrowth.starter' : 'growth.taskTabOnboarding', {
        done: growthTasks.value ? onboardingDoneCount.value : '—',
        total: growthTasks.value ? onboardingTaskCount.value : '—',
      }),
      icon: icon.growth.create,
    },
  ]);
  const dailyExperiencePercent = computed(() => {
    const cap = Math.max(0, Number(growth.value?.dailyCap || 0));
    return cap > 0 ? Math.min(100, Math.round((Math.max(0, Number(growth.value?.dailyExp || 0)) / cap) * 100)) : 0;
  });

  function sectionForHash(hash: string): GrowthSection | null {
    if (hash === '#growth-tasks') return 'tasks';
    if (hash === '#growth-weekly') return 'tasks';
    if (hash === '#growth-checkin' || hash === '#growth-heatmap') return 'overview';
    if (hash === '#growth-recap') return growthV2Enabled.value ? 'overview' : 'achievements';
    return null;
  }

  async function scrollToHash() {
    const hash = route.hash;
    const targetId = route.hash.replace(/^#/, '');
    if (!targetId) return;
    const targetSection = sectionForHash(route.hash);
    if (targetSection && activeSection.value !== targetSection) {
      // 带 hash 的入口由程序切换分区，不会触发用户点击 Tab 的回顶逻辑。
      await navigateGrowth(targetSection);
    }
    if (route.hash !== hash) return;
    if (route.hash === '#growth-weekly') taskView.value = 'weekly';
    if (route.hash === '#growth-tasks') taskView.value = 'onboarding';
    await nextTick();
    if (route.hash !== hash) return;
    if (hash === '#growth-checkin') {
      const target = document.getElementById(targetId);
      if (target) {
        const container = findVerticalScrollContainer(
          target,
          useWideDesktopLayout.value ? growthMainRef.value : growthPageRef.value,
        );
        if (container)
          scrollIntoContainer(
            container,
            target,
            (container.querySelector<HTMLElement>('.growth-section-tabs')?.getBoundingClientRect().height || 0) +
              (parseFloat(getComputedStyle(container).paddingTop) || 0),
            window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
          );
      }
      return;
    }
    document
      .getElementById(targetId)
      ?.scrollIntoView({ behavior: 'smooth', block: route.hash === '#growth-weekly' ? 'end' : 'start' });
  }

  function handleWeeklyLoaded() {
    // 每周挑战会在挂载后异步撑开；数据回来后再对齐一次，避免只滚到加载占位的位置。
    if (route.hash === '#growth-weekly') scrollToHash();
  }

  function refreshOverview() {
    void heatmapRef.value?.reload();
    const requests: Array<Promise<unknown>> = [loadDashboard(), loadClaimable(), loadWeekly()];
    if (useWideDesktopLayout.value) requests.push(loadLottery());
    void Promise.all(requests);
  }

  function openCalendar() {
    calendarVisible.value = true;
    if (!dashboard.value && !dashboardLoading.value) void loadDashboard();
  }

  async function onUseProtectCard(date: string) {
    if (isAdminContext.value || usingProtectCard.value) return;
    usingProtectCard.value = true;
    try {
      const response = await useProtectCard(date);
      if (response?.status === 200 && response.data?.ok) {
        // 补回历史日期不一定能接上今天，回执中的 streak 仅表示补签后最近一次记录的连续天数。
        const activeStreak = response.data.growth?.streak ?? response.data.streak;
        message.success(activeStreak
          ? t('growth.protectCardOk', { n: activeStreak }, activeStreak)
          : t('growth.protectCardRecorded'));
        recordOperation({ module: '成长', operation: '使用补签卡' });
        await Promise.all([load(true), loadDashboard()]);
        await heatmapRef.value?.reload();
      } else {
        message.info(t('growth.protectCardFail'));
      }
    } catch (error) {
      console.error('补签失败:', error);
      message.info(t('growth.protectCardFail'));
    } finally {
      usingProtectCard.value = false;
    }
  }

  async function scrollLotteryToPreferredPosition() {
    const desktopDraw = bookmark.isDesktop;
    if (!bookmark.isMobile && !desktopDraw) return;
    await nextTick();
    // 移动端等待面板布局稳定后再定位抽奖标题。
    if (!desktopDraw) {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
    }
    if (activeSection.value !== 'rewards' || activeRewardSection.value !== 'lottery') return;
    const container = useWideDesktopLayout.value ? growthMainRef.value : growthPageRef.value;
    if (!container) return;
    const reduceMotion =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.classList.contains('disable-animations');
    // 连续抽取一次到位，避免按钮恢复可点击后仍有滚动动画。
    const behavior = reduceMotion || desktopDraw ? 'auto' : 'smooth';
    if (desktopDraw) {
      const machine = container.querySelector<HTMLElement>('.lt-machine');
      const actions = machine?.querySelector<HTMLElement>('.lt-draw-options');
      if (!machine || !actions) return;
      const viewport = container.getBoundingClientRect();
      const scene = machine.getBoundingClientRect();
      const gap = dimension(12);
      // 矮窗口优先保住抽取操作，完整卡片放得下时也保留底部说明。
      const bottom =
        scene.height <= container.clientHeight - gap * 2 ? scene.bottom : actions.getBoundingClientRect().bottom;
      if (scene.top >= viewport.top + gap && bottom <= viewport.bottom - gap) return;
      const offset = Math.min(gap, container.clientHeight - gap - (bottom - scene.top));
      scrollIntoContainer(container, machine, offset, behavior);
      return;
    }
    const lotteryTitle = document.getElementById('lottery-title');
    if (lotteryTitle) scrollIntoContainer(container, lotteryTitle, 112, behavior);
  }

  function handleSectionTabSelect(section: string) {
    // 切换或再次点击当前分区时，只重置承载正文的滚动容器；宽屏左栏保持独立固定。
    void nextTick(() =>
      resetMobileScrollElement(useWideDesktopLayout.value ? growthMainRef.value : growthPageRef.value),
    );
  }

  function handleRewardTabSelect(section: string) {
    if (section === activeRewardSection.value) resetMobileScrollElement(growthPageRef.value);
  }

  function selectSection(section: GrowthSection) {
    activeSection.value = section;
    handleSectionTabSelect(section);
  }

  // 分区与奖励目标一次性提交，页签只从路由读取，避免两个监听分别反写而丢失 reward。
  function navigateGrowth(section: GrowthSection, reward = activeRewardSection.value, anchor?: string) {
    const target = {
      query: {
        ...route.query,
        section,
        ...(section === 'leaderboard' ? {} : { board: undefined, period: undefined }),
        // 清理旧版兑换高亮参数；当前入口使用滚动锚点。
        focus: undefined,
        ...(section === 'rewards'
          ? {
              reward,
              inventoryTab: !bookmark.isMobile && reward === 'inventory' && inventoryTab.value !== 'overview' ? inventoryTab.value : undefined,
            }
          : bookmark.isMobile ? { reward: undefined, inventoryTab: undefined } : {}),
      },
      hash: anchor ?? (
        sectionForHash(route.hash) === section ||
        (section === 'rewards' && reward === 'shop' && route.hash.startsWith('#shop-'))
          ? route.hash
          : ''),
    };
    // 一级导航、资产分段和页内快捷入口都是同级切换，不能在背包和兑换之间反复入栈。
    return router.replace(target);
  }

  function isDesktopNavigationActive(option: DesktopGrowthNavOption) {
    return (
      activeSection.value === option.section &&
      (option.section !== 'rewards' || option.reward === activeRewardSection.value)
    );
  }

  function selectDesktopNavigation(option: DesktopGrowthNavOption) {
    if (option.disabled) return;
    void navigateGrowth(option.section, option.reward);
    handleSectionTabSelect(option.section);
  }

  function revealTaskTab(behavior: ScrollBehavior = 'auto') {
    cancelAnimationFrame(taskTabsRevealFrame);
    // 下一帧读取最终布局，也等键盘焦点落定后再开始平滑滚动。
    taskTabsRevealFrame = requestAnimationFrame(() => {
      taskTabsRevealFrame = 0;
      const container = taskTabsScrollRef.value;
      const tab = container?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!container || !tab || container.scrollWidth <= container.clientWidth) return;
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      container.scrollTo({ left: container.scrollLeft, behavior: 'auto' });
      scrollNearestHorizontallyIntoContainer(container, tab, reduceMotion ? 'auto' : behavior);
    });
  }

  onBeforeUnmount(() => {
    taskTabsResizeObserver?.disconnect();
    cancelAnimationFrame(taskTabsRevealFrame);
  });

  function openTaskView(view: TaskView = 'daily') {
    taskView.value = view;
    selectSection('tasks');
  }

  function handleTaskViewSelect(view: string) {
    taskView.value = view as TaskView;
    revealTaskTab('smooth');
    if (taskView.value === 'onboarding') void loadGrowthTasks();
  }

  function selectRewardSection(section: RewardSection) {
    activeRewardSection.value = section;
    if (useWideDesktopLayout.value) {
      void nextTick(() => resetMobileScrollElement(growthMainRef.value));
      return;
    }
  }

  // 空缺省:游客 / 加载前统一给零值,组件照常渲染(成就全未解锁、统计为 0,呈现"待收集"引导)
  const EMPTY_STATS = {
    joinDays: 0,
    currentStreak: 0,
    maxStreak: 0,
    totalCheckins: 0,
    bookmarkCount: 0,
    noteCount: 0,
    fileCount: 0,
    tagCount: 0,
    completedTodoCount: 0,
    organizedResourceCount: 0,
    weekExp: 0,
    checkinDays: [] as string[],
  };
  const EMPTY_BONUS = { exp: 0, points: 0, claimed: false, claimable: false };
  const dashboardPending = computed(() => !dashboard.value && (dashboardLoading.value || !dashboardError.value));
  const stats = computed(() => dashboard.value?.stats || EMPTY_STATS);
  const achievements = computed(() => dashboard.value?.achievements || []);
  const quests = computed(() => (dashboard.value?.quests || []).map(quest =>
    quest.key === 'checkin' && growth.value?.checkedInToday && !quest.done ? { ...quest, done: true } : quest,
  ));
  const timeline = computed(() => dashboard.value?.timeline || []);
  const questBonus = computed(() => dashboard.value?.questBonus || EMPTY_BONUS);
  const streakMilestones = computed(() => dashboard.value?.streakMilestones || []);
  const overviewNextStep = computed(() =>
    pickOverviewNextStep(claimable.value?.nextActions, weekly.value?.challenges, {
      pendingResourceCount: dashboard.value?.stats?.pendingResourceCount,
    }),
  );
  const weekPreview = computed(() =>
    [...(weekly.value?.challenges || [])].sort((a, b) => Number(a.done) - Number(b.done)).slice(0, 2),
  );
  const weeklyName = (key: string) =>
    te('growth.weeklyName.' + key) ? t('growth.weeklyName.' + key) : t('growth.weeklyTitle');

  function showWeeklyTasks() {
    handleTaskViewSelect('weekly');
    handleSectionTabSelect('tasks');
  }

  const taskGoal = computed(() => {
    const heading = t('growth.taskRoute.goal');
    const label = t(lowPressureMode.value ? 'growth.nextActionExplore' : 'growth.tasksGoTo');
    if (taskView.value === 'daily') {
      if (!dashboard.value) return null;
      const next = quests.value.find((q) => !q.done && (q.key === 'checkin' || resolveDailyQuestRoute(q.key, false)));
      if (next) {
        const stage = dashboard.value.questBonus?.stages?.find(
          (stage) => stage.required > dailyQuestDoneCount.value && !stage.claimed,
        );
        const key = 'growth.quest_' + next.key;
        const reward =
          stage &&
          t(
            stage.exp && !growth.value?.dailyCapReached
              ? 'growth.questStageRewardMixed'
              : 'growth.questStageRewardPoints',
            { n: stage.exp, p: stage.points },
          );
        const checkin = next.key === 'checkin';
        return {
          heading,
          title: te(key) ? t(key) : t('growth.questUnknown'),
          hint: stage ? t('growth.taskRoute.stage', { n: stage.required, reward }) : t('growth.dailyResetTime'),
          checkin,
          label: checkin ? t('growth.checkin') : label,
          go: () => handleQuestAction(next.key),
        };
      }
      if (!dailyComplete.value) return null;
      return {
        heading,
        title: t('growth.questAllDone'),
        hint: t('growth.weeklyResetTime'),
        label: t('growth.taskRoute.viewWeek'),
        go: showWeeklyTasks,
      };
    }
    if (taskView.value === 'onboarding') {
      if (!growthTasks.value) return null;
      if (onboardingTaskCount.value && onboardingDoneCount.value === onboardingTaskCount.value) {
        return {
          heading: t('growth.taskRoute.explore'),
          title: t('growth.taskRoute.tryWeek'),
          hint: t('growth.taskRoute.starterDone'),
          label: t('growth.taskRoute.viewWeek'),
          go: showWeeklyTasks,
        };
      }
      const next = (growthTasks.value.allTasks ?? growthTasks.value.tasks ?? []).find(
        (task) => !task.completed && !task.claimed,
      );
      if (!next) return null;
      return {
        heading,
        title: t(next.titleKey),
        hint: t(next.descriptionKey),
        label,
        go: () => starterPanel.value?.navigateToTask(next),
      };
    }
    if (!weeklyChallengeCount.value) return null;
    const available = weekly.value?.challenges.filter(
      (item) =>
        !(item.metric === 'activeDays' && weekly.value?.todayActive) &&
        !(item.metric === 'checkin' && growth.value?.checkedInToday),
    );
    const candidate = pickOverviewNextStep([], available, {
      pendingResourceCount: dashboard.value?.stats?.pendingResourceCount,
    });
    const weekHeading = t('growth.taskRoute.weekGoal');
    if (candidate?.kind !== 'weekly') {
      return weeklyChallengeDoneCount.value === weeklyChallengeCount.value
        ? { heading: weekHeading, title: t('growth.taskRoute.weekDone'), hint: t('growth.weeklyResetTime') }
        : null;
    }
    const target = resolveWeeklyChallengeRoute(candidate.metric, false);
    return {
      heading: weekHeading,
      title: weeklyName(candidate.key),
      hint: t('growth.taskRoute.progress', { cur: candidate.current, target: candidate.target }),
      label,
      go: target ? () => router.push(target) : undefined,
    };
  });
  const currentStreak = computed(() => dashboard.value?.currentStreak ?? growth.value?.streak ?? 0);

  async function onClaim(origin: 'overview' | 'tasks') {
    if (isAdminContext.value || claimingRewards.value) return;
    const owner = user.id;
    try {
      const res = await claimDailyBonus();
      if (owner !== user.id || isAdminContext.value || activeSection.value !== origin) return;
      if (res?.status === 200 && res.data?.ok) {
        const feedback = resolveDailyQuestClaimFeedback(res.data);
        if (feedback.level === 'success') {
          if (growthV2Enabled.value || (origin === 'overview' && !bookmark.isMobile)) {
            showReceipt(
              claimReceipt(
                { exp: res.data.expGained, points: res.data.pointsEarned, claimed: 1 },
                { daily: 1, growthTasks: 0, achievements: 0, weekly: 0, community: 0, manor: 0 },
              ),
            );
          } else {
            message.success(t(feedback.key, feedback.params));
          }
          recordOperation({ module: '成长', operation: '领取日常任务阶段奖励' });
        } else {
          message.info(t(feedback.key, feedback.params));
        }
      }
    } catch (err) {
      console.error('领取每日奖励失败:', err);
    }
  }

  let dismissClaimError: (() => void) | undefined;
  async function onClaimAll() {
    if (isAdminContext.value || claimingRewards.value) return;
    // 重试成功时，不应同时看到上次失败的提示和本次到账回执。
    dismissClaimError?.();
    dismissClaimError = undefined;
    const owner = user.id;
    const origin = activeSection.value;
    const pendingBreakdown = snapshotClaimableBreakdown();
    try {
      const res = await claimAllRewards();
      if (owner !== user.id || isAdminContext.value) return;
      if (res?.status === 200 && res.data?.ok) {
        const claimed = Number(res.data.claimed || 0);
        if (claimed > 0) {
          if (origin === activeSection.value) showReceipt(claimReceipt(res.data, pendingBreakdown));
          recordOperation({ module: '成长', operation: '一键领取成长奖励成功' });
        } else {
          message.info(t('growth.claimAllEmpty'));
        }
      } else {
        dismissClaimError = message.error(t('growth.claimAllFailed'));
      }
    } catch (error) {
      console.error('一键领取成长奖励失败:', error);
      if (owner === user.id && !isAdminContext.value) {
        dismissClaimError = message.error(t('growth.claimAllFailed'));
      }
    }
  }

  function handleQuestAction(key: string) {
    if (key === 'checkin' && activeSection.value === 'tasks') {
      void checkin();
      return;
    }
    const target = resolveDailyQuestRoute(key, bookmark.isMobile);
    if (target) {
      void router.push(target);
      return;
    }
    if (key === 'checkin') activeSection.value = 'overview';
    else activeSection.value = 'tasks';
  }

  function handleOverviewNextStep() {
    const step = overviewNextStep.value;
    if (!step) return;
    if (step.kind === 'starter') {
      handleGrowthAction(step.action);
      return;
    }
    const target = resolveWeeklyChallengeRoute(step.metric, bookmark.isMobile);
    if (target) void router.push(target);
    else selectSection('tasks');
  }

  function handleGrowthAction(action: string) {
    if (action === 'open_weekly_report') {
      openWeeklyReport();
      return;
    }
    if (action === 'profile') {
      if (bookmark.isMobile) void router.push('/myInfo');
      else window.dispatchEvent(new CustomEvent('light-note:open-profile'));
      return;
    }
    const target = resolveGrowthActionRoute(action, bookmark.isMobile);
    if (target) {
      void router.push(target);
      return;
    }
    activeSection.value = 'tasks';
  }

  async function onSavePreferences(value: Parameters<typeof savePreferences>[0]) {
    if (isAdminContext.value || preferencesSaving.value) return;
    const owner = user.id;
    preferencesSaveFailed.value = false;
    preferencesSaving.value = true;
    try {
      const res = await savePreferences(value);
      if (owner !== user.id || isAdminContext.value) return;
      if (res?.status === 200 && res.data?.ok) {
        preferencesVisible.value = false;
        const timezonePending = Number(res.data.rewardTimezoneSwitchAtMs) > Date.now();
        message.success(t(timezonePending ? 'growth.preferencesRewardTimezonePending' : 'growth.preferencesSaved'));
        recordOperation({ module: '成长', operation: '保存成长偏好成功' });
        void heatmapRef.value?.reload();
      } else {
        preferencesSaveFailed.value = true;
      }
    } catch {
      if (owner === user.id && !isAdminContext.value) preferencesSaveFailed.value = true;
    } finally {
      preferencesSaving.value = false;
    }
  }

  // 周报弹框自行加载本周/上周数据，入口只负责打开。
  const wrVisible = ref(false);
  function openWeeklyReport() {
    wrVisible.value = true;
  }

  // 年度报告入口：入口期内显示，没看过时带红点；进入报告页后由报告页标记已读。
  const {
    visible: annualVisible,
    unseen: annualUnseen,
    year: annualYear,
    route: annualRoute,
  } = useAnnualReportEntry();
  function openAnnualReport() {
    void router.push(annualRoute);
  }

  watch(
    [taskTabsScrollRef, taskView, () => taskViewOptions.value.map((option) => option.label).join('|')] as const,
    ([container, view], [previousContainer, previousView]) => {
      if (container !== previousContainer) {
        taskTabsResizeObserver?.disconnect();
        taskTabsResizeObserver = undefined;
        if (container && typeof ResizeObserver !== 'undefined') {
          taskTabsResizeObserver = new ResizeObserver(() => revealTaskTab());
          taskTabsResizeObserver.observe(container);
          const row = container.querySelector('.growth-task-tabs');
          if (row) taskTabsResizeObserver.observe(row);
        }
      }
      revealTaskTab(view === previousView ? 'auto' : 'smooth');
    },
    { flush: 'post' },
  );

  // 升级提示需要最新等级与庆祝偏好；两者就绪且停留在概览时才提示并清除未读。
  const levelNoticeReady = ref(false);
  watch(
    () => [levelNoticeReady.value, activeSection.value === 'overview', Boolean(growth.value?.hasUnreadLevelUp)] as const,
    ([ready, overview, unread]) => {
      if (ready && overview && unread) announceUnreadLevelUp();
    },
  );

  let growthChromeLoaded = false;
  function loadGrowthChrome() {
    if (growthChromeLoaded) return;
    growthChromeLoaded = true;
    // 进入成长页强制取最新等级；任务分区也需要今日经验与每日上限。
    void Promise.allSettled([load(true), loadPreferences('entry')]).then(() => {
      levelNoticeReady.value = true;
    });
    void Promise.all([loadDashboard('entry'), loadClaimable('entry'), loadRanks('entry')]);
  }

  const shouldLoadLottery = computed(() =>
    useWideDesktopLayout.value || (!bookmark.isMobile && activeSection.value === 'rewards') || mobileAsset.value === 'lottery',
  );
  // 移动端直接打开成长概览时没有顶栏代为加载，复用同一份限时缓存。
  const mobileManorEntry = computed(() => bookmark.isMobile && activeSection.value === 'overview' && manorEnabled.value);
  watch([mobileManorEntry, () => user.id], ([visible]) => {
    if (visible) void refreshManor();
  }, { immediate: true });

  function loadPageContext() {
    if (!mobileInventoryDetail.value) loadGrowthChrome();
    else if (inventoryTab.value !== 'ai') void load();
  }

  onMounted(() => {
    loadPageContext();
    if (activeSection.value === 'overview') void Promise.all([loadWeekly(), loadInventory('entry')]);
    if (activeSection.value === 'tasks') void Promise.all([loadGrowthTasks(true), loadWeekly()]);
    if (shouldLoadLottery.value && !drawPanel.value) void loadLottery('entry');
    scrollToHash();
  });

  watch(
    () => route.query.report,
    (report) => {
      if (report !== 'weekly') return;
      openWeeklyReport();
      const { report: _report, ...query } = route.query;
      void router.replace({ query, hash: route.hash });
    },
    { immediate: true },
  );

  /*
   * 从后台切回前台时补一次数据。原来这里是 onActivated（本意是「从笔记库、书签或待办
   * 返回时同步旁路完成的任务状态」），但全站没有 keep-alive，从别处回到本页就是重新挂载，
   * 那件事已由上面的 onMounted 完成；真正取不到新数据的只有「页面一直在、人离开了」：
   * Android App 切后台再回来、PC 标签页搁很久再切回。
   * 成长页几乎每块都绑在「今天」上（每日任务、签到、连续天数），挂一夜回来看到的会是昨天。
   * 前台刷新过程静默，已加载的内容保持可见。
   */
  useForegroundRefresh({
    refresh: () => {
      const requests: Array<Promise<unknown>> = [loadDashboard(), load(true), loadClaimable(), loadWeeklyRank()];
      if (activeSection.value === 'tasks') requests.push(loadGrowthTasks(true), loadWeekly());
      if (activeSection.value === 'overview') requests.push(loadWeekly(), loadInventory());
      if (mobileManorEntry.value) requests.push(refreshManor());
      // 已访问的资产分段切回时不会重新挂载。前台恢复时同步刷新它们，未访问的分段仍按需加载。
      if (mobileAsset.value) {
        if (visitedAssets.value.has('inventory')) requests.push(loadInventory());
        if (visitedAssets.value.has('shop')) requests.push(loadShop());
      } else if (inventoryPage.value && inventoryTab.value === 'overview') {
        requests.push(loadInventory());
      }
      if (shouldLoadLottery.value || drawPanel.value) requests.push(loadLottery());
      return Promise.all(requests);
    },
    // 领取奖励在途或周报弹框开着时不插队刷新：会把面板数据换到用户正在看的内容底下。
    canRefresh: () =>
      !mobileInventoryDetail.value && !claimingRewards.value && !claimingAch.value && !wrVisible.value,
  });

  // 工作台「查看全部成长任务」会带 hash；已在成长页时再进一次不会重挂载（router-view key 固定），
  // 所以同页 hash 变化要单独响应。
  watch([() => route.hash, () => Boolean(growth.value), useWideDesktopLayout], () => scrollToHash());

  watch([mobileInventoryDetail, inventoryTab], loadPageContext);
  watch(mobileAsset, (tab, previous) => {
    if (!tab) {
      visitedAssets.value.clear();
      assetPositions.clear();
      assetDetail.value = undefined;
      return;
    }
    visitedAssets.value.add(tab);
    const page = growthPageRef.value;
    if (!page) return;
    if (previous) assetPositions.set(previous, page.scrollTop);
    void nextTick(() => {
      if (mobileAsset.value === tab && !route.hash) page.scrollTop = assetPositions.get(tab) ?? 0;
    });
  }, { immediate: true });
  watch(inventoryTab, () => {
    if (inventoryPage.value) {
      void nextTick(() => resetMobileScrollElement(useWideDesktopLayout.value ? growthMainRef.value : growthPageRef.value));
    }
  });
  // 抽奖组件挂载时自行刷新。其他页面只预取免费次数。
  watch(shouldLoadLottery, (enabled) => {
    if (enabled && !drawPanel.value) void loadLottery('entry');
  }, { flush: 'post' });

  watch([() => user.id, () => user.adminContext?.id], () => {
    preferencesVisible.value = false;
    selectedPool.value = undefined;
    assetPositions.clear();
    visitedAssets.value.clear();
    if (mobileAsset.value) visitedAssets.value.add(mobileAsset.value);
    assetDetail.value = undefined;
    acquireVisible.value = false;
  });
  watch(activeSection, (section) => {
    if (section !== 'rewards') selectedPool.value = undefined;
    if (section === 'tasks') void Promise.all([loadGrowthTasks(), loadWeekly()]);
    if (section === 'overview') void Promise.all([loadWeekly(), loadInventory('entry')]);
  });

  const streakAchievements = computed(() =>
    achievements.value.filter(item => item.key === 'rank_podium_streak' || item.key === 'rank_streak'),
  );
  const claimingAch = ref<string | null>(null);
  const achievementClaimingKey = computed(() => claimingAch.value || (claimingRewards.value ? '__busy__' : null));
  async function onClaimAchievement(key: string) {
    if (isAdminContext.value || claimingAch.value || claimingRewards.value) return;
    claimingAch.value = key;
    const origin = activeSection.value;
    try {
      const owner = user.id;
      const res = await claimAchievement(key);
      if (owner !== user.id || isAdminContext.value || activeSection.value !== origin) return;
      if (res?.status === 200 && res.data?.ok) {
        const { frameId, reward, bubbleId } = res.data;
        achievementResult.value = {
          key,
          text: bubbleId ? t('growth.leaderboard.claimedBubble', { n: reward }) : frameId
            ? t(Number(reward) > 0 ? 'growth.achClaimFrameOk' : 'growth.achClaimFrameOnlyOk', {
                n: reward, name: t(`growth.shopItems.${frameId}.name`),
              })
            : t(Number(reward) > 0 ? 'growth.achClaimOk' : 'growth.rewardClaimed', { n: reward }),
        };
        recordOperation({ module: '成长', operation: `领取成就奖励成功-${key}` });
      } else if (res?.data?.reason === 'claimed' || res?.data?.reason === 'locked') {
        achievementResult.value = {
          key, tone: 'info', text: t(res.data.reason === 'claimed' ? 'growth.achClaimedAlready' : 'growth.achClaimLocked'),
        };
      }
    } catch (err) {
      console.error('领取成就奖励失败:', err);
    } finally {
      claimingAch.value = null;
    }
  }

  function backFromHeader() {
    recordOperation({ module: '成长', operation: '返回上一页' });
    goBack();
  }
  function goBack() {
    returnToPreviousPage(router, bookmark.isMobile ? '/personCenter' : '/home');
  }
  useMobileTopBar(['growth'], { ownTopBar: true, onBack: goBack });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  @import (reference) '@/components/growth/growthAssets.less';
  @import (reference) '@/components/growth/growthSegments.less';

  .growth-mobile-header {
    margin-inline: calc(-1 * var(--ui-space-12, 12px));
  }
  .growth-mobile-report {
    max-width: 100%;
    font-size: var(--ui-font-12, 12px);
  }

  .growth-page.growth-page--mobile {
    padding-top: 0;

    .growth-section-tabs :deep(.tab.is-active) {
      color: var(--workspace-purple-text);
    }
  }
  .growth-page--mobile .growth-container {
    max-width: none;
    gap: var(--ui-space-8, 8px);
  }
  .growth-page--mobile .growth-main {
    gap: var(--ui-space-12, 12px);
  }
  /* 与设置页同理:index.vue 子路由根元素被内联 position:fixed + height:calc(100%-60px),
     必须自身 overflow-y:auto 在固定框内滚动,勿用 min-height:100vh(见记忆 subroute-fixed-scroll)。 */
  .growth-page {
    height: 100%;
    overflow-y: auto;
    padding: var(--ui-space-20, 20px) var(--ui-space-24, 24px) var(--ui-space-64, 64px);
    box-sizing: border-box;
    background: var(--background-color);
    color: var(--text-color);
  }
  .growth-page--wide {
    overflow: hidden;
  }
  .growth-container {
    max-width: var(--ui-layout-720, 720px);
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-18, 18px);
  }
  /* 大屏放宽容器,容纳概览的主次两栏,消除 PC 两侧大片留白 */
  @media (min-width: 900px) {
    .growth-container {
      max-width: var(--ui-layout-1120, 1120px);
    }
  }
  .growth-container.growth-container--wide {
    height: 100%;
    min-height: 0;
    max-width: var(--ui-layout-1480, 1480px);
  }
  .growth-workspace {
    min-width: 0;
  }
  .growth-workspace--wide {
    display: grid;
    min-height: 0;
    flex: 1 1 auto;
    grid-template-columns: var(--ui-layout-200, 200px) minmax(0, 1fr);
    align-items: start;
    gap: var(--ui-space-18, 18px);
    overflow: hidden;
  }
  .growth-main {
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: var(--ui-space-18, 18px);
  }
  .growth-desktop-sidebar {
    position: static;
    display: flex;
    height: 100%;
    max-height: 100%;
    min-width: 0;
    box-sizing: border-box;
    flex-direction: column;
    padding: var(--ui-space-12, 12px) var(--ui-space-10, 10px);
    border: 1px solid var(--surface-divider-color);
    border-radius: 16px;
    background: var(--surface-card-bg);
    box-shadow: var(--surface-card-shadow);
    overflow-y: auto;
    scrollbar-width: thin;
  }
  .growth-workspace--wide .growth-main {
    height: 100%;
    overflow-y: auto;
    scrollbar-width: thin;
  }
  // 紧凑桌面由页面本身滚动。把首屏留白放入内容区，避免吸顶筛选栏上方露出勋章。
  .growth-page--achievements:not(.growth-page--wide):not(.growth-page--mobile) {
    padding-top: 0;
    .growth-container { padding-top: var(--ui-space-20, 20px); }
  }
  .growth-page.growth-page--leaderboard:not(.growth-page--mobile) {
    overflow: hidden;

    .growth-container {
      height: 100%;
      min-height: 0;
    }
    .growth-workspace {
      flex: 1 1 0;
      min-height: 0;
    }
    .growth-workspace:not(.growth-workspace--wide) {
      display: flex;
    }
    .growth-main {
      flex: 1 1 0;
      height: 100%;
      min-height: 0;
      overflow: hidden;
    }
    &:not(.growth-page--wide) .growth-main { gap: .ui-space(12px)[]; }
  }
  .growth-sidebar-head {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: 0 var(--ui-space-4, 4px) var(--ui-space-4, 4px);
  }
  .growth-sidebar-back.b_btn {
    width: var(--ui-control-30, 30px);
    height: var(--ui-control-30, 30px);
    flex: 0 0 auto;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--desc-color);
  }
  .growth-sidebar-back.b_btn:hover {
    background: var(--surface-panel-bg);
    color: var(--workspace-purple-text);
  }
  .growth-sidebar-title {
    min-width: 0;
    margin: 0;
    overflow: hidden;
    color: var(--text-color);
    font-size: var(--ui-font-17, 17px);
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .growth-side-nav {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
  }
  .growth-side-group {
    padding: var(--ui-space-12, 12px) var(--ui-space-10, 10px) var(--ui-space-4, 4px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .growth-side-nav-item.b_btn,
  .growth-side-link.b_btn {
    width: 100%;
    margin: 0;
    box-sizing: border-box;
    justify-content: flex-start;
    border: 1px solid transparent;
    background: transparent;
    color: var(--text-color);
    box-shadow: none;
    line-height: normal;
    text-align: left;
  }
  .growth-side-nav-item.b_btn {
    position: relative;
    gap: var(--ui-space-10, 10px);
    height: var(--ui-control-40, 40px);
    padding: 0 var(--ui-space-10, 10px);
    overflow: hidden;
    border-radius: 9px;
    font-size: var(--ui-font-14, 14px);
  }
  .growth-side-nav-item.b_btn::before {
    content: '';
    position: absolute;
    top: 9px;
    bottom: 9px;
    left: 0;
    width: 3px;
    border-radius: 0 3px 3px 0;
    background: transparent;
  }
  .growth-side-nav-item.b_btn:hover,
  .growth-side-link.b_btn:hover {
    background: var(--hover-background);
    color: var(--text-color);
  }
  .growth-side-nav-item.b_btn.is-active {
    background: color-mix(in srgb, var(--primary-color) 10%, var(--workbench-subcard-bg));
    color: var(--workspace-purple-text);
    font-weight: 600;
  }
  .growth-side-nav-item.b_btn.is-active::before {
    background: var(--primary-color);
  }
  .growth-side-nav-icon {
    display: grid;
    flex: 0 0 auto;
    place-items: center;
    color: var(--desc-color);
  }
  .growth-side-nav-item.is-active .growth-side-nav-icon {
    color: inherit;
  }
  .growth-side-nav-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .growth-side-nav-badge {
    min-width: var(--ui-layout-20, 20px);
    height: var(--ui-layout-20, 20px);
    margin-left: auto;
    padding: 0 var(--ui-space-6, 6px);
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--primary-color);
    border-radius: 10px;
    background: var(--primary-color);
    color: #fff;
    font-size: var(--ui-font-11, 11px);
    font-weight: 700;
    line-height: 1;
  }
  .growth-side-nav-meta {
    margin-left: auto;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 500;
    white-space: nowrap;
  }
  .growth-side-nav-meta--rank {
    color: var(--workspace-purple-text);
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .growth-side-nav-hint {
    margin-left: auto;
    padding: 0 var(--ui-space-6, 6px);
    border: 1px solid var(--warning-color);
    border-radius: 999px;
    color: var(--warning-color);
    font-size: var(--ui-font-11, 11px);
    font-weight: 600;
    line-height: 1.6;
    white-space: nowrap;
  }
  .growth-side-links {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2, 2px);
    margin-top: auto;
    padding-top: var(--ui-space-10, 10px);
    border-top: 1px solid var(--surface-divider-color);
  }
  .growth-side-link.b_btn {
    position: relative;
    gap: var(--ui-space-10, 10px);
    height: var(--ui-control-36, 36px);
    padding: 0 var(--ui-space-10, 10px);
    border-radius: 8px;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .growth-hero {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .ui-space(12px)[];
    padding-bottom: .ui-space(15px)[];
    border-bottom: 1px solid var(--surface-divider-color);
  }
  .growth-back.b_btn,
  .growth-report-btn.b_btn {
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--desc-color);
    font-size: .ui-font(13px)[];
    font-weight: 500;
    height: .ui-control(32px)[];
    padding-inline: .ui-space(10px)[];
    gap: .ui-space(6px)[];
    &:hover {
      color: var(--workspace-purple-text);
      background: var(--surface-panel-bg);
    }
  }
  .growth-back.b_btn {
    padding: 0;
    width: .ui-control(30px)[];
    background: var(--surface-panel-bg);
  }
  .growth-title {
    margin: 0;
    font-size: .ui-font(19px)[];
  }
  .growth-report-actions {
    display: flex;
    flex-wrap: wrap;
    margin-inline-start: auto;
    gap: .ui-space(5px)[];
  }
  .growth-side-nav-item.b_btn:disabled > * {
    visibility: hidden;
  }
  .growth-side-nav-item.b_btn:disabled::after {
    content: '';
    position: absolute;
    inset-inline-start: .ui-space(12px)[];
    width: .ui-layout(60px)[];
    height: .ui-space(12px)[];
    border-radius: 6px;
    background: var(--surface-divider-color);
  }
  .growth-compact-tabs, .growth-section-tabs {
    :deep(.tab[aria-disabled='true'] > span:first-child) {
      color: transparent;
      border-radius: 6px;
      background: var(--surface-divider-color);
      height: .ui-space(12px)[];
    }
  }
  .growth-compact-tabs.tab-container {
    flex-wrap: wrap;
    margin-inline-start: .ui-space(24px)[];
    :deep(.tab) {
      position: relative;
      padding: .ui-space(5px)[] .ui-space(16px)[];
      .growth-pill-tab();
      // 末尾三个资产入口与宽屏侧栏使用相同分组。
      &:nth-last-child(3) {
        margin-inline-start: .ui-space(24px)[];
        &::before {
          content: '';
          position: absolute;
          inset-inline-start: calc(-1 * var(--ui-space-14, 14px));
          height: .ui-layout(16px)[];
          border-inline-start: 1px solid var(--surface-divider-color);
        }
      }
    }
    :deep(.tab .tab-badge) {
      min-width: .ui-layout(24px)[];
      &:empty { visibility: hidden; }
      background: var(--primary-color);
      color: #fff;
      opacity: 1;
    }
    @media (max-width: 1160px) {
      margin-inline-start: 0;
      :deep(.tab) { padding-inline: .ui-space(10px)[]; }
    }
    @media (max-width: 960px) {
      order: 1;
      width: 100%;
      justify-content: space-between;
    }
  }
  .growth-annual-btn.has-dot::after {
    flex: none;
    align-self: center;
    margin-inline-start: auto;
    width: var(--ui-layout-8, 8px);
    height: var(--ui-layout-8, 8px);
    border-radius: 50%;
    background: #f43f5e;
    box-shadow: 0 0 0 2px var(--background-color);
    content: '';
  }
  .growth-panel {
    border: 1px solid color-mix(in srgb, var(--card-border-color) 62%, transparent);
    border-radius: 16px;
    background: var(--workbench-subcard-bg);
    padding: var(--ui-space-20, 20px);
    scroll-margin-top: 18px;
    box-shadow:
      0 1px 2px rgba(0, 0, 0, 0.03),
      0 12px 28px -22px rgba(30, 35, 70, 0.35);
    .cal {
      margin: 0 auto;
      width: 50%;
    }
  }
  .growth-admin-notice {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4, 4px);
    padding: var(--ui-space-13, 13px) var(--ui-space-15, 15px);
    border: 1px solid color-mix(in srgb, var(--primary-color) 30%, transparent);
    border-radius: 12px;
    background: color-mix(in srgb, var(--primary-color) 7%, var(--workbench-subcard-bg));
    color: var(--text-color);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.55;
  }
  .growth-admin-notice span {
    color: var(--desc-color);
  }
  /* 每日任务 + 数据统计:大屏并排,窄屏堆叠 */
  .growth-row {
    display: flex;
    gap: var(--ui-space-18, 18px);
    align-items: stretch;
  }
  .growth-page--inventory .growth-desktop-sidebar {
    background: var(--workspace-content);
  }
  .growth-page.growth-page--inventory {
    background: var(--workspace-canvas);
    &:not(.growth-page--mobile) {
      .workspace-panel-backdrop();
    }
  }
  .growth-panel.growth-shop-panel,
  .growth-panel.growth-inventory-panel {
    padding: 0;
    border: none;
    background: transparent;
    box-shadow: none;
  }
  .growth-panel--flex {
    flex: 1 1 0;
    min-width: 0;
  }
  .growth-overview-row {
    display: grid;
    min-width: 0;
    grid-template-columns: minmax(0, 1.72fr) minmax(var(--ui-layout-300, 300px), 1fr);
    align-items: stretch;
    gap: var(--ui-space-18, 18px);
  }
  .growth-panel--today,
  .growth-panel--achievements,
  .growth-panel--footprint {
    padding: var(--ui-space-18, 18px) var(--ui-space-20, 20px);
  }
  .growth-panel--rank {
    padding: var(--ui-space-20, 20px) var(--ui-space-22, 22px) var(--ui-space-18, 18px);
  }
  .growth-preferences-entry.b_btn {
    width: 100%;
    height: var(--ui-control-48, 48px);
    justify-content: flex-start;
    gap: var(--ui-space-10, 10px);
    padding: 0 var(--ui-space-14, 14px);
    border: 1px solid color-mix(in srgb, var(--card-border-color) 62%, transparent);
    border-radius: 14px;
    background: var(--workbench-subcard-bg);
    color: var(--text-color);
    font-size: var(--ui-font-14, 14px);
  }
  .growth-preferences-entry span {
    flex: 1;
    text-align: left;
  }
  .growth-task-center {
    flex: 0 0 auto;
    padding: 0;
    overflow: hidden;
  }
  .growth-task-tabs-scroll {
    min-width: 0;
  }
  .growth-task-tabs {
    padding: 0 var(--ui-space-16, 16px);
    border-bottom: 1px solid var(--card-border-color);
  }
  .growth-task-tabs :deep(.tab) {
    min-height: var(--ui-control-46, 46px);
  }
  .growth-task-workspace {
    min-width: 0;
    padding: var(--ui-space-16, 16px);
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-280, 280px);
    align-items: start;
    gap: var(--ui-space-16, 16px);
  }
  .growth-task-workspace__main {
    min-width: 0;
  }
  .task-aside { display: contents; }
  .growth-task-summary {
    min-width: 0;
    padding: var(--ui-space-15, 15px);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-12, 12px);
    border: 1px solid var(--card-border-color);
    border-radius: 13px;
    background: var(--background-color);
  }
  .growth-task-summary header {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
  }
  .growth-task-summary header > div {
    min-width: 0;
  }
  .growth-task-summary h3,
  .growth-task-summary p {
    margin: 0;
  }
  .growth-task-summary h3 {
    font-size: var(--ui-font-14, 14px);
  }
  .growth-task-summary p {
    margin-top: var(--ui-space-2, 2px);
    color: var(--desc-color);
    font-size: var(--ui-font-10_5, 10.5px);
  }
  .growth-task-summary__icon {
    width: var(--ui-layout-36, 36px);
    height: var(--ui-layout-36, 36px);
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--primary-color);
    border-radius: 10px;
    color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 8%, var(--background-color));
  }
  .growth-task-summary__progress {
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-4, 4px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
  }
  .growth-task-summary__progress strong {
    color: var(--primary-color);
    font-size: var(--ui-font-30, 30px);
    line-height: 1;
  }
  .growth-task-summary__track {
    height: 5px;
    overflow: hidden;
    border-radius: 999px;
    background: var(--card-border-color);
  }
  .growth-task-summary__track span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--primary-color);
  }
  .growth-task-summary__sources,
  .growth-task-summary__sources div {
    margin: 0;
  }
  .growth-task-summary__sources {
    display: grid;
    gap: var(--ui-space-7, 7px);
  }
  .growth-task-summary__sources div {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    align-items: start;
    gap: var(--ui-space-10, 10px);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
  }
  .growth-task-summary__sources dt {
    white-space: nowrap;
  }
  .growth-task-summary__sources dd {
    margin: 0;
    color: var(--text-color);
    font-weight: 650;
    text-align: right;
    overflow-wrap: anywhere;
  }
  .growth-task-summary__points {
    padding-top: var(--ui-space-10, 10px);
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-6, 6px);
    border-top: 1px solid var(--card-border-color);
    color: var(--desc-color);
    font-size: var(--ui-font-10_5, 10.5px);
  }
  .growth-task-summary__points strong {
    width: 100%;
    color: var(--text-color);
    font-size: var(--ui-font-11_5, 11.5px);
  }
  .growth-task-summary__points span {
    padding: var(--ui-space-4, 4px) var(--ui-space-7, 7px);
    border: 1px solid var(--card-border-color);
    border-radius: 999px;
    background: var(--workbench-subcard-bg);
  }
  .growth-section-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-16, 16px);
  }
  .growth-section-heading h2 {
    margin: 0;
    color: var(--text-color);
    font-size: var(--ui-font-18, 18px);
  }
  .growth-section-heading p {
    margin: var(--ui-space-3, 3px) 0 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .growth-state {
    min-height: var(--ui-layout-112, 112px);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-space-10, 10px);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
  .growth-state--error {
    flex-direction: column;
    color: var(--warning-color, #a05f00);
  }
  .growth-section-tabs {
    position: sticky;
    top: 0;
    z-index: 3;
    width: 100%;
    box-sizing: border-box;
    border: 1px solid var(--card-border-color);
    border-radius: 13px;
    background: var(--background-color);
  }
  .growth-section-tabs :deep(.tab) {
    min-height: var(--ui-control-44, 44px);
    flex: 1 1 25%;
    justify-content: center;
  }
  .growth-section-tabs :deep(.tab-badge) {
    border: 1px solid var(--primary-color);
    background: var(--primary-color);
    color: #fff;
    opacity: 1;
  }
  .growth-reward-tabs {
    align-self: stretch;
    border-bottom: 1px solid var(--card-border-color);
  }
  @media (max-width: 900px) {
    .growth-task-workspace,
    .growth-overview-row {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 767px) {
    .growth-page {
      padding: var(--ui-space-18, 18px) var(--ui-space-12, 12px) var(--ui-space-36, 36px);
    }
    .growth-container {
      gap: var(--ui-space-12, 12px);
    }
    .growth-main {
      gap: var(--ui-space-12, 12px);
    }
    .growth-section-tabs :deep(.tab) {
      min-width: 0;
      min-height: 44px;
      padding: 0 var(--ui-space-8, 8px);
      flex: 1 1 25%;
      justify-content: center;
      line-height: 44px;
    }
    .growth-back,
    .growth-report-btn {
      min-height: 44px !important;
    }
    .growth-title {
      font-size: 21px;
    }
    .growth-panel {
      padding: var(--ui-space-14, 14px);
      border-radius: 14px;

      .cal {
        width: 100%;
      }
    }
    .growth-row {
      flex-direction: column;
    }
    .growth-section-heading {
      align-items: flex-start;
      flex-direction: column;
    }
    .growth-section-heading :deep(.b-tooltip-wrap) {
      width: 100%;
    }
    .growth-task-center {
      padding: 0;
    }
    .growth-task-tabs-scroll {
      overflow-x: auto;
      scrollbar-width: none;

      &::-webkit-scrollbar {
        display: none;
      }
    }
    .growth-task-tabs.tab-container {
      // 优先三等分，长文案只占自身需要的宽度，总宽超出时才由外层横滑。
      display: grid;
      grid-template-columns: repeat(3, minmax(max-content, 1fr));
      min-width: min-content;
      box-sizing: border-box;
      gap: 0;
      margin-bottom: 0;
      padding: 0 var(--ui-space-4, 4px);
    }

    .growth-task-tabs :deep(.tab) {
      min-height: var(--ui-control-44, 44px);
      box-sizing: border-box;
      justify-content: center;
      font-variant-numeric: tabular-nums;
      padding: var(--ui-space-4, 4px);
      line-height: 1.3;
      white-space: nowrap;
    }
    .growth-task-workspace {
      padding: var(--ui-space-12, 12px);
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @import (reference) '@/components/growth/mobile.less';
  .growth-page.growth-page--mobile {
    --growth-segment-top: calc(var(--ui-control-44, 44px) + var(--ui-space-8, 8px));
    --growth-segment-bottom: calc(var(--growth-segment-top) + var(--ui-control-40, 40px) + 2 * var(--ui-space-3, 3px));
    --growth-gutter: .ui-space(14px)[];
    background: var(--surface-panel-bg);
    padding-inline: var(--growth-gutter);
    .growth-container { gap: 0; }
    .growth-mobile-annual {
      @accent: #615ced;
      margin-block: .ui-space(12px)[];
      padding-right: .ui-space(10px)[];
      border-radius: 14px;
      border-color: fade(@accent, 14%);
      background: linear-gradient(110deg, fade(@accent, 7%), transparent) padding-box, var(--surface-card-bg);
      :deep(.annual-entry__icon) { background: linear-gradient(140deg, #7364fc, #537bec); }
      :deep(.annual-entry__go) { font-weight: 700; }
    }
    .growth-mobile-header, .growth-section-tabs.tab-container {
      margin-inline: calc(-1 * var(--growth-gutter));
      background: var(--surface-card-bg);
    }
    .growth-mobile-report.b_btn {
      .mobile-link();
      .report-short { display: none; }
      @media (max-width: 355px) {
        .report-full { display: none; }
        .report-short { display: inline; }
      }
    }
    .growth-section-tabs.tab-container {
      width: auto;
      border: 0;
      border-radius: 0;
      gap: 0;
      margin-block: 0 .ui-space(2px)[];
      padding: 0 .ui-space(8px)[];
      box-shadow: 0 1px 0 var(--surface-divider-color);
      :deep(.underline) { display: none; }
      :deep(.tab) {
        flex: 1 1 0;
        position: relative;
        min-width: 0;
        gap: .ui-space(4px)[];
        font-size: .ui-font(15px)[];
        padding: 0;
        line-height: 1.25;
        font-weight: 500;
        &.is-active {
          font-weight: 650;
          &::after {
            content: '';
            position: absolute;
            bottom: 0;
            width: .ui-control(24px)[];
            height: .ui-space(3px)[];
            border-radius: 3px;
            background: var(--primary-color);
          }
        }
      }
      :deep(.tab-badge) {
        line-height: 1;
        font-size: .ui-font(11px)[];
        padding-inline: .ui-space(3px)[];
        margin: 0;
      }
    }
    .growth-overview-row { grid-template-columns: minmax(0, 1fr); gap: .ui-space(12px)[]; }
    .growth-panel--rank, .growth-panel--footprint, .growth-panel--achievements, .growth-task-summary,
    #growth-tasks, #growth-weekly { .mobile-card(); }
    .growth-task-center, .growth-panel--today {
      padding: 0;
      border: 0;
      border-radius: 0;
      box-shadow: none;
      background: transparent;
      overflow: visible;
    }
    .growth-task-tabs-scroll { overflow-x: auto; }
    .reward-summary {
      .growth-asset-card();
      overflow: hidden;
      header {
        .growth-balance-art();
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: .ui-space(2px)[] .ui-space(12px)[];
        padding: .ui-space(12px)[] .ui-space(18px)[] .ui-space(16px)[];
        background-position: 35% 45%;
      }
      h2 {
        display: flex;
        align-items: center;
        gap: .ui-space(6px)[];
        margin: 0;
        font-size: .ui-font(14px)[];
        font-weight: 550;
      }
      img { width: .ui-layout(21px)[]; }
      header .b_btn { .mobile-link(); font-size: .ui-font(13px)[]; }
      &__balance { width: 100%; font-size: .ui-font(35px)[]; line-height: 1.2; overflow-wrap: anywhere; }
      .mobile-claim { margin: 0; padding: .ui-space(10px)[] .ui-space(18px)[]; border: 0; }
    }
    .growth-inventory-panel, .growth-shop-panel {
      min-width: 0;
      padding: 0;
      border: 0;
      background: transparent;
      box-shadow: none;
      overflow: visible;
    }
    .growth-task-tabs.tab-container, .growth-reward-tabs.tab-container {
      .mobile-segment();
      grid-template-columns: none;
      margin: 0;
      box-sizing: border-box;
    }
    .growth-reward-tabs.tab-container {
      position: sticky;
      top: var(--growth-segment-top);
      z-index: 2;
      grid-auto-columns: minmax(0, 1fr);
      box-shadow: 0 0 0 var(--ui-space-8, 8px) var(--surface-panel-bg);
      :deep(.tab) { min-height: .ui-control(40px)[]; font-size: .ui-font(15px)[]; }
    }
    .growth-task-workspace {
      padding: .ui-space(12px)[] 0 0;
      grid-template-columns: minmax(0, 1fr);
      gap: .ui-space(12px)[];
    }
    .growth-task-summary {
      gap: .ui-space(10px)[];
      .mobile-exp {
        flex-wrap: wrap;
        h3 { .mobile-heading(); }
        span { color: var(--desc-color); font-size: .ui-font(13px)[]; }
        .b_btn { .mobile-link(); margin-left: auto; }
        .b_btn :deep(svg) { transform: rotate(90deg); }
        .b_btn[aria-expanded="true"] :deep(svg) { transform: rotate(-90deg); }
      }
    }
    @media (max-width: 360px) {
      --growth-gutter: .ui-space(12px)[];
      .growth-section-tabs.tab-container :deep(.tab) { font-size: .ui-font(13px)[]; gap: .ui-space(2px)[]; }
    }
  }

  /* 桌面各页共用同一底部留白：宽屏侧栏撑满剩余高度，单页另设会让它切换时变高。 */
  .growth-page:not(.growth-page--mobile) {
    padding-bottom: var(--ui-space-20, 20px);
  }
  .growth-page:not(.growth-page--mobile, .growth-page--leaderboard) {
    background: linear-gradient(var(--background-color),var(--surface-panel-bg) 55%);
    .growth-panel--today, .growth-task-center { background:transparent; border:0; box-shadow:none; padding:0; }
    .growth-panel--today {flex:none}
    .growth-overview-row { display: contents; }
    .growth-panel--rank, .growth-panel--achievements, .growth-panel--footprint {
      min-width: 0;
      border-color: var(--surface-divider-color);
      background: var(--surface-card-bg);
      box-shadow: var(--surface-card-shadow);
    }
    @media (min-width: 1200px) {
      .today-panel--columns .growth-panel--rank { grid-area: 2 / 2 / 4; }
      .today-panel--columns .growth-panel--achievements { grid-area: 3 / 1; }
    }
    .growth-section-heading + .growth-task-center { margin-top: calc(-1 * var(--ui-space-8, 8px)); }
    .growth-task-workspace {
      padding: var(--ui-space-18, 18px) 0;
      grid-template-columns: minmax(0, 1fr) minmax(var(--ui-layout-280, 280px), 31%);
    }
    .growth-task-tabs-scroll, .growth-task-tabs {
      border-color: var(--surface-divider-color);
    }
    .growth-task-tabs {
      padding: 0;
      margin: 0;
    }
    .growth-task-tabs :deep(.tab) {
      font-size: var(--ui-font-15, 15px);
      font-weight: 500;
    }
    .growth-task-tabs :deep(.tab.is-active) {
      color: var(--workspace-purple-text);
    }
    .growth-task-workspace.is-daily .growth-task-workspace__main { align-self: stretch; }
    .growth-task-workspace__main,
    .task-aside {
      display: grid;
      gap: var(--ui-space-18, 18px);
      min-width: 0;
    }
    .growth-task-workspace__main > section,
    .growth-task-summary,
    .task-week-preview,
    .goal-preview {
      background: var(--surface-card-bg);
      padding: var(--ui-space-20, 20px);
      border: 1px solid var(--surface-divider-color);
      box-shadow: var(--surface-card-shadow);
      border-radius: 16px;
    }
    .growth-task-summary header {
      justify-content: space-between;
      flex-wrap: wrap;
    }
    .growth-task-summary h3 {
      font-size: var(--ui-font-16, 16px);
    }
    .growth-task-summary p {
      font-size: var(--ui-font-13, 13px);
      line-height: 1.7;
    }
    .growth-task-summary__progress strong {
      color: var(--text-color);
      font-size: var(--ui-font-26, 26px);
    }
    .growth-task-summary__track {
      height: var(--ui-layout-8, 8px);
      border-radius: 8px;
      background: var(--surface-divider-color);
    }
    .goal-preview {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--ui-space-12, 12px);
    }
    .goal-preview h3,
    .task-week-preview h3 {
      margin: 0;
      font-size: var(--ui-font-16, 16px);
    }
    .goal-preview img {
      width: var(--ui-layout-180, 180px);
      height: var(--ui-layout-100, 100px);
      object-fit: contain;
      margin: 0 auto;
    }
    .goal-preview p {
      font-size: var(--ui-font-14, 14px);
      line-height: 1.7;
      color: var(--desc-color);
      margin: 0;
    }
    .goal-preview--week {
      header, .week-goal {
        width: 100%;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: var(--ui-space-8, 8px);
      }
      img {
        grid-area: 1 / 2 / 3;
        width: var(--ui-layout-100, 100px);
        height: var(--ui-layout-80, 80px);
        margin: 0;
      }
      .week-goal {
        border-top: 1px solid var(--surface-divider-color);
        padding-top: var(--ui-space-16, 16px);
        margin-top: var(--ui-space-8, 8px);
        p { grid-column: 1 / -1; }
      }
      p { font-size: var(--ui-font-13, 13px); }
    }
    .task-week-preview header,
    .task-week-preview footer,
    .week-item {
      display: flex;
      align-items: center;
      gap: var(--ui-space-12, 12px);
    }
    .task-week-preview header {
      flex-wrap: wrap;
    }
    .task-week-preview small,
    .task-sources {
      display: block;
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
    }
    .task-week-preview header, .task-week-preview footer {
      justify-content: space-between;
      margin-bottom: var(--ui-space-6, 6px);
    }
    .task-week-preview footer {
      border-top: 1px solid var(--surface-divider-color);
      margin-bottom: 0;
      img { width: 30%; height: var(--ui-layout-68, 68px); object-fit: contain; }
    }
    .week-item {
      padding: var(--ui-space-16, 16px) 0;
      font-size: var(--ui-font-13, 13px);
      > div {
        flex: 1;
        min-width: 0;
        display: grid;
        align-items: center;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: var(--ui-space-4, 4px) var(--ui-space-12, 12px);
      }
      span, small { text-align: right; font-size: var(--ui-font-12, 12px); }
      span { color: var(--warning-color); }
    }
    .growth-section-heading > div:first-child {
      margin-right: auto;
    }
    .growth-section-heading :deep(.claim-receipt) {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
    }
    .growth-section-heading h2 {
      display: flex;
      align-items: center;
      gap: var(--ui-space-10, 10px);
      font-size: var(--ui-font-24, 24px);
    }
    .task-heading-icon {
      display: inline-flex;
      color: var(--workspace-purple-text);
      padding: var(--ui-space-10, 10px);
      background: var(--workspace-purple-selected);
      border-radius: 12px;
    }
  }
  @media (max-width: 1199px) {
    .growth-page:not(.growth-page--mobile) .growth-task-workspace { grid-template-columns: minmax(0,1fr); }
  }

</style>
