<template>
  <div class="story">
    <h3>{{ s('title') }}</h3>
    <p>{{ s('body') }}</p>
    <div class="origin">
      <h4>
        <SvgIcon :src="demoIcons.todo" size="22" aria-hidden="true" />
        {{ planText('title') }}
      </h4>
      <p>{{ planText('body') }}</p>
    </div>
    <BButton type="text" trailing-chevron @click="swap">
      {{ s('swap') }} · {{ s('plan' + (1 - plan) + '.title') }}
    </BButton>
  </div>
  <div class="panel plan">
    <h4>
      <SvgIcon :src="running ? demoIcons.todo : demoIcons.ai" size="22" aria-hidden="true" />
      {{ running ? planText('title') : s('suggest') }}
      <small>{{ running ? t('landing.demo.sample') : s('pick') }}</small>
    </h4>
    <div v-if="running" class="meter" :class="{ finished: !next }" role="status">
      <div class="ring" :style="{ '--progress': (100 * completed) / selected.length + '%' }">
        {{ completed }}/{{ selected.length }}
      </div>
      <div>
        <b>{{ s(!next ? 'complete' : completed ? 'next' : 'first') }}</b>
        <p>{{ planText(next?.id ?? 'done') }}</p>
      </div>
    </div>
    <div class="steps" :class="{ running }">
      <BCheckbox
        v-for="step in running ? selected : steps"
        :key="step.id"
        controlled
        :model-value="running ? step.done : step.keep"
        @change="toggle(step, $event)"
      >
        {{ planText(step.id) }}
      </BCheckbox>
    </div>
    <div v-if="!running" class="actions">
      <span role="status">{{ t('landing.demo.todo.selected', { n: selected.length }) }}</span>
      <BButton type="primary" trailing-chevron :disabled="!selected.length" @click="running = true">
        {{ s('generate') }}
      </BButton>
    </div>
    <div v-else-if="suggesting && next" class="actions extra">
      <div>
        <b>{{ s('suggestion') }}</b>
        <p>{{ planText('step4') }}</p>
      </div>
      <BButton type="text" @click="suggesting = false">{{ s('skip') }}</BButton>
      <BButton type="primary" @click="add">{{ s('add') }}</BButton>
    </div>
    <div v-else class="actions">
      <BButton
        type="text"
        @click="
          running = false;
          suggesting = false;
        "
      >
        {{ s('back') }}
      </BButton>
      <BButton v-if="!next" type="text" @click="reset">{{ t('landing.demo.restore') }}</BButton>
      <BButton v-else-if="steps.length === 4" type="text" :leading-icon="demoIcons.ai" @click="suggesting = true">
        {{ s('more') }}
      </BButton>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import SvgIcon from '@/components/base/SvgIcon/src/SvgIcon.vue';
  import { demoIcons } from '../landingDemo';

  import BCheckbox from '@/components/base/BasicComponents/BCheckbox.vue';
  const { t } = useI18n();
  const s = (k: string) => t('landing.demo.todo.' + k);
  const plan = ref(0),
    running = ref(false),
    suggesting = ref(false);
  const planText = (key: string) => s('plan' + plan.value + '.' + key);
  const makeStep = (n: number) => ({ id: 'step' + n, keep: true, done: false });
  const original = () => [0, 1, 2, 3].map(makeStep);
  const steps = ref(original());
  const selected = computed(() => steps.value.filter((step) => step.keep));
  const completed = computed(() => selected.value.filter((step) => step.done).length);
  const next = computed(() => selected.value.find((step) => !step.done));
  function toggle(step: ReturnType<typeof makeStep>, checked: boolean) {
    if (running.value) {
      step.done = checked;
      if (!next.value) suggesting.value = false;
    } else {
      step.keep = checked;
      if (!checked) step.done = false;
    }
  }
  function reset() {
    running.value = false;
    suggesting.value = false;
    steps.value = original();
  }
  function swap() {
    plan.value = 1 - plan.value;
    reset();
  }
  function add() {
    steps.value.push(makeStep(4));
    suggesting.value = false;
  }
</script>
<style scoped lang="less">
  @import (reference) '@/assets/css/ui-density.less';
  .steps {
    margin: .ui-space(12px) [] 0;
    display: grid;
  }
  .steps .b-checkbox {
    padding: .ui-space(11px) [] .ui-space(4px) [];
    font-size: .ui-font(15px) [];
    line-height: 1.5;
    white-space: normal;
    align-items: center;
  }
  .steps .b-checkbox:hover {
    background: var(--landing-canvas);
    border-radius: 8px;
  }
  .running :deep(.b-checkbox__inner) {
    border-radius: 50%;
  }
  .running :deep(.is-checked .b-checkbox__inner) {
    background: #09805e;
    border-color: #09805e;
  }
  .running :deep(.is-checked .b-checkbox__label) {
    text-decoration: line-through;
    color: var(--landing-muted);
  }
  .actions {
    border-top: .ui-space(1px) [] solid var(--landing-line);
    padding-top: .ui-space(12px) [];
    flex-wrap: wrap;
  }
  .extra > div {
    flex: 1 1 48%;
  }
  .extra p,
  .meter p {
    margin-top: .ui-space(4px) [];
    font-size: .ui-font(15px) [];
    line-height: 1.5;
    color: var(--landing-ink);
  }
  .meter {
    display: flex;
    align-items: center;
    gap: .ui-space(14px) [];
    background: var(--landing-mist);
    padding: .ui-space(14px) [];
    border-radius: 14px;
    margin-top: .ui-space(16px) [];
    --tone: var(--landing-accent);
  }
  .finished {
    --tone: var(--landing-yes);
  }
  .ring {
    width: .ui-layout(56px) [];
    aspect-ratio: 1;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background:
      radial-gradient(closest-side, var(--landing-card) 82%, transparent 84%),
      conic-gradient(var(--tone) var(--progress), var(--landing-tab-line) 0);
    font-size: .ui-font(15px) [];
    font-weight: 700;
  }
  .meter b,
  .extra b {
    font-size: .ui-font(14px) [];
    color: var(--tone, var(--landing-accent));
  }
  @media (max-width: 980px) {
    .extra > div {
      flex-basis: 100%;
    }
    .steps .b-checkbox {
      padding: .ui-space(9px) [] 0;
      font-size: .ui-font(14px) [];
    }
    .meter {
      padding: .ui-space(10px) [];
    }
    .ring {
      width: .ui-layout(48px) [];
    }
  }
</style>
