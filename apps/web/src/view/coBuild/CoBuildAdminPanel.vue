<template>
  <div class="co-build-admin-panel" :class="{ 'is-mobile': bookmark.isMobile }">
    <CoBuildMergePanel v-if="merging" :detail="detail" :disabled="disabled" :run="run" @close="merging = false" />
    <section v-else>
      <h3>{{ t(isPublished ? 'coBuild.admin.process' : 'coBuild.admin.review') }}</h3>
      <BRadio
        v-if="isPublished"
        v-model:value="draft.progress"
        variant="segment"
        class="co-build-admin-panel__progress"
        :options="progressOptions"
        :disabled="disabled"
        :aria-label="t('coBuild.admin.progressLabel')"
      />
      <label class="co-build-admin-panel__label" :for="replyId">{{ t('coBuild.admin.reply') }}</label>
      <BInput
        :id="replyId"
        v-model:value="draft.reply"
        type="textarea"
        :rows="2"
        :maxlength="4000"
        :readonly="disabled"
        :placeholder="t(isPublished ? 'coBuild.admin.replyPlaceholder' : 'coBuild.admin.reviewPlaceholder')"
      />
      <div v-if="isPublished && draft.progress === 'released'" class="co-build-admin-panel__link">
        <label :for="linkId">{{ t('coBuild.admin.releaseUrl') }}</label>
        <BInput :id="linkId" v-model:value="draft.releaseUrl" height="40px" :maxlength="500" :readonly="disabled" />
      </div>
      <div class="co-build-admin-panel__actions">
        <BActionMenu
          :items="moreItems"
          placement="top-left"
          :disabled="disabled"
          :aria-label="t('coBuild.admin.more')"
          @select="handleMore"
        >
          <BButton type="secondary" :disabled="disabled">
            {{ t('coBuild.admin.more') }}<SvgIcon :src="icon.noteTree.chevron" size="16" aria-hidden="true" />
          </BButton>
        </BActionMenu>
        <span class="co-build-admin-panel__notify">{{ notifyText }}</span>
        <BButton
          v-if="isPublished"
          type="primary"
          :loading="busy === 'save'"
          :disabled="disabled || !changed"
          @click="save"
          >{{ t('common.save') }}</BButton
        >
        <template v-else>
          <BButton
            v-if="detail.moderationStatus === 'pending_review'"
            type="secondary"
            :loading="busy === 'rejected'"
            :disabled="disabled"
            @click="review('rejected')"
            >{{ t('coBuild.admin.reject') }}</BButton
          >
          <BButton type="primary" :loading="busy === 'published'" :disabled="disabled" @click="review('published')">{{
            t('coBuild.admin.publish')
          }}</BButton>
        </template>
      </div>
    </section>
    <FeatureRequestFormModal v-model:visible="editing" mode="edit" :source="detail" @saved="emit('saved')" />
  </div>
</template>

