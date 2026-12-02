<template>
  <BButton v-if="!trial" size="small" type="text" @click="restart('smooth')">{{ t('label') }}</BButton>
  <div v-else class="keyboard-trial">
    <div class="keyboard-trial__modes" role="group" :aria-label="t('label')">
      <BButton v-for="mode in modes" :key="mode" size="small"
        :type="mode === trial ? 'primary' : 'text'" :aria-pressed="mode === trial" @click="restart(mode)">
        {{ t(mode) }}
      </BButton>
      <BButton size="small" type="text" @click="restart()">{{ t('exit') }}</BButton>
    </div>
    <span v-if="trial !== 'resize'" class="keyboard-trial__signal">{{ t('marker') }}</span>
    <output aria-live="off">{{ status }}</output>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue';
  import { useI18n } from 'vue-i18n';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import type { ChatKeyboardReading, ChatKeyboardTrial } from '@/composables/chatKeyboardTiming';

  const props = defineProps<{ trial?: ChatKeyboardTrial; reading?: ChatKeyboardReading }>();
  const modes = ['current', 'smooth', 'resize'] as const;
  const { t } = useI18n({ useScope: 'local', messages: {
    'zh-CN': { label: '键盘对照', exit: '退出', current: 'A 原曲线', smooth: 'B 平滑曲线', resize: 'C 系统避让',
      marker: '绿条 · 原生　紫条 · 网页提交',
      wait: '等待收起', system: '系统调整窗口 · 以录屏对照', delivery: '原生→网页 {a} · 位置→网页 {b}',
      decision: '{first}→方向 {a} ({source})', motion: '方向→提交 {a} · 提交→测到位移 {b}' },
    'en-US': { label: 'Keyboard comparison', exit: 'Exit', current: 'A Original', smooth: 'B Smooth curve', resize: 'C System resize',
      marker: 'Green · native　Purple · web commit',
      wait: 'Waiting for dismissal', system: 'System resize · Compare the recordings', delivery: 'Native→web {a} · Position→web {b}',
      decision: '{first}→direction {a} ({source})', motion: 'Direction→commit {a} · Commit→motion {b}' },
  } });
  const ms = (n?: number) => n === undefined ? '—' : n + 'ms';
  const status = computed(() => {
    if (props.trial === 'resize') return t('system');
    const r = props.reading;
    if (!r) return t('wait');
    const delta = (end?: number, start?: number) => ms(end === undefined || start === undefined ? undefined : end - start);
    return [
      t('delivery', { a: ms(r.delivery), b: r.measurement ? ms(r.measurement.delay) + ' (' + r.measurement.source + ')' : '—' }),
      t('decision', { first: r.firstSignal || '—', a: ms(r.direction?.elapsed), source: r.direction?.source || '—' }),
      t('motion', { a: delta(r.firstCommand, r.direction?.elapsed), b: delta(r.firstMove, r.firstCommand) }),
    ].join('\n');
  });
  function restart(mode?: ChatKeyboardTrial) {
    const url = new URL(window.location.href);
    if (mode) {
      url.searchParams.set('imeTrace', '1');
      url.searchParams.set('imeMode', mode);
    } else {
      url.searchParams.delete('imeTrace');
      url.searchParams.delete('imeMode');
    }
    // 每组都从新进入聊天室开始，重复点击当前组也可复测首轮。
    if (url.href === window.location.href) window.location.reload();
    else window.location.replace(url.href);
  }
</script>

<style scoped>
  .keyboard-trial {
    padding: var(--ui-space-4, 4px) var(--ui-space-8, 8px);
    background: var(--card-background);
    color: var(--text-color);
  }

  .keyboard-trial__modes {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-4, 4px);
  }

  .keyboard-trial__signal {
    display: block;
    border-inline-start: var(--ui-space-8, 8px) solid var(--surface-border-color);
    padding-inline-start: var(--ui-space-4, 4px);
    font-size: var(--ui-font-12, 12px);
  }

  .has-chat-ime-command .keyboard-trial__signal {
    border-inline-start-color: #a855f7;
  }

  output {
    display: block;
    min-height: calc(var(--ui-font-12, 12px) * 4.2);
    white-space: pre-line;
    font-size: var(--ui-font-12, 12px);
    line-height: 1.4;
    font-variant-numeric: tabular-nums;
  }
</style>
