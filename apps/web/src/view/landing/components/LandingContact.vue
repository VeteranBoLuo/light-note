<template>
  <BModal
    v-model:visible="visible"
    :title="t('landing.footer.contact')"
    :show-footer="false"
    width="min(var(--ui-layout-420, 420px), calc(100vw - var(--ui-space-32, 32px)))"
    modal-class="landing-contact-dialog"
  >
    <form class="contact-dialog__body" @submit.prevent="submit">
      <div class="contact-dialog__email">
        <span>{{ t('landing.contact.email') }}</span>
        <a :href="`mailto:${OFFICIAL_EMAIL}`">{{ OFFICIAL_EMAIL }}</a>
      </div>
      <div class="contact-dialog__field">
        <label for="landing-feedback-content">{{ t('landing.contact.label') }}</label>
        <BInput
          id="landing-feedback-content"
          v-model:value="content"
          class="contact-dialog__input"
          type="textarea"
          :placeholder="t('landing.contact.placeholder')"
          :rows="4"
          :readonly="submitting"
          :aria-invalid="tooLong"
          aria-describedby="landing-feedback-length landing-feedback-status"
          @input="error = ''"
        />
        <div id="landing-feedback-length" class="contact-dialog__length" :class="{ 'is-error': tooLong }">
          <span>{{
            t('landing.contact.length', { min: OPINION_CONTENT_MIN_LENGTH, max: OPINION_CONTENT_MAX_LENGTH })
          }}</span>
          <span>{{ length }} / {{ OPINION_CONTENT_MAX_LENGTH }}</span>
        </div>
      </div>
      <p
        id="landing-feedback-status"
        class="contact-dialog__status"
        :class="{ 'is-error': error }"
        role="status"
        aria-atomic="true"
      >
        {{ error ? t(`landing.contact.${error}`) : '' }}
      </p>
      <BButton
        type="primary"
        native-type="submit"
        class="contact-dialog__submit"
        :disabled="!canSubmit"
        :loading="submitting"
      >
        {{ t(submitting ? 'landing.contact.submitting' : 'landing.contact.submit') }}
      </BButton>
    </form>
  </BModal>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref, watch } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { OPINION_CONTENT_MAX_LENGTH, OPINION_CONTENT_MIN_LENGTH } from '@lightnote/shared';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage.ts';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import { apiBasePost } from '@/http/request';

  const OFFICIAL_EMAIL = '1902013368@qq.com';
  const visible = defineModel<boolean>('visible', { default: false });
  /** 提交成功并关闭弹窗后触发，由打开它的链接接回焦点。 */
  const emit = defineEmits<{ sent: [] }>();

  const { t } = useI18n();
  const content = ref('');
  const submitting = ref(false);
  const error = ref<'failed' | 'offline' | ''>('');
  const length = computed(() => content.value.trim().length);
  const tooLong = computed(() => length.value > OPINION_CONTENT_MAX_LENGTH);
  const canSubmit = computed(() => !submitting.value && length.value >= OPINION_CONTENT_MIN_LENGTH && !tooLong.value);

  // 每次打开都是一份新反馈；上一次还在提交时保留原文，失败后可以直接重试。
  watch(visible, (open) => {
    if (!open || submitting.value) return;
    content.value = '';
    error.value = '';
  });

  async function submit() {
    if (!canSubmit.value) return;
    submitting.value = true;
    error.value = '';
    try {
      const res = await apiBasePost(
        '/api/opinion/recordOpinion',
        { type: '官网反馈', content: content.value.trim(), imgArray: '[]' },
        { silent: true },
      );
      if (res.status !== 200) {
        error.value = 'failed';
        return;
      }
      const wasOpen = visible.value;
      visible.value = false;
      content.value = '';
      await nextTick();
      if (wasOpen) emit('sent');
      message.open({ type: 'success', content: t('landing.contact.success'), placement: 'top', duration: 2 });
    } catch (reason) {
      error.value = (reason as { status?: number })?.status ? 'failed' : 'offline';
    } finally {
      submitting.value = false;
    }
  }
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .contact-dialog__body {
    width: 100%;
    color: var(--text-color);
  }

  .contact-dialog__email {
    display: flex;
    flex-wrap: wrap;
    gap: .ui-space(4px) [] .ui-space(8px) [];
    margin-bottom: .ui-space(16px) [];
    padding-bottom: .ui-space(12px) [];
    border-bottom: 1px solid var(--surface-divider-color);
    color: var(--desc-color);
    font-size: .ui-font(13px) [];

    a {
      color: var(--workspace-purple-text);
      text-decoration: none;
      overflow-wrap: anywhere;
    }
  }

  .contact-dialog__field label {
    display: block;
    margin-bottom: .ui-space(8px) [];
    font-size: .ui-font(14px) [];
  }

  .contact-dialog__input :deep(.b-textarea) {
    display: block;
    padding-block: .ui-space(10px) [];
    font-size: .ui-font(16px) [];
    resize: none;
  }

  .contact-dialog__input :deep(.b-textarea[aria-invalid='true']) {
    --bl-input-border-color: var(--danger-color);
    --bl-input-hover-border-color: var(--danger-color);
    --bl-input-focus-border-color: var(--danger-color);
  }

  .contact-dialog__length {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: .ui-space(4px) [] .ui-space(12px) [];
    margin-top: .ui-space(6px) [];
    color: var(--desc-color);
    font-size: .ui-font(12px) [];
  }

  .contact-dialog__status {
    min-block-size: calc(var(--ui-font-13, 13px) * 1.4);
    margin: .ui-space(8px) [] 0 .ui-space(10px) [];
    font-size: .ui-font(13px) [];
    line-height: 1.4;
  }

  .contact-dialog__body .is-error {
    color: var(--danger-color);
  }

  .contact-dialog__submit.b_btn {
    width: 100%;
    min-height: .ui-control(42px) [];
    border-radius: 9px;
  }
</style>
