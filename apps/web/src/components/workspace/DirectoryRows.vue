<template>
  <div class="directory-rows" :class="{ 'is-nested': nested }">
    <div v-for="branch in visible" :key="branch.item.id" class="directory-node">
      <slot :item="branch.item" :guides="branch.guides" :expandable="branch.expandable" />
      <BCollapse v-if="branch.expandable" :open="branch.children.length > 0">
        <DirectoryRows
          nested
          :branches="branch.children"
          :columns="branch.guides"
        >
          <template #default="row">
            <slot v-bind="row" />
          </template>
        </DirectoryRows>
      </BCollapse>
    </div>
  </div>
</template>

<script setup lang="ts" generic="T extends { id: string }">
  import { computed } from 'vue';
  import BCollapse from '@/components/base/BasicComponents/BCollapse.vue';
  import type { DirectoryBranch } from '@/utils/directoryGuides';

  const props = withDefaults(defineProps<{
    branches: DirectoryBranch<T>[];
    nested?: boolean;
    columns?: boolean[];
  }>(), { columns: () => [] });
  defineSlots<{ default(props: { item: T; guides: boolean[]; expandable: boolean }): unknown }>();

  // BCollapse keeps its slot mounted and inert during leave. Keep that
  // subtree's rows until it unmounts, without retaining an empty root list.
  const retained = computed<DirectoryBranch<T>[]>((previous) =>
    props.nested && !props.branches.length && previous ? previous : props.branches,
  );
  const visible = computed(() => retained.value.map((branch, index, siblings) => ({
    ...branch,
    guides: props.nested ? [...props.columns, index < siblings.length - 1] : [],
  })));
</script>

<style scoped>
  .directory-rows, .directory-node {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  /* 每层独立判断首项，避免祖先的起点传给后续兄弟。 */
  .directory-node { --guide-selected-start: initial; }
  .directory-node:first-child { --guide-selected-start: 0px; }

  .directory-rows {
    flex: none;
    gap: var(--directory-gap, 0px);
  }
  .directory-rows.is-nested {
    padding-block-start: var(--directory-gap, 0px);
  }
</style>
