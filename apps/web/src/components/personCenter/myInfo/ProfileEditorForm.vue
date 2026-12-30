<template>
  <div class="profile-editor">
    <div class="profile-editor__main">
      <ProfileEditorStage
        v-model:name="alias"
        v-model:bio="bio"
        :profile="identityProfile"
        :avatar="avatar.source.value"
        :frame-id="appearance.trial.value.frame"
        :background-id="appearance.trial.value.background"
        :bio-state="bioState"
        :editable="editable"
        :is-guest="isGuest"
        :saving="busy"
        :name-invalid="Boolean(nameError)"
        @close="requestClose()"
        @security="leaveFor('/settings?section=account')"
        @retry-bio="loadCommunity()"
      />
      <section class="profile-editor__sheet">
        <div class="profile-editor__toolbar">
          <BTabs v-model:active-tab="tab" class="profile-editor__tabs" variant="line" :options="tabs">
            <template #label="{ tab: item }"
              ><span class="profile-editor__tab" :data-label="item.label">{{ item.label }}</span></template
            >
          </BTabs>
          <BButton
            v-if="!isGuest && points !== null"
            class="profile-editor__points"
            :aria-label="t('profileAppearance.points', { n: points })"
            :title="t('profileAppearance.points', { n: points })"
            :disabled="busy"
            @click="leaveFor('/growth?section=rewards&reward=inventory&inventoryTab=points')"
          >
            <SvgIcon :src="icon.growth.coin" size="16" aria-hidden="true" />{{ points }}
          </BButton>
        </div>
        <div ref="list" v-auto-scrollbar class="profile-editor__list">
          <ProfileAvatarOptions
            v-if="tab === 'avatar'"
            :source="avatar.source.value"
            :selected-id="avatar.selectedId.value"
            :images="images"
            :disabled="!editable || busy"
            :uploading="avatar.preparing.value && avatar.kind.value === 'custom'"
            @select="avatar.selectBuiltin"
            @pick="avatar.selectSource"
            @upload="avatar.upload"
          />
          <ProfileAppearanceOptions
            v-else
            :key="tab"
            :slot-name="tab"
            :options="appearance.options.value[tab]"
            :selected="appearance.trial.value[tab]"
            :equipped="appearance.equipped.value[tab]"
            :avatar="avatar.source.value"
            :loading="!appearance.shop.value && !appearance.loadFailed.value"
            :failed="appearance.loadFailed.value"
            :disabled="!editable || busy"
            :access="appearance.access"
            :progress="appearance.progress"
            @pick="pickAppearance"
            @retry="appearance.load()"
          />
        </div>
      </section>
    </div>
    <ProfileSaveBar :bar="bar" :busy="busy" />
  </div>
</template>

