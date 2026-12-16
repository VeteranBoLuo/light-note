<template>
  <MobilePageHeader
    v-if="bookmark.isMobile"
    :title="mobileTitle || title"
    :back-label="t('serverManagement.back')"
    @back="getMobilePageBack(route.name)?.()"
  >
    <slot name="controls" />
    <BButton
      :type="primary ? 'primary' : 'ghost'"
      :icon-only="!primary"
      :loading="!!refreshHint" :disabled="loading" :aria-busy="loading || undefined"
      :aria-label="refreshLabel"
      @click="$emit('refresh')"
    >
      <template v-if="primary">{{ refreshLabel }}</template>
      <SvgIcon v-else :src="icon.infrastructure.refresh" size="18" aria-hidden="true" />
    </BButton>
  </MobilePageHeader>
  <header v-else class="infra-module-header">
    <div class="infra-module-header__main">
      <div
        ><div class="infra-module-header__title"
          ><h1 :title="title">{{ title }}</h1
          ><span class="infra-header-status"><slot name="status" /></span></div
        ><div class="infra-header-detail"><slot name="detail" /></div
      ></div>
    </div>
    <div class="infra-module-header__actions">
      <span v-if="cadence" class="infra-module-header__cadence">{{ cadence }}</span
      ><slot name="controls" />
      <BButton
        :type="primary ? 'primary' : undefined"
        :loading="!!refreshHint" :disabled="loading" :aria-busy="loading || undefined"
        :aria-label="refreshLabel"
        @click="$emit('refresh')"
      >
        <SvgIcon v-if="!refreshHint" :src="icon.infrastructure.refresh" size="16" aria-hidden="true" /><span
          class="infra-refresh-label"
          >{{ refreshLabel }}</span
        >
      </BButton>
    </div>
  </header>
</template>
<script setup lang="ts">
  import { useLoadingHint } from '@/composables/useLoadingHint';
  import MobilePageHeader from '@/components/mobile/MobilePageHeader.vue';
  import { useI18n } from 'vue-i18n';
  import { useRoute } from 'vue-router';
  import { getMobilePageBack } from '@/composables/useMobileTopBar';
  import { bookmarkStore } from '@/store';
  import icon from '@/config/icon';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  const props = defineProps<{
    title: string;
    mobileTitle?: string;
    cadence?: string;
    loading?: boolean;
    refreshLabel: string;
    primary?: boolean;
  }>();
  const refreshHint = useLoadingHint(() => !!props.loading);
  defineEmits<{ refresh: [] }>();
  const bookmark = bookmarkStore();
  const route = useRoute();
  const { t } = useI18n();
</script>
<style scoped lang="less">
  .infra-module-header,
  .infra-module-header__main,
  .infra-module-header__actions,
  .infra-module-header__title {
    display: flex;
    align-items: center;
    gap: var(--ui-space-12, 12px);
    min-width: 0;
  }
  .infra-module-header {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  h1 {
    margin: 0;
    font-size: var(--ui-font-26, 26px);
    line-height: 1.35;
  }
  .infra-module-header__cadence {
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
  }
</style>
