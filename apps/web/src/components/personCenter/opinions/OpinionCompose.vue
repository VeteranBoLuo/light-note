<template>
  <form
    class="opinion-compose"
    :class="{ 'is-mobile': bookmark.isMobile, 'is-compact': bookmark.isTablet, 'is-guest': isGuest }"
    @submit.prevent="submit"
  >
    <section class="opinion-kind-section">
      <h2 class="opinion-title">{{ t('personCenter.opinions.kindLabel') }}</h2>
      <BRadio
        v-model:value="draft.type"
        class="opinion-kinds"
        variant="card"
        :options="kindOptions"
        :aria-label="t('personCenter.opinions.kindLabel')"
        :disabled="submitting"
      >
        <template #prefix="{ value }">
          <span class="opinion-kind-icon" :class="`is-${kindOf(value).key}`">
            <SvgIcon :src="kindOf(value).icon" size="21" />
          </span>
        </template>
      </BRadio>
      <div class="opinion-expand opinion-tip-area" :class="{ 'is-open': draft.type === IDEA }">
        <p class="opinion-tip">
          <span>{{ t('personCenter.opinions.coBuildTip') }}</span>
          <BButton type="text" size="inline" trailing-chevron @click="router.push('/co-build')">{{
            t('personCenter.opinions.coBuildLink')
          }}</BButton>
        </p>
      </div>
    </section>

    <section class="opinion-detail">
      <label class="opinion-title" :for="contentId">{{ t('personCenter.opinions.contentLabel') }}</label>
      <div
        class="opinion-editor"
        :class="{ 'is-focused': focused, 'is-dragover': dragging }"
        @paste="handlePaste"
        @dragenter.prevent="dragging = !submitting"
        @dragover.prevent="dragging = !submitting"
        @dragleave.prevent="handleDragLeave"
        @drop.prevent="handleDrop"
      >
        <BInput
          :id="contentId"
          v-model:value="draft.content"
          class="opinion-content-input"
          type="textarea"
          :rows="bookmark.isMobile ? 5 : 2"
          :maxlength="OPINION_CONTENT_MAX_LENGTH"
          :disabled="submitting"
          :aria-describedby="countId"
          :placeholder="t(`personCenter.opinions.placeholders.${kindOf(draft.type).key}`)"
          @focus="focused = true"
          @focusout="focused = false"
        />
        <div
          v-if="draft.images.length"
          class="opinion-images"
          role="group"
          :aria-label="t('personCenter.opinions.feedbackImages')"
        >
          <div v-for="(item, index) in draft.images" :key="item.id" class="opinion-image">
            <BButton
              class="opinion-image__preview"
              :aria-label="`${t('common.preview')} ${index + 1}`"
              @click="bookmark.refreshViewer(item.src)"
            >
              <img :src="item.src" alt="" />
            </BButton>
            <BButton
              class="opinion-image__remove"
              icon-only
              :disabled="submitting"
              :aria-label="`${t('personCenter.opinions.removeImage')} ${index + 1}`"
              @click="draft.images.splice(index, 1)"
            >
              <SvgIcon :src="icon.common.close" size="12" />
            </BButton>
          </div>
        </div>
        <div ref="toolbarRef" class="opinion-toolbar">
          <BUpload
            ref="uploadRef"
            multiple
            accept="image/*"
            :disabled="submitting"
            triggerless
            @change="uploadImages"
          />
          <BButton
            type="ghost"
            class="opinion-add-image"
            :disabled="submitting || !remaining"
            @click="uploadRef?.open()"
          >
            <SvgIcon :src="icon.toolbox.image" size="19" />{{ t('personCenter.opinions.addImage') }}
          </BButton>
          <span class="opinion-hint">{{ imageHint }}</span>
          <span :id="countId" class="opinion-count">
            <template v-if="tooShort"
              >{{ t('personCenter.opinions.minLength', { count: OPINION_CONTENT_MIN_LENGTH }) }} ·
            </template>
            {{ draft.content.length }} / {{ OPINION_CONTENT_MAX_LENGTH }}
          </span>
        </div>
      </div>
    </section>

    <div v-if="bookmark.isMobile && !isGuest" class="opinion-under">
      <span class="opinion-hint">{{ t('personCenter.opinions.mobileReplyHint') }}</span>
      <BButton
        type="text"
        class="opinion-contact-toggle"
        :disabled="submitting"
        :aria-expanded="draft.showContact"
        :aria-controls="contactId"
        @click="toggleContact"
        >{{ contactToggleLabel }}</BButton
      >
    </div>

    <div class="opinion-expand" :class="{ 'is-open': isGuest || draft.showContact }">
      <div :id="contactId" ref="contactRef" class="opinion-contact">
        <div class="opinion-contact__head">
          <label class="opinion-title" :for="contactInputId">{{ t('personCenter.opinions.contactInfo') }}</label>
          <BButton
            v-if="!isGuest && hasContact"
            type="text"
            class="opinion-contact-remove"
            :disabled="submitting"
            @click="removeContact"
            >{{ t('personCenter.opinions.removeContact') }}</BButton
          >
          <span v-else class="opinion-hint">{{ t('personCenter.opinions.optional') }}</span>
        </div>
        <p v-if="isGuest" class="opinion-hint">{{ t('personCenter.opinions.guestContactHint') }}</p>
        <BInput
          :id="contactInputId"
          ref="contactInput"
          v-model:value="draft.phone"
          height="42px"
          :maxlength="100"
          :disabled="submitting"
          :placeholder="t('personCenter.opinions.contactPlaceholder')"
        />
      </div>
    </div>

    <MobileStickyActionBar v-if="bookmark.isMobile" class="opinion-mobile-actions" :above-navigation="false">
      <BButton type="primary" native-type="submit" :loading="submitting" :disabled="!canSubmit">
        <SvgIcon v-if="!submitting" :src="icon.opinion.send" size="17" />{{ t('personCenter.opinions.submitFeedback') }}
      </BButton>
    </MobileStickyActionBar>
    <footer v-else class="opinion-footer">
      <BButton
        v-if="!isGuest"
        type="text"
        class="opinion-contact-toggle"
        :disabled="submitting"
        :aria-expanded="draft.showContact"
        :aria-controls="contactId"
        @click="toggleContact"
        >{{ contactToggleLabel }}</BButton
      >
      <BButton
        type="primary"
        size="large"
        native-type="submit"
        class="opinion-submit"
        :loading="submitting"
        :disabled="!canSubmit"
      >
        <SvgIcon v-if="!submitting" :src="icon.opinion.send" size="17" />{{ t('personCenter.opinions.submitFeedback') }}
      </BButton>
    </footer>
  </form>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref, useId, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import { OPINION_CONTENT_MAX_LENGTH, OPINION_CONTENT_MIN_LENGTH } from '@lightnote/shared';
  import opinionApi from '@/api/opinionApi';
  import { recordOperation } from '@/api/commonApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import BRadio from '@/components/base/BasicComponents/BRadio.vue';
  import BUpload from '@/components/base/BasicComponents/BUpload.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import MobileStickyActionBar from '@/components/mobile/MobileStickyActionBar.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { bookmarkStore, useUserStore } from '@/store';
  import { claimOpinionDraft, resetOpinionDraft } from './opinionDraft';
  import { OPINION_KINDS } from './opinionTypes';

  const props = defineProps<{ isGuest: boolean }>();
  const emit = defineEmits<{ submitted: [] }>();
  const MAX_IMAGES = 3;
  const IDEA = OPINION_KINDS.find((item) => item.key === 'idea')!.value;

  const { t } = useI18n();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const user = useUserStore();
  const contentId = useId();
  const countId = useId();
  const contactId = useId();
  const contactInputId = useId();
  const contactRef = ref<HTMLElement | null>(null);
  const contactInput = ref<InstanceType<typeof BInput> | null>(null);
  const toolbarRef = ref<HTMLElement | null>(null);
  const uploadRef = ref<InstanceType<typeof BUpload> | null>(null);
  const focused = ref(false);
  const dragging = ref(false);
  const submitting = ref(false);
  const draft = claimOpinionDraft(user.id, props.isGuest);

  const kindOf = (value: string | number) => OPINION_KINDS.find((item) => item.value === value) || OPINION_KINDS[0];
  const kindOptions = computed(() =>
    OPINION_KINDS.map(({ key, value }) => ({
      value,
      label: t(`personCenter.opinions.kinds.${key}`),
      description: bookmark.isMobile || bookmark.isTablet ? undefined : t(`personCenter.opinions.kindDesc.${key}`),
    })),
  );
  const contentLength = computed(() => draft.content.trim().length);
  const tooShort = computed(() => contentLength.value > 0 && contentLength.value < OPINION_CONTENT_MIN_LENGTH);
  const canSubmit = computed(() => contentLength.value >= OPINION_CONTENT_MIN_LENGTH && !submitting.value);
  const remaining = computed(() => Math.max(0, MAX_IMAGES - draft.images.length));
  const imageHint = computed(() => {
    if (!remaining.value) return t('personCenter.opinions.imageFull', { count: MAX_IMAGES });
    if (draft.images.length) return t('personCenter.opinions.imageRemaining', { count: remaining.value });
    return t(`personCenter.opinions.${bookmark.isMobile ? 'imageLimit' : 'pasteHint'}`, { count: MAX_IMAGES });
  });
  const hasContact = computed(() => Boolean(draft.phone.trim()));
  const contactToggleLabel = computed(() => {
    if (draft.showContact) return t('personCenter.opinions.hideContact');
    if (hasContact.value) return t('personCenter.opinions.editContact');
    return t('personCenter.opinions.addContact');
  });

  function removeContact() {
    draft.phone = '';
    contactInput.value?.focus();
  }

  function toggleContact() {
    draft.showContact = !draft.showContact;
    if (!draft.showContact) return;
    void nextTick(() => contactInput.value?.focus());
    // 等展开过渡结束再滚动，避免输入框停在固定提交栏后面。
    window.setTimeout(() => {
      if (draft.showContact) contactRef.value?.scrollIntoView({ block: 'nearest' });
    }, 220);
  }

  watch([() => user.id, () => props.isGuest], ([userId, isGuest]) => claimOpinionDraft(userId, isGuest));

  // 页面重新打开时可能带着已保留的截图，编号从现有最大值之后继续。
  let nextImageId = Math.max(0, ...draft.images.map((item) => item.id)) + 1;
  function addImages(sources: string[]) {
    if (submitting.value) return;
    const accepted = sources.filter(Boolean).slice(0, remaining.value);
    draft.images.push(...accepted.map((src) => ({ id: nextImageId++, src })));
    if (accepted.length) void nextTick(() => toolbarRef.value?.scrollIntoView({ block: 'nearest' }));
    if (accepted.length < sources.length) {
      message.warning(t('personCenter.opinions.imageFull', { count: MAX_IMAGES }));
    }
  }

  function uploadImages(files: { file?: string }[]) {
    const sources = files.map((item) => item.file).filter((src): src is string => typeof src === 'string');
    if (sources.length) addImages(sources);
    else message.warning(t('personCenter.opinions.pasteImageOnly'));
  }

  function readImage(file: File) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  async function addFiles(files: File[]) {
    const images = files.filter((file) => file.type.startsWith('image/'));
    if (!images.length) {
      message.warning(t('personCenter.opinions.pasteImageOnly'));
      return;
    }
    const userId = user.id;
    const sources = await Promise.all(images.map((file) => readImage(file).catch(() => '')));
    if (user.id === userId) addImages(sources);
  }

  function handlePaste(event: ClipboardEvent) {
    const files = Array.from(event.clipboardData?.files || []);
    // 从表格等软件复制时会同时带有文字和图片，此时按文字粘贴。
    if (!files.length || event.clipboardData?.getData('text/plain')) return;
    event.preventDefault();
    void addFiles(files);
  }

  function handleDragLeave(event: DragEvent) {
    const area = event.currentTarget as HTMLElement;
    if (!area.contains(event.relatedTarget as Node | null)) dragging.value = false;
  }

  function handleDrop(event: DragEvent) {
    dragging.value = false;
    const files = Array.from(event.dataTransfer?.files || []);
    if (files.length && !submitting.value) void addFiles(files);
  }

  async function submit() {
    if (!canSubmit.value) return;
    const userId = user.id;
    submitting.value = true;
    try {
      const res = await opinionApi.createOpinion({
        type: draft.type,
        content: draft.content.trim(),
        phone: draft.phone.trim(),
        imgArray: JSON.stringify(draft.images.map((item) => item.src)),
      });
      if (res.status !== 200 || user.id !== userId) return;
      recordOperation({
        module: t('personCenter.opinions.feedbackModule'),
        operation: `${t('personCenter.opinions.submitFeedback')}成功`,
      });
      message.success(t('personCenter.opinions.submitted'));
      resetOpinionDraft();
      emit('submitted');
    } catch {
      // 请求层已展示错误；失败保留正文、截图和联系方式，允许重试。
    } finally {
      submitting.value = false;
    }
  }
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/workspace-surfaces.less';
  @import (reference) './opinionShared.less';

  .opinion-compose {
    .opinion-kind-icons();
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    min-width: 0;
  }
  .opinion-title {
    display: block;
    margin: 0 0 var(--ui-space-12, 12px);
    font-size: var(--ui-font-16, 16px);
    font-weight: var(--scene-strong);
    line-height: 1.5;
  }
  .opinion-hint,
  .opinion-count {
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.5;
  }

  // 提示放在标题右侧的空位，切换类型时下方内容不移动；手机宽度不够，改到卡片下面展开。
  .opinion-kind-section {
    display: grid;
    flex: none;
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-areas: 'title tip' 'kinds kinds';
    column-gap: var(--ui-space-16, 16px);
  }
  .opinion-kind-section > .opinion-title {
    grid-area: title;
  }
  .opinion-kinds.b-radio-options {
    grid-area: kinds;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ui-space-12, 12px);
  }
  .opinion-kinds :deep(.b-radio-option.b_btn) {
    position: relative;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-12, 12px) var(--ui-space-14, 14px);
    border-color: var(--workspace-border);
    border-radius: 14px;
  }
  .opinion-kinds :deep(.b-radio-option.b_btn.is-selected) {
    border-color: var(--primary-color);
  }
  html:not(.light-note-mobile-rendering) .opinion-kinds.is-card :deep(.b-radio-option.b_btn.is-selected) {
    background: color-mix(in srgb, var(--workspace-purple-selected) 65%, var(--workspace-content));
  }
  .opinion-kinds :deep(.is-selected strong) {
    color: var(--workspace-purple-text);
  }
  .opinion-kinds :deep(.b-radio-option__body) {
    gap: 0;
  }
  // 选中标记放在右上角，不占用标题宽度；未选中时靠描边区分。
  .opinion-kinds :deep(.b-radio-option__indicator) {
    position: absolute;
    top: var(--ui-space-8, 8px);
    right: var(--ui-space-8, 8px);
    display: grid;
    place-items: center;
    visibility: hidden;
  }
  .opinion-kinds :deep(.is-selected .b-radio-option__indicator) {
    border: 0;
    background: var(--button-primary-bg);
    visibility: visible;
  }
  .opinion-kinds :deep(.b-radio-option__indicator::after) {
    content: '';
    width: 30%;
    height: 55%;
    margin-top: -12%;
    border: solid #fff;
    border-width: 0 1.5px 1.5px 0;
    transform: rotate(45deg);
  }

  // 展开与收起沿高度方向过渡，收起后不可聚焦。
  .opinion-expand {
    display: grid;
    flex: none;
    grid-template-rows: 0fr;
    visibility: hidden;
    transition:
      grid-template-rows 0.2s ease,
      visibility 0.2s;
  }
  .opinion-expand.is-open {
    grid-template-rows: 1fr;
    visibility: visible;
  }
  .opinion-expand > * {
    min-height: 0;
    overflow: hidden;
  }
  .opinion-tip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: var(--ui-space-6, 6px);
    margin: 0;
    color: var(--workspace-muted);
    font-size: var(--ui-font-13, 13px);
    line-height: var(--ui-layout-24, 24px);
  }
  .opinion-tip .b_btn {
    height: var(--ui-layout-24, 24px);
    min-height: 0;
    padding: 0;
    font-size: inherit;
    line-height: inherit;
  }

  .opinion-tip-area {
    grid-area: tip;
    align-self: start;
    justify-self: end;
    margin-right: calc(0px - var(--ui-space-4, 4px));
  }

  .opinion-detail {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    margin-top: var(--ui-space-20, 20px);
  }
  .opinion-editor {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    border: 1px solid var(--bl-input-border-color);
    border-radius: 14px;
    background: var(--bl-input-bg-color);
    transition:
      background-color 0.18s ease,
      border-color 0.18s ease,
      box-shadow 0.18s ease;
  }
  .opinion-editor.is-focused,
  .opinion-editor.is-dragover {
    border-color: var(--bl-input-focus-border-color);
    outline: 1px solid var(--bl-input-focus-border-color);
    outline-offset: -1px;
    background: var(--bl-input-focus-bg-color);
    box-shadow: var(--bl-input-focus-shadow);
  }
  .opinion-editor.is-dragover {
    background: var(--workspace-purple-selected);
  }
  .opinion-content-input {
    display: flex;
    flex: 1 0 auto;
    box-sizing: border-box;
    padding: 0 var(--ui-space-6, 6px);
  }
  .opinion-content-input :deep(.b-textarea) {
    .workspace-bare-input();
    flex: 1;
    min-height: var(--ui-layout-76, 76px);
    padding-block: var(--ui-space-14, 14px) var(--ui-space-8, 8px);
    resize: none;
    font-size: var(--ui-font-15, 15px);
    line-height: 1.75;
    word-break: normal;
  }
  .opinion-images {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-14, 14px);
    padding: var(--ui-space-8, 8px) var(--ui-space-18, 18px) var(--ui-space-4, 4px);
  }
  .opinion-image {
    position: relative;
  }
  .opinion-image__preview.b_btn {
    .opinion-thumbnail();
  }
  .opinion-image__preview img {
    .opinion-thumbnail-image();
  }
  // 视觉尺寸 20px，点击区域保持 44px。
  .opinion-image__remove.b_btn {
    position: absolute;
    top: calc(0px - var(--ui-space-18, 18px));
    right: calc(0px - var(--ui-space-18, 18px));
    width: var(--ui-layout-44, 44px);
    height: var(--ui-layout-44, 44px);
    padding: 0;
    color: var(--workspace-content);
    background: transparent;
  }
  .opinion-image__remove::before {
    content: '';
    position: absolute;
    inset: var(--ui-space-12, 12px);
    border-radius: 50%;
    background: var(--text-color);
  }
  .opinion-image__remove :deep(.btn-icon),
  .opinion-image__remove :deep(svg) {
    position: relative;
  }
  .opinion-toolbar {
    scroll-margin-bottom: var(--ui-layout-80, 80px);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-4, 4px) var(--ui-space-6, 6px);
    padding: var(--ui-space-6, 6px) var(--ui-space-18, 18px) var(--ui-space-8, 8px) var(--ui-space-8, 8px);
  }
  .opinion-add-image.b_btn {
    gap: var(--ui-space-7, 7px);
    height: var(--ui-control-34, 34px);
    padding: 0 var(--ui-space-10, 10px);
    color: var(--text-color);
  }
  .opinion-count {
    margin-left: auto;
    font-variant-numeric: tabular-nums;
  }

  .opinion-contact {
    padding: 0 var(--ui-space-2, 2px);
    margin: 0 calc(0px - var(--ui-space-2, 2px));
    scroll-margin-bottom: var(--ui-layout-104, 104px);
  }
  .opinion-contact__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: var(--ui-control-32, 32px);
    padding-top: var(--ui-space-8, 8px);
    padding-bottom: var(--ui-space-6, 6px);
  }
  .opinion-contact__head .opinion-title {
    margin-bottom: 0;
  }
  .opinion-contact-remove.b_btn {
    padding-right: 0;
    font-size: var(--ui-font-13, 13px);
  }
  .opinion-contact > p {
    margin: 0 0 var(--ui-space-8, 8px);
  }
  .opinion-contact :deep(.b-input) {
    margin-bottom: var(--ui-space-2, 2px);
    border-radius: 12px;
  }
  .opinion-footer {
    position: sticky;
    bottom: 0;
    z-index: 1;
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-16, 16px) 0 var(--ui-space-24, 24px);
    background: var(--workspace-content);
  }
  .opinion-contact-toggle.b_btn {
    font-size: var(--ui-font-13, 13px);
    font-weight: var(--scene-strong);
  }
  .opinion-submit.b_btn {
    gap: var(--ui-space-8, 8px);
    min-width: var(--ui-layout-132, 132px);
    margin-left: auto;
    border-radius: 12px;
    font-size: var(--ui-font-15, 15px);
    font-weight: var(--scene-strong);
  }

  .is-compact .opinion-tip span {
    display: none;
  }
  .opinion-footer .opinion-contact-toggle.b_btn {
    margin-left: calc(0px - var(--ui-space-10, 10px));
  }
  .is-compact .opinion-kinds :deep(.b-radio-option.b_btn) {
    gap: var(--ui-space-8, 8px);
    padding: var(--ui-space-10, 10px) var(--ui-space-6, 6px);
  }
  // 窄卡片里标题会顶到右上角，选中标记改为骑在卡片角上。
  .is-compact .opinion-kinds :deep(.b-radio-option__indicator) {
    top: calc(0px - var(--ui-space-6, 6px));
    right: calc(0px - var(--ui-space-6, 6px));
  }
  .is-compact :deep(.opinion-kind-icon) {
    width: var(--ui-layout-32, 32px);
    height: var(--ui-layout-32, 32px);
    border-radius: 10px;
  }

  @media (max-height: 800px) {
    // 矮窗口预留附件空间，添加和删除截图时不移动类型卡和提交按钮。
    .opinion-compose:not(.is-mobile) {
      .opinion-detail {
        margin-top: var(--ui-space-12, 12px);
      }
      .opinion-kind-section > .opinion-title,
      .opinion-detail > .opinion-title {
        margin-bottom: var(--ui-space-8, 8px);
      }
      .opinion-image__preview.b_btn {
        width: var(--ui-layout-88, 88px);
        height: var(--ui-layout-54, 54px);
      }
      .opinion-footer {
        padding-block: var(--ui-space-12, 12px);
      }
    }
    .opinion-compose:not(.is-mobile, .is-compact, .is-guest) .opinion-contact {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) var(--ui-layout-100, 100px);
      align-items: center;
      column-gap: var(--ui-space-12, 12px);
      .opinion-contact__head {
        display: contents;
      }
      .opinion-hint,
      .opinion-contact-remove {
        justify-self: end;
      }
      .opinion-contact__head > *,
      .input-container {
        margin-top: var(--ui-space-8, 8px);
      }
      .input-container {
        grid-column: 2;
        grid-row: 1;
      }
    }
  }

  .opinion-compose.is-mobile {
    .opinion-kind-section {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'title' 'kinds' 'tip';
    }
    .opinion-tip-area {
      justify-self: stretch;
      margin-right: 0;
    }
    .opinion-tip {
      padding-top: var(--ui-space-8, 8px);
    }
    .opinion-tip .b_btn {
      min-height: var(--ui-control-32, 32px);
    }
    padding-bottom: calc(var(--ui-layout-92, 92px) + env(safe-area-inset-bottom));

    .opinion-kinds.b-radio-options {
      gap: var(--ui-space-8, 8px);
    }
    .opinion-kinds :deep(.b-radio-option.b_btn) {
      flex-direction: column;
      gap: var(--ui-space-6, 6px);
      padding: var(--ui-space-12, 12px) var(--ui-space-4, 4px) var(--ui-space-10, 10px);
      text-align: center;
    }
    :deep(.opinion-kind-icon) {
      width: var(--ui-layout-36, 36px);
      height: var(--ui-layout-36, 36px);
    }
    .opinion-detail,
    .opinion-editor,
    .opinion-content-input {
      flex: none;
    }
    .opinion-add-image.b_btn {
      height: var(--ui-control-44, 44px);
    }
    .opinion-images {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, var(--ui-layout-104, 104px)));
      gap: var(--ui-space-18, 18px);
    }
    .opinion-contact-remove.b_btn {
      min-height: var(--ui-control-32, 32px);
    }
    .opinion-image__preview.b_btn {
      width: 100%;
    }
    .opinion-toolbar {
      scroll-margin-bottom: calc(var(--ui-layout-80, 80px) + env(safe-area-inset-bottom));
    }
    .opinion-contact-toggle.b_btn {
      height: var(--ui-control-44, 44px);
      padding-right: 0;
    }
    .opinion-under {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--ui-space-8, 8px);
    }
    // 访客没有上面那行提示，与其他小标题留一样的间距。
    .opinion-detail + .opinion-expand .opinion-contact__head {
      padding-top: var(--ui-space-28, 28px);
    }
    .opinion-mobile-actions.mobile-sticky-action-bar {
      // 移动基线强制四周描边，向外移 1px 只留下顶部分隔线。
      right: -1px;
      bottom: -1px;
      left: -1px;
      min-height: 0;
      padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px)
        calc(var(--ui-space-12, 12px) + env(safe-area-inset-bottom));
      border-radius: 0;
      background: var(--workspace-content);
      box-shadow: none;
    }
    .opinion-mobile-actions .b_btn {
      gap: var(--ui-space-8, 8px);
      height: var(--ui-control-48, 48px);
      font-size: var(--ui-font-16, 16px);
      font-weight: var(--scene-strong);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .opinion-expand,
    .opinion-editor {
      transition: none;
    }
  }
</style>
