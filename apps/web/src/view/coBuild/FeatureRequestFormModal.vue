<template>
  <BModal
    v-model:visible="visible"
    fullscreen-mobile
    :title="title"
    width="min(var(--ui-layout-600, 600px), 94vw)"
    modal-class="co-build-form-modal"
    content-class="co-build-form-content"
    :initial-focus="bookmark.isMobile ? ':scope' : 'input'"
    :mask-closable="!isEdit"
    :close-disabled="submitting"
    @close="close"
  >
    <template #mobileHeader="{ close: requestClose }">
      <MobilePageHeader class="co-build-form__header" :title="title" :back-disabled="submitting" @back="requestClose" />
    </template>
    <form :id="formId" class="co-build-form" :class="{ 'is-mobile': bookmark.isMobile }" @submit.prevent="submit">
      <p class="co-build-form__intro">
        {{ t(`coBuild.form.${isEdit ? 'editIntro' : mode === 'plan' ? 'planIntro' : 'intro'}`) }}
        <BButton v-if="mode === 'user'" type="text" size="inline" trailing-chevron @click="openFeedback">{{
          t('coBuild.form.feedbackLink')
        }}</BButton>
      </p>
      <div class="co-build-form__label">
        <label :for="titleId">{{ t('coBuild.form.titleLabel') }}</label>
        <span :class="{ 'is-shown': tooShort(form.title, TITLE_MIN) }">{{
          t('coBuild.form.minLength', { count: TITLE_MIN })
        }}</span>
      </div>
      <BInput
        :id="titleId"
        v-model:value="form.title"
        height="42px"
        :maxlength="160"
        :disabled="submitting"
        :placeholder="t('coBuild.form.titlePlaceholder')"
      />
      <div class="co-build-form__label">
        <label :for="contentId">{{ t('coBuild.form.contentLabel') }}</label>
        <span :class="{ 'is-shown': tooShort(form.content, CONTENT_MIN) }">{{
          t('coBuild.form.minLength', { count: CONTENT_MIN })
        }}</span>
      </div>
      <BInput
        :id="contentId"
        v-model:value="form.content"
        type="textarea"
        :rows="isEdit ? 10 : 5"
        :maxlength="6000"
        :disabled="submitting"
        :placeholder="t('coBuild.form.contentPlaceholder')"
      />
      <div class="co-build-form__label">
        <span>{{ t('coBuild.form.categoryLabel') }}</span>
      </div>
      <BRadio
        v-model:value="form.category"
        variant="card"
        class="co-build-form__categories"
        :options="categoryOptions"
        :disabled="submitting"
        :aria-label="t('coBuild.form.categoryLabel')"
      />
    </form>
    <template #footer>
      <footer class="co-build-form__footer" :class="{ 'is-mobile': bookmark.isMobile }">
        <BCheckbox v-if="mode === 'user'" v-model="form.showIdentity" :disabled="submitting">{{
          t('coBuild.form.showIdentity')
        }}</BCheckbox>
        <BButton type="primary" native-type="submit" :form="formId" :loading="submitting" :disabled="!canSubmit">{{
          t(isEdit ? 'common.save' : mode === 'plan' ? 'coBuild.form.publish' : 'coBuild.form.submit')
        }}</BButton>
      </footer>
    </template>
  </BModal>
</template>

<script lang="ts">
  import { reactive } from 'vue';
  import type { FeatureRequestCategory } from '@/api/featureRequestApi';

  const emptyDraft = () => ({
    title: '',
    content: '',
    category: 'experience' as FeatureRequestCategory,
    showIdentity: true,
  });
  // 只存在内存里：关闭或离开页面后再打开仍在，提交、刷新或换账号后不保留。
  const draft = reactive(emptyDraft());
  let draftOwner = '';
</script>

