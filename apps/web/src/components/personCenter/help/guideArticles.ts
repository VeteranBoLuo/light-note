import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { assistantGuide, type GuideScene } from '@/api/assistantStatus';
import { useGuideBridge } from '@/components/assistant/guide';
import type { HelpArticle } from './helpCatalog';

export type GuideArticle = HelpArticle & {
  scene: GuideScene;
  purpose: string;
  prompt: string;
  steps: string[][];
  fee: string;
};
export const guideId = (scene: GuideScene) => 'ai-guide-' + scene.key;

export function guideArticle(scene: GuideScene, l: (id: string) => string): GuideArticle {
  const { key, entry, confirm } = scene;
  const title = l(key + 'Title'),
    purpose = l(key + 'Purpose');
  const prompt = entry === 'assistant' ? l(key + 'Prompt') : '';
  const steps =
    entry === 'page'
      ? [
          ['open', key + 'Start'],
          ['run', key + 'Run'],
        ]
      : key === 'today'
        ? [
            ['todayStart', 'todaySelect'],
            ['verify', 'todayCheck'],
          ]
        : [
            ['select', key === 'extract' ? 'notes' : 'linksSelect'],
            ['verify', key + 'Check'],
            ...(confirm ? [['confirm', key + 'Save']] : []),
          ];
  const fee =
    entry === 'page'
      ? l('pageFee')
      : l(key === 'extract' ? 'extractFee' : 'modelFee') + (confirm ? ' ' + l('saveFee') : '');
  const heading = l(entry === 'assistant' ? 'assistant' : key + 'Source');
  const translated = steps.map((pair) => pair.map(l));
  // 只由本地审阅过的文案生成搜索摘要与大纲，服务端和链接均不能指定问法。
  const content =
    '<h1>' +
    title +
    '</h1><p>' +
    purpose +
    ' ' +
    prompt +
    '</p><h2>' +
    heading +
    '</h2><p>' +
    translated.flat().join(' ') +
    '</p><h2>' +
    l('fee') +
    '</h2><p>' +
    fee +
    '</p>';
  return {
    id: guideId(scene),
    title,
    purpose,
    prompt,
    steps: translated,
    helpSection: l('heading'),
    content,
    scene,
    fee,
  };
}
export function useGuideArticles() {
  const bridge = useGuideBridge(),
    { t } = useI18n();
  const owner = computed(() => bridge?.owner.value ?? '');
  const scenes = shallowRef<GuideScene[]>([]),
    checking = ref(false),
    failure = ref(''),
    denied = ref('');
  const guides = computed(() => scenes.value.map((scene) => guideArticle(scene, (id) => t('aiGuide.' + id))));
  let read: AbortController | undefined;
  function clear() {
    read?.abort();
    checking.value = false;
    scenes.value = [];
    failure.value = denied.value = '';
  }
  async function check(trial?: GuideArticle, active = () => true) {
    read?.abort();
    const account = owner.value;
    if (!account || document.hidden) {
      clear();
      return;
    }
    const c = (read = new AbortController());
    checking.value = true;
    failure.value = denied.value = '';
    try {
      if (!navigator.onLine) throw Error('offline');
      const current = await assistantGuide(c.signal);
      if (c.signal.aborted || account !== owner.value || document.hidden) return;
      scenes.value = current;
      if (trial && active()) {
        const scene = current.find((s) => guideId(s) === trial.id && s.entry === 'assistant');
        if (!scene || scene.confirm !== trial.scene.confirm || !bridge?.launch.value?.(scene.key))
          denied.value = String(trial.id);
      }
    } catch {
      if (!c.signal.aborted) {
        scenes.value = [];
        failure.value = 'failed';
      }
    } finally {
      if (!c.signal.aborted) checking.value = false;
    }
  }
  function refresh() {
    void check();
  }
  watch(
    owner,
    () => {
      clear();
      refresh();
    },
    { flush: 'sync' },
  );
  onMounted(() => {
    refresh();
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    document.addEventListener('visibilitychange', refresh);
  });
  onBeforeUnmount(() => {
    clear();
    window.removeEventListener('online', refresh);
    window.removeEventListener('offline', refresh);
    document.removeEventListener('visibilitychange', refresh);
  });
  return { guides, checking, failure, denied, check, refresh, owner };
}
