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
      wait: 'IME · 等待收起', system: '系统调整窗口 · 以录屏对照', notices: '原生通知→网页 {a} · 网页→位移 {b}', sample: '提交位移 {command} · 实测位置→网页 {value}' },
    'en-US': { label: 'Keyboard comparison', exit: 'Exit', current: 'A Original', smooth: 'B Smooth curve', resize: 'C System resize',
      wait: 'IME · Waiting for dismissal', system: 'System resize · Compare the recordings', notices: 'Native→web {a} · Web→motion {b}', sample: 'Motion submitted {command} · Position→web {value}' },
  } });
  const ms = (n?: number) => n === undefined ? '—' : n + 'ms';
  const status = computed(() => {
    if (props.trial === 'resize') return t('system');
    const r = props.reading;
    if (!r) return t('wait');
    const sample = r.measurement;
    return t('notices', { a: ms(r.delivery), b: ms(r.firstMove) }) + '\n'
      + t('sample', { command: ms(r.firstCommand), value: sample ? ms(sample.delay) + ' (' + sample.source + ')' : '—' });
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

  output {
    display: block;
    min-height: calc(var(--ui-font-12, 12px) * 2.8);
    white-space: pre-line;
    font-size: var(--ui-font-12, 12px);
    line-height: 1.4;
    font-variant-numeric: tabular-nums;
  }
</style>