<script setup lang="ts">
  import { computed, ref, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import {
    createFeatureRequest,
    createOfficialFeatureRequest,
    editFeatureRequest,
    type FeatureRequestItem,
  } from '@/api/featureRequestApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import { bookmarkStore, useUserStore } from '@/store';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';
  import { logCoBuild, showRejection } from './coBuildActions';
  import { CATEGORY_KEYS } from './coBuildData';

  const TITLE_MIN = 4;
  const CONTENT_MIN = 10;
  const props = defineProps<{
    /** 用户提建议、开发者发布规划，或开发者编辑已有内容。 */
    mode: 'user' | 'plan' | 'edit';
    source?: FeatureRequestItem;
    initialTitle?: string;
  }>();
  const emit = defineEmits<{ saved: [] }>();
  const visible = defineModel<boolean>('visible', { required: true });
  const { t } = useI18n();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const formId = useId();
  const titleId = useId();
  const contentId = useId();
  const submitting = ref(false);
  const editing = reactive(emptyDraft());

  const isEdit = computed(() => props.mode === 'edit');
  const form = computed(() => (isEdit.value ? editing : draft));
  const title = computed(() => {
    if (isEdit.value) return t('coBuild.form.editTitle');
    return t(props.mode === 'plan' ? 'coBuild.publishPlan' : 'coBuild.submit');
  });
  const categoryOptions = computed(() =>
    CATEGORY_KEYS.map((value) => ({ value, label: t(`coBuild.category.${value}`) })),
  );
  const tooShort = (value: string, minimum: number) => value.trim().length > 0 && value.trim().length < minimum;
  const canSubmit = computed(
    () => form.value.title.trim().length >= TITLE_MIN && form.value.content.trim().length >= CONTENT_MIN,
  );

  watch(
    visible,
    (open) => {
      if (!open) return;
      if (draftOwner !== user.id) Object.assign(draft, emptyDraft());
      draftOwner = user.id;
      if (!isEdit.value && props.initialTitle && !draft.title.trim() && !draft.content.trim()) {
        draft.title = props.initialTitle;
      }
      if (props.source) {
        const { title: sourceTitle, content, category } = props.source;
        Object.assign(editing, { title: sourceTitle, content, category });
      }
    },
    { immediate: true },
  );

  function close() {
    visible.value = false;
    if (!isEdit.value && (draft.title.trim() || draft.content.trim())) {
      const content = t('coBuild.form.draftKept');
      if (bookmark.isMobile) message.open({ type: 'info', content, placement: 'top' });
      else message.info(content);
    }
  }
  const openFeedback = () => closeCurrentMobileOverlayThen(close, () => router.push('/opinions'));

  async function submit() {
    if (!canSubmit.value || submitting.value) return;
    const account = user.id;
    const { showIdentity, category } = form.value;
    const payload = { title: form.value.title.trim(), content: form.value.content.trim(), category };
    submitting.value = true;
    try {
      const res = await (isEdit.value
        ? editFeatureRequest(props.source!.id, payload)
        : props.mode === 'plan'
          ? createOfficialFeatureRequest(payload)
          : createFeatureRequest({ ...payload, showIdentity }));
      if (res?.status !== 200 || user.id !== account) return;
      if (isEdit.value) logCoBuild('编辑建议公开内容');
      else logCoBuild(props.mode === 'plan' ? '发布官方规划' : '提交产品建议', payload.title);
      const feedback = t(
        isEdit.value ? 'coBuild.admin.saved' : `coBuild.form.${props.mode === 'plan' ? 'published' : 'submitted'}`,
      );
      if (bookmark.isMobile) message.open({ type: 'success', content: feedback, placement: 'top' });
      else message.success(feedback);
      if (!isEdit.value) Object.assign(draft, emptyDraft());
      await closeCurrentMobileOverlayThen(
        () => (visible.value = false),
        () => emit('saved'),
      );
    } catch (error) {
      // 失败时保留内容，可以直接重试。
      showRejection(error);
    } finally {
      submitting.value = false;
    }
  }
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  // 弹窗在页面之外渲染，单独取一次共用字重。
  .co-build-form,
  .co-build-form__footer {
    .scene-strong();
  }
  .co-build-form__header {
    width: 100%;
  }
  .co-build-form__intro {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--ui-space-8, 8px);
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-13, 13px);
    line-height: var(--ui-layout-28, 28px);
  }
  // 按钮和勾选框自带 4px 内边距，向外收回，文字才与输入框左缘对齐。
  .co-build-form__intro .b_btn {
    margin-inline: calc(0px - var(--ui-space-4, 4px));
    font-weight: var(--scene-strong);
  }
  .co-build-form__label {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    margin: var(--ui-space-18, 18px) 0 var(--ui-space-8, 8px);
    font-weight: var(--scene-strong);
    line-height: 1.6;
  }
  // 字数提示一直占着位置，出现时下方不移动。
  .co-build-form__label > span:nth-child(2) {
    flex: none;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    font-weight: 400;
  }
  .co-build-form__label > span:nth-child(2):not(.is-shown) {
    visibility: hidden;
  }
  .co-build-form :deep(.b-input),
  .co-build-form :deep(.b-textarea) {
    border-radius: 12px;
  }
  .co-build-form :deep(.b-textarea) {
    display: block;
    min-height: var(--ui-layout-112, 112px);
    padding-block: var(--ui-space-9, 9px);
    resize: none;
    line-height: 1.7;
    word-break: normal;
  }
  // 七个短选项排成一行可换行的按钮，选中靠描边和底色区分，不再占一个圆点。
  .co-build-form__categories.b-radio-options {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-8, 8px);
  }
  .co-build-form__categories :deep(.b-radio-option.b_btn) {
    align-items: center;
    width: auto;
    min-height: 0;
    height: var(--ui-control-34, 34px);
    padding: 0 var(--ui-space-13, 13px);
    border-color: var(--surface-border-color);
    border-radius: 10px;
    font-size: var(--ui-font-13, 13px);
  }
  .co-build-form__categories :deep(.b-radio-option strong) {
    font-weight: inherit;
  }
  .co-build-form__categories :deep(.b-radio-option.b_btn.is-selected) {
    border-color: var(--primary-color);
    outline: 1px solid var(--primary-color);
    outline-offset: -1px;
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .co-build-form__categories :deep(.b-radio-option__indicator) {
    display: none;
  }
  .co-build-form__footer {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-18, 18px) var(--ui-space-28, 28px) var(--ui-space-24, 24px);
    font-size: var(--ui-font-13, 13px);
  }
  .co-build-form__footer .b-checkbox {
    margin-left: calc(0px - var(--ui-space-4, 4px));
  }
  .co-build-form__footer .b_btn {
    height: var(--ui-control-42, 42px);
    min-width: var(--ui-layout-112, 112px);
    margin-left: auto;
    border-radius: 12px;
    font-size: var(--ui-font-15, 15px);
    font-weight: var(--scene-strong);
  }

  .co-build-form.is-mobile .co-build-form__categories :deep(.b-radio-option.b_btn) {
    height: var(--ui-control-44, 44px);
    padding: 0 var(--ui-space-15, 15px);
  }
  .co-build-form__footer.is-mobile {
    flex-direction: column;
    align-items: stretch;
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px)
      calc(var(--ui-space-12, 12px) + env(safe-area-inset-bottom));
    border-top: 1px solid var(--surface-divider-color);
  }
  .co-build-form__footer.is-mobile .b_btn {
    width: 100%;
    height: var(--ui-control-46, 46px);
    margin: 0;
  }
</style>

<style lang="less">
  // 弹窗外壳由 BModal 渲染，不带本组件的 scoped 标记。
  .modal-view.co-build-form-modal {
    border-radius: 20px;
    background: var(--workspace-content);
    font-size: var(--ui-font-14, 14px);

    &:not(.is-mobile-fullscreen) .modal-header {
      padding: var(--ui-space-20, 20px) var(--ui-space-24, 24px) 0 var(--ui-space-28, 28px);
      border-bottom: 0;
    }
    .modal-title {
      font-size: var(--ui-font-19, 19px);
      font-weight: 700;
    }
    .modal-content.co-build-form-content {
      padding: var(--ui-space-2, 2px) var(--ui-space-28, 28px) var(--ui-space-6, 6px);
    }
    &.is-mobile-fullscreen {
      border-radius: 0;
    }
    &.is-mobile-fullscreen .modal-content.co-build-form-content {
      overflow: auto;
      padding: var(--ui-space-4, 4px) var(--ui-space-16, 16px) var(--ui-space-16, 16px);
    }
  }
</style>
