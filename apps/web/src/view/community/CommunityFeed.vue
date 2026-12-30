<template>
  <PublicResourceModeration v-if="isPublicModeration" :section-options="managementOptions" @section="changeModerationSection"/>
  <main v-else ref="surface" v-auto-scrollbar class="community-feed community-surface" :class="{ 'has-split-feed': splitFeed }">
    <MobileTopBar v-if="mobileProfile" />
    <CommunityPublicationDialog
      v-if="discovery.selected"
      :key="discovery.selected.publicId"
      :item="discovery.selected"
      :actions="discovery"
    />
    <ResourceTagsModal
      v-if="discovery.tagging"
      :visible="true"
      type="bookmark"
      :resource-id="discovery.tagging"
      @update:visible="discovery.tagging = ''"
      @saved="discovery.tagsSaved"
    />
    <CommunityLayout
      :split-feed="splitFeed"
      class="feed-container"
      :class="{
        'is-post-detail': mode === 'detail',
        'is-mobile-public-profile': mobileProfile,
        'is-community-page': ['feed', 'manage'].includes(mode),
      }"
      :disabled="mobileProfile"
    >
      <template #navigation>
        <div v-if="isMobile && searching" class="feed-mobile-search" role="search">
          <BInput
            ref="mobileSearch"
            v-model:value="filters.q"
            clearable
            :placeholder="searchPlaceholder"
            @enter="filterChanged"
            ><template #prefix><SvgIcon :src="icon.navigation.phone_search" size="16" aria-hidden="true" /></template
          ></BInput>
          <BButton type="text" @click="closeSearch">{{ t('community.feed.cancel') }}</BButton>
        </div>
        <CommunityNavigation v-show="!(isMobile && searching)" active="feed">
          <template #actions>
            <BButton
              v-if="mode === 'feed'"
              type="text"
              tone="muted"
              class="feed-search-open"
              :aria-label="searchPlaceholder"
              @click="openSearch"
              ><SvgIcon :src="icon.navigation.phone_search" size="20" aria-hidden="true"
            /></BButton>
            <BButton v-else-if="mode === 'manage'" type="text" tone="muted" @click="recordsOpen = true">{{
              t('community.feed.records')
            }}</BButton>
          </template>
        </CommunityNavigation>
      </template>
      <div class="feed-main-column" :class="{ 'is-public-profile': mode === 'profile' }">
        <p v-if="!caps.feedEnabled && !loading && !error">{{ t('community.feed.closed') }}</p>
        <p
          v-if="mode !== 'feed' && (preview || (caps.feedEnabled && !caps.writesEnabled))"
          class="feed-readonly"
          role="status"
          >{{
          t(preview ? 'community.feed.previewReadonly' : 'community.feed.readonly')
        }}</p>
        <div v-if="error && !dialog && !(mode === 'feed' && loadFailed)" class="feed-error" role="alert"
          >{{ t(loadFailed ? 'community.feed.loadError' : 'community.feed.error') }}
          <BButton @click="load">{{ t('community.feed.retry') }}</BButton></div
        >
        <div v-if="mode === 'feed' && (caps.feedEnabled || loading || loadFailed)" class="feed-page">
          <div class="feed-column">
            <CommunityFeedHero
              :topic="activeTopic"
              :topic-name="topicName"
              :description="topicDescription"
              :access="heroAccess"
              :avatar="user.headPicture === icon.navigation.user ? '' : user.headPicture"
              :name="user.alias"
              @write="writePost"
              @login="login"
              @back="go('/community/feed')"
            />
            <CommunityTaskReward
              v-if="activeTopic?.reward || activeTopic?.postTask"
              :key="activeTopic.slug"
              :topic="activeTopic"
              @claimed="load"
            />
            <div ref="streamPanel" class="feed-stream-scroll" :class="{ 'keep-stream-height': !splitFeed && keepStreamHeight }">
              <section
                ref="toolbar"
                class="feed-filters"
                :lang="locale"
                :class="{ 'has-discovery': discoveryEnabled }"
                :aria-label="t('community.feed.filters')"
              >
                <BTabs
                  class="feed-tabs"
                  variant="line"
                  v-model:active-tab="filters.stream"
                  :options="streamOptions"
                  @change="filterChanged"
                >
                  <template #label="{ tab }">
                    <span class="feed-tab-label" :data-label="tab.label">{{ tab.label }}</span>
                  </template>
                </BTabs>
                <BSelect
                  class="feed-topic-select"
                  variant="compact"
                  :highlighted="Boolean(filters.topic)"
                  :value="filters.topic || 'all'"
                  :options="[{ value: 'all', label: t('community.feed.allTopics') }, ...topicSelectOptions]"
                  :aria-label="t('community.feed.topicFilter')"
                  dropdown-width="content"
                  @change="(topic) => chooseTopic(topic === 'all' ? '' : String(topic))"
                >
                  <template v-if="discoveryEnabled" #selected-label>
                    <span class="feed-all-topics">{{ t('community.feed.allTopics') }}</span>
                    <span class="feed-topic-symbol" aria-hidden="true">#</span>
                  </template>
                  <template v-if="user.role === 'root'" #dropdown-footer>
                    <BButton type="text" class="feed-topic-manage" @click="topicManager = true">{{
                      t('community.feed.topicActivities')
                    }}</BButton>
                  </template>
                </BSelect>
                <BInput
                  v-if="!isMobile"
                  v-model:value="filters.q"
                  class="feed-search"
                  clearable
                  :placeholder="searchPlaceholder"
                  @enter="filterChanged"
                  ><template #prefix
                    ><SvgIcon :src="icon.navigation.phone_search" size="16" aria-hidden="true" /></template
                ></BInput>
              </section>
              <CommunityOfficialCampaign
                v-if="!filters.topic && !appliedQuery && filters.stream === 'latest'"
                class="feed-inline-campaigns"
                :topics="topicRows"
              />
              <div class="feed-loading-region feed-stream-region" :aria-busy="loading && !loadingMore">
                <CommunityFeedLoading v-if="feedHint" :refreshing="posts.length > 0" :label="feedHint" />
                <BButton v-if="newAvailable" class="feed-new" @click="filterChanged()">{{
                  t(discoveryEnabled ? 'community.feed.newContent' : 'community.feed.newAvailable')
                }}</BButton>
                <BVirtualList
                  ref="feedList"
                  class="feed-list"
                  :inert="(loading && !loadingMore) || undefined"
                  :key="splitFeed ? 'column' : 'page'"
                  :items="discovery.rows"
                  item-key="publicId"
                  dynamic-height
                  :item-height="180"
                  scroll-mode="ancestor"
                  :overscan="3"
                  :loading="loading"
                  :show-loading-indicator="!!moreHint"
                  :paused="loading && !loadingMore"
                  :has-more="Boolean(cursor) && !moreFailed"
                  :loading-text="moreHint"
                  @load-more="loadMore"
                >
                  <template #default="{ item }"
                    ><CommunityPostItem
                      :post="item"
                      collapse-pinned
                      :hide-topic="Boolean(filters.topic)"
                      :can-like="canWrite"
                      :like-pending="liking.has(item.publicId)"
                      :like-failed="likeErrors.has(item.publicId)"
                      @like="togglePostLike"
                      @open-resource="discovery.open(item)"
                    >
                      <CommunityPublicationContent v-if="isPublication(item)" :item="item" :actions="discovery" />
                    </CommunityPostItem>
                  </template>
                </BVirtualList>
                <p v-if="!loading && posts.length && !cursor" class="feed-end">{{ feedEnd }}</p>
                <div v-if="moreFailed" role="alert" class="feed-error">
                  {{ t('community.feed.loadError') }}
                  <BButton @click="loadMore">{{ t('community.feed.retry') }}</BButton>
                </div>
                <section v-if="!loading && error && loadFailed && !dialog" class="feed-empty" role="alert">
                  <h2>{{ t('community.feed.feedLoadFailed') }}</h2>
                  <p>{{ t('community.feed.feedLoadFailedHint') }}</p>
                  <BButton type="primary" @click="load">{{ t('community.feed.reload') }}</BButton>
                </section>
                <template v-else-if="!loading && !error && !posts.length">
                  <section v-if="appliedQuery" class="feed-empty" aria-live="polite">
                    <h2>{{ t('community.feed.noMatch', { query: appliedQuery }) }}</h2>
                    <p
                      >{{ t('community.feed.noMatchHint') }}
                      <BButton type="text" class="feed-clear" @click="clearSearch">{{
                        t('community.feed.clearSearch')
                      }}</BButton></p
                    >
                  </section>
                  <section v-else-if="filters.stream === 'resources'" class="feed-empty" aria-live="polite">
                    <h2>{{ t('community.feed.emptyResources') }}</h2>
                    <p>{{ t('community.feed.emptyResourcesHint') }}</p>
                    <BButton type="primary" @click="filters.stream = 'latest'; filterChanged()">{{ t('community.feed.backLatest') }}</BButton>
                  </section>
                  <CommunityFollowSuggestions
                    v-else-if="filters.stream === 'following' && authenticated && !preview"
                    :can-write="canWrite"
                    @refresh="load"
                  />
                  <section v-else-if="filters.stream === 'following'" class="feed-empty" aria-live="polite">
                    <h2>{{ t('community.feed.noFollowing') }}</h2>
                    <p>{{ t('community.feed.followingEmptyHint') }}</p>
                    <BButton v-if="!preview" type="primary" @click="login">{{ t('community.feed.login') }}</BButton>
                  </section>
                  <section v-else class="feed-empty" aria-live="polite">
                    <h2>{{ t('community.feed.emptyTitle') }}</h2>
                    <p>{{ t('community.feed.emptyWriteHint') }}</p>
                  </section>
                </template>
              </div>
            </div>
          </div>
          <CommunityContext
            v-if="!isMobile"
            :topics="topicOptions"
            :selected-topic="filters.topic"
            :manageable="user.role === 'root'"
            @topic="chooseTopic"
            @manage="topicManager = true"
          >
            <CommunityOfficialCampaign :topics="topicRows.filter((topic) => topic.slug !== filters.topic)" />
          </CommunityContext>
        </div>
        <template v-if="mode === 'detail'">
          <BButton class="post-back" @click="backFromPost"
            ><SvgIcon :src="icon.arrow_left" size="16" />{{ t('common.back') }}</BButton
          >
          <BLoading class="feed-loading-region" :loading="!!feedHint" :title="feedHint" :content-inert="loading && !loadingMore">
            <CommunityPostDiscussion
              v-if="detail"
              :key="detail.publicId"
              :post="detail"
              :edit-pending="editPending"
              @edit="editDetailPost"
              :action-pending="busy"
              @delete="deletePost(detail)"
              :can-write="canWrite"
              :comment-resources-enabled="caps.commentResourcesEnabled"
              :actions-target="detailActionsTarget"
              :scroll-container="surface"
              :overlay-open="Boolean(dialog || editor)"
              @refresh="load"
              @withdrawn="handleDetailRemoved"
              @update-post="Object.assign(detail!, $event)"
              @report="openReport"
            />
            <p v-else-if="!loading">{{ t('community.feed.unavailable') }}</p>
          </BLoading>
        </template>
        <CommunityManage
          v-if="mode === 'manage'"
          ref="manageView"
          v-model:records-open="recordsOpen"
          :owner="owner"
          :can-write="canWrite"
          :is-root="user.role === 'root'"
          :editor-open="editor"
          @write="writePost"
          @edit="editPost"
          @appeal="
            dialog = { kind: 'appeal', item: $event };
            dialogBody = '';
          "
        />
        <template v-if="mode === 'moderation'">
          <div class="management-heading"
            ><h1 class="community-page-title">{{ t('community.feed.moderation') }}</h1></div
          >
          <BButton v-if="user.role === 'root'" class="topic-management-entry" @click="topicManager = true">{{
            t('community.feed.manageTopics')
          }}</BButton>
          <BTabs
            class="management-tabs"
            variant="line"
            v-model:active-tab="managementTab"
            :options="managementOptions"
            @change="managementTab === 'publicResources' ? changeModerationSection(managementTab) : load()"
          />
          <p>{{ t('community.feed.reviewHint') }}</p>
          <BLoading
            class="feed-loading-region"
            :loading="!!feedHint"
            :title="feedHint"
            :content-inert="loading && !loadingMore"
          >
            <BVirtualList
              :key="managementTab"
              :items="managed"
              item-key="publicId"
              dynamic-height
              :item-height="180"
              scroll-mode="ancestor"
              :overscan="3"
              :loading="loading"
              :show-loading-indicator="!!moreHint"
              :paused="loading && !loadingMore"
              :has-more="Boolean(cursor) && !error"
              :loading-text="moreHint"
              @load-more="loadMore"
              ><template #default="{ item }"
                ><article
                  class="managed-post moderation-post"
                  :class="{ 'is-clickable': canOpenModerated(item) }"
                  @click="
                    canOpenModerated(item) && shouldOpenCommunityPost($event) && router.push(moderationTarget(item))
                  "
                >
                  <div class="managed-post-heading"
                    ><span
                      class="feed-status"
                      :data-status="item.displayStatus || item.status || item.revisionStatus"
                      >{{
                        t(
                          'community.feed.' + (item.displayStatus || item.status || item.revisionStatus || 'published'),
                        )
                      }}</span
                    >
                    <h2
                      ><RouterLink v-if="canOpenModerated(item)" :to="moderationTarget(item)">{{
                        moderationTitle(item)
                      }}</RouterLink
                      ><template v-else>{{ moderationTitle(item) }}</template></h2
                    ></div
                  ><CommunityPostExcerpt
                    v-if="['posts', 'publishedPosts'].includes(managementTab) && item.body"
                    class="managed-post-excerpt"
                    :body="item.body"
                    :lines="2" /><p v-else class="feed-body">{{ item.body || item.reason }}</p
                  ><CommunityPostImages :images="item.images" /><CommunityPostResources :resources="item.resources" /><p
                    v-if="item.detail"
                    >{{ item.detail }}</p
                  ><p v-if="item.reason && item.body">{{ item.reason }}</p>
                  <p v-if="item.appealStatus"
                    >{{ t('community.feed.appeal') }}: {{ t('community.feed.' + item.appealStatus) }}
                    {{ item.appealResult }}</p
                  >
                  <div class="feed-actions"
                    ><BButton
                      v-for="action in moderationActions(item)"
                      :key="action"
                      :disabled="busy"
                      @click="
                        dialog = { kind: 'moderate', item, action };
                        dialogBody = '';
                      "
                      >{{ t('community.feed.' + action) }}</BButton
                    ></div
                  ></article
                ></template
              ></BVirtualList
            ><section v-if="!loading && !error && !managed.length" class="feed-empty management-empty">
              <h2>{{ t('community.feed.reviewEmpty') }}</h2>
              <p>{{ t('community.feed.reviewHint') }}</p>
            </section>
          </BLoading>
        </template>
        <template v-if="mode === 'profile'">
          <h1 v-if="!mobileProfile && !profile">{{ t('community.feed.profile') }}</h1
          ><BLoading class="feed-loading-region" :loading="!!feedHint && !profile" :title="feedHint" :content-inert="loading && !loadingMore">
            <BLoading v-if="profile && feedHint" inline loading class="is-refreshing profile-refresh" :title="feedHint" />
            <template v-if="profile"
              ><div class="public-profile-card"
                ><ChatUserProfileContent
                  :profile="displayProfile"
                  :community-actions="false"
                  :chat-actions="false"
                  :all-achievements="profile.allAchievements"
                  :authenticated="authenticated"
                  :link-leaderboard="canViewLeaderboard"
                  :is-own="false"
                  public-layout
                  @navigate="go"
                >
                  <template #identityDescription>
                    <p v-if="profile.bio" class="profile-inline-bio">{{ profile.bio }}</p>
                    <div class="profile-statistics"
                      ><span v-if="profile.communityTenureLabel">
                        <SvgIcon :src="icon.growth.tenure" size="14" aria-hidden="true" />
                        {{ profile.communityTenureLabel }}
                      </span>
                      <template v-for="kind in relationKinds" :key="kind">
                        <BButton
                          @click="
                            relationKind = kind;
                            relationsOpen = true;
                          "
                        >
                          <strong>{{ kind === 'followers' ? profile.followerCount : profile.followingCount }}</strong
                          >{{ t('community.feed.' + kind) }}
                        </BButton>
                      </template></div
                    >
                  </template>
                  <template #identityActions>
                    <div
                      v-if="!preview && (profile.isOwn || authenticated)"
                      class="profile-summary-actions"
                      :class="{ 'profile-owner-tools': profile.isOwn && !mobileProfile }"
                    >
                      <CommunityProfileActionButton
                        v-if="canChangeProfileBackground && !mobileProfile"
                        action="background"
                        @click="openAccountEditor('background')"
                      />
                      <CommunityProfileActionButton
                        v-if="profile.isOwn"
                        action="edit"
                        @click="openAccountEditor('avatar')"
                      />
                      <BActionMenu
                        v-if="canChangeProfileBackground && mobileProfile"
                        placement="bottom-right"
                        :items="[{ key: 'background', label: t('profileBackgrounds.change'), icon: icon.toolbox.image }]"
                        @select="openAccountEditor('background')"
                      >
                        <BButton type="text" size="small" :aria-label="t('community.feed.contentMore')" class="profile-more">
                          <SvgIcon :src="icon.common.more" size="18" aria-hidden="true" />
                        </BButton>
                      </BActionMenu>
                      <template v-if="authenticated && !profile.isOwn">
                        <CommunityProfileActionButton
                          action="follow"
                          class="profile-follow"
                          :following="profile.following"
                          :disabled="busy || !canWrite"
                          @click="relationship('follow', !profile.following)"
                        />
                        <BActionMenu
                          :disabled="busy"
                          placement="bottom-right"
                          :items="[
                            { key: 'mute', label: t('community.feed.' + (profile.muted ? 'unmute' : 'mute')) },
                            { key: 'block', label: t('community.feed.block'), danger: true },
                          ]"
                          @select="(key) => (key === 'mute' ? relationship('mute', !profile.muted) : block())"
                        >
                          <BButton type="text" size="small" :disabled="busy" :aria-label="t('community.feed.contentMore')" class="profile-more">
                            <SvgIcon :src="icon.common.more" size="18" aria-hidden="true" />
                          </BButton>
                        </BActionMenu>
                      </template>
                    </div>
                  </template>
                  <template v-if="profile.isOwn && !preview" #achievementActions>
                    <BButton type="text" class="profile-section-edit" @click="profileEditSection = 'achievements'">{{
                      t('community.feed.editAchievementsShort')
                    }}</BButton>
                  </template>
                </ChatUserProfileContent></div
              >
              <section v-if="profile.isOwn || profile.featuredPostItems?.length" class="public-featured-posts">
                <header class="profile-section-heading"
                  ><h2>{{ t('community.feed.featuredTitle') }}</h2>
                  <BButton
                    v-if="profile.isOwn && !preview"
                    type="text"
                    class="profile-section-edit"
                    @click="profileEditSection = 'posts'"
                    >{{ t('community.feed.editFeaturedPosts') }}</BButton
                  >
                </header>
                <p v-if="!profile.featuredPostItems?.length" class="profile-featured-hint">{{
                  t('community.feed.featuredHint')
                }}</p>
                <div class="feed-list">
                  <CommunityPostItem
                    v-for="post in profile.featuredPostItems"
                    :key="post.publicId"
                    :post="post"
                    :can-like="canWrite"
                    :like-pending="liking.has(post.publicId)"
                    :like-failed="likeErrors.has(post.publicId)"
                    @like="togglePostLike"
                  /></div>
              </section>
              <section
                v-if="!loading && !error && !posts.length && !profile.featuredPostItems?.length"
                class="feed-empty profile-posts-empty"
                role="status"
              >
                <h2>{{ t('community.feed.profilePostsEmpty') }}</h2>
                <p>{{ t('community.feed.profilePostsEmptyHint') }}</p>
              </section>
              <header v-if="profileRegularPosts.length || cursor" class="profile-section-heading profile-regular-posts-heading">
                <h2>{{ t('communityChat.profile.posts') }}</h2>
              </header>
              <BVirtualList
                v-if="posts.length || cursor"
                class="profile-post-list feed-list"
                :items="profileRegularPosts"
                item-key="publicId"
                dynamic-height
                :item-height="280"
                scroll-mode="ancestor"
                :overscan="3"
                :loading="loadingMore"
                :show-loading-indicator="!!moreHint"
                :paused="loading && !loadingMore"
                :has-more="Boolean(cursor) && !moreFailed"
                :loading-text="moreHint"
                @load-more="loadMore"
                ><template #default="{ item }"
                  ><CommunityPostItem
                    :post="item"
                    :can-like="canWrite"
                    :like-pending="liking.has(item.publicId)"
                    :like-failed="likeErrors.has(item.publicId)"
                    @like="togglePostLike" /></template
              ></BVirtualList>
              <p v-if="moreFailed" role="alert"
                >{{ t('community.feed.loadError') }}
                <BButton @click="loadMore">{{ t('community.feed.retry') }}</BButton>
              </p>
            </template></BLoading
          >
        </template>
      </div>
      <CommunityRelations
        v-if="relationsOpen"
        :user-public-id="String(profile?.userPublicId || route.params.id)"
        :kind="relationKind"
        :counts="profile"
        @close="relationsOpen = false"
      />
      <CommunityTopicManager
        :writable="caps.writesEnabled"
        v-if="topicManager"
        @close="topicManager = false"
        @saved="load"
      />
      <MyInfo v-model:visible="accountEditorOpen" :initial-tab="accountEditorTab" />
      <BModal
        v-if="profileEditSection"
        :visible="true"
        width="min(var(--ui-layout-680, 680px), 94vw)"
        :title="
          t(profileEditSection === 'posts' ? 'community.feed.featuredTitle' : 'communityChat.profile.featuredLabel')
        "
        :close-disabled="Boolean(profileEditor?.saving)"
        :show-footer="false"
        :mask-closable="false"
        @close="closeProfileEditor"
      >
        <CommunityProfileEditor ref="profileEditor" :section="profileEditSection" @saved="refreshPublicProfile" />
      </BModal>
      <CommunityPostEditor
        v-if="editor"
        ref="postEditor"
        :resume-html="resumeHtml"
        :key="editing?.publicId || 'new'"
        :post="editing"
        :initial-topic="editorTopic || filters.topic"
        :images-enabled="caps.imagesEnabled"
        :inline-images-enabled="caps.inlineImagesEnabled"
        :resources-enabled="caps.resourcesEnabled"
        :topics="topicOptions"
        :profile-enabled="options.enabled"
        @close="editor = false"
        @saved="handlePostSaved"
      />
      <template v-if="mode === 'detail'" #aside>
        <div ref="detailActionsTarget" class="post-detail-tools-target" />
      </template>
      <BModal
        v-if="dialog"
        :visible="true"
        :title="
          t(
            'community.feed.' +
              (dialog.kind === 'report'
                ? 'report'
                : dialog.kind === 'appeal'
                  ? 'appeal'
                  : dialog.action === 'approve'
                    ? 'approvalReason'
                    : 'reviewReason'),
          )
        "
        width="min(var(--ui-layout-480, 480px), 92vw)"
        :show-footer="false"
        :mask-closable="false"
        :close-disabled="busy"
        @close="dialog = null"
      >
        <div class="community-action-dialog">
          <p v-if="error" class="feed-error" role="alert">{{ t('community.feed.error') }}</p>
          <p v-if="dialog.kind === 'report'">{{ t('community.feed.reportHint') }}</p>

          <BSelect
            variant="default"
            v-if="dialog.kind === 'report'"
            v-model:value="reportReason"
            :options="reportOptions"
            :aria-label="t('community.feed.reason')"
          />
          <BInput
            :aria-label="t('community.feed.detail')"
            v-model:value="dialogBody"
            type="textarea"
            :rows="4"
            :disabled="busy"
          /><small>{{ Array.from(dialogBody).length }} / 500</small>
          <div class="feed-actions"
            ><BButton
              type="primary"
              :loading="busy"
              :disabled="
                Array.from(dialogBody.trim()).length > 500 ||
                (dialog.kind !== 'report' && dialog.action !== 'approve' && !dialogBody.trim())
              "
              @click="submitDialog"
              >{{ t('community.feed.confirm') }}</BButton
            ><BButton :disabled="busy" @click="dialog = null">{{ t('community.feed.cancel') }}</BButton></div
          >
        </div>
      </BModal>
    </CommunityLayout>
    <BBackToTop v-if="['feed', 'detail'].includes(mode)" :target="scrollSurface" :label="t('community.feed.backToTop')" />
  </main>
