<template>
  <BModal
    v-model:visible="open"
    :title="l('howRulesWorkTogether')"
    :show-footer="false"
    width="var(--ui-layout-620,620px)"
  >
    <section class="guide">
      <h3>{{ l('smartRecognitionStaysOnLabel') }}</h3>
      <p>{{ l('matchingBookmarksGetOnlyYourSpecifiedTags') }}</p>
      <div class="demo">
        <div class="head"
          ><b>{{ l('exampleTagGithubAsOpenSource') }}</b>
          <div
            ><BButton
              v-for="(text, i) in [l('before'), l('after')]"
              :key="i"
              :aria-pressed="after === !!i"
              :type="after === !!i ? 'primary' : 'text'"
              @click="after = !!i"
              >{{ text }}</BButton
            ></div
          ></div
        >
        <div v-for="(row, i) in rows" :key="row.url" class="case">
          <div
            ><b>{{ row.title }}</b
            ><small>{{ row.url }}</small></div
          >
          <span :class="{ custom: after && !i }"
            ><SvgIcon :src="after && !i ? icon.resource.tag : icon.organize.spark" size="16" />{{
              after && !i ? l('customRule') : l('smartRecognition')
            }}</span
          >
          <b class="chips">{{ row.labels }}</b>
        </div>
        <p aria-live="polite">{{ after ? l('onlyGithubUsesYourRuleTheOther') : l('aiHandlesAllThreeSites') }}</p>
      </div>
      <small>{{ l('theDefaultRuleIsReadOnlyDisabling') }}</small>
    </section>
  </BModal>
</template>
<script setup lang="ts">
  import { ref, computed, watch } from 'vue';
  import BModal from '@/components/base/BasicComponents/BModal/BModal.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useServiceText } from './serviceUi';
  const { l } = useServiceText();
  const after = ref(true),
    open = defineModel<boolean>('visible');
  watch(open, () => (after.value = true));
  const rows = computed(() => [
    { title: l('githubVue'), url: 'github.com/vuejs/core', labels: after.value ? l('openSource') : l('vueFrontEnd') },
    { title: l('xiaohongshuYunnan'), url: 'xiaohongshu.com', labels: l('travelYunnan') },
    { title: l('juejinJavascript'), url: 'juejin.cn', labels: l('frontEndTutorial') },
  ]);
</script>
<style scoped>
  .guide {
    line-height: 1.7;
  }
  .guide h3 {
    margin: 0;
    font-size: var(--ui-font-18, 18px);
  }
  .guide small,
  .guide p {
    display: block;
    color: var(--sub-text-color);
  }
  .demo {
    border-radius: var(--ui-space-12, 12px);
    border: 1px solid var(--workspace-border);
    overflow: hidden;
    margin: var(--ui-space-16, 16px) 0;
  }
  .head,
  .case,
  .case span {
    display: flex;
    align-items: center;
    gap: var(--ui-space-8, 8px);
    flex-wrap: wrap;
  }
  .head,
  .demo p {
    background: var(--surface-panel-bg);
    justify-content: space-between;
    padding: var(--ui-space-12, 12px);
    margin: 0;
  }
  .case {
    padding: var(--ui-space-14, 14px);
    border-bottom: 1px solid var(--workspace-border);
  }
  .case > div {
    flex: 1;
  }
  .case span {
    color: var(--success-color);
    font-size: var(--ui-font-13, 13px);
    gap: var(--ui-space-4, 4px);
  }
  .case .custom,
  .chips {
    color: var(--workspace-purple-text);
  }
  .chips {
    background: var(--surface-panel-bg);
    border-radius: var(--ui-space-8, 8px);
    padding: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
    font-size: var(--ui-font-13, 13px);
  }
  .demo p {
    min-height: var(--ui-control-64, 64px);
  }
  @media (max-width: 600px) {
    .case > div {
      flex-basis: 100%;
    }
    .case,
    .head {
      padding: var(--ui-space-10, 10px);
    }
    .guide h3 {
      font-size: var(--ui-font-16, 16px);
    }
  }
</style>
