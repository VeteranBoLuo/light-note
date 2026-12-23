<template>
  <span class="help-topic-icon" :class="look.tone && 'is-' + look.tone" aria-hidden="true">
    <SvgIcon :src="look.icon" size="17" />
  </span>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { helpTopicLook, type HelpSectionGroup } from './helpCatalog';

  const props = defineProps<{ group: HelpSectionGroup }>();
  const look = computed(() => helpTopicLook(props.group));
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .help-topic-icon {
    display: grid;
    flex: none;
    place-items: center;
    width: .ui-layout(32px)[];
    height: .ui-layout(32px)[];
    border-radius: 9px;
    color: var(--button-ghost-fg);
    background: var(--workspace-hover);
  }
  .help-topic-icon.is-purple {
    color: var(--workspace-purple-text);
    background: var(--workspace-purple-selected);
  }
  .help-topic-icon.is-green {
    color: var(--workspace-note-text);
    background: var(--workspace-note-selected);
  }
  .help-topic-icon.is-orange {
    color: var(--workspace-file-text);
    background: var(--workspace-file-selected);
  }
  .help-topic-icon.is-blue {
    color: var(--chip-todo-fg);
    background: var(--chip-todo-bg);
  }
</style>
