<template>
  <div class="publication-changes">
    <p v-if="!hasChanges">{{ t('publicResources.review.noChanges') }}</p>
    <template v-for="(change, index) in changes" v-else :key="index">
      <p v-if="change.type === 'fold'" class="publication-changes__fold">{{
        t('publicResources.review.same', { count: change.count })
      }}</p>
      <component :is="tags[change.type]" v-else class="publication-changes__line" :class="'is-' + change.type"
        ><span v-if="change.type !== 'same'" class="publication-changes__label">{{
          t('publicResources.review.' + change.type)
        }}</span
        >{{ change.text }}</component
      >
    </template>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import type { PublicationRevision } from '@/api/publicResources';
  import { publicationChanges } from '@/utils/publicationChanges';
  const props = defineProps<{ previous: PublicationRevision; next: PublicationRevision }>();
  const { t } = useI18n();
  const tags = { same: 'p', added: 'ins', removed: 'del' } as const;
  const changes = computed(() => publicationChanges(props.previous, props.next));
  const hasChanges = computed(() => changes.value.some((change) => ['added', 'removed'].includes(change.type)));
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .publication-changes {
    font-size: .ui-font(16px) [];
    line-height: 1.95;
  }
  .publication-changes > * {
    display: block;
    margin: .ui-space(8px) [] 0;
    overflow-wrap: anywhere;
  }
  // 底色比正文略宽，文字仍与上下段落对齐。
  .publication-changes > .is-added,
  .publication-changes > .is-removed {
    margin-inline: calc(0px - .ui-space(12px) []);
    padding: .ui-space(2px) [] .ui-space(12px) [];
    border-radius: 8px;
  }
  .is-added {
    background: var(--workspace-note-selected);
    text-decoration: none;
  }
  .is-removed {
    background: var(--button-danger-wash);
    color: var(--desc-color);
    text-decoration: line-through;
  }
  .publication-changes__fold {
    color: var(--desc-color);
    font-size: .ui-font(13px) [];
  }
  .publication-changes__label {
    position: absolute;
    /* ui-density-fixed: 仅供读屏读取 */
    width: 1px;
    /* ui-density-fixed: 仅供读屏读取 */
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