<script lang="ts" setup>
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { AxiosError } from 'axios';
  import { recordOperation } from '@/api/commonApi';
  import userApi from '@/api/userApi';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { useGrowth } from '@/composables/useGrowth';
  import { useOwnAppearanceProfile } from '@/composables/useOwnAppearanceProfile';
  import { useProfileAppearance, type AppearanceSlot, type ProfileEditorTab } from '@/composables/useProfileAppearance';
  import { useProfileAvatar } from '@/composables/useProfileAvatar';
  import { BUILTIN_AVATARS } from '@/config/builtinAvatars';
  import icon from '@/config/icon';
  import { resourceEntryKey } from '@/utils/resourceReadScope';
  import { bookmarkStore, useUserStore } from '@/store';
  import { scheduleAppearancePrewarm } from '@/utils/appearancePrewarm';
  import ProfileAppearanceOptions from './ProfileAppearanceOptions.vue';
  import ProfileAvatarOptions from './ProfileAvatarOptions.vue';
  import ProfileEditorStage from './ProfileEditorStage.vue';
  import ProfileSaveBar, { type SaveBarContent } from './ProfileSaveBar.vue';

  type Field = 'name' | 'bio' | 'avatar' | AppearanceSlot;

  const props = defineProps<{ initialTab?: ProfileEditorTab }>();
  const emit = defineEmits<{ close: []; saved: []; navigate: [path: string] }>();
  const { t } = useI18n();
  const user = useUserStore();
  const bookmark = bookmarkStore();
  const { load: loadGrowth, loadGrowthTasks } = useGrowth();

  // 昵称与简介
  const alias = ref(user.alias || '');
  const { profile, isGuest, identityProfile } = useOwnAppearanceProfile();
  // 资料可能已有缓存，草稿从缓存开始，避免一打开就显示有修改。
  const bio = ref(profile.ownProfile.value?.bio ?? '');
  const editable = computed(() => !isGuest.value && !user.adminContext);
  const bioConflict = ref(false);
  const bioState = computed(() => {
    if (isGuest.value) return 'hidden';
    if (profile.ownProfile.value) return 'ready';
    return profile.ownError.value ? 'error' : 'loading';
  });
  const nameChanged = computed(() => alias.value.trim() !== (user.alias || '').trim());
  const nameError = computed(() => {
    if (isGuest.value) return '';
    if (!alias.value.trim()) return t('profileAppearance.nameRequired');
    return nameChanged.value && Array.from(alias.value.trim()).length > 20
      ? t('profileAppearance.nameTooLong', { n: 20 })
      : '';
  });
  const bioChanged = computed(() => Boolean(profile.ownProfile.value && bio.value !== profile.ownProfile.value.bio));

  // 头像与装扮
  const avatar = useProfileAvatar(ref(true));
  const images = ref(avatar.source.value ? [avatar.source.value] : []);
  watch(avatar.source, (source) => {
    if (avatar.kind.value === 'custom' && source && !images.value.includes(source)) images.value.push(source);
  });
  watch(avatar.error, (error) => {
    if (error === 'prepare') message.error(t('myInfo.imageProcessingFailed'));
  });
  const appearance = useProfileAppearance();
  const points = computed(() => appearance.shop.value?.points?.toLocaleString() ?? null);

  const tab = ref<ProfileEditorTab>(props.initialTab ?? 'avatar');
  const tabs = computed(() =>
    (['avatar', 'frame', 'background', 'bubble'] as const).map((key) => ({
      key,
      label: t(`profileAppearance.tab.${key}`),
    })),
  );
  const list = ref<HTMLElement | null>(null);
  watch(tab, () => nextTick(() => list.value?.scrollTo?.({ top: 0 })));

  function pickAppearance(id: string | null) {
    if (tab.value === 'avatar') return;
    clearFailure(tab.value);
    appearance.pick(tab.value, id);
  }

  // 统一保存：逐项写入，已成功的不回退，失败的留在保存条上重试。
  const saving = ref(false);
  const gaining = ref(false);
  const busy = computed(() => saving.value || gaining.value);
  const failure = ref<{ fields: Field[]; partial: boolean }>({ fields: [], partial: false });
  let generation = 0;
  const changes = computed<Field[]>(() => [
    ...(nameChanged.value ? (['name'] as const) : []),
    ...(bioChanged.value ? (['bio'] as const) : []),
    ...(avatar.changed.value ? (['avatar'] as const) : []),
    ...appearance.changed.value,
  ]);
  const dirty = computed(() => changes.value.length > 0);
  const fieldNames = (fields: readonly Field[]) =>
    fields.map((field) => t(`profileAppearance.field.${field}`)).join(t('profileAppearance.fieldSeparator'));
  const failed = computed(() => failure.value.fields.filter((field) => changes.value.includes(field)));
  function clearFailure(field: Field) {
    failure.value.fields = failure.value.fields.filter((entry) => entry !== field);
  }
  watch(alias, () => clearFailure('name'));
  watch(bio, () => clearFailure('bio'));
  watch(avatar.source, () => clearFailure('avatar'));

  // 操作日志固定用中文，不随界面语言变化。
  const OPERATION_NAMES: Record<Field, string> = {
    name: '昵称',
    bio: '简介',
    avatar: '头像',
    frame: '头像框',
    background: '个人背景',
    bubble: '聊天气泡',
  };

  async function saveName() {
    const value = alias.value.trim();
    const request = generation;
    const result = await userApi.updateUserInfo({ id: user.id, alias: value }, { silent: true });
    // 等待期间可能已切换账号，不能把旧昵称写到新账号上。
    if (result.status !== 200 || request !== generation) return false;
    user.alias = value;
    alias.value = value;
    return true;
  }

  async function saveBio() {
    const current = profile.ownProfile.value;
    if (!current) return false;
    try {
      const result = await profile.saveOwnProfile({
        bio: bio.value,
        showCommunityTenure: current.showCommunityTenure ?? true,
        featuredAchievementKeys: current.featuredAchievementKeys,
        baseRevision: current.revision,
      });
      if (result) bio.value = result.bio;
      return Boolean(result);
    } catch (error) {
      const response = (error as AxiosError<{ data?: { code?: string } }>)?.response;
      if (response?.status !== 409 || response.data?.data?.code !== 'COMMUNITY_PROFILE_CONFLICT') throw error;
      // 读取最新版本与精选成就，保留这边写的，由用户选择后再保存。
      bioConflict.value = true;
      await loadCommunity();
      return !bioConflict.value;
    }
  }

  async function save() {
    if (busy.value || !editable.value || nameError.value || avatar.preparing.value || !dirty.value) return;
    const request = generation;
    const pending = [...changes.value];
    const saved: Field[] = [];
    const missed: Field[] = [];
    saving.value = true;
    try {
      for (const field of pending) {
        const write =
          field === 'name'
            ? saveName
            : field === 'bio'
              ? saveBio
              : field === 'avatar'
                ? avatar.save
                : () => appearance.apply(field);
        const ok = await write().catch(() => false);
        if (request !== generation) return;
        (ok ? saved : missed).push(field);
      }
    } finally {
      if (request === generation) saving.value = false;
    }
    if (saved.length) {
      recordOperation({ module: '个人资料', operation: `保存${saved.map((field) => OPERATION_NAMES[field]).join('、')}` });
      if (saved.includes('avatar')) void loadGrowthTasks(true);
      emit('saved');
    }
    // 简介冲突由保存条单独处理，不算保存失败。
    failure.value = {
      fields: missed.filter((field) => field !== 'bio' || !bioConflict.value),
      partial: saved.length > 0,
    };
    if (!missed.length) message.success(t('myInfo.saveSuccess'));
  }
  function revert() {
    alias.value = user.alias || '';
    bio.value = profile.ownProfile.value?.bio ?? '';
    avatar.reset();
    appearance.reset(appearance.changed.value);
    failure.value = { fields: [], partial: false };
  }

  async function loadCommunity(entry = false) {
    const request = generation;
    const keepDraft = bioConflict.value || bioChanged.value;
    try {
      const value = await profile.loadOwnProfile({ force: true, entryKey: entry ? resourceEntryKey(user) : undefined });
      if (!value || request !== generation) return;
      if (!keepDraft) bio.value = value.bio;
      else if (bio.value === value.bio) bioConflict.value = false;
    } catch {
      /* 社区资料读不到时，昵称、头像和装扮仍可编辑。 */
    }
  }

  // 未拥有的装扮：先说明缺什么，再给唯一的下一步。
  const lockedSlot = computed<AppearanceSlot | null>(() => {
    const locked = (slot: AppearanceSlot) =>
      appearance.trial.value[slot] !== appearance.equipped.value[slot] && !appearance.changed.value.includes(slot);
    if (tab.value !== 'avatar' && locked(tab.value)) return tab.value;
    // 其他分类还在试穿时，等手头的修改处理完再提示，名片上不会留下没说明的装扮。
    if (dirty.value) return null;
    return (['frame', 'background', 'bubble'] as const).find(locked) ?? null;
  });

  function lockedBar(slot: AppearanceSlot): SaveBarContent {
    const option = appearance.current(slot);
    const shop = appearance.shop.value;
    const cost = Number(option.item?.cost || 0);
    const content = (hint: string, primary?: SaveBarContent['primary']): SaveBarContent => ({
      title: option.name,
      hint,
      primary,
      secondary: { label: t('profileAppearance.action.cancelTrial'), run: () => appearance.reset([slot]) },
    });
    switch (appearance.access(option)) {
      case 'member':
        return content(t('profileAppearance.hint.member'), {
          label: t('profileAppearance.action.viewMembership'),
          tone: 'gold',
          run: () => leaveFor('/membership'),
        });
      case 'claimable':
        return content(t('profileAppearance.hint.claimable', { condition: appearance.condition(option) }), {
          label: t('profileAppearance.action.claimAndUse'),
          run: () => gain(slot),
        });
      case 'achievement': {
        const progress = appearance.progress(option);
        const condition = appearance.condition(option);
        return content(progress ? t('profileAppearance.hint.achievement', { condition, progress }) : condition, {
          label: t('growth.frameViewAchievement'),
          tone: 'soft',
          run: () => leaveFor('/growth?section=achievements'),
        });
      }
      case 'level':
        return content(
          t('profileAppearance.hint.level', { n: option.item?.minLevel ?? 0, current: shop?.level ?? 0 }),
          { label: t('profileAppearance.action.levelUp'), tone: 'soft', run: () => leaveFor('/growth') },
        );
      case 'shortfall':
        return content(
          t('profileAppearance.hint.shortfall', { n: (cost - Number(shop?.points || 0)).toLocaleString() }),
          { label: t('myInfo.earnPoints'), tone: 'soft', run: () => leaveFor('/growth?section=tasks') },
        );
      case 'redeem':
        return content(t('profileAppearance.hint.redeem'), {
          label: t('profileAppearance.action.redeemAndUse', { n: cost.toLocaleString() }),
          coin: true,
          run: () => confirmRedeem(slot),
        });
      default:
        return content(t('profileAppearance.hint.maintenance'));
    }
  }

  const bar = computed<SaveBarContent | null>(() => {
    if (isGuest.value)
      return {
        title: t('profileAppearance.guestTitle'),
        hint: t('profileAppearance.guestHint'),
        primary: { label: t('myInfo.loginToEdit'), run: () => (bookmark.isShowLogin = true) },
      };
    if (!editable.value) return { title: t('profileAppearance.readOnly') };
    if (bioConflict.value)
      return {
        warning: true,
        title: t('profileAppearance.conflictTitle'),
        hint: profile.ownError.value
          ? t('profileAppearance.bioLoadFailed')
          : t('profileAppearance.conflictLatest', {
              bio: profile.ownProfile.value?.bio || t('profileAppearance.emptyBio'),
            }),
        ...(profile.ownError.value
          ? { primary: { label: t('community.feed.retry'), run: loadCommunity } }
          : {
              secondary: { label: t('profileAppearance.action.keepMine'), run: () => resolveConflict(false) },
              primary: { label: t('profileAppearance.action.useLatest'), run: () => resolveConflict(true) },
            }),
      };
    if (lockedSlot.value) return lockedBar(lockedSlot.value);
    const secondary = { label: t('profileAppearance.action.revert'), run: revert };
    if (nameError.value)
      return {
        warning: true,
        title: nameError.value,
        secondary,
        primary: { label: t('myInfo.save'), run: save, disabled: true },
      };
    if (!dirty.value) return null;
    if (failed.value.length)
      return {
        warning: true,
        title: t('profileAppearance.saveFailed', { fields: fieldNames(failed.value) }),
        hint: t(failure.value.partial ? 'profileAppearance.saveFailedRest' : 'profileAppearance.saveFailedAll'),
        secondary,
        primary: { label: t('community.feed.retry'), run: save },
      };
    return {
      title: changeSummary.value,
      secondary,
      primary: { label: t('myInfo.save'), run: save, disabled: avatar.preparing.value },
    };
  });

  function resolveConflict(useLatest: boolean) {
    if (useLatest && profile.ownProfile.value) bio.value = profile.ownProfile.value.bio;
    bioConflict.value = false;
  }

  const changeSummary = computed(() => {
    const [field, ...rest] = changes.value;
    const summary = t('profileAppearance.changed', { fields: fieldNames(changes.value) });
    if (rest.length || field === 'name' || field === 'bio') return summary;
    if (field === 'avatar') {
      const builtin = BUILTIN_AVATARS.find((entry) => entry.id === avatar.selectedId.value);
      if (builtin) return t('profileAppearance.switched', { field: fieldNames([field]), name: t(builtin.nameKey) });
      return avatar.source.value
        ? t('profileAppearance.newAvatar')
        : t('profileAppearance.restored', { name: t('myInfo.defaultAvatar') });
    }
    const option = appearance.current(field);
    if (option.id) return t('profileAppearance.switched', { field: fieldNames([field]), name: option.name });
    return field === 'frame'
      ? t('profileAppearance.frameRemoved')
      : t('profileAppearance.restored', { name: option.name });
  });

  function confirmRedeem(slot: AppearanceSlot) {
    const { shop } = appearance;
    const option = appearance.current(slot);
    if (busy.value || !shop.value || !option.item) return;
    const request = generation;
    const cost = Number(option.item.cost || 0);
    const quote = { economyVersion: shop.value.economyVersion, expectedCost: cost };
    Alert.alert({
      title: t('profileAppearance.confirmTitle', { name: option.name }),
      content: t('profileAppearance.confirmContent', {
        n: cost.toLocaleString(),
        left: (shop.value.points - cost).toLocaleString(),
      }),
      okText: t('profileAppearance.action.confirmRedeem'),
      cancelText: t('common.cancel'),
      // 确认期间可能已关闭页面或换了选择，只兑换用户看到的这一件。
      onOk: () => {
        if (request === generation && appearance.trial.value[slot] === option.id) return gain(slot, quote);
      },
    });
  }

  async function gain(slot: AppearanceSlot, quote?: { economyVersion: string; expectedCost: number }) {
    if (busy.value || !editable.value) return;
    const request = generation;
    const { name } = appearance.current(slot);
    gaining.value = true;
    const result = await appearance.gain(slot, quote);
    if (request !== generation || result.status === 'stale') return;
    gaining.value = false;
    if (result.status === 'changed') return void message.warning(t('growth.economyCatalogChanged'));
    if (result.status === 'failed') return void message.error(result.message || t('growth.operationFailed'));
    const used = result.status === 'used';
    recordOperation({
      module: '个人资料',
      operation: `${quote ? '兑换' : '领取'}${OPERATION_NAMES[slot]}「${name}」${quote ? `（-${quote.expectedCost} 积分）` : ''}${used ? '并使用' : '，使用失败'}`,
    });
    if (used) {
      emit('saved');
      message.success(t(quote ? 'profileAppearance.redeemed' : 'profileAppearance.claimed', { name }));
    } else message.warning(t('profileAppearance.gainedNotUsed', { name }));
    void nextTick(() =>
      list.value?.querySelector('.is-selected')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }),
    );
  }

  // 离开保护。只是试穿未拥有的装扮不算修改。
  function requestClose(onStay = () => {}) {
    confirmLeave(() => emit('close'), onStay);
  }
  function leaveFor(path: string) {
    confirmLeave(() => emit('navigate', path));
  }
  function confirmLeave(leave: () => void, onStay?: () => void) {
    if (busy.value) return;
    if (!dirty.value) return leave();
    Alert.alert({
      title: t('profileAppearance.discardTitle'),
      content: t('profileAppearance.discardContent', { fields: fieldNames(changes.value) }),
      okText: t('community.feed.discardChanges'),
      cancelText: t('community.feed.continueEditing'),
      onOk: leave,
      onCancel: onStay,
    });
  }
  defineExpose({ requestClose, dirty, saving: busy });

  watch(
    () => [appearance.equipped.value.frame, appearance.equipped.value.background, appearance.shop.value] as const,
    ([frame, background, shop], _old, onCleanup) =>
      onCleanup(
        scheduleAppearancePrewarm({
          profileContext: true,
          frame,
          background,
          ownedFrames: shop?.frames?.filter((item) => item.owned).map((item) => item.id),
        }),
      ),
    { immediate: true },
  );
  watch(
    () => [user.id, user.role, user.adminContext],
    () => {
      generation++;
      saving.value = false;
      gaining.value = false;
      profile.closeProfile({ reset: true, clearIdentityCache: true });
      emit('close');
    },
    { flush: 'sync' },
  );
  onBeforeUnmount(() => {
    generation++;
    profile.closeProfile({ reset: true, clearIdentityCache: true });
  });

  void loadGrowth();
  void appearance.load('entry');
  if (!isGuest.value) void loadCommunity(true);
