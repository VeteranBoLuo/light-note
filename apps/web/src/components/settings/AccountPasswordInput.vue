<template>
  <BInput v-model:value="value" :type="revealed ? 'text' : 'password'" height="40px" :disabled="disabled">
    <template #suffix>
      <BButton
        type="text"
        icon-only
        class="password-visibility"
        :disabled="disabled"
        :aria-label="t(revealed ? 'accountSettings.hidePassword' : 'accountSettings.showPassword')"
        @mousedown.prevent
        @click="revealed = !revealed"
      >
        <SvgIcon :src="revealed ? icon.account.hide : icon.garden.view" size="20" aria-hidden="true" />
      </BButton>
    </template>
  </BInput>
</template>

<script setup lang="ts">
  import { ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BInput from '@/components/base/BasicComponents/BInput.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  defineProps<{ disabled: boolean }>();
  const value = defineModel<string>('value', { required: true });
  const { t } = useI18n();
  const revealed = ref(false);
</script>

<style scoped>
  :deep(.suffix-icon) {
    right: var(--ui-space-2, 2px);
  }
  .password-visibility.b_btn {
    color: var(--desc-color);
    width: var(--ui-control-32, 32px);
    height: var(--ui-control-32, 32px);
  }
  .password-visibility.b_btn:is(:hover, :focus-visible) {
    color: var(--primary-color);
  }
</style>
