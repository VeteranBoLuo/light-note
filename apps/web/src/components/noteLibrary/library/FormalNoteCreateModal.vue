<template>
  <NewNotePickerModal
    :visible="visible"
    :draft-hint="draftHint"
    :builtin-templates="orderedBuiltinTemplates"
    :my-templates="orderedMyTemplates"
    :my-templates-state="myTemplatesState"
    @update:visible="!$event && emit('cancel')"
    @select-blank="selectBlank"
    @select-builtin="selectBuiltin"
    @select-mine="selectMine"
    @manage="openTemplateManager"
    @retry="loadMyTemplates"
  />
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import NewNotePickerModal from '@/components/noteLibrary/library/NewNotePickerModal.vue';
  import { apiBasePost } from '@/http/request';
  import { blockGuestWrite } from '@/composables/useGuestGuard';
  import { BUILTIN_NOTE_TEMPLATES, sortBuiltinNoteTemplates } from '@/config/noteTemplates';

  type NoteEditorType = 'html' | 'markdown' | 'drawing';
  type TemplateLoadState = 'idle' | 'loading' | 'success' | 'error';

  interface MyTemplate {
    id: string;
    name: string;
    description?: string;
    type: string;
  }

  defineProps<{ visible: boolean; draftHint?: string }>();
  const emit = defineEmits<{
    cancel: [];
    navigate: [target: { path: string; query?: Record<string, string> }];
  }>();
  const myTemplates = ref<MyTemplate[]>([]);
  const myTemplatesState = ref<TemplateLoadState>('idle');
  const templateUsage = ref<Record<string, number>>(readTemplateUsage());
  let templatesRequestSequence = 0;

  const orderedBuiltinTemplates = computed(() => sortBuiltinNoteTemplates(BUILTIN_NOTE_TEMPLATES, templateUsage.value));
  const orderedMyTemplates = computed(() =>
    [...myTemplates.value].sort(
      (left, right) =>
        Number(templateUsage.value[`mine:${right.id}`] || 0) - Number(templateUsage.value[`mine:${left.id}`] || 0),
    ),
  );

  void loadMyTemplates();

  function readTemplateUsage(): Record<string, number> {
    try {
      const parsed = JSON.parse(localStorage.getItem('note-template-recent-usage') || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  async function loadMyTemplates() {
    const sequence = ++templatesRequestSequence;
    if (myTemplatesState.value !== 'success') myTemplatesState.value = 'loading';
    try {
      const response = await apiBasePost('/api/note/queryNoteTemplates');
      if (sequence !== templatesRequestSequence) return;
      if (response.status === 200) {
        myTemplates.value = Array.isArray(response.data) ? response.data : [];
        myTemplatesState.value = 'success';
      } else {
        myTemplatesState.value = 'error';
      }
    } catch {
      if (sequence === templatesRequestSequence) myTemplatesState.value = 'error';
    }
  }

  function rememberTemplate(query: Record<string, string>) {
    const key = query.builtin ? `builtin:${query.builtin}` : query.templateId ? `mine:${query.templateId}` : '';
    if (!key) return;
    templateUsage.value = { ...templateUsage.value, [key]: Date.now() };
    try {
      localStorage.setItem('note-template-recent-usage', JSON.stringify(templateUsage.value));
    } catch {
      // 禁用本地存储时仍可使用模板。
    }
  }

  function openNote(query: Record<string, string>) {
    if (blockGuestWrite('add-note')) return emit('cancel');
    rememberTemplate(query);
    emit('navigate', { path: '/noteLibrary/add', query });
  }

  function selectBlank(type: NoteEditorType) {
    openNote({ type });
  }

  function selectBuiltin(template: { key: string; type: NoteEditorType }) {
    openNote({ type: template.type, builtin: template.key });
  }

  function selectMine(template: MyTemplate) {
    openNote({ type: template.type, templateId: template.id });
  }

  function openTemplateManager() {
    emit('navigate', { path: '/noteLibrary/templates' });
  }
</script>