<script setup lang="ts">
  import { computed, reactive, ref, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import {
    reviewFeatureRequest,
    updateFeatureRequestProgress,
    type FeatureRequestDetail,
    type FeatureRequestModerationStatus,
  } from '@/api/featureRequestApi';
  import BActionMenu from '@/components/base/BasicComponents/BActionMenu.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import Alert from '@/components/base/BasicComponents/BModal/Alert';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import type { ApiResponse } from '@/http/request';
  import { bookmarkStore } from '@/store';
  import CoBuildMergePanel from './CoBuildMergePanel.vue';
  import FeatureRequestFormModal from './FeatureRequestFormModal.vue';
  import type { CoBuildRun } from './coBuildActions';
  import { PROGRESS_KEYS } from './coBuildData';

  const CHANGELOG_PATH = '/updateLogs';
  const props = defineProps<{ detail: FeatureRequestDetail; disabled: boolean; run: CoBuildRun }>();
  /** 编辑弹窗自己保存，关闭后由页面重新读取。 */
  const emit = defineEmits<{ saved: [] }>();
  const { t } = useI18n();
  const bookmark = bookmarkStore();
  const replyId = useId();
  const linkId = useId();
  const merging = ref(false);
  const editing = ref(false);
  const busy = ref<'' | 'save' | FeatureRequestModerationStatus>('');

  // 状态、答复和链接写在一起、一次保存，关注的人只收到一次通知。
  const newDraft = () => ({
    progress: props.detail.progressStatus,
    reply: '',
    releaseUrl: props.detail.releaseUrl || (props.detail.progressStatus === 'released' ? '' : CHANGELOG_PATH),
  });
  const draft = reactive(newDraft());
  watch(
    () => props.detail.id,
    () => {
      Object.assign(draft, newDraft());
      merging.value = editing.value = false;
    },
  );

  const isPublished = computed(() => props.detail.moderationStatus === 'published');
  const progressOptions = computed(() =>
    PROGRESS_KEYS.map((value) => ({ value, label: t(`coBuild.status.${value}`) })),
  );
  const progressChanged = computed(() => draft.progress !== props.detail.progressStatus);
  const changed = computed(
    () =>
      progressChanged.value ||
      Boolean(draft.reply.trim()) ||
      (draft.progress === 'released' && draft.releaseUrl.trim() !== (props.detail.releaseUrl || '')),
  );
  const notifyText = computed(() => {
    const count = props.detail.followerCount || 0;
    const notifies = isPublished.value && count > 0 && (progressChanged.value || draft.reply.trim());
    return notifies ? t('coBuild.admin.notify', { count }, count) : '';
  });
  const moreItems = computed(() => [
    { key: 'edit', label: t('coBuild.admin.edit') },
    { key: 'merge', label: t('coBuild.admin.merge') },
    ...(isPublished.value ? [{ key: 'hide', label: t('coBuild.admin.hide'), danger: true }] : []),
  ]);

  async function submit(name: typeof busy.value, action: () => Promise<ApiResponse>, operation: string) {
    busy.value = name;
    const done = await props.run(props.detail.id, action, operation, t('coBuild.admin.saved'));
    busy.value = '';
    // 失败时保留写好的答复，成功后清空，避免重复发送。
    if (done) draft.reply = '';
  }
  function save() {
    const { id } = props.detail;
    const reply = draft.reply.trim();
    const change = {
      progressStatus: draft.progress,
      ...(reply ? { reply } : {}),
      ...(draft.progress === 'released' ? { releaseUrl: draft.releaseUrl.trim() } : {}),
    };
    return submit(
      'save',
      () => updateFeatureRequestProgress(id, change),
      progressChanged.value || !reply ? `更新建议进度为${change.progressStatus}` : '回复产品建议',
    );
  }
  function review(status: FeatureRequestModerationStatus) {
    const { id } = props.detail;
    const reply = draft.reply.trim();
    return submit(status, () => reviewFeatureRequest(id, status, reply), `审核建议为${status}`);
  }
  function handleMore(key: string) {
    if (key === 'edit') editing.value = true;
    else if (key === 'merge') merging.value = true;
    else
      Alert.alert({
        title: t('coBuild.admin.hideTitle'),
        content: t('coBuild.admin.hideConfirm'),
        okText: t('coBuild.admin.hide'),
        okType: 'danger',
        onOk: () => review('hidden'),
      });
  }
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  .co-build-admin-panel {
    margin-top: var(--ui-space-28, 28px);
    padding: var(--ui-space-18, 18px) var(--ui-space-18, 18px) var(--ui-space-16, 16px);
    border: 1px solid var(--workspace-border);
    border-radius: 16px;
    background: var(--workspace-canvas);
  }
  h3 {
    margin: 0 0 var(--ui-space-12, 12px);
    font-size: var(--ui-font-15, 15px);
    font-weight: var(--scene-strong);
    line-height: 1.6;
  }
  .co-build-admin-panel__progress.b-radio-options {
    display: flex;
    flex-wrap: wrap;
    width: 100%;
    margin-bottom: var(--ui-space-12, 12px);
    background: var(--workspace-hover);

    :deep(.b-radio-option.b_btn) {
      flex: 1 0 auto;
      width: auto;
      padding-inline: var(--ui-space-6, 6px);
    }
    :deep(.is-selected strong) {
      font-weight: var(--scene-strong);
    }
  }
  .co-build-admin-panel__label {
    .co-build-hidden-label();
  }
  .co-build-admin-panel :deep(.b-textarea) {
    display: block;
    border-radius: 12px;
    min-height: var(--ui-layout-72, 72px);
    padding: var(--ui-space-10, 10px) var(--ui-space-14, 14px) !important;
    resize: none;
    line-height: 1.7;
    word-break: normal;
  }
  .co-build-admin-panel__link {
    .co-build-field(12px);
    display: flex;
    align-items: center;
    margin-top: var(--ui-space-12, 12px);

    label {
      flex: none;
      padding-left: var(--ui-space-14, 14px);
      color: var(--workspace-muted);
      font-size: var(--ui-font-13, 13px);
    }
  }
  .co-build-admin-panel__actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-10, 10px);
    margin-top: var(--ui-space-12, 12px);

    .b_btn {
      gap: var(--ui-space-5, 5px);
      height: var(--ui-control-36, 36px);
      padding: 0 var(--ui-space-16, 16px);
      border-radius: 10px;
      font-weight: var(--scene-strong);
    }
  }
  .co-build-admin-panel__notify {
    flex: 1;
    min-width: 0;
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    text-align: right;
  }

  .co-build-admin-panel.is-mobile {
    margin-top: var(--ui-space-24, 24px);
    padding-inline: var(--ui-space-14, 14px);

    .co-build-admin-panel__actions .b_btn {
      height: var(--ui-control-44, 44px);
    }
  }
</style>
