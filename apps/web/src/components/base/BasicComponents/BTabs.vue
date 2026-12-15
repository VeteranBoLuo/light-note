<template>
  <div ref="containerRef" class="flex-align-center-gap tab-container" :class="`is-${variant}`" role="tablist">
    <div
      class="dom-hover tab"
      v-for="(tab, index) in resolvedOptions"
      :key="tab.key ?? tab.label"
      :class="{
        'is-active': activeValue === (tab.key ?? tab.label),
        'has-badge': tab.badge !== undefined,
      }"
      role="tab"
      :tabindex="!tab.disabled && activeValue === (tab.key ?? tab.label) ? 0 : -1"
      :aria-disabled="tab.disabled || undefined"
      :aria-selected="activeValue === (tab.key ?? tab.label)"
      @click="tabChange(tab)"
      @keydown="handleTabKeydown($event, tab, index)"
    >
      <span
        ><slot name="label" :tab="tab">{{ tab.label }}</slot></span
      >
      <span v-if="tab.badge !== undefined" class="tab-badge" :class="{ 'is-zero': Number(tab.badge) === 0 }">
        {{ tab.badge }}
      </span>
    </div>
    <div v-if="variant === 'line'" class="underline"></div>
  </div>
</template>

<script lang="ts" setup>
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

  export interface TabItem {
    label: string;
    key?: string;
    badge?: string | number;
    disabled?: boolean;
  }

  const emit = defineEmits<{
    change: [value: string];
    select: [value: string];
  }>();
  const props = withDefaults(
    defineProps<{
      options: (string | TabItem)[];
      variant?: 'line' | 'pill' | 'segment' | 'solid';
    }>(),
    {
      options: () => [],
      variant: 'line',
    },
  );

  const activeTab = defineModel<string>('activeTab');
  const containerRef = ref<HTMLElement | null>(null);

  const resolvedOptions = computed<TabItem[]>(() =>
    props.options.map((opt) => (typeof opt === 'string' ? { label: opt } : opt)),
  );

  const activeValue = computed(() => {
    const active = activeTab.value;
    if (active == null) return '';
    const matched = resolvedOptions.value.find((t) => t.key === active || t.label === active);
    return matched ? (matched.key ?? matched.label) : active;
  });

  function tabChange(tab: string | TabItem) {
    const resolved = typeof tab === 'string' ? resolvedOptions.value.find((t) => (t.key ?? t.label) === tab) : tab;
    if (!resolved || resolved.disabled) return;
    const value = resolved.key ?? resolved.label;
    // select 对切换与重复点击都触发；change 仍只代表值真的变化。
    emit('select', value);
    if (activeValue.value === value) {
      syncUnderline(value);
      return;
    }
    activeTab.value = value;
    emit('change', value);
  }

  function handleTabKeydown(event: KeyboardEvent, tab: TabItem, index: number) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      tabChange(tab);
      return;
    }
    const horizontalKey = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    if (!horizontalKey && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const options = resolvedOptions.value;
    const step = event.key === 'ArrowLeft' || event.key === 'End' ? -1 : 1;
    let targetIndex = event.key === 'Home' ? -1 : event.key === 'End' ? options.length : index;
    for (let i = 0; i < options.length; i++) {
      targetIndex = (targetIndex + step + options.length) % options.length;
      if (!options[targetIndex]?.disabled) break;
    }
    const target = options[targetIndex];
    if (!target || target.disabled || (horizontalKey && targetIndex === index)) return;
    tabChange(target);
    nextTick(() => containerRef.value?.querySelectorAll<HTMLElement>('[role="tab"]')[targetIndex]?.focus());
  }

  function syncUnderline(value: string) {
    if (props.variant !== 'line') return;
    const tabs = containerRef.value?.querySelectorAll<HTMLElement>('.tab');
    const underline = containerRef.value?.querySelector<HTMLElement>('.underline');
    const index = resolvedOptions.value.findIndex((tab) => (tab.key ?? tab.label) === value);
    if (index >= 0 && tabs?.[index] && underline) {
      underline.style.width = `${tabs[index].offsetWidth}px`;
      underline.style.left = `${tabs[index].offsetLeft}px`;
    }
  }

  watch(
    () => [
      activeTab.value,
      ...resolvedOptions.value.map((tab) => `${tab.key ?? tab.label}:${tab.label}:${tab.badge ?? ''}`),
    ],
    ([value]) => {
      if (!value) return;
      nextTick(() => syncUnderline(String(value)));
    },
    {
      immediate: true,
    },
  );

  /*
   * 下划线的宽度/位置是按 tab 的 offsetWidth 量出来的,只在切换时算一次。
   * 刚进页面时布局还没稳(相邻面板在加载、字体还没换上),量到的是中间态的尺寸,
   * 之后没人再算 —— 表现就是刷新后下划线横跨了两个 tab(实测量到 405px,实际 tab 只有 295px)。
   * 这里补上尺寸变化后的重算。
   */
  let underlineObserver: ResizeObserver | null = null;
  const resyncTimers: number[] = [];
  const resync = () => syncUnderline(String(activeValue.value));

  onMounted(() => {
    if (props.variant !== 'line') return;
    if (typeof ResizeObserver !== 'undefined' && containerRef.value) {
      underlineObserver = new ResizeObserver(resync);
      underlineObserver.observe(containerRef.value);
      // tab 自身宽度变化(文案变长、字体换成中文字体)时容器尺寸可能不变,逐个也观察上
      containerRef.value.querySelectorAll<HTMLElement>('.tab').forEach((tab) => underlineObserver?.observe(tab));
    }
    // 兜底:窗口尺寸变化、字体加载完成,以及挂载后的几个时间点各校验一次。
    // 相邻面板(如 AI 助手)是异步挂载的,首次计算往往落在它出现之前 —— 那时 tab 还占着整行,
    // 量到的宽度比最终值大一截,下划线就会横跨到隔壁 tab 上。
    // ResizeObserver 理论上能覆盖,但实测在这个场景里不总是触发,所以补上定时校验。
    window.addEventListener('resize', resync);
    (document as any).fonts?.ready?.then?.(resync);
    requestAnimationFrame(() => requestAnimationFrame(resync));
    [120, 400, 1000].forEach((delay) => {
      const timer = window.setTimeout(resync, delay);
      resyncTimers.push(timer);
    });
  });

  onBeforeUnmount(() => {
    underlineObserver?.disconnect();
    underlineObserver = null;
    window.removeEventListener('resize', resync);
    resyncTimers.forEach((timer) => window.clearTimeout(timer));
    resyncTimers.length = 0;
  });
