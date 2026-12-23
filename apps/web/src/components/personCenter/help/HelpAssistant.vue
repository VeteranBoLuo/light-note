<template>
  <BDrawer
    :open="opened"
    :title="t('help.aiTitle')"
    width="var(--ui-layout-420, 420px)"
    height="min(78dvh, 680px)"
    :placement="bookmark.isMobile ? 'bottom' : 'right'"
    :modal="bookmark.isMobile"
    :close-on-click-outside="!bookmark.isMobile"
    :destroy-on-close="false"
    :history-closable="!openingSource"
    :mobile-centered-header="bookmark.isMobile"
    mobile-header-side-width="var(--ui-layout-88, 88px)"
    :show-handle="bookmark.isMobile"
    body-padding="0"
    @close="opened = false"
  >
    <template #header-actions>
      <BTooltip v-if="started" :title="t('help.aiNewHint')" :disabled="bookmark.isMobile">
        <BButton type="text" @click="startOver">{{ t('help.aiNew') }}</BButton>
      </BTooltip>
    </template>
    <AiSkillPanel
      ref="panelRef"
      class="help-assistant"
      :title="t('help.aiTitle')"
      skill-id="help.answer"
      surface="help.center"
      show-prompt
      :prompt-rows="3"
      :empty-text="t('help.aiDescription')"
      :placeholder="t('help.aiPlaceholder')"
      :submit-label="t('help.aiSubmit')"
      :processing-text="t('help.aiProcessing')"
      presentation="sidebar"
      composer-variant="chat"
      :show-header="false"
      streaming
      clear-prompt-on-send
      keep-turns
      @busy="moveFocus"
      @turn="started = $event"
      @source-select="openSource"
    >
      <template #sources="{ sources }">
        <div class="help-assistant__sources">
          <span>{{ t('aiSkills.sources', { count: sources.length }) }}</span>
          <template v-for="(source, index) in sources" :key="String(source.id || index)">
            <BButton v-if="helpSourceArticleId(source)" type="text" @click="openSource(source)"
              >[{{ index + 1 }}] {{ source.title }}</BButton
            >
            <span v-else>[{{ index + 1 }}] {{ source.title }}</span>
          </template>
        </div>
      </template>
    </AiSkillPanel>
  </BDrawer>
</template>

<script setup lang="ts">
  import { nextTick, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import { useRouter } from 'vue-router';
  import AiSkillPanel from '@/components/aiSkills/AiSkillPanel.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import BDrawer from '@/components/base/BasicComponents/BDrawer.vue';
  import BTooltip from '@/components/base/BasicComponents/BTooltip.vue';
  import { loadFeatureState } from '@/composables/useAiSkillAvailability';
  import { bookmarkStore } from '@/store';
  import { helpSourceArticleId } from '@/utils/aiSkillPresentation';
  import { resolveAiSourceNavigation } from '@/utils/aiSourceNavigation';
  import { closeCurrentMobileOverlayThen } from '@/utils/mobileOverlayHistory';

  const emit = defineEmits<{ source: [] }>();
  const { t } = useI18n();
  const router = useRouter();
  const bookmark = bookmarkStore();
  const panelRef = ref<InstanceType<typeof AiSkillPanel> | null>(null);
  const textarea = () => (panelRef.value?.$el as HTMLElement | undefined)?.querySelector('textarea');

  const opened = ref(false);
  const started = ref(false);

  /** 带着正在搜索的内容打开，由用户确认后再提交，之前的问答保留。 */
  async function ask(text: string) {
    opened.value = true;
    await nextTick();
    if (text) panelRef.value?.fillPrompt(text);
    if (!bookmark.isDesktop) return;
    // 面板核实可用状态时输入框还不能用，核实完再放入光标，接着按回车就能提交。
    await loadFeatureState();
    await nextTick();
    const input = textarea();
    if (!opened.value || !input) return;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }

  /** 提问和停止的按钮点完就消失，电脑端把光标接回输入框；手机发送后收起键盘，露出回答。 */
  function moveFocus(busy: boolean) {
    if (!bookmark.isDesktop) {
      if (busy) textarea()?.blur();
    } else if (busy || document.activeElement?.closest('.ai-skill-panel__composer')) {
      textarea()?.focus({ preventScroll: true });
    }
  }

  function startOver() {
    panelRef.value?.startOver();
    if (bookmark.isDesktop) textarea()?.focus({ preventScroll: true });
  }

  const openingSource = ref(false);
  async function openSource(source: Record<string, unknown>) {
    const id = helpSourceArticleId(source);
    if (!id || openingSource.value) return;
    const navigation = resolveAiSourceNavigation({
      type: 'knowledge',
      id,
      title: String(source.title || ''),
      target: 'help-article',
    });
    if (navigation.kind !== 'internal') return;
    try {
      // 只释放移动端的旧 history 占位，抽屉和回答保持挂载；跳转后在新文章上恢复返回键占位。
      await closeCurrentMobileOverlayThen(
        () => {
          openingSource.value = true;
        },
        async () => {
          emit('source');
          await router.push(navigation.target);
          await nextTick();
        },
      );
    } finally {
      openingSource.value = false;
    }
  }

  defineExpose({ ask });
</script>

<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';

  .help-assistant.ai-skill-panel {
    box-sizing: border-box;
    padding: .ui-space(16px)[];
    padding-bottom: max(.ui-space(16px)[], env(safe-area-inset-bottom));
    border: 0;
    border-radius: 0;
    background: transparent;
  }
  .help-assistant__sources {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: .ui-space(4px)[];
    margin-top: .ui-space(12px)[];
    padding-top: .ui-space(12px)[];
    border-top: 1px solid var(--workspace-divider);
    color: var(--workspace-muted);
    font-size: .ui-font(12px)[];
  }
  .help-assistant__sources .b_btn {
    max-width: 100%;
    height: auto;
    min-height: .ui-control(32px)[];
    padding: 0;
    font-size: inherit;
    font-weight: 400;
    text-align: left;
    white-space: normal;
    overflow-wrap: anywhere;
  }
</style>
