import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const dialogSource = readFileSync(
  resolve(process.cwd(), 'src/components/resourceActions/ResourceOutcomeDrawer.vue'),
  'utf8',
);
const panelSource = readFileSync(resolve(process.cwd(), 'src/components/aiSkills/AiSkillPanel.vue'), 'utf8');
const detailSource = readFileSync(resolve(process.cwd(), 'src/view/noteLibrary/NoteDetail.vue'), 'utf8');
const replySource = readFileSync(resolve(process.cwd(), 'src/components/noteLibrary/detail/AiReply.vue'), 'utf8');
const zhLocaleSource = readFileSync(resolve(process.cwd(), 'src/i18n/locales/zh-CN-core.ts'), 'utf8');

describe('笔记分析与新笔记持久化契约', () => {
  it('单篇和多篇笔记均在问答抽屉中等待用户选择', () => {
    const library = readFileSync(resolve(process.cwd(), 'src/view/noteLibrary/NoteLibrary.vue'), 'utf8');
    expect(library).toContain('surface="note_library"');
    expect(library).toContain("skillId: 'note.batch_summarize'");
    expect(library).toContain("skillId: 'note.batch_compare'");
    expect(library).not.toContain('auto-run-action-id');
    expect(zhLocaleSource).toContain('问答与处理');
  });

  it('分析结果底部由用户选择保存为笔记，复用同一结果且不再次调用模型', () => {
    expect(panelSource).toContain('response.availableActions.length');
    expect(dialogSource).toContain('#result-actions');
    expect(dialogSource).toContain("t('aiSkills.saveAsNote')");
    expect(dialogSource).toContain('await persistAiMarkdownResultAsNote(');
    expect(dialogSource).toContain('if (handoff.openAfterSave) await closeAndNavigate(handoff.route.path)');
    expect(detailSource).toContain('readAiNoteDraft(query.aiDraft)');
    expect(detailSource).toContain('discardAiNoteDraft(nextQuery.aiDraft)');
  });

  it('正文润色使用服务端 SSE 增量与 reset 修复事件，不以客户端打字机伪装流式', () => {
    expect(replySource).toContain('executeAiSkillStream');
    expect(replySource).toContain('onDelta(content)');
    expect(replySource).toContain('onReset()');
    expect(replySource).not.toContain('executeAiSkill(');
  });

  it('失败态直接展示服务端稳定的可操作原因', () => {
    expect(panelSource).toContain('{{ error.message }}');
  });
});