</script>

<style scoped lang="less">
  .tab-container {
    position: relative;
    border-bottom: 1px solid var(--card-border-color);
    padding-bottom: var(--ui-space-5, 5px);
    margin-bottom: var(--ui-space-10, 10px);
    display: flex;
    gap: var(--ui-space-24, 24px);
  }

  .tab {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-6, 6px);
    font-size: var(--ui-font-14, 14px);
    cursor: pointer;
    padding: var(--ui-space-4, 4px) 0;
    color: var(--desc-color);
    transition: color 0.2s;
    white-space: nowrap;

    &.is-active {
      color: var(--text-color);
      font-weight: 500;
    }
  }
  .tab-container .tab[aria-disabled='true'] {
    color: var(--desc-color);
    background: transparent;
    cursor: not-allowed;
    opacity: 0.62;
  }
  .tab-badge {
    min-width: var(--ui-layout-18, 18px);
    height: var(--ui-layout-18, 18px);
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0 var(--ui-space-5, 5px);
    border-radius: 9px;
    background: var(--hover-background);
    color: var(--desc-color);
    font-size: var(--ui-font-11, 11px);
    line-height: 1;
  }
  .tab-badge.is-zero {
    opacity: 0.65;
  }
  .underline {
    position: absolute;
    bottom: 0;
    left: 0;
    height: 2px;
    background-color: #615ced;
    transition:
      left 0.3s ease,
      width 0.3s ease;
  }
  .tab-container.is-pill {
    gap: var(--ui-space-4, 4px);
    margin: 0;
    padding: 0;
    border-bottom: 0;
  }
  .is-pill .tab {
    min-height: var(--ui-control-34, 34px);
    box-sizing: border-box;
    padding: var(--ui-space-7, 7px) var(--ui-space-10, 10px);
    border: 1px solid transparent;
    border-radius: 9px;
    transition:
      color 0.18s ease,
      background 0.18s ease,
      border-color 0.18s ease,
      box-shadow 0.18s ease;
  }
  .is-pill .tab:hover {
    background: color-mix(in srgb, var(--primary-color) 7%, transparent);
    color: var(--text-color);
  }
  .is-pill .tab.is-active {
    border-color: color-mix(in srgb, var(--primary-color) 18%, transparent);
    background: color-mix(in srgb, var(--primary-color) 10%, var(--background-color));
    color: var(--primary-color);
    box-shadow: 0 3px 10px color-mix(in srgb, var(--primary-color) 9%, transparent);
  }
  .is-pill .tab.is-active .tab-badge {
    background: var(--primary-color);
    color: #fff;
    opacity: 1;
  }

  .tab-container.is-segment {
    gap: 0;
    margin: 0;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    border-radius: 0;
    background: var(--card-background, var(--background-color));
  }

  .is-segment .tab {
    position: relative;
    min-height: var(--ui-control-32, 32px);
    margin: 0;
    padding: 0 var(--ui-space-14, 14px);
    border-right: 1px solid var(--surface-border-color, var(--card-border-color));
    color: var(--desc-color);
    font-size: var(--ui-font-12, 12px);
    line-height: var(--ui-control-32, 32px);
    transition:
      color 0.16s ease,
      background 0.16s ease,
      box-shadow 0.16s ease;
  }

  .is-segment .tab:last-of-type {
    border-right: 0;
  }

  .is-segment .tab:hover {
    color: var(--text-color);
    background: color-mix(in srgb, var(--primary-color) 4%, var(--card-background));
  }

  .is-segment .tab.is-active {
    color: var(--primary-color);
    font-weight: 650;
    background: color-mix(in srgb, var(--primary-color) 8%, var(--card-background));
    box-shadow: inset 0 -2px 0 var(--primary-color);
  }

  .tab-container.is-solid {
    width: fit-content;
    max-width: 100%;
    gap: var(--ui-space-4, 4px);
    margin: 0;
    padding: var(--ui-space-4, 4px);
    overflow: hidden;
    border: 1px solid var(--surface-border-color, var(--card-border-color));
    border-radius: 14px;
    background: var(--workspace-panel-bg-color, var(--card-background));
  }

  .is-solid .tab {
    min-width: var(--ui-layout-122, 122px);
    min-height: var(--ui-control-40, 40px);
    justify-content: center;
    margin: 0;
    padding: 0 var(--ui-space-18, 18px);
    border: 0;
    border-radius: 10px;
    color: var(--text-color-secondary, var(--desc-color));
    font-size: var(--ui-font-14, 14px);
    line-height: 1.35;
    transition:
      color 0.16s ease,
      background 0.16s ease;
  }

  .is-solid .tab:hover {
    color: var(--text-color);
    background: var(--hover-background);
  }

  .is-solid .tab:focus-visible {
    z-index: 1;
    outline: 2px solid var(--b-tabs-accent-color, var(--primary-color));
    outline-offset: 1px;
  }

  .is-solid .tab.is-active {
    color: #fff;
    font-weight: 700;
    background: var(--b-tabs-accent-color, var(--primary-color));
  }

  .is-solid .tab.is-active .tab-badge {
    color: #fff;
    background: rgba(255, 255, 255, 0.2);
    opacity: 1;
  }
</style>
