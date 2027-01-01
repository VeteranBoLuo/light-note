<template>
  <BCard as="section" class="service-sheet" padding="0">
    <div v-if="error" class="notice" role="alert"
      >{{ l('servicesUnavailable') }} <BButton @click="refresh">{{ l('retry') }}</BButton></div
    >
    <slot :run="run" :queue="board?.queue" :paused="paused" :waiting="waiting" :busy="busy" :toggle-history="act" />
    <AutomationBudget v-if="board" :board="board" :claimed="claimed" @changed="refresh" />
    <BLoading v-else-if="!error" inline loading delayed />
  </BCard>
</template>
<script setup lang="ts">
  import { computed, ref, onMounted, onBeforeUnmount, watch } from 'vue';
  import { membershipService as api, type Summary, type Board } from '@/api/memberServices';
  import AutomationBudget from './AutomationBudget.vue';
  import BLoading from '@/components/base/BasicComponents/BLoading.vue';
  import BCard from '@/components/base/BasicComponents/BCard.vue';
  import BButton from '@/components/base/BasicComponents/BButton.vue';
  import message from '@/components/base/BasicComponents/BMessage/BMessage';
  import { useServiceText } from './serviceUi';
  const props = defineProps<{ summary: Summary; claimed: boolean; visible: boolean }>();
  const emit = defineEmits<{ reload: []; bookmarkRemaining: [number] }>();
  const { l } = useServiceText();
  const board = ref<Board>(),
    busy = ref(false),
    error = ref(false);
  const run = computed(() => (props.summary.tags && board.value?.run?.state !== 'cancelled' ? board.value?.run : null));
  const paused = computed(() => run.value?.state === 'paused');
  const waiting = computed(() => !!board.value?.queue.waitingHistory);
  let timer: ReturnType<typeof setTimeout> | undefined,
    seq = 0,
    lastSummary = Date.now();
  const archiving = computed(() => props.summary.archive && props.summary.counts.archiveActive > 0);
  watch(archiving, () => schedule());
  function schedule() {
    clearTimeout(timer);
    if (!props.visible || document.hidden) return;
    const working = (run.value?.state === 'running' && !waiting.value) || board.value?.queue.fresh;
    timer = setTimeout(refresh, working ? 5000 : archiving.value ? 10000 : 45000);
  }
  function accept(data: Board) {
    const prior = board.value;
    const next = data.run;
    if (next && prior?.run?.batch === next.batch && prior.run.discovered === next.discovered)
      next.total ??= prior.run.total;
    board.value = data;
    error.value = false;
    emit('bookmarkRemaining', data.allowance.remaining);
    if (
      prior &&
      (Date.now() - lastSummary >= (archiving.value ? 10000 : 45000) ||
        prior.run?.discovered !== next?.discovered ||
        prior.run?.state !== next?.state ||
        (prior.queue.fresh && !data.queue.fresh))
    ) {
      lastSummary = Date.now();
      emit('reload');
    }
  }
  async function refresh() {
    clearTimeout(timer);
    if (!props.visible || document.hidden || busy.value) return;
    const id = ++seq;
    try {
      const previous = run.value;
      const data = await api<Board>(
        'board',
        previous?.total ? { batch: previous.batch, discovered: previous.discovered } : {},
      );
      if (id === seq) accept(data);
    } catch {
      if (id === seq) error.value = true;
    } finally {
      if (id === seq) schedule();
    }
  }
  async function act() {
    if (busy.value || !run.value) return;
    const id = ++seq;
    busy.value = true;
    clearTimeout(timer);
    try {
      const data = await api<Board>(paused.value ? 'resumeHistory' : 'pauseHistory', {
        revision: props.summary.revision,
        batch: run.value.batch,
      });
      if (id === seq) accept(data);
    } catch {
      if (id !== seq) return;
      message.error(l('couldNotSaveSettingsRefreshed'));
      emit('reload');
    } finally {
      if (id === seq) {
        busy.value = false;
        schedule();
      }
    }
  }
  watch(
    () => props.visible,
    () => void refresh(),
  );
  onMounted(() => {
    document.addEventListener('visibilitychange', refresh);
    void refresh();
  });
  onBeforeUnmount(() => {
    ++seq;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', refresh);
  });
</script>
<style scoped>
  .service-sheet {
    border-radius: 0 0 var(--ui-space-14, 14px) var(--ui-space-14, 14px);
    overflow: hidden;
  }
  .notice {
    padding: var(--ui-space-16, 16px);
  }
</style>
