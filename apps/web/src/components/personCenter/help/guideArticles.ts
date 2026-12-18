import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import useUserStore from '@/store/useUser';
import { getAdminContextToken } from '@/utils/authStorage';
import { loadFeatureState } from '@/composables/useAiSkillAvailability';
import type { HelpArticle } from './helpCatalog';

const pages = [
  { key: 'explain', skillId: 'note.explain_excerpt' },
  { key: 'title', skillId: 'note.transform_text' },
] as const;
type GuideScene = (typeof pages)[number];

export type GuideArticle = HelpArticle & {
  scene: GuideScene;
  purpose: string;
  steps: string[][];
  fee: string;
};
export const guideId = (scene: GuideScene) => 'ai-guide-' + scene.key;

export function guideArticle(scene: GuideScene, l: (id: string) => string): GuideArticle {
  const { key } = scene;
  const title = l(key + 'Title');
  const purpose = l(key + 'Purpose');
  const steps = [
    ['open', key + 'Start'],
    ['run', key + 'Run'],
  ];
  const fee = l('pageFee');
  const heading = l(key + 'Source');
  const translated = steps.map((pair) => pair.map(l));
  const content =
    '<h1>' +
    title +
    '</h1><p>' +
    purpose +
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
    steps: translated,
    helpSection: l('heading'),
    content,
    scene,
    fee,
  };
}
export function useGuideArticles() {
  const { t } = useI18n();
  const user = useUserStore();
  const owner = computed(() =>
    user.id &&
    user.role !== 'visitor' &&
    !user.adminPreview &&
    !user.visitorWorkspace &&
    !user.adminContext &&
    !getAdminContextToken()
      ? user.id
      : '',
  );
  const scenes = shallowRef<GuideScene[]>([]),
    checking = ref(false),
    failure = ref('');
  const guides = computed(() => scenes.value.map((scene) => guideArticle(scene, (id) => t('aiGuide.' + id))));
  let read: AbortController | undefined;
  function clear() {
    read?.abort();
    checking.value = false;
    scenes.value = [];
    failure.value = '';
  }
  async function check() {
    read?.abort();
    const account = owner.value;
    if (!account || document.hidden) {
      clear();
      return;
    }
    const c = (read = new AbortController());
    checking.value = true;
    failure.value = '';
    try {
      if (!navigator.onLine) throw Error('offline');
      const state = await loadFeatureState();
      if (c.signal.aborted || account !== owner.value || document.hidden) return;
      if (!state) throw Error('config unavailable');
      scenes.value =
        state.kernelEnabled && state.skills.note
          ? pages.filter(({ skillId }) => state.availableSkills.some((s) => s.id === skillId))
          : [];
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
  return { guides, checking, failure, refresh, owner };
}
