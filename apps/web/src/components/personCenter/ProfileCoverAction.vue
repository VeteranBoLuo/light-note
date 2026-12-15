<template>
  <BButton
    class="profile-cover-action"
    :aria-label="t('profileBackgrounds.change')"
    :disabled="disabled"
    @click="emit('change')"
  />
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';

  defineProps<{ disabled?: boolean }>();
  const emit = defineEmits<{ change: [] }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  .profile-cover-action.b_btn {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    border-radius: inherit;
    &:disabled,
    &:hover,
    &:active {
      background: transparent;
    }
    &:focus-visible {
      outline-offset: -3px;
    }
  }
</style>
