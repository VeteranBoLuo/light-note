<template>
  <section class="breakdown__original" :class="{ 'is-reference': reference }">
    <BButton
      block
      type="text"
      class="original-toggle"
      :aria-expanded="expanded"
      :aria-controls="listId"
      @click="expanded = !expanded"
    >
      <span class="original-label">
        {{ t('aiSkills.todo.originalTitle') }}
        <SvgIcon :src="icon.noteTree.chevron" size="14" class="disclosure-chevron" aria-hidden="true" />
      </span>
      <span class="original-count">{{
        t(done ? 'aiSkills.todo.stepProgress' : 'aiSkills.todo.stepCount', { count: items.length, done }, items.length)
      }}</span>
    </BButton>
    <BCollapse :id="listId" :open="expanded">
      <ul>
        <li v-for="item in items" :key="item.id" :class="{ completed: item.done }">
          <span class="step-mark" role="img" :aria-label="t(item.done ? 'aiSkills.todo.stepDone' : 'aiSkills.todo.stepOpen')">
            {{ item.done ? '✓' : '' }}
          </span>
          <span class="step-text">{{ item.text }}</span>
        </li>
      </ul>
    </BCollapse>
  </section>
</template>

<script setup lang="ts">
  import { computed, useId } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { TodoChecklistItem } from '@/api/todoApi';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BCollapse from '@/components/base/BasicComponents/BCollapse.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  const props = defineProps<{ items: readonly TodoChecklistItem[]; reference?: boolean }>();
  const expanded = defineModel<boolean>('expanded', { required: true });
  const { t } = useI18n();
  const listId = useId();
  const done = computed(() => props.items.filter((item) => item.done).length);
</script>

<style scoped>
  .breakdown__original {
    padding: var(--ui-space-10, 10px);
    border: 1px solid var(--surface-border-color);
    border-radius: 10px;
  }
  .breakdown__original.is-reference {
    padding: var(--ui-space-10, 10px) var(--ui-space-24, 24px) var(--ui-space-15, 15px);
    border: 0;
    border-block-start: 1px solid var(--surface-divider-color);
    border-radius: 0;
    background: var(--todo-recovery-reference-bg);
  }
  .original-toggle.b_btn {
    justify-content: space-between;
    gap: var(--ui-space-8, 8px);
    min-height: var(--ui-control-32, 32px);
    padding: 0;
    color: var(--text-color);
    text-align: start;
  }
  .original-label {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-5, 5px);
    font-size: var(--ui-font-13, 13px);
    font-weight: 600;
  }
  .disclosure-chevron,
  .original-count { color: var(--desc-color); }
  .original-count {
    font-size: var(--ui-font-12, 12px);
    font-variant-numeric: tabular-nums;
  }
  .original-toggle[aria-expanded='false'] .disclosure-chevron { transform: rotate(-90deg); }
  @media (prefers-reduced-motion: no-preference) {
    .disclosure-chevron { transition: transform 180ms ease; }
  }
  @media (hover: hover) and (pointer: fine) {
    .original-toggle.b_btn:hover { opacity: 1; }
    .original-toggle:hover .original-label,
    .original-toggle:hover .disclosure-chevron { color: var(--workspace-purple-text); }
  }
  ul {
    max-height: min(20vh, var(--ui-layout-160, 160px));
    margin: 0;
    padding: 0;
    overflow: auto;
    list-style: none;
  }
  li {
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-8, 8px);
    padding-block: var(--ui-space-4, 4px);
    font-size: var(--ui-font-13, 13px);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .step-mark {
    box-sizing: border-box;
    flex: none;
    width: var(--ui-layout-11, 11px);
    height: var(--ui-layout-11, 11px);
    border-radius: 50%;
    border: 1px solid var(--desc-color);
  }
  .completed .step-text { color: var(--desc-color); text-decoration: line-through; }
  .completed .step-mark { color: var(--success-color); border: 0; }
  @media (max-width: 767px) {
    .breakdown__original.is-reference { padding-inline: var(--ui-space-20, 20px); }
    .original-toggle.b_btn { min-height: var(--ui-control-44, 44px); }
  }
</style>
