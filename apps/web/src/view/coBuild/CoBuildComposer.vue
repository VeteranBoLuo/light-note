<template>
  <form class="co-build-composer" @submit.prevent="submit">
    <BInput
      :id="inputId"
      v-model:value="content"
      type="textarea"
      :rows="2"
      :maxlength="2000"
      :readonly="sending"
      :aria-describedby="hintId"
      :placeholder="placeholder"
      @focus="keepInView"
    />
    <div ref="footRef" class="co-build-composer__foot">
      <span :id="hintId">{{ hint }}</span>
      <BButton
        type="primary"
        native-type="submit"
        :loading="sending"
        :disabled="disabled || tooShort"
        :aria-busy="(disabled && !tooShort) || undefined"
        >{{ t('coBuild.detail.send') }}</BButton
      >
    </div>
  </form>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';

  const props = defineProps<{
    inputId: string;
    placeholder: string;
    hint: string;
    /** 页面正在保存别的内容，暂时不能发送。 */
    disabled: boolean;
    /** 返回是否发送成功；失败时保留已写的内容。 */
    send: (content: string) => Promise<boolean>;
  }>();
  const { t } = useI18n();
  const hintId = `${props.inputId}-hint`;
  const content = ref('');
  const sending = ref(false);
  const footRef = ref<HTMLElement | null>(null);
  const tooShort = computed(() => content.value.trim().length < 2);

  async function submit() {
    if (tooShort.value || sending.value || props.disabled) return;
    sending.value = true;
    try {
      if (await props.send(content.value.trim())) content.value = '';
    } finally {
      sending.value = false;
    }
  }

  // 浏览器只保证光标可见；等手机键盘弹出后，把下面的「发送」也带进来。
  let timer = 0;
  function keepInView() {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => footRef.value?.scrollIntoView({ block: 'nearest' }), 320);
  }
  onBeforeUnmount(() => window.clearTimeout(timer));
</script>

<style scoped lang="less">
  @import (reference) './coBuildShared.less';

  .co-build-composer {
    .co-build-field(14px);
  }
  .co-build-composer :deep(.b-textarea) {
    display: block;
    min-height: var(--ui-layout-66, 66px);
    padding: var(--ui-space-12, 12px) var(--ui-space-16, 16px) 0 !important;
    resize: none;
    line-height: 1.7;
    word-break: normal;
  }
  .co-build-composer__foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-12, 12px);
    padding: var(--ui-space-4, 4px) var(--ui-space-10, 10px) var(--ui-space-10, 10px) var(--ui-space-16, 16px);
    scroll-margin-bottom: var(--ui-space-12, 12px);
    color: var(--workspace-muted);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.6;
  }
  .co-build-composer__foot .b_btn {
    flex: none;
    height: var(--ui-control-36, 36px);
    padding: 0 var(--ui-space-16, 16px);
    border-radius: 10px;
    font-weight: var(--scene-strong);
  }
  @media (prefers-reduced-motion: reduce) {
    .co-build-composer {
      transition: none;
    }
  }
</style>
