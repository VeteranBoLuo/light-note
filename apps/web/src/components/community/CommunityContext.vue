<template>
  <div class="community-context">
    <section v-if="topics.length">
      <header>
        <h2>{{ t('community.feed.topics') }}</h2>
        <BButton v-if="manageable" type="text" :aria-label="t('community.feed.topicActivities')" @click="emit('manage')">{{
          t('community.feed.manageShort')
        }}</BButton>
      </header>
      <BButton class="context-topic" :aria-pressed="!selectedTopic" @click="emit('topic', '')"
        ><SvgIcon :src="icon.navigation.portal" size="16" aria-hidden="true" />{{ t('community.feed.all') }}</BButton
      >
      <BButton
        v-for="topic in topics"
        :key="topic.value"
        class="context-topic"
        :aria-pressed="selectedTopic === topic.value"
        @click="emit('topic', topic.value)"
        ><span class="context-topic-mark" aria-hidden="true">#</span
        ><span class="context-topic-name">{{ topic.label }}</span></BButton
      >
    </section>
    <slot />
    <p>{{ t('community.feed.communityRule') }}</p>
  </div>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import icon from '@/config/icon';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  defineProps<{ topics: { value: string; label: string }[]; selectedTopic?: string; manageable?: boolean }>();
  const emit = defineEmits<{ topic: [value: string]; manage: [] }>();
  const { t } = useI18n();
</script>
<style scoped>
  .community-context > :deep(:not(:last-child)) {
    margin-bottom: var(--ui-space-20, 20px);
    padding-bottom: var(--ui-space-20, 20px);
    border-bottom: 1px solid var(--workspace-divider);
  }
  .community-context header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--ui-space-8, 8px);
  }
  .community-context h2 {
    margin: 0;
    font-size: var(--ui-font-15, 15px);
    font-weight: 700;
    line-height: var(--ui-layout-24, 24px);
  }
  .community-context header .b_btn {
    height: auto;
    padding: 0;
    color: var(--workspace-purple-text);
    font-size: var(--ui-font-13, 13px);
  }
  .community-context > p {
    margin: 0;
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: 1.8;
  }
  .context-topic.b_btn {
    /* 选中底色比文字外扩一点，文字仍与标题左对齐。 */
    width: calc(100% + 2 * var(--ui-space-10, 10px));
    height: var(--ui-control-36, 36px);
    margin: 0 calc(-1 * var(--ui-space-10, 10px)) var(--ui-space-2, 2px);
    padding: 0 var(--ui-space-10, 10px);
    justify-content: flex-start;
    gap: var(--ui-space-10, 10px);
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--text-color);
  }
  .context-topic.b_btn:focus-visible {
    outline: 1px solid var(--workspace-purple-text);
    outline-offset: -1px;
  }
  .context-topic-mark {
    flex: none;
    width: var(--ui-layout-16, 16px);
    color: var(--workspace-purple-text);
    font-weight: 700;
    text-align: center;
  }
  .context-topic :deep(svg) {
    color: var(--workspace-purple-text);
  }
  .context-topic-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .context-topic.b_btn[aria-pressed='true'] {
    background: var(--workspace-purple-selected);
    color: var(--workspace-purple-text);
    font-weight: 700;
  }
  @media (hover: hover) and (pointer: fine) {
    .context-topic.b_btn:not([aria-pressed='true']):hover {
      background: var(--workspace-hover);
    }
    .community-context header .b_btn:hover {
      background: transparent;
      text-decoration: underline;
    }
  }
</style>