</script>

<style lang="less" scoped>
  .profile-editor {
    position: relative;
    flex: 1;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    color: var(--text-color);
    background: var(--background-color);
    font-size: var(--ui-font-14, 14px);
  }
  .profile-editor__main {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  .profile-editor__sheet {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    margin-top: calc(-1 * var(--ui-space-22, 22px));
    border-radius: 22px 22px 0 0;
    background: var(--background-color);
  }
  .profile-editor__toolbar {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    height: var(--ui-layout-64, 64px);
    padding: var(--ui-space-6, 6px) var(--ui-space-32, 32px) 0;
    box-sizing: border-box;
  }
  .profile-editor__tabs {
    gap: var(--ui-space-32, 32px);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
    :deep(.tab) {
      position: relative;
      height: var(--ui-control-48, 48px);
      padding: 0;
      font-size: var(--ui-font-16, 16px);
    }
    /* 选中时只画一小段短线，跟着自己的页签走，不用共享的整段下划线。 */
    :deep(.underline) {
      display: none;
    }
    :deep(.tab.is-active)::after {
      content: '';
      position: absolute;
      bottom: var(--ui-space-4, 4px);
      left: 50%;
      width: var(--ui-layout-22, 22px);
      /* ui-density-fixed: 选中横线的粗细，与全站页签一致。 */
      height: 3px;
      border-radius: 2px;
      background: var(--primary-color);
      transform: translateX(-50%);
    }
    :deep(.tab.is-active) .profile-editor__tab {
      font-weight: 650;
    }
    :deep(.tab:hover) {
      color: var(--text-color);
    }
  }
  /* 预留加粗后的宽度，切换时相邻页签不移动。 */
  .profile-editor__tab {
    display: grid;
    &::after {
      content: attr(data-label);
      height: 0;
      overflow: hidden;
      visibility: hidden;
      font-weight: 650;
    }
  }
  .profile-editor__toolbar .profile-editor__points.b_btn {
    flex: none;
    gap: var(--ui-space-6, 6px);
    padding-inline: var(--ui-space-12, 12px);
    border-radius: 999px;
    color: var(--text-color);
    background: var(--surface-panel-bg);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    > :deep(:first-child) {
      color: #d9922a;
    }
  }
  .profile-editor__list {
    flex: 1;
    min-height: 0;
    overflow: hidden auto;
    /* 底部留出保存条的高度，最后一行选项不会被挡住。 */
    padding: var(--ui-space-12, 12px) var(--ui-space-32, 32px) calc(var(--ui-layout-116, 116px) + env(safe-area-inset-bottom));
    :deep([aria-pressed]) {
      scroll-margin-block: var(--ui-space-24, 24px) var(--ui-layout-116, 116px);
    }
  }
  @media (min-width: 768px) and (max-height: 760px) {
    .profile-editor__toolbar {
      height: var(--ui-layout-56, 56px);
    }
  }
  @media (max-width: 767px) {
    .profile-editor__sheet {
      margin-top: calc(-1 * var(--ui-space-20, 20px));
      border-radius: 20px 20px 0 0;
    }
    .profile-editor__toolbar {
      height: var(--ui-layout-58, 58px);
      padding-inline: var(--ui-space-16, 16px);
    }
    .profile-editor__tabs {
      gap: var(--ui-space-22, 22px);
    }
    .profile-editor__list {
      padding: var(--ui-space-8, 8px) var(--ui-space-16, 16px) calc(var(--ui-layout-116, 116px) + env(safe-area-inset-bottom));
    }
  }
  /* 英文页签较长，窄屏上优先完整显示页签；积分在兑换时仍会说明。 */
  @media (max-width: 480px) {
    .profile-editor__toolbar .profile-editor__points.b_btn:lang(en) {
      display: none;
    }
  }
  @media (max-width: 350px) {
    .profile-editor__tabs {
      gap: var(--ui-space-16, 16px);
      :deep(.tab) {
        font-size: var(--ui-font-15, 15px);
      }
    }
    .profile-editor__toolbar .profile-editor__points.b_btn {
      display: none;
    }
  }
  /* 横屏手机高度放不下名片加选项，改为整页滚动，保存条仍固定在底部。 */
  @media (max-height: 520px) {
    .profile-editor__main {
      display: block;
      overflow-y: auto;
    }
    .profile-editor__list {
      overflow: visible;
    }
  }
</style>
