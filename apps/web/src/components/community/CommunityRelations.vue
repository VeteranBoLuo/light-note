<template>
  <component :is="mobile ? BDrawer : BModal" v-bind="mobile ? drawerProps : modalProps" @close="emit('close')">
    <template #[headerSlot]>
      <BTabs v-model:active-tab="active" class="relations-tabs" :options="tabs" />
    </template>
    <div class="community-relations">
      <BVirtualList
        v-if="members.length"
        class="relations-list"
        :items="members"
        item-key="userPublicId"
        :item-height="mobile ? 72 : 68"
        :loading="loading"
        :has-more="Boolean(cursor) && !failed"
        :loading-text="t('community.feed.loading')"
        @load-more="load"
      >
        <template #default="{ item }">
          <BButton class="member-row" :disabled="!item.profileEnabled" @click="visit(item.userPublicId)">
            <img
              v-if="imageSource(item.avatar) && !broken.has(item.userPublicId)"
              class="member-avatar"
              :src="imageSource(item.avatar)"
              alt=""
              @error="broken.add(item.userPublicId)"
            />
            <span v-else class="member-avatar" aria-hidden="true">{{ Array.from(item.name || '?')[0] }}</span>
            <span class="member-copy">
              <strong>{{ item.name }}</strong>
              <small v-if="item.communityId">@{{ item.communityId }}</small>
            </span>
            <SvgIcon v-if="item.profileEnabled" :src="icon.arrow_right" size="16" aria-hidden="true" />
          </BButton>
        </template>
      </BVirtualList>
      <BLoading v-else-if="loading" inline :loading="true" :title="t('community.feed.loading')" />
      <div v-else-if="!failed" class="relations-empty">
        <strong>{{ t(active === 'following' ? 'community.feed.noFollowing' : 'community.feed.noFollowers') }}</strong>
        <span v-if="own">{{
          t(active === 'following' ? 'community.feed.followingHint' : 'community.feed.followersHint')
        }}</span>
      </div>
      <div v-if="failed" class="relations-error" role="alert">
        {{ t('community.feed.loadError') }} <BButton type="text" @click="load">{{ t('community.feed.retry') }}</BButton>
      </div>
    </div>
  </component>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import {
    feedGet,
    relationKinds,
    type FeedPage,
    type FeedAuthor,
    type RelationCounts,
    type RelationKind,
  } from '@/api/communityFeedApi';
  import { useCommunityPreviewImages } from '@/composables/useCommunityPreviewImages';
  import { useCommunityPreview } from '@/composables/useCommunityPreview';
  import { useMobileLayout } from '@/composables/useMobileLayout';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import icon from '@/config/icon';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BVirtualList from '@/components/base/BasicComponents/BVirtualList.vue';

  type Member = FeedAuthor & { profileEnabled: boolean };
  const props = defineProps<{
    userPublicId?: string;
    own?: boolean;
    kind: RelationKind;
    counts: RelationCounts | null;
  }>();
  const emit = defineEmits<{ close: [] }>();
  const { t, locale } = useI18n();
  const router = useRouter();
  const mobile = useMobileLayout();
  const { identity } = useCommunityPreview();
  const active = ref<string>(props.kind);
  const headerSlot = computed(() => (mobile.value ? 'header-leading' : 'title'));
  const drawerProps = computed(() => ({
    open: true,
    placement: 'bottom' as const,
    showHandle: true,
    closeIcon: icon.navigation.close,
    height: 'min(87dvh, 100%)',
    ariaLabel: t('community.feed.' + active.value),
    panelClass: 'relations-drawer',
    bodyPadding: '0',
  }));
  const modalProps = {
    visible: true,
    showFooter: false,
    width: 'var(--ui-layout-460, 460px)',
    height: 'calc(7 * var(--ui-control-68, 68px) + var(--ui-space-80, 80px))',
    modalClass: 'relations-modal',
    maskClass: 'relations-mask',
  };
  const tabs = computed(() =>
    relationKinds.map((key) => {
      const count = key === 'following' ? props.counts?.followingCount : props.counts?.followerCount;
      return {
        key,
        label: t('community.feed.' + key),
        badge:
          count == null
            ? undefined
            : new Intl.NumberFormat(locale.value, { notation: 'compact', maximumFractionDigits: 1 }).format(count),
      };
    }),
  );
  const members = ref<Member[]>([]);
  const broken = ref(new Set<string>());
  const { imageSource } = useCommunityPreviewImages(() => members.value.map((item) => item.avatar));
  const cursor = ref<string | null>(null);
  const loading = ref(false);
  const failed = ref(false);
  let generation = 0;
  async function load() {
    if (loading.value) return;
    const request = generation;
    loading.value = true;
    failed.value = false;
    try {
      const page = await feedGet<FeedPage<Member>>('relations', {
        ...(props.own ? { scope: 'me' } : { userPublicId: props.userPublicId }),
        kind: active.value,
        ...(cursor.value ? { after: cursor.value } : {}),
      });
      if (request !== generation) return;
      members.value = [
        ...new Map([...members.value, ...page.items].map((member) => [member.userPublicId, member])).values(),
      ];
      cursor.value = page.nextCursor;
    } catch {
      if (request === generation) failed.value = true;
    } finally {
      if (request === generation) loading.value = false;
    }
  }
  function visit(id: string) {
    const navigate = () => router.push('/community/people/' + id);
    if (mobile.value) return closeCurrentMobileOverlayThen(() => emit('close'), navigate);
    emit('close');
    return navigate();
  }
  watch(
    () => props.kind,
    (kind) => {
      active.value = kind;
    },
  );
  watch(
    [active, () => props.userPublicId, () => props.own, identity],
    () => {
      generation++;
      members.value = [];
      broken.value.clear();
      cursor.value = null;
      loading.value = false;
      void load();
    },
    { immediate: true },
  );
  onBeforeUnmount(() => {
    generation++;
  });
