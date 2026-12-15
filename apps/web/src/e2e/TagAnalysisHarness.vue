<template>
  <main class="tag-analysis-harness">
    <AiSkillDialog
      v-model:visible="visible"
      :title="t('tagManage.aiSkillTitle')"
      :description="t('tagManage.aiSkillDescription')"
      skill-id="tag.analyze"
      prompt-key="instruction"
      surface="tag_detail"
      :resource-refs="[{ type: 'tag', id: 'visual-tag' }]"
      :scope-resource-count="46"
      :scope-label="t('tagManage.aiSkillScope', { count: 46 })"
      :actions="actions"
      :show-prompt="false"
      :show-grounding="false"
      reserve-result-space
      auto-run-action-id="summarize"
    >
      <template #result-actions="{ response, result }">
        <BButton v-if="result?.kind === 'grounded_markdown' && response.sources.length" type="primary">
          保存为笔记
        </BButton>
      </template>
    </AiSkillDialog>
  </main>
</template>

<script setup lang="ts">
  import { ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import AiSkillDialog from '@/components/aiSkills/AiSkillDialog.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import type { AiSkillPanelAction } from '@/components/aiSkills/types';

  const visible = ref(true);
  const { t } = useI18n();
  const actions: AiSkillPanelAction[] = [
    {
      id: 'summarize',
      label: '概览整个标签',
      input: { instruction: '完整分析当前标签下的全部资源，归纳主要主题和代表资料。' },
    },
  ];
</script>

<style lang="less">
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }

  html,
  body,
  #app {
    width: 100%;
    min-width: 0;
    min-height: 100%;
    margin: 0;
  }

  body {
    color: var(--text-color);
    background: var(--background-color);
    font-family: var(--app-font-family);
  }

  .tag-analysis-harness {
    min-height: 100vh;
    background:
      radial-gradient(
        circle at 18% 12%,
        color-mix(in srgb, var(--resource-tag-color) 10%, transparent),
        transparent 35%
      ),
      var(--background-color);
  }

  html.light-note-mobile-rendering .tag-analysis-harness {
    background: var(--background-color);
  }
</style>