</template>
<script lang="ts">
  import { createRecentPageRead } from '@/utils/recentPageRead';
  import { resourceEntryKey } from '@/utils/resourceReadScope';

  const capabilityEntry = createRecentPageRead<{
    feedEnabled: boolean;
    writesEnabled: boolean;
    imagesEnabled: boolean;
    inlineImagesEnabled: boolean;
    resourcesEnabled: boolean;
    publicResourcesEnabled: boolean;
    commentResourcesEnabled: boolean;
  }>();
  const topicEntry = createRecentPageRead<any[]>();
  const profileOptionsEntry = createRecentPageRead<Record<string, any>>();
  const profileEntry = createRecentPageRead<PublicCommunityProfile>();

  // Changing between the two application shells remounts the route. Hand off only
  // the open editor, for this render cycle. Draft files stay in the account store.
  let resizingHtmlEditor: {
    path: string;
    owner: string;
    post: import('@/api/communityFeedApi').FeedPost | null;
    topic: string;
  } | undefined;
</script>
<script setup lang="ts">
  import PublicResourceModeration from './PublicResourceModeration.vue';
  import { useCommunityPreviewImages } from '@/composables/useCommunityPreviewImages';
  import { useCommunityPreview } from '@/composables/useCommunityPreview';
  import CommunityRelations from '@/components/community/CommunityRelations.vue';
  import CommunityTopicManager from '@/components/community/CommunityTopicManager.vue';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import CommunityLayout from '@/components/community/CommunityLayout.vue';
  import CommunityProfileActionButton from '@/components/community/CommunityProfileActionButton.vue';
  import CommunityFeedHero from '@/components/community/CommunityFeedHero.vue';
  import CommunityFollowSuggestions from '@/components/community/CommunityFollowSuggestions.vue';
  import CommunityManage from '@/components/community/CommunityManage.vue';
  import CommunityContext from '@/components/community/CommunityContext.vue';
  import CommunityNavigation from '@/components/community/CommunityNavigation.vue';
  import MobileTopBar from '@/components/mobile/MobileTopBar.vue';
  import { useMobileTopBar } from '@/composables/useMobileTopBar';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { returnToPreviousPage } from '@/utils/pageReturn';
  import CommunityOfficialCampaign from '@/components/community/CommunityOfficialCampaign.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import CommunityFeedLoading from '@/components/community/CommunityFeedLoading.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BBackToTop from '@/components/base/BasicComponents/BBackToTop.vue';
  import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { useCommunityDiscovery } from '@/composables/useCommunityDiscovery';
  import { isPost, isPublication } from '@/utils/communityDiscovery';
  import { useForegroundRefresh } from '@/composables/useForegroundRefresh';
  import CommunityPublicationContent from '@/components/community/CommunityPublicationContent.vue';
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import { useI18n } from 'vue-i18n';
  import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router';
  import { bookmarkStore, useUserStore } from '@/store';
  import {
    feedGet,
    feedOperation,
    relationKinds,
    type FeedPost,
    type FeedEntry,
    type FeedPage,
    type FeedTopic,
    type PublicCommunityProfile,
    type RelationKind,
  } from '@/api/communityFeedApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BSelect from '@/components/base/BasicComponents/BSelect.vue';
  import icon from '@/config/icon';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import MyInfo from '@/components/personCenter/myInfo/MyInfo.vue';
  import type { ProfileEditorTab } from '@/composables/useProfileAppearance';
  import CommunityProfileEditor from '@/components/community/CommunityProfileEditor.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import CommunityPostResources from '@/components/community/CommunityPostResources.vue';
  import CommunityTaskReward from '@/components/community/CommunityTaskReward.vue';
  import CommunityPostEditor from '@/components/community/CommunityPostEditor.vue';
  import CommunityPostImages from '@/components/community/CommunityPostImages.vue';
  import CommunityPostExcerpt from '@/components/community/CommunityPostExcerpt.vue';
  import BVirtualList from '@/components/base/BasicComponents/BVirtualList.vue';
  import CommunityPostItem from '@/components/community/CommunityPostItem.vue';
  import CommunityPostDiscussion from '@/components/community/CommunityPostDiscussion.vue';
  import { shouldOpenCommunityPost, hasNewCommunityPost } from '@/utils/communityNavigation';
  import { rememberCommunityLayout } from '@/utils/communityLayoutAvailability';
  import { communityPostHeading } from '@/utils/communityPostHeading';
  import { restoreCommunityFeed } from '@/utils/communityFeedRestore';
  import ChatUserProfileContent from '@/components/communityChat/ChatUserProfileContent.vue';

  const CommunityPublicationDialog = defineAsyncComponent(
    () => import('@/components/community/CommunityPublicationDialog.vue'),
  );
  const ResourceTagsModal = defineAsyncComponent(() => import('@/components/tag/ResourceTagsModal.vue'));
  const { preview } = useCommunityPreview();
  const { t, locale } = useI18n(),
    route = useRoute(),
    router = useRouter(),
    user = useUserStore();
  const isMobile = useMobileLayout();
  const initialMobile = isMobile.value;
  const postEditor = ref<InstanceType<typeof CommunityPostEditor>>();
  const resumeHtml = ref(false);
  let handoff = resizingHtmlEditor;
  resizingHtmlEditor = undefined;
  const mode = computed(() => String(route.meta.feedMode || 'feed')),
    authenticated = computed(() => Boolean(user.id && user.role !== 'visitor' && !user.adminContext));
  const canViewLeaderboard = computed(() =>
    authenticated.value && !preview.value && user.id !== 'visitor' && (user.role === 'user' || user.role === 'root'),
  );
  const mobileProfile = computed(() => isMobile.value && mode.value === 'profile');
  const caps = ref({
      feedEnabled: false,
      writesEnabled: false,
      imagesEnabled: false,
      inlineImagesEnabled: false,
      resourcesEnabled: false,
      publicResourcesEnabled: false,
      commentResourcesEnabled: false,
    }),
    canWrite = computed(() => authenticated.value && caps.value.writesEnabled);
  const posts = ref<FeedEntry[]>([]),
    detail = ref<FeedPost | null>(null),
    profile = ref<PublicCommunityProfile | null>(null),
    managed = ref<any[]>([]),
    cursor = ref<string | null>(null),
    topicRows = ref<any[]>([]),
    options = ref<any>({ enabled: true, interests: [], featuredPosts: [], revision: 0 });
  const latestHead = ref('');
  const latestHeadPublishedAt = ref('');
  const filters = reactive({ stream: 'latest', topic: '', q: '' });
  let appliedFilters = { ...filters };
  /** 当前列表对应的搜索词；输入框里还没提交的内容不算。 */
  const appliedQuery = ref('');
  function sameFeedFilters() {
    return filters.stream === appliedFilters.stream && filters.topic === appliedFilters.topic && filters.q === appliedFilters.q;
  }
  const feedList = ref<InstanceType<typeof BVirtualList>>();
  const moreFailed = ref(false);
  const discoveryEnabled = computed(() => Boolean(
    mode.value === 'feed' && caps.value.feedEnabled && caps.value.publicResourcesEnabled &&
    authenticated.value && !user.adminPreview && !route.params.slug,
  ));
  const postsOnly = computed(() => !discoveryEnabled.value || filters.stream === 'posts');
  const searchPlaceholder = computed(() => {
    if (postsOnly.value) return t('community.feed.searchPosts');
    return t(filters.stream === 'resources' ? 'community.feed.searchResources' : 'community.feed.searchAll');
  });
  const feedEnd = computed(() => {
    if (postsOnly.value) return t('community.feed.feedEnd');
    return t(filters.stream === 'resources' ? 'community.feed.endResources' : 'community.feed.endContent');
  });
  const feedParams = () => ({
    ...appliedFilters,
    ...(discoveryEnabled.value && appliedFilters.stream !== 'posts' ? { discovery: '1' } : {}),
  });
  const streamOptions = computed(() => {
    const keys = discoveryEnabled.value ? ['latest', 'following', 'posts', 'resources'] : ['latest', 'following'];
    return keys.map((key) => ({ key, label: t('community.feed.' + key) }));
  });
  function chooseTopic(topic: string) {
    go(topic ? '/community/topics/' + encodeURIComponent(topic) : '/community/feed');
  }
  function clearSearch() {
    filters.q = '';
    filterChanged();
  }
  // 清空输入框（按钮、Esc 或逐字删除）就回到全部帖子，不必再按一次回车。
  watch(
    () => filters.q,
    (value) => {
      if (!value && appliedQuery.value && mode.value === 'feed') filterChanged();
    },
  );
  const searching = ref(false),
    mobileSearch = ref<InstanceType<typeof BInput>>();
  function openSearch() {
    searching.value = true;
    void nextTick(() => mobileSearch.value?.focus());
  }
  function closeSearch() {
    searching.value = false;
    filters.q = '';
  }
  const heroAccess = computed(() =>
    preview.value
      ? 'preview'
      : !authenticated.value
        ? 'guest'
        : caps.value.feedEnabled && !caps.value.writesEnabled
          ? 'readonly'
          : 'write',
  );
  function login() {
    bookmarkStore().openAuthModal('登录', 'community_feed', route.fullPath);
  }
  function writePost() {
    if (canWrite.value) editPost(null);
  }
  function editPost(post: FeedPost | null) {
    editing.value = post;
    editor.value = true;
  }
  const recordsOpen = ref(false),
    manageView = ref<InstanceType<typeof CommunityManage>>();
  const topicManager = ref(false);
  const loadedTopic = ref<FeedTopic | null>(null);
  const activeTopic = computed<FeedTopic | null>(() => {
    const slug = typeof route.params.slug === 'string' ? route.params.slug : '';
    if (!slug) return null;
    if (loadedTopic.value?.slug === slug) return loadedTopic.value;
    return (
      topicRows.value.find((topic) => topic.slug === slug) || {
        slug,
        nameZh: '\u00a0',
        nameEn: '\u00a0',
        descriptionZh: '',
        descriptionEn: '',
        enabled: true,
        officialPinned: false,
        postTask: false,
        sortOrder: 0,
        revision: 0,
      }
    );
  });
  const topicName = computed(() =>
    activeTopic.value ? (locale.value.startsWith('en') ? activeTopic.value.nameEn : activeTopic.value.nameZh) : '',
  );
  const topicDescription = computed(() =>
    activeTopic.value
      ? locale.value.startsWith('en')
        ? activeTopic.value.descriptionEn
        : activeTopic.value.descriptionZh
      : '',
  );
  const topicOptions = computed(() =>
    topicRows.value.map((x) => ({ value: x.slug, label: locale.value.startsWith('en') ? x.nameEn : x.nameZh })),
  );
  const topicSelectOptions = computed(() =>
    topicOptions.value.map((topic) => ({ ...topic, label: '# ' + topic.label })),
  );

  const reportOptions = computed(() =>
    ['spam', 'abuse', 'privacy', 'illegal', 'other'].map((x) => ({ value: x, label: t('community.feed.' + x) })),
  );
  const loadingMore = ref(false);
  const loading = ref(false),
    busy = ref(false),
    error = ref(false),
    loadFailed = ref(false),
    editor = ref(false),
    editorTopic = ref(''),
    editing = ref<FeedPost | null>(null),
    managementTab = ref('posts'),
    newAvailable = ref(false),
    surface = ref<HTMLElement | null>(null),
    detailActionsTarget = ref<HTMLElement | null>(null),
    dialog = ref<any>(null),
    dialogBody = ref(''),
    reportReason = ref('other'),
    relationsOpen = ref(false),
    relationKind = ref<RelationKind>('followers');
  const splitFeed = computed(() => mode.value === 'feed' && !isMobile.value);
  const feedHint = useLoadingHint(() => loading.value && !loadingMore.value, 'community.feed.loading');
  const moreHint = useLoadingHint(() => loadingMore.value, 'community.feed.loading');
  const streamPanel = ref<HTMLElement>(),
    toolbar = ref<HTMLElement>();
  const scrollSurface = computed(() => splitFeed.value ? streamPanel.value : surface.value);
  const keepStreamHeight = ref(false);
  watch(scrollSurface, (scroller, _, onCleanup) => {
    scroller?.addEventListener('scroll', rememberScroll, { passive: true });
    onCleanup(() => scroller?.removeEventListener('scroll', rememberScroll));
  }, { flush: 'post' });
  watch(editor, (open) => {
    if (!open) {
      editorTopic.value = '';
      resumeHtml.value = false;
    }
  });
  const moderationTabs = ['posts', 'publishedPosts', 'comments', 'reports', 'appeals', 'publicResources'];
  const managementOptions = computed(() =>
    moderationTabs.map((key) => ({
      key,
      label:
        key === 'publicResources'
          ? t('publicResources.moderation')
          : t('community.feed.' + ({ posts: 'pendingPosts', comments: 'reviewComments' }[key] || key)),
    })),
  );
  let generation = 0,
    operation: (() => Promise<any>) | null = null,
    operationKey = '',
    timer: ReturnType<typeof setInterval> | null = null;
  const owner = computed(() => `${user.id}|${user.role}|${user.adminContext?.id || ''}`);
  const discovery = useCommunityDiscovery(posts, discoveryEnabled, owner);
  useForegroundRefresh({
    staleMs: 0,
    canRefresh: () => discoveryEnabled.value && !discovery.selected && !discovery.saving && !discovery.tagging &&
      !loading.value && !editor.value && !loadFailed.value,
    refresh: async () => {
      // 只重读已提交的筛选，不碰输入框草稿，不打断用户正在进行的切换、翻页和收藏。
      rememberScroll();
      await readPage(false, true, true);
    },
  });
  const scrollKey = (scope = appliedFilters) => `community-feed-scroll:${owner.value}:${JSON.stringify(scope)}`;
  function clearScrollMemory() {
    try {
      const prefix = `community-feed-scroll:${owner.value}:`;
      for (const key of Object.keys(sessionStorage)) if (key.startsWith(prefix)) sessionStorage.removeItem(key);
    } catch {}
  }
  function scrollMemory(scope = appliedFilters) {
    try {
      return JSON.parse(sessionStorage.getItem(scrollKey(scope)) || 'null');
    } catch {
      return null;
    }
  }
  let restoringScroll = false;
  function rememberScroll() {
    if (!restoringScroll && mode.value === 'feed' && !loading.value && scrollSurface.value)
      try {
        const top = scrollSurface.value.getBoundingClientRect().top;
        const card = Array.from(scrollSurface.value.querySelectorAll<HTMLElement>('[data-post-id]')).find(
          (el) => el.getBoundingClientRect().bottom > top,
        );
        const anchorIndex = posts.value.findIndex((post) => post.publicId === card?.dataset.postId);
        sessionStorage.setItem(
          scrollKey(),
          JSON.stringify({
            trailingCount: anchorIndex < 0 ? 0 : posts.value.length - anchorIndex,
            anchor: card?.dataset.postId,
            anchorPublishedAt: posts.value.find((post) => post.publicId === card?.dataset.postId)?.publishedAt,
            offset: card ? card.getBoundingClientRect().top - top : 0,
            head: latestHead.value,
            headPublishedAt: latestHeadPublishedAt.value,
          }),
        );
      } catch {}
  }
  onBeforeRouteLeave((to, from) => {
    rememberScroll();
    if (
      !to.path.startsWith('/community/') ||
      (from.meta.feedMode === 'feed' && !to.path.startsWith('/community/posts/'))
    )
      clearScrollMemory();
  });
  onBeforeRouteUpdate(() => rememberScroll());
  function go(path: string) {
    void router.push(path);
  }
  useMobileTopBar(['communityOwnProfile', 'communityPublicProfile'], {
    title: () => t('community.feed.profile'),
    onBack: () => returnToPreviousPage(router, route.name === 'communityOwnProfile' ? '/personCenter' : '/community/feed'),
    showNotification: false,
  });
  function backFromPost() {
    if (router.options.history.state.back) router.back();
    else if (
      typeof route.query.from === 'string' &&
      route.query.from.startsWith('/community/') &&
      !route.query.from.startsWith('/community/posts/')
    )
      void router.push(route.query.from);
    else if (postOrigin.value) void router.push(postOrigin.value);
    else void router.push('/community/feed');
  }
  function handleDetailRemoved(postId: string) {
    if (mode.value !== 'detail' || route.params.id !== postId) return;
    // 撤回或删除后不再恢复已失效的阅读位置。
    clearScrollMemory();
    void router.replace('/community/feed');
  }
  const postOrigin = ref('');
  const stopOrigin = router.beforeEach((to, from) => {
    if (to.meta.feedMode === 'feed' && !from.path.startsWith('/community/posts/')) clearScrollMemory();
    if (to.path.startsWith('/community/posts/') && from.path !== to.path) postOrigin.value = from.fullPath;
  });
  const editPending = ref(false);
  async function editDetailPost() {
    const post = detail.value;
    if (!post?.isOwn || post.locked || !canWrite.value || editPending.value) return;
    const current = generation;
    editPending.value = true;
    try {
      const page = await feedGet<FeedPage<FeedPost>>('own/posts', { postId: post.publicId });
      if (current !== generation || detail.value?.publicId !== post.publicId) return;
      const latest = page.items.find((item) => item.publicId === post.publicId);
      if (!latest || latest.locked || ['removed', 'deleted'].includes(latest.status)) {
        error.value = true;
        return;
      }
      editing.value = latest;
      editor.value = true;
    } catch {
      if (current === generation) error.value = true;
    } finally {
      editPending.value = false;
    }
  }
  async function handlePostSaved(result: { status: string }) {
    editor.value = false;
    clearScrollMemory();
    filters.q = '';
    filters.stream = 'latest';
    if (scrollSurface.value) scrollSurface.value.scrollTop = 0;
    if (result.status === 'published') {
      // A same-route navigation does not run the route watcher. Fetch explicitly.
      if (mode.value === 'feed') await load();
      else await router.push('/community/feed');
    } else if (mode.value === 'manage') await manageView.value?.reload();
    else await router.push('/community/manage');
  }
  const { imageSource } = useCommunityPreviewImages(() => [profile.value?.avatar]);
  const displayProfile = computed(() =>
    profile.value ? { ...profile.value, avatar: imageSource(profile.value.avatar) || '' } : null,
  );
  const canChangeProfileBackground = computed(
    () => Boolean(profile.value?.isOwn && !preview.value && (profile.value.backgroundShopEnabled || profile.value.backgroundId)),
  );
  const profileRegularPosts = computed(() => {
    const featured = new Set((profile.value?.featuredPostItems || []).map((post: FeedPost) => post.publicId));
    return posts.value.filter(isPost).filter((post) => !featured.has(post.publicId));
  });
  const canOpenModerated = (item: any) =>
    managementTab.value === 'posts'
      ? Boolean(item.hasPublishedVersion) && item.status === 'published'
      : Boolean(Number(item.canOpen));
  const moderationTitle = (item: any) =>
    item.title || t('community.feed.' + (item.action || item.kind || item.status));
  const moderationTarget = (item: any) => ({
    path: '/community/posts/' + (item.postId || item.publicId),
    query: {
      from: route.fullPath,
      ...(managementTab.value === 'comments' && item.status === 'published'
        ? { comments: '1', comment: item.replyTo || item.publicId }
        : {}),
    },
  });
  async function readPage(more = false, restorePosition = true, background = false) {
    const current = generation;
    const previous = posts.value;
    const isCurrent = () => current === generation && (!background ||
      (posts.value === previous && !loading.value && !discovery.saving && !discovery.selected && !discovery.tagging));
    const params: any =
      mode.value === 'feed'
        ? feedParams()
        : mode.value === 'profile'
          ? { author: profile.value?.userPublicId || route.params.id }
          : mode.value === 'moderation'
            ? { type: managementTab.value, ...(managementTab.value === 'publishedPosts' ? { scope: 'all' } : {}) }
            : {};
    if (more && cursor.value) params.before = cursor.value;
    const path =
      mode.value !== 'moderation'
        ? 'posts'
        : ['posts', 'publishedPosts'].includes(managementTab.value)
          ? 'moderation/posts'
          : 'moderation/queue';
    const data =
      mode.value === 'feed' && !more
        ? await restoreCommunityFeed<FeedEntry>(
            (before) => feedGet<FeedPage<FeedEntry>>(path, { ...params, ...(before ? { before } : {}) },
              background ? { activity: 'background' } : undefined),
            restorePosition ? scrollMemory() : null,
            isCurrent,
          )
        : await feedGet<FeedPage<any>>(path, params, { activity: more ? 'incremental' : 'foreground' });
    if (!isCurrent() || !data) return;
    if ('restoreFailed' in data && data.restoreFailed) {
      if (background) return;
      moreFailed.value = true;
    }
    if (background) newAvailable.value = false;
    if (mode.value === 'moderation')
      managed.value = more ? [...managed.value, ...data.items] : data.items;
    else if (more) {
      const existingIds = new Set(posts.value.map((post) => post.publicId));
      posts.value = [...posts.value, ...data.items.filter((post) => !existingIds.has(post.publicId))];
    } else posts.value = data.items;
    cursor.value = data.nextCursor;
    if (mode.value === 'feed' && !more) {
      const latest = data.latest || data.items[0];
      latestHead.value = latest?.publicId || '';
      latestHeadPublishedAt.value = latest?.publishedAt || '';
    }
  }
  const isPublicModeration = computed(()=>mode.value==='moderation'&&managementTab.value==='publicResources');
  function changeModerationSection(value:string){ void router.replace({path:'/community/moderation',query:{tab:value}}); }
  function load() {
    return loadPage(true);
  }
  async function loadPage(restorePosition: boolean, entry = false) {
    if(isPublicModeration.value){loading.value=false;return;}

    if (
      preview.value &&
      (['manage', 'settings', 'moderation'].includes(mode.value) || (mode.value === 'profile' && !route.params.id))
    ) {
      await router.replace('/community/feed');
      return;
    }
    const current = ++generation;
    newAvailable.value = false;
    filters.topic = typeof route.params.slug === 'string' ? route.params.slug : '';
    // 同一身份下切换信息流只作废游标，保留不可操作的旧帖子直到新结果到达。
    if (mode.value === 'feed' && !sameFeedFilters()) cursor.value = null;
    appliedFilters = { ...filters };
    appliedQuery.value = filters.q.trim();
    moreFailed.value = false;
    loadingMore.value = false;
    const memory = mode.value === 'feed' ? scrollMemory() : null;
    restoringScroll = true;
    loading.value = true;
    error.value = false;
    loadFailed.value = false;
    try {
      const key = resourceEntryKey(user, preview.value);
      const capabilities = await capabilityEntry.read(key, () => feedGet('feed/capabilities'), !entry);
      if (current !== generation) return;
      caps.value = capabilities;
      if (!discoveryEnabled.value && ['resources', 'posts'].includes(filters.stream)) {
        filters.stream = appliedFilters.stream = 'latest';
      }
      if (!capabilities.feedEnabled && mode.value === 'feed') {
        posts.value = [];
        cursor.value = null;
      }
      rememberCommunityLayout(owner.value, Boolean(capabilities.feedEnabled));
      const profileId = mode.value === 'profile' ? route.params.id : null;
      const readProfile = (id: string) => profileEntry.read(
        resourceEntryKey(user, preview.value, id),
        () => feedGet<PublicCommunityProfile>('profiles/' + encodeURIComponent(id)),
        !entry,
      );
      const [topics, own, directProfile] = await Promise.all([
        caps.value.feedEnabled ? topicEntry.read(key, () => feedGet<any[]>('topics'), !entry) : Promise.resolve([]),
        authenticated.value ? profileOptionsEntry.read(key, () => feedGet('profiles/options/me'), !entry).catch(() => null) : Promise.resolve(null),
        profileId ? readProfile(String(profileId)) : null,
      ]);
      if (current !== generation) return;
      topicRows.value = topics;
      const previous = handoff;
      handoff = undefined;
      if (previous && previous.path === route.fullPath && previous.owner === owner.value &&
          canWrite.value && user.role === 'root' && caps.value.imagesEnabled && !editor.value) {
        editing.value = previous.post;
        editorTopic.value = previous.topic;
        resumeHtml.value = editor.value = true;
      }
      if (route.params.slug) {
        const topic = await feedGet<FeedTopic>('topics/' + encodeURIComponent(String(route.params.slug)));
        if (current !== generation) return;
        loadedTopic.value = topic;
      }
      if (own) {
        options.value = own;
      }
      if (mode.value === 'detail') {
        const result = await feedGet<FeedPost>('posts/' + route.params.id);
        if (current === generation) detail.value = result;
      } else if (mode.value === 'profile') {
        if (!directProfile && !own?.userPublicId) throw new Error('Missing community profile');
        const result = directProfile || await readProfile(own.userPublicId);
        if (current !== generation) return;
        profile.value = result;
        posts.value = result.posts.items;
        cursor.value = result.posts.nextCursor;
      } else if (mode.value === 'moderation' || (mode.value === 'feed' && caps.value.feedEnabled))
        await readPage(false, restorePosition);
    } catch (failure: any) {
      if (current === generation) {
        const unavailable = mode.value === 'detail' && failure?.code === 'COMMUNITY_CONTENT_UNAVAILABLE';
        error.value = !unavailable;
        loadFailed.value = !unavailable;
        detail.value = null;
        if (mode.value === 'profile') profile.value = null;
        if (['feed', 'profile'].includes(mode.value)) posts.value = [];
      }
    } finally {
      if (current === generation) {
        loading.value = false;
        await nextTick();
        if (current === generation) {
          if (mode.value === 'feed' && scrollSurface.value && memory && restorePosition) {
            const index = discovery.rows.findIndex((post) => post.publicId === memory.anchor);
            if (index >= 0) {
              // 交给虚拟列表维护行键与行内偏移，后续高度测量也沿用同一个阅读锚点。
              feedList.value?.restoreScrollAnchor({
                key: memory.anchor,
                index,
                offset: -(Number(memory.offset) || 0),
              });
            }
          }
          restoringScroll = false;
        }
      }
    }
  }
  async function loadMore() {
    if (loading.value || loadingMore.value || !cursor.value) return;
    const current = generation;
    moreFailed.value = false;
    loading.value = loadingMore.value = true;
    try {
      await readPage(true);
    } catch {
      if (current === generation) {
        if (['feed', 'profile'].includes(mode.value)) moreFailed.value = true;
        else error.value = loadFailed.value = true;
      }
    } finally {
      if (current === generation) loading.value = loadingMore.value = false;
    }
  }
  function filterChanged() {
    if (filters.stream !== appliedFilters.stream && streamPanel.value && scrollSurface.value) {
      rememberScroll();
      const scroller = scrollSurface.value;
      // 手机上工具条吸在模块切换栏下面，以它停住的位置为准。
      const stickyTop = (toolbar.value && parseFloat(getComputedStyle(toolbar.value).top)) || 0;
      const panelTop =
        streamPanel.value.getBoundingClientRect().top - scroller.getBoundingClientRect().top - stickyTop;
      keepStreamHeight.value = !splitFeed.value && scroller.scrollTop > 0;
      // Keep the toolbar at its clicked height while replacing the list with a short or empty stream.
      if (splitFeed.value) scroller.scrollTop = 0;
      else if (panelTop < 0) scroller.scrollTop = Math.max(0, scroller.scrollTop + panelTop);
      const previousOffset = scrollMemory(filters)?.offset;
      void loadPage(panelTop <= 0 && typeof previousOffset === 'number' && previousOffset <= 0);
      return;
    }
    if (sameFeedFilters() && !newAvailable.value) {
      rememberScroll();
      void load();
      return;
    }
    if (scrollSurface.value) scrollSurface.value.scrollTop = 0;
    newAvailable.value = false;
    try {
      sessionStorage.removeItem(scrollKey(filters));
    } catch {}
    void load();
  }
  async function perform(path: string, input: any, method: 'post' | 'put' = 'post') {
    if (busy.value) return false;
    const current = generation;
    busy.value = true;
    error.value = false;
    loadFailed.value = false;
    const key = JSON.stringify({ path, input, method });
    if (operationKey !== key) {
      operation = feedOperation(path, input, method);
      operationKey = key;
    }
    try {
      const result = await operation!();
      if (current !== generation) return false;
      operation = null;
      operationKey = '';
      return result;
    } catch {
      if (current === generation) error.value = true;
      return false;
    } finally {
      if (current === generation) busy.value = false;
    }
  }
  function deletePost(post: FeedPost) {
    const { publicId: postId, revision: expectedRevision } = post;
    Alert.alert({
      title: t('community.feed.deletePostTitle', {
        title: communityPostHeading(post) || t('community.feed.untitled'),
      }),
      content: t('community.feed.deletePostConfirm'),
      okText: t('community.feed.deletePost'),
      okType: 'danger',
      onOk: async () => {
        if (await perform('posts/delete', { postId, expectedRevision })) handleDetailRemoved(postId);
      },
    });
  }
  function moderationActions(item: any) {
    if (managementTab.value === 'appeals') return ['accepted', 'rejected'];
    if (managementTab.value === 'reports')
      return item.commentId ? ['remove', 'dismiss'] : ['remove', 'lock', 'dismiss'];
    if (managementTab.value === 'publishedPosts')
      return item.status === 'removed'
        ? ['restore']
        : item.status === 'withdrawn'
          ? []
          : [item.locked ? 'unlock' : 'lock', 'remove'];
    return ['approve', 'reject'];
  }
  function openReport(commentId: string | null) {
    error.value = false;
    loadFailed.value = false;
    dialog.value = { kind: 'report', commentId };
    dialogBody.value = '';
    reportReason.value = 'other';
  }
  async function submitDialog() {
    const d = dialog.value;
    if (!d) return;
    let path = '',
      input: any = {};
    if (d.kind === 'report') {
      path = 'reports';
      input = {
        postId: route.params.id,
        ...(d.commentId ? { commentId: d.commentId } : {}),
        reason: reportReason.value,
        detail: dialogBody.value,
      };
    } else if (d.kind === 'appeal') {
      path = 'appeals';
      input = { actionId: d.item.publicId, body: dialogBody.value };
    } else if (d.action === 'dismiss') {
      path = 'moderation/reports';
      input = { reportId: d.item.publicId, reason: dialogBody.value };
    } else if (managementTab.value === 'appeals') {
      path = 'moderation/appeals';
      input = {
        appealId: d.item.publicId,
        expectedRevision: d.item.revision,
        status: d.action,
        reason: dialogBody.value,
      };
    } else {
      const comment = managementTab.value === 'comments' || d.item.commentId;
      path = 'moderation/' + (comment ? 'comments' : 'posts');
      input = {
        postId: d.item.postId || d.item.publicId,
        ...(comment ? { commentId: d.item.commentId || d.item.publicId } : {}),
        expectedRevision: comment ? d.item.commentRevision || d.item.revision : d.item.revision,
        action: d.action,
        reason: dialogBody.value,
      };
    }
    if (await perform(path, input)) {
      dialog.value = null;
      if (mode.value === 'manage') await manageView.value?.reload();
      else await load();
    }
  }
  const accountEditorOpen = ref(false);
  const accountEditorTab = ref<ProfileEditorTab>('avatar');
  function openAccountEditor(tab: ProfileEditorTab) {
    accountEditorTab.value = tab;
    accountEditorOpen.value = true;
  }
  const profileEditSection = ref<'achievements' | 'posts' | null>(null);
  const profileEditor = ref<InstanceType<typeof CommunityProfileEditor>>();
  function closeProfileEditor() {
    if (profileEditor.value?.saving) return;
    if (!profileEditor.value?.dirty) {
      profileEditSection.value = null;
      return;
    }
    Alert.alert({
      title: t('community.feed.discardProfileTitle'),
      content: t('community.feed.discardProfileHint'),
      okText: t('community.feed.discardChanges'),
      cancelText: t('community.feed.continueEditing'),
      onOk: () => {
        profileEditSection.value = null;
      },
    });
  }
  let profileRefreshRequest = 0;
  async function refreshPublicProfile() {
    const current = generation,
      request = ++profileRefreshRequest,
      id = profile.value?.userPublicId;
    profileEditSection.value = null;
    if (!id) return;
    try {
      const updated = await feedGet<PublicCommunityProfile>('profiles/' + id);
      if (current === generation && request === profileRefreshRequest) profile.value = updated;
    } catch {
      if (current === generation && request === profileRefreshRequest) error.value = true;
    }
  }
  const liking = ref(new Set<string>()),
    likeErrors = ref(new Set<string>());
  const likeOperations = new Map<string, { liked: boolean; run: () => Promise<any> }>();
  async function togglePostLike(post: FeedPost) {
    if (!canWrite.value || liking.value.has(post.publicId)) return;
    const current = generation,
      id = post.publicId,
      liked = !post.liked;
    let operation = likeOperations.get(id);
    if (!operation || operation.liked !== liked) {
      operation = { liked, run: feedOperation('posts/state', { postId: id, liked }) };
      likeOperations.set(id, operation);
    }
    liking.value.add(id);
    likeErrors.value.delete(id);
    try {
      await operation.run();
      if (current !== generation) return;
      const matches = new Set<FeedPost>([
        post,
        ...posts.value.filter(isPost).filter((p) => p.publicId === id),
        ...(profile.value?.featuredPostItems || []).filter((p: FeedPost) => p.publicId === id),
      ]);
      for (const item of matches) {
        if (item.liked !== liked) item.likeCount = Math.max(0, Number(item.likeCount || 0) + (liked ? 1 : -1));
        item.liked = liked;
      }
      likeOperations.delete(id);
    } catch {
      if (current === generation) likeErrors.value.add(id);
    } finally {
      if (current === generation) liking.value.delete(id);
    }
  }
  async function relationship(action: string, enabled: boolean) {
    const target = profile.value;
    if (!target) return;
    if (await perform('relations', { userPublicId: route.params.id, action, enabled }, 'put')) {
      if (profile.value !== target) return;
      if (action === 'follow') {
        target.followerCount = Math.max(0, Number(target.followerCount || 0) + (enabled ? 1 : -1));
        target.following = enabled;
      } else if (action === 'mute') target.muted = enabled;
    }
  }
  function block() {
    Alert.alert({
      title: t('community.feed.block'),
      content: t('community.feed.blockConfirm'),
      onOk: async () => {
        if (await perform('relations', { userPublicId: route.params.id, action: 'block', enabled: true }, 'put'))
          go('/community/feed');
      },
    });
  }
  let headCheckGeneration: number | null = null;
  watch(
    [() => route.fullPath, owner],
    ([, currentOwner], [, previousOwner]) => {
      generation++;
      keepStreamHeight.value = false;
      newAvailable.value = false;
      latestHead.value = '';
      latestHeadPublishedAt.value = '';
      liking.value.clear();
      likeErrors.value.clear();
      likeOperations.clear();
      restoringScroll = true;
      if (scrollSurface.value) scrollSurface.value.scrollTop = 0;
      if (timer) clearInterval(timer);
      if (currentOwner !== previousOwner || mode.value !== 'profile') {
        posts.value = [];
        profile.value = null;
      }
      managed.value = [];
      accountEditorOpen.value = false;
      profileEditSection.value = null;
      loadedTopic.value = null;
      // 同一账号切换话题时保留话题列表，右栏不闪，键盘焦点也留在刚点的话题上。
      if (currentOwner !== previousOwner) topicRows.value = [];
      topicManager.value = false;
      options.value = { enabled: true, interests: [], featuredPosts: [], revision: 0 };
      detail.value = null;
      cursor.value = null;
      dialog.value = null;
      relationsOpen.value = false;
      editor.value = false;
      busy.value = false;
      operation = null;
      operationKey = '';
      managementTab.value =
        mode.value === 'moderation' && moderationTabs.includes(String(route.query.tab))
          ? String(route.query.tab)
          : 'posts';
      searching.value = false;
      // 审核结果通知仍从这个地址进来。
      recordsOpen.value = mode.value === 'manage' && route.query.tab === 'results';
      void loadPage(true, true);
      if (mode.value !== 'feed') return;
      timer = setInterval(async () => {
        if (mode.value !== 'feed' || !caps.value.feedEnabled || document.hidden || loading.value) return;
        const current = generation;
        if (headCheckGeneration === current) return;
        headCheckGeneration = current;
        try {
          const data = await feedGet<FeedPage<FeedEntry>>('posts', { ...feedParams(), order: 'recent', limit: 1 }, { activity: 'background' });
          if (current === generation)
            newAvailable.value = hasNewCommunityPost(
              data.items[0],
              latestHead.value,
              latestHeadPublishedAt.value,
              posts.value.map((post) => post.publicId),
            );
        } catch {} finally {
          if (headCheckGeneration === current) headCheckGeneration = null;
        }
      }, 30000);
    },
    { immediate: true },
  );
  function handleProfileSaved() {
    if (profile.value?.isOwn) void refreshPublicProfile();
  }
  window.addEventListener('light-note:profile-saved', handleProfileSaved);
  onBeforeUnmount(() => {
    if (initialMobile !== isMobile.value && editor.value && postEditor.value?.canResumeHtml) {
      resizingHtmlEditor = { path: route.fullPath, owner: owner.value, post: editing.value, topic: editorTopic.value };
      queueMicrotask(() => { resizingHtmlEditor = undefined; });
    }
    window.removeEventListener('light-note:profile-saved', handleProfileSaved);
    stopOrigin();
    generation++;
    if (timer) clearInterval(timer);
  });
