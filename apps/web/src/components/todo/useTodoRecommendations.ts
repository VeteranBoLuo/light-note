import { computed, ref, shallowReactive, watch, type Ref } from 'vue';
import { createAiSkillRequest, executeAiSkill } from '@/api/aiSkillApi';
import { searchCacheRevision, searchIdentityVersion } from '@/api/searchCache';
import { isTodoRelatedResourceList, type TodoRelatedResource } from '@lightnote/shared/ai-skill-protocol';

export const relatedSkillId = 'todo.related_resources';
interface Entry {
  rows?: TodoRelatedResource[];
  error?: unknown;
  loading: boolean;
  checkedAt: number;
  revision: number;
}
export function useTodoRecommendations(title: Ref<string>, description: Ref<string>) {
  const normalize = (value: string) => value.trim().replace(/\s+/gu, ' ');
  const input = computed(() => ({ title: normalize(title.value), description: normalize(description.value) }));
  const key = computed(() => (input.value.title || input.value.description ? JSON.stringify(input.value) : ''));
  const requested = ref('');
  const entries = shallowReactive(new Map<string, Entry>());
  const stale = computed(() => Boolean(key.value && requested.value !== key.value));
  const current = computed(() => (requested.value === key.value ? entries.get(key.value) : undefined));
  function reset() {
    entries.clear();
    requested.value = '';
  }
  watch(searchIdentityVersion, reset, { flush: 'sync' });
  async function load() {
    const id = key.value;
    requested.value = id;
    if (!id) return;
    const previous = entries.get(id);
    if (previous?.loading) return;
    const revision = searchCacheRevision();
    const reusable = previous && previous.revision === revision && Date.now() - previous.checkedAt < 86400000;
    const entry: Entry = { rows: reusable ? previous.rows : undefined, loading: true, revision, checkedAt: 0 };
    entries.set(id, entry);
    const request = createAiSkillRequest({ skillId: relatedSkillId, input: input.value, surface: 'todo_editor' });
    try {
      const response = await executeAiSkill(request, { timeout: 80000 });
      if (entries.get(id) !== entry) return;
      const result = response.result;
      if (result?.kind !== 'field_suggestions' || !isTodoRelatedResourceList(result.items))
        throw new Error('Invalid related materials');
      entries.delete(id);
      entries.set(id, { rows: result.items, loading: false, revision, checkedAt: Date.now() });
      if (entries.size > 12) {
        for (const [old, value] of entries) {
          if (old !== id && !value.loading) {
            entries.delete(old);
            break;
          }
        }
      }
    } catch (error) {
      if (entries.get(id) === entry) entries.set(id, { error, loading: false, revision, checkedAt: 0 });
    }
  }
  return { key, stale, current, load, reset };
}
