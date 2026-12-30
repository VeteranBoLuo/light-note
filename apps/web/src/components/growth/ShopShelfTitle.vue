<template>
  <div class="ps-section-title">
    {{ title }}
    <BButton v-if="canReturn" type="text" size="small" class="ps-return" @click="$emit('return')">
      {{ t('growth.shopBackToCategories') }}
      <SvgIcon class="ps-return__arrow" :src="icon.arrow_right" size="14" aria-hidden="true" />
    </BButton>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  defineProps<{ title: string; canReturn: boolean }>();
  defineEmits<{ return: [] }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  @import (reference) './mobile.less';

  .ps-return.b_btn {
    .mobile-link();
    flex: none;
    min-height: .ui-control(36px)[];
    gap: .ui-space(4px)[];
  }
  .ps-return__arrow {
    transform: rotate(-90deg);
  }
</style>
