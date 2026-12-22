import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import useUserStore from '@/store/useUser';
import { getAdminContextToken } from '@/utils/authStorage';
import { isSkillEnabled, loadFeatureState } from '@/composables/useAiSkillAvailability';
import type { HelpArticle } from './helpCatalog';

const pages = [
  { key: 'explain', skillId: 'note.explain_excerpt', target: '/noteLibrary', fee: 'pageFee' },
  { key: 'title', skillId: 'note.transform_text', target: 'quick-note', fee: 'pageFee' },
  { key: 'bookmark', skillId: 'bookmark.parse_url', target: '/manage/editBookmark/add', fee: 'bookmarkFee' },
  { key: 'summary', skillId: 'note.batch_summarize', target: '/noteLibrary', fee: 'resourceFee' },
  // 资源中心的对比操作位于提炼面板内，两个能力都要可用。
  { key: 'compare', skillId: 'search.compare_selected', panel: 'search.summarize_selected', target: '/search', fee: 'resourceFee' },
  { key: 'tag', skillId: 'tag.ask', target: '/manage/tagMg', fee: 'resourceFee' },
  { key: 'file', skillId: 'file.summarize', target: '/cloudSpace', fee: 'pageFee' },
  { key: 'todo', skillId: 'todo.breakdown', target: '/todo/new', fee: 'pageFee' },
  { key: 'help', skillId: 'help.answer', target: 'help-ask', fee: 'pageFee' },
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
  const fee = l(scene.fee);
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
    user.id !== 'visitor' &&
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
      scenes.value = pages.filter((scene) =>
        isSkillEnabled(state, scene.skillId) && (!('panel' in scene) || isSkillEnabled(state, scene.panel)),
      );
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
