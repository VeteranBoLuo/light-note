import { apiBasePost } from '@/http/request.ts';

export type AiProductEventName =
  | 'workshop_entry_impression'
  | 'workshop_entry_opened'
  | 'workshop_project_created'
  | 'workshop_resources_added'
  | 'workshop_project_opened'
  | 'ai_entry_impression'
  | 'translation_first_received'
  | 'translation_first_displayed'
  | 'ai_entry_opened'
  | 'ai_material_added'
  | 'ai_material_removed'
  | 'ai_scope_changed'
  | 'ai_prompt_submitted'
  | 'ai_first_activity'
  | 'ai_first_token'
  | 'ai_completed'
  | 'ai_stopped'
  | 'ai_source_opened'
  | 'ai_source_feedback'
  | 'ai_result_saved'
  | 'ai_result_applied'
  | 'ai_change_previewed'
  | 'ai_change_edited'
  | 'ai_change_confirmed'
  | 'ai_change_succeeded'
  | 'ai_change_undone'
  | 'ai_feedback_submitted'
  | 'ai_closed_while_generating'
  | 'ai_draft_restored'
  | 'ai_error_retried'
  | 'ai_error_recovered'
  | 'ai_memory_candidate_reviewed'
  | 'ai_memory_state_changed'
  | 'ai_skill_opened'
  | 'ai_skill_started'
  | 'ai_skill_first_token'
  | 'ai_skill_completed'
  | 'ai_skill_failed'
  | 'ai_skill_applied'
  | 'ai_skill_result_action'
  | 'ai_skill_cancelled'
  | 'ai_skill_scope_rejected'
  | 'note_tree_opened'
  | 'note_tree_node_expanded'
  | 'note_tree_branch_selected'
  | 'note_tree_page_opened'
  | 'note_tree_child_created'
  | 'note_tree_node_moved'
  | 'note_tree_move_rejected'
  | 'note_tree_subtree_deleted'
  | 'note_tree_mobile_sheet_opened'
  | 'note_branch_ai_selected'
  | 'note_branch_ai_answered';

export type AiProductEventDimensions = Partial<{
  measurementVersion: '2';
  adoptionKind: 'draft' | 'insert' | 'copy' | 'saved';
  entrySource: 'workbench' | 'workshop' | 'resource_menu' | 'resource_batch' | 'project' | 'result';
  surface:
    | 'edge'
    | 'shortcut'
    | 'note_detail'
    | 'note_library'
    | 'search'
    | 'bookmark_manage'
    | 'cloud_space'
    | 'tag_detail'
    | 'workspace'
    | 'conversation'
    | 'memory'
    | 'desktop'
    | 'mobile'
    | 'ai'
    | 'detail'
    | 'library'
    | 'help.center'
    | 'todo_editor'
    | 'quick_capture.todo'
    | 'quick_capture.note'
    | 'bookmark.form'
    | 'bookmark.quick_save'
    | 'browser_extension.bookmark'
    | 'file.preview'
    | 'weekly_report'
    | 'note.preview'
    | 'bookmark.archive'
    | 'note.detail'
    | 'note.editor.selection';
  device: 'desktop' | 'tablet' | 'mobile' | 'unknown';
  mode: 'ask' | 'organize';
  intent: 'ask' | 'find' | 'summarize' | 'compare' | 'organize' | 'extract_todos' | 'find_related' | 'unknown';
  materialType: 'note' | 'bookmark' | 'file' | 'tag' | 'attachment' | 'mixed' | 'unknown';
  scopeMode: 'selected' | 'collection' | 'all_notes' | 'all_resources' | 'unknown';
  lengthBucket: '0' | '1_50' | '51_200' | '201_500' | '501_plus';
  durationBucket: 'under_1s' | '1_3s' | '3_10s' | '10_30s' | '30_120s' | '120s_plus';
  issueType: 'unsupported' | 'outdated' | 'missing' | 'wrong_target' | 'other' | 'none';
  outcome:
    'success' | 'failed' | 'stopped' | 'cancelled' | 'conflict' | 'expired' | 'recovered' | 'rejected' | 'unavailable';
  stage: 'idle' | 'planning' | 'retrieving' | 'reading' | 'answering' | 'saving' | 'completed' | 'failed';
  actionType:
    | 'save_new'
    | 'append'
    | 'merge'
    | 'apply'
    | 'undo'
    | 'confirm'
    | 'retry'
    | 'open'
    | 'accept'
    | 'pause'
    | 'resume'
    | 'edit'
    | 'delete';
  scopeType: 'global' | 'conversation' | 'resource' | 'temporary';
  memoryType: 'preference' | 'stable_fact' | 'project' | 'temporary_state' | 'unknown';
  memoryState: 'candidate' | 'active' | 'paused' | 'expired' | 'deleted';
  depthBucket: 'root' | '1_2' | '3_4' | '5_6' | '7_8' | 'overflow';
  childCountBucket: '0' | '1_3' | '4_10' | '11_50' | '51_plus';
  subtreeSizeBucket: '0' | '1' | '2_10' | '11_50' | '51_200' | '201_plus';
  result: 'success' | 'failed' | 'rejected' | 'conflict' | 'cancelled' | 'unavailable';
  conversationId: string;
  requestId: string;
  messageId: string;
  sourceId: string;
  evidenceRef: string;
  changeSetId: string;
  taskId: string;
  observedAtMs: number;
  memoryId: string;
  entryId: string;
  errorCode: string;
  materialCount: number;
  sourceCount: number;
  failureCount: number;
  selectedCount: number;
  itemCount: number;
  retryable: boolean;
  restored: boolean;
  temporarySession: boolean;
  externalWeb: boolean;
  skillId: string;
  resourceType: 'note' | 'bookmark' | 'file' | 'todo' | 'tag' | 'help' | 'search' | 'mixed' | 'none';
  resourceCountBucket: '0' | '1' | '2_5' | '6_10' | '11_20' | '21_plus';
  inputLengthBucket: '0' | '1_50' | '51_200' | '201_500' | '501_plus';
  outputLengthBucket: '0' | '1_50' | '51_200' | '201_500' | '501_plus';
}>;

