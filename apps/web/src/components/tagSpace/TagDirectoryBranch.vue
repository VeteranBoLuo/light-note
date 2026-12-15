<template>
  <div
    class="tag-directory-branch"
    :class="{ 'has-tree': hierarchical, 'is-mobile': mobile }"
    :style="{ '--tag-directory-depth': Math.min(depth, 8) }"
  >
    <BButton
      v-if="expandable"
      type="text"
      class="tag-directory-branch__toggle"
      :class="{ 'is-closed': !expanded }"
      :aria-expanded="expanded"
      :aria-label="t(expanded ? 'bookmarkHierarchy.collapse' : 'bookmarkHierarchy.expand', { name: label })"
      @click.stop="emit('toggle')"
    >
      <SvgIcon :src="icon.noteTree.chevron" size="14" aria-hidden="true" />
    </BButton>
    <slot />
    <DirectoryGuides :columns="guides" :selected="selected" />
  </div>
</template>

<script setup lang="ts">
  import DirectoryGuides from '@/components/workspace/DirectoryGuides.vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';

  defineProps<{
    label: string;
    depth: number;
    guides?: boolean[];
    selected?: boolean;
    hierarchical: boolean;
    expandable: boolean;
    expanded: boolean;
    mobile?: boolean;
  }>();
  const emit = defineEmits<{ toggle: [] }>();
  const { t } = useI18n();
</script>

<style scoped lang="less">
  .tag-directory-branch {
    position: relative;
    width: 100%;
    min-width: 0;
    --guide-step: min(var(--ui-space-16, 16px), 7%);
    --guide-origin: calc(var(--ui-space-3, 3px) + var(--tag-directory-toggle-width) / 2);
    --guide-gap: var(--directory-gap, var(--ui-space-2, 2px));
    --guide-accent: var(--directory-accent, var(--workspace-tag-text));
    --tag-directory-indent: calc(var(--tag-directory-depth) * var(--guide-step));
    --tag-directory-toggle-width: var(--ui-layout-18, 18px);
  }

  .tag-directory-branch.is-mobile {
    --guide-gap: var(--ui-space-6, 6px);
    --tag-directory-toggle-width: var(--ui-control-34, 34px);
  }

  .tag-directory-branch.has-tree {
    --tag-directory-row-offset: calc(var(--tag-directory-indent) + var(--tag-directory-toggle-width));
  }

  .tag-directory-branch__toggle.b_btn {
    position: absolute;
    z-index: 1;
    top: 50%;
    inset-inline-start: calc(var(--ui-space-3, 3px) + var(--tag-directory-indent));
    transform: translateY(-50%);
    width: var(--tag-directory-toggle-width);
    min-width: var(--tag-directory-toggle-width);
    height: var(--ui-control-24, 24px);
    padding: 0;
    color: var(--desc-color);
    background: transparent;
  }

  .tag-directory-branch__toggle.b_btn:hover {
    color: var(--workspace-tag-text);
  }

  .is-mobile .tag-directory-branch__toggle.b_btn {
    /* ui-density-fixed: 移动端展开箭头保留 44px 触控高度。 */
    height: 44px;
  }

  @media (prefers-reduced-motion: no-preference) {
    .tag-directory-branch__toggle :deep(.icon-base64) {
      transition: transform 180ms ease;
    }
  }

  .tag-directory-branch__toggle.is-closed :deep(.icon-base64) {
    transform: rotate(-90deg);
  }
</style>