</script>
<style lang="less">
  .community-feed {
    height: 100%;
    min-height: 0;
    overflow: auto;
    overflow-anchor: none;
    box-sizing: border-box;
    color: var(--text-color);
    padding: 0;

    &.has-split-feed {
      overflow: hidden;
    }
    .keep-stream-height {
      min-height: var(--community-available-height);
    }
    .feed-main-column {
      min-width: 0;
    }
    .feed-main-column > h1,
    .management-heading h1 {
      margin: 0 0 var(--ui-space-6, 6px);
      font-size: var(--ui-font-24, 24px);
    }
    .feed-main-column > p {
      line-height: 1.75;
    }
    .feed-meta {
      color: var(--desc-color);
      font-size: var(--ui-font-12, 12px);
    }
    .feed-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--ui-space-10, 10px);
      margin: var(--ui-space-10, 10px) 0;
    }
    .feed-actions:not(.discussion-actions) [aria-pressed='true']:not(.post-like) {
      outline: 1px solid var(--primary-color);
      color: var(--primary-color);
    }
    .feed-actions .input-container {
      flex: 1;
      min-width: var(--ui-layout-160, 160px);
    }
    .feed-body {
      font-weight: 400;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .feed-error {
      color: var(--danger-color, #bb3030);
      border: 1px solid currentColor;
      padding: var(--ui-space-12, 12px);
    }
    .feed-readonly {
      margin: 0 0 var(--ui-space-20, 20px);
      padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px);
      border: 1px solid var(--surface-border-color);
      border-radius: 8px;
      color: var(--desc-color);
      font-size: var(--ui-font-13, 13px);
    }
    // 行底色比文字外扩一点，文字仍与页签和标题对齐。
    .feed-list {
      margin-inline: calc(-1 * var(--ui-space-14, 14px));
    }
    // 页签与下方分隔线贴在一起；广场和我的发布共用。
    .feed-tabs.tab-container {
      flex: none;
      align-self: stretch;
      gap: var(--ui-space-26, 26px);
      /* ui-density-fixed: 与 1px 分隔线重合 */
      margin: 0 0 -1px;
      padding: 0;
      border: 0;
    }
    .feed-tabs .tab {
      padding: 0;
      font-size: var(--ui-font-15, 15px);
    }
    .feed-tabs .tab.is-active {
      font-weight: 700;
    }
    .feed-empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: var(--ui-space-44, 44px) 0;
      text-align: center;
    }
    .feed-empty > h2 {
      margin: 0;
      font-size: var(--ui-font-17, 17px);
      font-weight: 700;
      line-height: 1.6;
      overflow-wrap: anywhere;
    }
    .feed-empty > p {
      max-width: var(--ui-layout-460, 460px);
      margin: var(--ui-space-4, 4px) 0 var(--ui-space-20, 20px);
      color: var(--desc-color);
      font-size: var(--ui-font-14, 14px);
      line-height: 1.7;
    }
    @media (max-width: 767px) {
      .feed-main-column > h1 {
        font-size: 21px;
      }
      .feed-list {
        margin-inline: 0;
      }
    }
  }

  // 社区管理里待审核的内容。
  .community-feed {
    .management-heading {
      margin-bottom: var(--ui-space-24, 24px);
    }
    .management-tabs.tab-container {
      width: 100%;
      margin: 0;
      border-bottom: 1px solid var(--workspace-border);
      gap: var(--ui-space-24, 24px);
    }
    .management-tabs .tab {
      min-width: 0;
      margin: 0;
      padding: var(--ui-space-12, 12px) var(--ui-space-2, 2px);
      font-size: var(--ui-font-14, 14px);
    }
    .management-tabs .tab.is-active {
      font-weight: 650;
    }
    .moderation-post {
      padding: var(--ui-space-22, 22px) 0;
      border-bottom: 1px solid var(--surface-border-color);
    }
    .moderation-post.is-clickable {
      cursor: pointer;
    }
    .managed-post-heading {
      display: flex;
      align-items: baseline;
      gap: var(--ui-space-12, 12px);
    }
    .managed-post-heading > h2 {
      margin: var(--ui-space-12, 12px) 0;
      font-size: var(--ui-font-18, 18px);
      line-height: 1.6;
      overflow-wrap: anywhere;
    }
    .managed-post-heading a {
      color: inherit;
      text-decoration: none;
    }
    .managed-post-heading a:hover {
      color: var(--primary-color);
    }
    .managed-post-heading .feed-status {
      flex-shrink: 0;
      padding: var(--ui-space-3, 3px) var(--ui-space-8, 8px);
      border: 1px solid currentColor;
      border-radius: 6px;
      color: var(--desc-color);
      font-size: var(--ui-font-11, 11px);
    }
    .managed-post-heading .feed-status:is([data-status='published'], [data-status='approved']) {
      color: var(--success-color);
    }
    .managed-post-heading .feed-status:is([data-status='pending'], [data-status='pending_review']) {
      color: var(--warning-color);
    }
    .managed-post-heading .feed-status:is([data-status='rejected'], [data-status='removed']) {
      color: var(--danger-color);
    }
    .management-empty {
      min-height: var(--ui-layout-200, 200px);
      justify-content: center;
    }
    @media (max-width: 767px) {
      .management-tabs.tab-container {
        box-sizing: border-box;
        overflow-x: auto;
      }
      .management-tabs .tab {
        flex: 1 0 auto;
        padding: 0 10px;
      }
      .managed-post-heading {
        flex-direction: column;
        gap: 8px;
      }
    }
  }

  .community-action-dialog {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-14, 14px);
    color: var(--text-color);
  }
  .community-action-dialog p {
    margin: 0;
    font-size: var(--ui-font-13, 13px);
    color: var(--desc-color);
    line-height: 1.65;
  }
  .community-action-dialog small {
    font-size: var(--ui-font-12, 12px);
    color: var(--desc-color);
    text-align: right;
  }
  .community-action-dialog .feed-actions {
    display: flex;
    gap: var(--ui-space-8, 8px);
    justify-content: flex-end;
    margin: 0;
  }