export type AiSkillTelemetrySurface = NonNullable<AiProductEventDimensions['surface']>;
export type AiSkillTelemetryResourceType = NonNullable<AiProductEventDimensions['resourceType']>;

export function aiResourceCountBucket(count: number): AiProductEventDimensions['resourceCountBucket'] {
  if (count <= 0) return '0';
  if (count === 1) return '1';
  if (count <= 5) return '2_5';
  if (count <= 10) return '6_10';
  if (count <= 20) return '11_20';
  return '21_plus';
}

export function aiLengthBucket(length: number): AiProductEventDimensions['lengthBucket'] {
  if (length <= 0) return '0';
  if (length <= 50) return '1_50';
  if (length <= 200) return '51_200';
  if (length <= 500) return '201_500';
  return '501_plus';
}

export function aiDurationBucket(durationMs: number): AiProductEventDimensions['durationBucket'] {
  if (durationMs < 1_000) return 'under_1s';
  if (durationMs < 3_000) return '1_3s';
  if (durationMs < 10_000) return '3_10s';
  if (durationMs < 30_000) return '10_30s';
  if (durationMs < 120_000) return '30_120s';
  return '120s_plus';
}

export async function recordAiProductEvent(event: AiProductEventName, dimensions: AiProductEventDimensions = {}) {
  try {
    const id = typeof globalThis.crypto?.randomUUID === 'function' ? globalThis.crypto.randomUUID() : undefined;
    return await apiBasePost('/api/common/recordAiEvent', { id, event, dimensions }, { silent: true });
  } catch {
    // Telemetry, including synchronous transport/crypto failures, is a side effect.
    return undefined;
  }
}

export function recordAiSkillApplied({
  skillId,
  requestId,
  adoptionKind,
  surface,
  resourceType = 'none',
  resourceCount = 0,
}: {
  skillId: string;
  requestId: string;
  adoptionKind: NonNullable<AiProductEventDimensions['adoptionKind']>;
  surface: AiSkillTelemetrySurface;
  resourceType?: AiSkillTelemetryResourceType;
  resourceCount?: number;
}) {
  if (!requestId) return Promise.resolve(undefined);
  return recordAiProductEvent('ai_skill_applied', {
    skillId,
    requestId,
    adoptionKind,
    measurementVersion: '2',
    surface,
    resourceType,
    resourceCountBucket: aiResourceCountBucket(resourceCount),
    outcome: 'success',
  });
}