</script>
<style lang="less">
  .relations-mask.mask-container {
    backdrop-filter: blur(3px);
  }
  .relations-modal.modal-view {
    border-radius: 18px;
    overflow: hidden;
    .modal-header {
      padding: 0 var(--ui-space-20, 20px) 0 var(--ui-space-26, 26px);
    }
    .modal-content {
      padding: 0;
    }
  }
  .relations-drawer.b-drawer-panel--bottom.b-drawer-panel--with-handle .b-drawer-header {
    padding: var(--ui-space-14, 14px) var(--ui-space-18, 18px) 0 var(--ui-space-22, 22px);
  }
  .relations-modal .modal-header .modal-close,
  .relations-drawer .b-drawer-header .b-drawer-close {
    padding: 0;
    border-radius: 50%;
    background: var(--surface-panel-bg);
    color: var(--text-color);
    width: var(--ui-control-32, 32px);
    height: var(--ui-control-32, 32px);
    &:hover {
      background: var(--workspace-hover);
      color: var(--workspace-purple-text);
    }
  }
</style>
<style scoped lang="less">
  .relations-tabs.tab-container {
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
    gap: var(--ui-space-26, 26px);
    :deep(.tab) {
      height: var(--ui-control-68, 68px);
      font-size: var(--ui-font-16, 16px);
      box-sizing: border-box;
      position: relative;
    }
    @media (max-width: 360px) {
      gap: var(--ui-space-14, 14px);
      :deep(.tab) {
        font-size: var(--ui-font-14, 14px);
      }
      :deep(.tab .tab-badge) {
        font-size: var(--ui-font-12, 12px);
      }
    }
    :deep(.tab.is-active) {
      font-weight: 600;
    }
    :deep(.tab-badge) {
      background: transparent;
      padding: 0;
      font-size: var(--ui-font-14, 14px);
      min-width: 0;
      opacity: 1;
    }
    :deep(.is-active .tab-badge) {
      color: var(--workspace-purple-text);
    }
    :deep(.underline) {
      display: none;
    }
    :deep(.tab.is-active::after) {
      content: '';
      position: absolute;
      bottom: 0;
      left: 50%;
      transform: translateX(-50%);
      height: var(--ui-space-3, 3px);
      width: var(--ui-layout-24, 24px);
      border-radius: 4px;
      background: var(--primary-color);
    }
  }
  .community-relations {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    height: 100%;
    box-sizing: border-box;
    padding: var(--ui-space-5, 5px) var(--ui-space-10, 10px) max(var(--ui-space-5, 5px), env(safe-area-inset-bottom));
  }
  .relations-list {
    min-height: 0;
    flex: 1;
    width: 100%;
  }
  .member-row.b_btn {
    display: flex;
    align-items: center;
    width: 100%;
    height: 100%;
    padding: 0 var(--ui-space-14, 14px);
    gap: var(--ui-space-13, 13px);
    color: var(--desc-color);
    background: transparent;
    text-align: left;
    border-radius: 12px;
    @media (hover: hover) and (pointer: fine) {
      &:hover {
        background: var(--workspace-hover);
        color: var(--workspace-purple-text);
        strong {
          color: var(--primary-color);
        }
      }
    }
    &:active {
      background: var(--workspace-hover);
    }
  }
  .member-avatar {
    display: grid;
    place-items: center;
    width: var(--ui-layout-44, 44px);
    aspect-ratio: 1;
    object-fit: cover;
    flex: none;
    border-radius: 50%;
    color: var(--workspace-purple-text);
    background: var(--workspace-hover);
  }
  .member-copy {
    display: flex;
    flex: 1;
    min-width: 0;
    flex-direction: column;
    gap: var(--ui-space-4, 4px);
    line-height: 1.32;
    strong,
    small {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    strong {
      font-size: var(--ui-font-15, 15px);
      font-weight: 600;
      color: var(--text-color);
    }
    small {
      font-size: var(--ui-font-12, 12px);
      color: var(--desc-color);
    }
  }
  .relations-empty,
  .relations-error {
    color: var(--desc-color);
    text-align: center;
    font-size: var(--ui-font-13, 13px);
  }
  .relations-empty {
    display: grid;
    justify-items: center;
    gap: var(--ui-space-10, 10px);
    strong {
      font-size: var(--ui-font-16, 16px);
      color: var(--text-color);
    }
    &::before {
      content: '';
      width: var(--ui-layout-180, 180px);
      height: var(--ui-layout-108, 108px);
      background: url('@/assets/profile-backgrounds/sky-thumb.webp') right center/cover;
      mask-image: radial-gradient(ellipse at center, #000 20%, transparent 71%);
    }
  }
</style>