</style>

<style scoped>
  .post-back.b_btn {
    background: transparent;
    border: 0;
    color: var(--desc-color);
    padding: var(--ui-space-4, 4px) 0;
    gap: var(--ui-space-6, 6px);
    margin-bottom: var(--ui-space-16, 16px);
  }
  .feed-page {
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--ui-layout-248, 248px);
    align-items: start;
    gap: var(--ui-space-44, 44px);
  }
  .feed-column {
    min-width: 0;
  }
  .has-split-feed .feed-main-column,
  .has-split-feed .feed-column {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }
  .has-split-feed .feed-page {
    flex: 1;
    min-height: 0;
    grid-template-rows: minmax(0, 1fr);
    align-items: stretch;
  }
  .has-split-feed .feed-hero {
    flex: none;
  }
  .has-split-feed .feed-stream-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    overflow-anchor: none;
    /* 保留帖子悬停底色向两侧外扩的空间。 */
    margin-inline: calc(-1 * var(--ui-space-14, 14px));
    padding: 0 var(--ui-space-14, 14px) var(--ui-space-24, 24px);
  }
  .feed-page > .community-context {
    min-height: 0;
    margin-inline: calc(-1 * var(--ui-space-10, 10px));
    padding-inline: var(--ui-space-10, 10px);
    overflow-y: auto;
  }
  .feed-filters {
    position: sticky;
    top: 0;
    z-index: 100;
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    height: var(--ui-layout-56, 56px);
    margin-top: var(--ui-space-8, 8px);
    border-bottom: 1px solid var(--workspace-divider);
    background: var(--workspace-open-canvas);
  }
  /* 预留选中时的字宽，英文页签切换时相邻操作保持原位。 */
  .feed-tab-label {
    display: inline-block;
    text-align: center;
  }
  .feed-tab-label::after {
    content: attr(data-label);
    display: block;
    font-weight: 700;
    height: 0;
    overflow: hidden;
    visibility: hidden;
  }
  .feed-topic-symbol { display: none; }
  .feed-search {
    width: var(--ui-layout-248, 248px);
    margin-inline-start: auto;
  }
  .feed-search :deep(.prefix-icon) {
    color: var(--desc-color);
  }
  .feed-topic-select {
    display: none;
    width: auto;
    min-width: var(--ui-layout-112, 112px);
    max-width: 45%;
    margin-inline-start: auto;
  }
  .feed-topic-manage.b_btn {
    width: 100%;
    color: var(--workspace-purple-text);
  }
  .feed-inline-campaigns {
    display: none;
  }
  .feed-new.b_btn {
    width: 100%;
    height: var(--ui-control-36, 36px);
    margin-top: var(--ui-space-12, 12px);
    border: 0;
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-weight: 500;
  }
  .feed-end {
    margin: var(--ui-space-8, 8px) 0 0;
    padding-top: var(--ui-space-24, 24px);
    border-top: 1px solid var(--workspace-divider);
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    text-align: center;
  }
  .feed-clear.b_btn {
    display: inline;
    height: auto;
    padding: 0;
    background: transparent;
    color: var(--workspace-purple-text);
    vertical-align: baseline;
  }
  .feed-mobile-search {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  @media (hover: hover) and (pointer: fine) {
    .feed-new.b_btn:hover {
      background: var(--workspace-purple-selected);
      box-shadow: inset 0 0 0 1px var(--workspace-purple-text);
    }
    .feed-clear.b_btn:hover {
      background: transparent;
      text-decoration: underline;
    }
  }
  @media (max-width: 1199px) {
    .feed-page {
      grid-template-columns: minmax(0, 1fr);
    }
    .feed-page > .community-context {
      display: none;
    }
    .feed-topic-select {
      display: block;
    }
    .feed-search {
      width: var(--ui-layout-220, 220px);
      margin-inline-start: 0;
    }
    .feed-inline-campaigns {
      display: grid;
      margin-top: var(--ui-space-12, 12px);
    }
  }
  @media (max-width: 767px) {
    .feed-filters {
      top: var(--community-mobile-bar, 49px);
      height: var(--ui-control-48, 48px);
      margin-top: 0;
    }
    .has-discovery .feed-tabs.tab-container {
      gap: var(--ui-space-20, 20px);
    }
    .feed-topic-select {
      min-width: 0;
      max-width: 56%;
    }
    .feed-topic-select :deep(.select-trigger) {
      min-height: var(--mobile-touch-size, var(--ui-control-44, 44px));
    }
    .feed-search-open.b_btn,
    .feed-mobile-search .b_btn {
      min-width: 44px;
      height: var(--ui-control-44, 44px);
    }
  }
  @media (max-width: 400px) {
    .has-discovery .feed-tabs.tab-container { gap: var(--ui-space-14, 14px); }
    .has-discovery.feed-filters { gap: var(--ui-space-4, 4px); }
  }
  @media (max-width: 510px) {
    .has-discovery:lang(en) .feed-tabs.tab-container { gap: var(--ui-space-12, 12px); }
  }
  @media (max-width: 440px) {
    .has-discovery:lang(en) .feed-all-topics { display: none; }
    .has-discovery:lang(en) .feed-topic-symbol { display: inline; font-weight: 700; }
    .has-discovery:lang(en) .feed-topic-select { min-width: var(--ui-control-44, 44px); }
  }
  @media (max-width: 365px) {
    .has-discovery:lang(en) .feed-tabs.tab-container {
      gap: var(--ui-space-8, 8px);
    }
    .has-discovery:lang(en) .feed-tabs.tab-container :deep(.tab) {
      font-size: var(--ui-font-13, 13px);
    }
  }
  .topic-management-entry {
    margin-bottom: var(--ui-space-20, 20px);
  }
  .profile-section-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
  }
  .profile-section-heading h2 {
    font-size: var(--ui-font-16, 16px);
    margin: 0;
  }
  .profile-section-edit.b_btn {
    margin-inline-start: auto;
    font-size: var(--ui-font-13, 13px);
    padding: 0;
  }
  .is-public-profile {
    width: 100%;
    max-width: var(--ui-layout-900, 900px);
    margin-inline: auto;
  }
  .is-public-profile > h1 {
    margin-bottom: var(--ui-space-16, 16px);
    font-size: var(--ui-font-22, 22px);
  }
  .is-mobile-public-profile.community-layout {
    min-height: 0;
  }
  .is-mobile-public-profile :deep(.community-layout-content) {
    padding-top: var(--ui-space-12, 12px);
    padding-inline: var(--ui-space-14, 14px);
  }
  .public-featured-posts,
  .profile-regular-posts-heading {
    padding-top: var(--ui-space-16, 16px);
  }
  .public-featured-posts + .profile-regular-posts-heading {
    border-top: 1px solid var(--workspace-divider);
  }
  .profile-featured-hint {
    margin: var(--ui-space-6, 6px) 0 var(--ui-space-16, 16px);
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
  }
  .profile-inline-bio {
    margin: 0;
    font-size: var(--ui-font-14, 14px);
    line-height: 1.55;
    color: var(--text-color);
    white-space: pre-line;
  }
  .profile-summary-actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: var(--ui-space-6, 6px);
  }
  .profile-owner-tools {
    gap: 0;
    padding: var(--ui-space-2, 2px);
    border-radius: 10px;
    background: var(--card-background);
    border: 1px solid var(--surface-border-color);
  }
  .profile-summary-actions .profile-more.b_btn {
    min-width: var(--ui-control-36, 36px);
    min-height: var(--ui-control-36, 36px);
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--desc-color);
  }
  .profile-summary-actions .profile-more:focus-visible {
    color: var(--text-color);
  }
  @media (hover: hover) and (pointer: fine) {
    .profile-summary-actions .profile-more:not(:disabled):hover {
      color: var(--text-color);
      background: var(--button-ghost-hover);
    }
  }
  .profile-statistics {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--ui-space-12, 12px);
    color: var(--desc-color);
  }
  .profile-statistics > span,
  .profile-statistics .b_btn {
    display: flex;
    align-items: center;
    min-height: var(--ui-control-28, 28px);
    gap: var(--ui-space-4, 4px);
    font-weight: 400;
    font-size: var(--ui-font-12, 12px);
  }
  .profile-statistics .b_btn {
    height: auto;
    background: transparent;
    padding: 0;
    color: var(--desc-color);
  }
  .profile-statistics strong {
    color: var(--text-color);
    font-weight: 650;
  }
  @media (max-width: 767px) {
    .is-mobile-public-profile .profile-statistics .b_btn {
      min-height: var(--ui-control-32, 32px);
    }
    .is-mobile-public-profile .profile-summary-actions {
      gap: var(--ui-space-4, 4px);
    }
    .is-mobile-public-profile .profile-summary-actions .profile-more.b_btn {
      min-width: var(--ui-control-44, 44px);
      min-height: var(--ui-control-44, 44px);
    }
  }

  .feed-stream-region {
    position: relative;
  }

  .feed-loading-region.loader-container {
    height: auto;
    min-height: var(--ui-layout-280, 280px);
    min-height: max(var(--ui-layout-280, 280px), calc(100vh - var(--ui-layout-360, 360px)));
  }
  .feed-loading-region .profile-refresh.is-refreshing {
    top: var(--ui-space-6, 6px);
    bottom: auto;
  }
  .feed-loading-region :deep(.b-loading-overlay) {
    max-height: max(var(--ui-layout-280, 280px), calc(100vh - var(--ui-layout-360, 360px)));
  }
</style>

<style scoped>
  .feed-loading-region[aria-busy='true'] :deep(.b-loading-content) {
    pointer-events: none;
  }
</style>
