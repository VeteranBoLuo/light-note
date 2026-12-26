<template>
  <section id="agent" class="landing-block" tabindex="-1">
    <div class="landing-wrap">
      <h2>{{ t('landing.agent.title') }}</h2>
      <p class="landing-lead">{{ t('landing.agent.lead') }}</p>
      <div class="landing-agent">
        <div class="landing-agent__chat">
          <div class="landing-agent__head">
            <SvgIcon class="landing-agent__icon" :src="icon.settings.agent" size="20" aria-hidden="true" />{{
              t('landing.agent.chatName')
            }}<small>{{ t('landing.agent.connected') }}</small>
          </div>
          <p class="landing-agent__question">{{ t('landing.agent.question') }}</p>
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
        </div>
        <div class="landing-agent__flow" aria-hidden="true"> <i></i><SvgIcon :src="icon.arrow_right" size="24" /> </div>
        <div class="landing-agent__result">
          <p class="landing-agent__result-head">
            <img src="/favicon.svg" alt="" width="24" height="24" />{{ t('landing.agent.result') }}
          </p>
          <div class="landing-sheet">
            <h3 class="landing-sheet__kind">
              <SvgIcon :src="icon.noteTree.libraryEmblem" size="22" aria-hidden="true" />{{ t('landing.gather.note') }}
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
              <SvgIcon :src="icon.todoWorkspace.emblem" size="22" aria-hidden="true" />{{ t('landing.gather.todo') }}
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
      <ul class="landing-agent__facts">
        <li v-for="fact in ['fact1', 'fact2', 'fact3']" :key="fact">
          <b>{{ t(`landing.agent.${fact}.title`) }}</b>
          <p>{{ t(`landing.agent.${fact}.text`) }}</p>
          <a v-if="fact === 'fact1'" class="landing-link" :href="AGENT_GUIDE_PATH" @click="actions.leaveByLink"
            >{{ t('landing.agent.guide')
            }}<SvgIcon class="landing-link__arrow" :src="icon.arrow_right" size="17" aria-hidden="true"
          /></a>
        </li>
      </ul>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import icon from '@/config/icon';
  import { useLandingActions } from '../landingActions.ts';

  const AGENT_GUIDE_PATH = '/helpCenter/ad1d6b5f-718d-4b3f-bb13-a541b4aa445f';
  const { t } = useI18n();
  const actions = useLandingActions();
</script>

<style lang="less" scoped>
  @import (reference) '@/assets/css/ui-density.less';

  .landing-agent {
    display: grid;
    grid-template-columns: minmax(0, 6fr) .ui-layout(56px) [] minmax(0, 5fr);
    align-items: center;
    margin-top: .ui-space(36px) [];
    padding: clamp(var(--ui-space-20, 20px), 3vw, var(--ui-space-40, 40px));
    border-radius: 26px;
    background: linear-gradient(150deg, var(--landing-sky), var(--landing-canvas));
  }

  .landing-agent__chat {
    padding: .ui-space(20px) [] .ui-space(24px) [] .ui-space(24px) [];
    border-radius: 18px;
    background: var(--landing-card);
    box-shadow: var(--landing-lift);
  }

  .landing-agent__head {
    display: flex;
    align-items: center;
    gap: .ui-space(9px) [];
    padding-bottom: .ui-space(14px) [];
    border-bottom: 1px solid var(--landing-hair);
    font-weight: 700;

    > .landing-agent__icon {
      flex: none;
      color: var(--landing-accent);
    }

    small {
      display: flex;
      align-items: center;
      gap: .ui-space(7px) [];
      margin-left: auto;
      color: var(--landing-muted);
      font-size: .ui-font(14px) [];
      font-weight: 400;

      &::before {
        content: '';
        width: .ui-layout(8px) [];
        height: .ui-layout(8px) [];
        border-radius: 50%;
        background: #1fae7a;
      }
    }
  }

  .landing-agent__question {
    width: max-content;
    max-width: 86%;
    margin: .ui-space(20px) [] 0 .ui-space(20px) [] auto;
    padding: .ui-space(11px) [] .ui-space(17px) [];
    border-radius: 16px 16px 4px 16px;
    background: var(--button-primary-bg);
    color: #fff;
  }

  .landing-agent__steps {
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

  .landing-agent__flow {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--landing-accent);

    i {
      width: .ui-layout(20px) [];
      margin-right: calc(-1 * var(--ui-space-6, 6px));
      border-top: 2px dotted currentColor;
    }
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

  .landing-agent__facts {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: .ui-space(28px) [] clamp(var(--ui-space-28, 28px), 4vw, var(--ui-space-56, 56px));
    margin-top: .ui-space(36px) [];

    b {
      font-size: .ui-font(18px) [];
    }

    p {
      margin-top: .ui-space(8px) [];
      color: var(--landing-muted);
      font-size: .ui-font(15px) [];
    }

    .landing-link {
      margin-top: .ui-space(10px) [];
      font-size: .ui-font(15px) [];
    }
  }

  @media (max-width: 900px) {
    .landing-agent {
      grid-template-columns: minmax(0, 1fr);
    }

    .landing-agent__flow {
      height: .ui-control(56px) [];
      transform: rotate(90deg);
    }
  }

  @media (max-width: 767px) {
    .landing-agent {
      padding: .ui-space(14px) [];
      border-radius: 20px;
    }

    .landing-agent__chat {
      padding: .ui-space(15px) [] .ui-space(16px) [] .ui-space(18px) [];
    }

    .landing-agent__question {
      max-width: 94%;
      margin: .ui-space(16px) [] 0 .ui-space(18px) [] auto;
    }

    .landing-agent__result {
      padding: .ui-space(4px) [] .ui-space(2px) [] .ui-space(2px) [];
    }

    .landing-agent__facts {
      grid-template-columns: minmax(0, 1fr);
      gap: .ui-space(22px) [];

      .landing-link {
        min-height: .ui-control(44px) [];
      }
    }
  }
</style>
