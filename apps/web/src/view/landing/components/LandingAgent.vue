<template>
  <section id="agent" class="landing-block" tabindex="-1">
    <div class="landing-wrap">
      <h2>{{ t('landing.demo.title') }}</h2>
      <p class="landing-lead">{{ t('landing.demo.lead') }}</p>
      <BTabs
        v-model:active-tab="mode"
        class="landing-tabs demo-switch"
        variant="solid"
        :options="tabs"
        :aria-label="t('landing.demo.title')"
      >
        <template #label="{ tab }">
          <SvgIcon :src="icons[tab.key!]" size="23" aria-hidden="true" />
          {{ tab.label }}
        </template>
      </BTabs>
      <div class="demos" :key="locale">
        <div
          v-for="key in examples"
          :key="key"
          role="tabpanel"
          class="demo"
          :class="{ 'is-hidden': mode !== key }"
          :aria-hidden="mode !== key"
          :inert="mode !== key"
        >
          <LandingAsk v-if="key === 'ask'" />
          <template v-else-if="key === 'selection'">
            <div class="story">
              <h3>{{ t('landing.demo.selection.title') }}</h3>
              <p>{{ t('landing.demo.selection.body') }}</p>
              <p class="aside">{{ t('landing.demo.selection.aside') }}</p>
            </div>
            <LandingSelection class="panel" />
          </template>
          <LandingPlan v-else-if="key === 'todo'" />
          <LandingOrganize v-else :kind="key" />
        </div>
        <div
          class="demo landing-agent"
          role="tabpanel"
          :class="{ 'is-hidden': mode !== 'connect' }"
          :inert="mode !== 'connect'"
          :aria-hidden="mode !== 'connect'"
        >
          <div class="story">
            <h3>{{ t('landing.agent.title') }}</h3>
            <p>{{ t('landing.agent.lead') }}</p>
            <div class="origin">
              <h4>
                <SvgIcon :src="icon.settings.agent" size="20" aria-hidden="true" />
                {{ t('landing.agent.chatName') }}
                <small>{{ t('landing.agent.connected') }}</small>
              </h4>
              <p>{{ t('landing.agent.question') }}</p>
            </div>
            <a class="landing-link" :href="AGENT_GUIDE_PATH" @click="actions.leaveByLink">
              {{ t('landing.agent.guide') }}
              <SvgIcon class="landing-link__arrow" :src="icon.arrow_right" size="17" aria-hidden="true" />
            </a>
            <details :key="String(mode === 'connect')">
              <summary>{{ t('landing.demo.connectDetails') }}</summary>
              <ul class="landing-agent__steps">
                <li v-for="step in ['step1', 'step2', 'step3']" :key="step">
                  <span><SvgIcon :src="icon.pwa.check" size="14" aria-hidden="true" /></span>
                  <div>
                    <b>{{ t(`landing.agent.${step}`) }}</b>
                    <small v-if="step === 'step1'">{{ t('landing.agent.step1Hint') }}</small>
                  </div>
                </li>
              </ul>
              <p class="landing-agent__answer">{{ t('landing.agent.answer') }}</p>
              <ul class="landing-agent__facts">
                <li v-for="fact in ['fact1', 'fact2', 'fact3']" :key="fact">
                  <b>{{ t(`landing.agent.${fact}.title`) }}</b>
                  <p>{{ t(`landing.agent.${fact}.text`) }}</p>
                </li>
              </ul>
            </details>
          </div>
          <div class="landing-agent__result">
            <p class="landing-agent__result-head">
              <img src="/favicon.svg" alt="" width="24" height="24" />
              {{ t('landing.agent.result') }}
            </p>
            <div class="landing-sheet">
              <h3 class="landing-sheet__kind">
                <SvgIcon :src="icon.noteTree.libraryEmblem" size="22" aria-hidden="true" />
                {{ t('landing.gather.note') }}
              </h3>
              <b class="landing-agent__note">{{ t('landing.agent.noteTitle') }}</b>
              <dl>
                <template v-for="part in ['morning', 'afternoon', 'evening']" :key="part">
                  <dt>{{ t(`landing.agent.${part}`) }}</dt>
                  <dd>{{ t(`landing.agent.${part}Plan`) }}</dd>
                </template>
              </dl>
            </div>
            <div class="landing-sheet">
              <h3 class="landing-sheet__kind">
                <SvgIcon :src="icon.todoWorkspace.emblem" size="22" aria-hidden="true" />
                {{ t('landing.gather.todo') }}
              </h3>
              <ul class="landing-rows">
                <li>
                  <span class="landing-rows__ring" aria-hidden="true"></span>
                  <div>
                    <b>{{ t('landing.agent.todoTitle') }}</b>
                    <small>{{ t('landing.agent.todoTime') }}</small>
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useLandingActions } from '../landingActions.ts';

  import { computed, ref } from 'vue';
  import BTabs from '@/components/base/BasicComponents/BTabs.vue';
  import { demoIcons } from '../landingDemo';
  import LandingAsk from './LandingAsk.vue';
  import LandingSelection from './LandingSelection.vue';
  import LandingPlan from './LandingPlan.vue';
  import LandingOrganize from './LandingOrganize.vue';

  const AGENT_GUIDE_PATH = '/helpCenter/ad1d6b5f-718d-4b3f-bb13-a541b4aa445f';
  const { t, locale } = useI18n();
  const examples = ['ask', 'selection', 'todo', 'file', 'bookmark'] as const;
  const icons: Record<string, string> = {
    ...demoIcons,
    ask: demoIcons.center,
    selection: demoIcons.note,
    connect: demoIcons.ai,
  };
  const mode = ref('ask');
  const tabs = computed(() =>
    [...examples, 'connect'].map((key) => ({
      key,
      label: t('landing.demo.' + key + (key === 'connect' ? '' : '.name')),
    })),
  );

  const actions = useLandingActions();
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-agent .landing-link,
  .landing-agent summary {
    margin-top: .ui-space(14px) [];
    font-size: .ui-font(15px) [];
  }
  .landing-agent summary {
    cursor: pointer;
    color: var(--landing-muted);
  }
  .landing-agent__steps {
    margin-top: .ui-space(16px) [];
    display: grid;
    gap: .ui-space(14px) [];

    li {
      display: grid;
      grid-template-columns: .ui-layout(22px) [] minmax(0, 1fr);
      gap: 0 .ui-space(12px) [];
    }

    span {
      display: grid;
      place-items: center;
      width: .ui-layout(22px) [];
      height: .ui-layout(22px) [];
      margin-top: .ui-space(2px) [];
      border-radius: 50%;
      background: var(--landing-soft);
      color: var(--landing-accent);
    }

    b,
    small {
      display: block;
    }

    b {
      font-size: .ui-font(15px) [];
    }

    small {
      color: var(--landing-muted);
      font-size: .ui-font(14px) [];
      line-height: 1.5;
    }
  }

  .landing-agent__answer {
    margin-top: .ui-space(18px) [];
    padding-top: .ui-space(16px) [];
    border-top: 1px solid var(--landing-hair);
  }

  .landing-agent__result {
    display: grid;
    gap: .ui-space(14px) [];

    dl {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: .ui-space(7px) [] .ui-space(16px) [];
      margin-top: .ui-space(12px) [];
      font-size: .ui-font(15px) [];
    }

    dt {
      color: var(--landing-muted);
    }
  }

  .landing-agent__result-head {
    display: flex;
    align-items: center;
    gap: .ui-space(9px) [];
    font-weight: 700;
  }

  .landing-agent__note {
    font-size: .ui-font(18px) [];
  }

  .landing-agent__facts li {
    font-size: .ui-font(14px) [];
    margin-top: .ui-space(12px) [];
    line-height: 1.65;
  }
  .landing-agent__facts p {
    color: var(--landing-muted);
  }
  .demo-switch.landing-tabs {
    margin: .ui-space(22px) [] 0 .ui-space(16px) [];
    grid-auto-flow: row;
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
  .demo-switch.landing-tabs :deep(.tab) {
    min-height: .ui-layout(52px) [];
    font-size: .ui-font(16px) [];
  }
  .demo-switch :deep(.tab > span) {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: .ui-space(9px) [];
    white-space: normal;
    text-align: center;
  }
  /* 同一网格层按内容最高的示例排版，未选中的面板保留尺寸并退出焦点顺序。 */
  .demos {
    display: grid;
    min-height: .ui-layout(440px) [];
    padding: .ui-space(30px) [] 5%;
    border-radius: 26px;
    background: linear-gradient(130deg, var(--landing-mist), var(--landing-canvas));
  }
  .demo {
    grid-area: 1/1;
    display: grid;
    grid-template-columns: minmax(0, 40fr) minmax(0, 54fr);
    gap: 6%;
    align-items: center;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .demo.is-hidden {
    visibility: hidden;
    pointer-events: none;
  }
  .demo :deep(.story h3) {
    font-size: clamp(var(--ui-font-23, 23px), 2.16vw, var(--ui-font-30, 30px));
    line-height: 1.45;
    text-wrap: balance;
  }
  .demo :deep(.story > p) {
    margin-top: .ui-space(14px) [];
    color: var(--landing-muted);
    font-size: .ui-font(16px) [];
    line-height: 1.75;
  }
  .demo :deep(.story .aside) {
    font-size: .ui-font(14px) [];
    color: var(--landing-muted);
  }
  .demo :deep(.origin),
  .demo :deep(.story .aside) {
    margin-top: .ui-space(22px) [];
    border-left: .ui-space(3px) [] solid var(--landing-tab-line);
    padding-left: .ui-space(14px) [];
  }
  .demo :deep(.origin) {
    border-color: var(--landing-accent);
  }
  .demo :deep(.origin p) {
    margin-top: .ui-space(6px) [];
    font-size: .ui-font(15px) [];
    line-height: 1.6;
  }
  .demo :deep(.panel) {
    background: var(--landing-card);
    padding: .ui-space(24px) [];
    border-radius: 20px;
    border: 1px solid var(--landing-line);
    box-shadow: var(--landing-lift);
    min-width: 0;
  }
  .demo :deep(h4) {
    display: flex;
    align-items: center;
    gap: .ui-space(8px) [];
    margin: 0;
    font-size: .ui-font(17px) [];
    line-height: 1.5;
  }
  .demo :deep(h4 small) {
    flex-shrink: 0;
    max-width: 42%;
    text-align: right;
    font-size: .ui-font(13px) [];
    font-weight: 400;
    color: var(--landing-muted);
    margin-left: auto;
  }
  .demo :deep(.actions) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .ui-space(10px) [];
    margin-top: .ui-space(16px) [];
    font-size: .ui-font(14px) [];
    color: var(--landing-muted);
  }
  .demo :deep(.b_btn) {
    max-width: 100%;
    height: auto;
    min-height: .ui-layout(36px) [];
    line-height: 1.5;
    font-weight: 700;
    white-space: normal;
    gap: .ui-space(5px) [];
    font-size: .ui-font(14px) [];
    box-shadow: none;
  }
  .demo :deep(.text_btn) {
    padding: .ui-space(5px) [] 0;
    color: var(--landing-accent);
  }
  .demo :deep(.text_btn:hover) {
    color: var(--landing-ink);
    text-decoration: none;
  }
  .demo :deep(.story .b_btn) {
    margin-top: .ui-space(12px) [];
  }
  .demo :deep(.primary_btn) {
    padding: .ui-space(10px) [] .ui-space(16px) [];
    border-radius: 10px;
  }
  @media (max-width: 1199px) {
    .demo-switch.landing-tabs :deep(.tab) {
      font-size: .ui-font(14px) [];
    }
    .demos {
      padding: .ui-space(26px) [] 3%;
    }
    .demo {
      gap: 4%;
      grid-template-columns: minmax(0, 39fr) minmax(0, 57fr);
    }
    .demo :deep(.panel) {
      padding: .ui-space(20px) [];
    }
  }
  @media (max-width: 980px) {
    .demo :deep(.panel) {
      padding: .ui-space(15px) [];
      border-radius: 15px;
    }
    .demo :deep(.story > p),
    .demo :deep(.origin p) {
      font-size: .ui-font(14px) [];
    }
    .demo :deep(h4) {
      font-size: .ui-font(15px) [];
      gap: .ui-space(6px) [];
    }
    .demo :deep(h4 small),
    .demo :deep(.actions) {
      font-size: .ui-font(12px) [];
    }
    .demo :deep(.b_btn),
    .demo :deep(.story .aside) {
      font-size: .ui-font(13px) [];
    }
    .demo-switch :deep(.tab > span) {
      gap: .ui-space(5px) [];
    }
  }
  @media (min-width: 768px) and (max-width: 980px) {
    .demo-switch :deep(.tab > span) {
      flex-direction: column;
    }
  }
  @media (max-width: 767px) {
    .landing-agent .landing-link,
    .landing-agent summary {
      margin-top: .ui-space(10px) [];
      font-size: .ui-font(14px) [];
    }
    .landing-agent__result-head {
      display: none;
    }
    .landing-agent__result {
      gap: .ui-space(10px) [];
      .landing-sheet {
        padding: .ui-space(14px) [];
      }
      .landing-sheet__kind {
        margin-bottom: .ui-space(6px) [];
      }
      dl {
        font-size: .ui-font(14px) [];
        margin-top: .ui-space(6px) [];
        gap: .ui-space(4px) [] .ui-space(10px) [];
      }
    }
    .landing-agent__note {
      font-size: .ui-font(16px) [];
    }

    #agent h2 {
      font-size: .ui-font(22px) [];
      word-break: normal;
    }
    #agent .landing-lead {
      margin-top: .ui-space(6px) [];
      font-size: .ui-font(14px) [];
    }
    .demo-switch.landing-tabs {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      margin: .ui-space(14px) [] 0 .ui-space(10px) [];
      gap: .ui-space(3px) [];
    }
    .demo-switch.landing-tabs :deep(.tab) {
      min-height: .ui-layout(42px) [];
      padding: 0;
      font-size: .ui-font(13px) [];
    }
    .demo-switch :deep(.tab > span > :first-child) {
      width: var(--ui-layout-18, 18px) !important;
      height: var(--ui-layout-18, 18px) !important;
    }
    .demo-switch:lang(en) :deep(.tab > span) {
      flex-direction: column;
      gap: .ui-space(3px) [];
    }

    .demos {
      padding: .ui-space(14px) [];
      border-radius: 20px;
      min-height: 0;
    }
    .demo {
      display: block;
    }
    .demo :deep(.story) {
      margin-bottom: .ui-space(14px) [];
    }
    .demo :deep(.story h3) {
      font-size: .ui-font(20px) [];
    }
    .demo :deep(.story > p),
    .demo :deep(.story .aside),
    .demo :deep(.origin) {
      margin-top: .ui-space(8px) [];
      line-height: 1.6;
    }
    .demo :deep(.story .b_btn) {
      margin-top: .ui-space(4px) [];
    }
    .demo :deep(.actions) {
      margin-top: .ui-space(10px) [];
    }
  }
  @media (max-width: 374px) {
    .demo-switch :deep(.tab > span) {
      flex-direction: column;
      font-size: .ui-font(12px) [];
      gap: .ui-space(2px) [];
    }
    .demos {
      padding: .ui-space(10px) [];
    }
    .demo :deep(.panel) {
      padding: .ui-space(12px) [];
    }
  }
</style>
