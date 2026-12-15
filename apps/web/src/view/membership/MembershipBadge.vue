<template>
  <BButton
    v-if="interactive"
    class="vip-mark-action"
    type="text"
    size="small"
    :disabled="disabled"
    :aria-label="`VIP · ${t('membership.center')}`"
    :title="t('membership.center')"
    @click="emit('click')"
  >
    <span class="vip-mark" :class="badgeClasses" aria-hidden="true">VIP</span>
  </BButton>
  <span
    v-else
    class="vip-mark"
    :class="badgeClasses"
    :aria-label="t('membership.lifetimeLabel')"
    :title="t('membership.lifetimeLabel')"
    >VIP</span
  >
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';

  const props = defineProps<{ chip?: boolean; compact?: boolean; interactive?: boolean; disabled?: boolean }>();
  const badgeClasses = computed(() => ({ 'vip-mark--chip': props.chip, 'vip-mark--compact': props.compact }));
  const emit = defineEmits<{ click: [] }>();
  const { t } = useI18n();
</script>

<style scoped>
  .vip-mark {
    display: inline-block;
    vertical-align: middle;
    margin-inline-start: var(--ui-space-4, 4px);
    padding: 0 var(--ui-space-4, 4px);
    border: 1px solid #88643b;
    border-radius: 0.35em;
    color: #fcdfae;
    background: #3e3040;
    font:
      600 var(--ui-font-12, 12px)/1.4 Georgia,
      serif;
    letter-spacing: 0.05em;
  }

  .vip-mark--chip {
    display: inline-flex;
    align-items: center;
    flex: none;
    min-height: var(--ui-layout-22, 22px);
    box-sizing: border-box;
    margin-inline-start: 0;
    padding-inline: var(--ui-space-8, 8px);
    border-radius: 999px;
    white-space: nowrap;
  }

  .vip-mark--compact {
    min-height: 0;
    padding: var(--ui-space-1, 1px) var(--ui-space-6, 6px);
    border-color: #d9c8a7;
    color: #73572d;
    background: #f7f2e8;
    font-size: var(--ui-font-10, 10px);
    line-height: var(--ui-layout-14, 14px);
  }

  html[data-theme='night'] .vip-mark--compact {
    border-color: #655744;
    color: #d6bc8e;
    background: #302b29;
  }

  .vip-mark-action.b_btn {
    display: inline-flex;
    flex: none;
    height: auto;
    padding: 0;
    border-radius: 999px;
    vertical-align: middle;
  }

  html.light-note-mobile-rendering .vip-mark-action.b_btn {
    min-width: var(--ui-control-44, 44px);
    min-height: var(--ui-control-44, 44px);
  }

  @media (hover: hover) and (pointer: fine) {
    .vip-mark-action.b_btn:not(:disabled):hover {
      text-decoration: none;
    }

    .vip-mark-action:not(:disabled):hover .vip-mark {
      border-color: #d3a264;
      background: #533950;
    }
  }
</style>
