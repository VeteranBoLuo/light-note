import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createPinia } from 'pinia';
import * as membership from '@/api/membershipApi';
import * as http from '@/http/request';
import { bookmarkStore, useUserStore } from '@/store';
import { resetAiQuotaStatusCacheForTest } from '@/composables/useAiQuotaStatus';
import zh from '@/i18n/locales/zh-CN';
import { createI18n } from 'vue-i18n';
import type { AiSkillResponse } from '@lightnote/shared/ai-skill-protocol';
import type { AiSkillPanelAction } from './types';

vi.mock('@/api/entitlementEvents', () => ({ recordEntitlementEvent: vi.fn() }));

const executeAiSkillStream = vi.hoisted(() => vi.fn());
const executeAiSkill = vi.hoisted(() => vi.fn());

vi.mock('@/api/aiSkillApi', () => ({
  createAiSkillRequest: (value: Record<string, unknown>) => value,
  executeAiSkill,
  executeAiSkillStream,
}));

const recordTelemetry = vi.hoisted(() => vi.fn().mockResolvedValue(null));
vi.mock('@/api/aiTelemetry', () => ({
  aiResourceCountBucket: () => '1',
  recordAiProductEvent: recordTelemetry,
}));

vi.mock('@/composables/useAiSkillAvailability', () => ({
  useAiSkillAvailability: () => ({ available: { value: true }, loading: { value: false } }),
}));

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({
  default: { name: 'SvgIcon', render: () => null },
}));

vi.mock('@/view/membership/MemberToolAllowanceLink.vue', () => ({ default: { render: () => null } }));

const { default: AiSkillPanel } = await import('./AiSkillPanel.vue');

let cleanup: (() => void) | undefined;

function completedResponse(skillId: string): AiSkillResponse {
  return {
    protocolVersion: 1,
    requestId: `request-${skillId}`,
    skillId,
    skillVersion: 1,
    status: 'completed',
    threadId: null,
    scopeDigest: null,
    result: { kind: 'grounded_markdown', content: '分析完成' },
    sources: [{ sourceId: 'bookmark:1', title: '示例书签' }],
    coverage: null,
    availableActions: [],
    receipt: null,
    error: null,
  };
}

async function flushExecution() {
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
}

function mountPromptPanel(overrides: Record<string, unknown> = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    render: () =>
      h(AiSkillPanel, {
        title: '问问轻笺助手',
        skillId: 'help.answer',
        surface: 'help.center',
        showPrompt: true,
        submitLabel: '提问',
        ...overrides,
      }),
  });
  app.use(
    createI18n({
      legacy: false,
      locale: 'zh-CN',
      messages: {
        'zh-CN': {
          aiGuide: zh.aiGuide,
          toolbox: zh.toolbox,
          personCenter: { aiQuotaSettling: zh.personCenter.aiQuotaSettling, aiQuotaLoginRequired: '登录后使用' },
          aiQuotaOneTime: { loginRequired: '登录后即可使用 AI，并领取符合条件的注册赠礼。' },
          aiQuotaErrors: {
            exhaustedTitle: 'AI 额度已用完',
            exhaustedMessage: '额度已经用完',
            insufficientTitle: '本次任务所需额度不足',
            insufficientMessage: '请减少内容',
            insufficientWithAmounts: '需要 {required}，可用 {available}，请分段处理',
          },
          aiSkills: {
            processing: '处理中',
            retry: '重试',
            unavailableTitle: '暂不可用',
            unavailableDescription: '请稍后重试',
            errorTitle: '执行失败',
            quotaErrorTitle: '额度不足',
            retryLater: '请稍后重试',
            send: '发送',
            stop: '停止',
            promptPlaceholder: '请输入',
            sources: '来源 {count}',
            sourceFallback: '来源 {index}',
          },
        },
      },
    }),
  );
  app.use(createPinia());
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return host;
}

async function enterPrompt(host: HTMLElement, value: string) {
  const textarea = host.querySelector('textarea') as HTMLTextAreaElement;
  textarea.value = value;
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
  return textarea;
}

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.restoreAllMocks();
  resetAiQuotaStatusCacheForTest();
});

beforeEach(() => {
  recordTelemetry.mockClear();
  executeAiSkillStream.mockReset();
  executeAiSkill.mockReset();
  executeAiSkill.mockImplementation((request) => Promise.resolve(completedResponse(String(request.skillId))));
});

describe('AiSkillPanel 自动执行预设动作', () => {
  it('新模式游客没有试用额度时直接触发登录引导，不显示兑换和等待刷新', async () => {
    executeAiSkill.mockRejectedValueOnce(Object.assign(new Error('quota'), { code: 'AI_QUOTA_EXCEEDED', billingMode: 'permanent_only' }));
    const guided = vi.fn();
    window.addEventListener('light-note:preview-blocked', guided);
    try {
      const host = mountPromptPanel({ actions: [{ id: 'run', label: '提问', input: {} }], autoRunActionId: 'run' });
      await flushExecution();
      expect(host.textContent).toContain('登录后即可使用 AI');
      expect(host.textContent).not.toContain('等待');
      expect(guided).toHaveBeenCalledOnce();
    } finally { window.removeEventListener('light-note:preview-blocked', guided); }
  });

  it('结果操作点击只记录点击，不能提前宣称保存或采用成功', async () => {
    const response = completedResponse('help.answer');
    response.availableActions = [{ id: 'save', label: '保存为笔记' }];
    executeAiSkill.mockResolvedValueOnce(response);
    const onAction = vi.fn();
    const host = mountPromptPanel({
      onResultAction: onAction,
      showPrompt: false,
      actions: [{ id: 'run', label: '执行', skillId: 'help.answer' }],
      autoRunActionId: 'run',
    });
    await vi.waitFor(() => expect(host.textContent).toContain('保存为笔记'));
    Array.from(host.querySelectorAll('button'))
      .find((el) => el.textContent?.includes('保存为笔记'))!
      .click();
    expect(onAction).toHaveBeenCalledWith(response.availableActions[0], response);
    expect(recordTelemetry).toHaveBeenCalledWith(
      'ai_skill_result_action',
      expect.objectContaining({ requestId: response.requestId }),
    );
    expect(recordTelemetry.mock.calls.some(([event]) => event === 'ai_skill_applied')).toBe(false);
  });
  it('从资源分析入口打开已有结果时直接展示，只在主动重新分析后发送请求', async () => {
    const result = completedResponse('search.summarize_selected');
    const host = mountPromptPanel({
      skillId: result.skillId,
      surface: 'search',
      resourceRefs: [{ type: 'bookmark', id: '1' }],
      actions: [{ id: 'analyze', label: '分析资料', skillId: result.skillId }],
      initialResult: result,
      autoRunActionId: 'analyze',
      explicitRun: true,
    });
    await flushExecution();
    expect(host.textContent).toContain('分析完成');
    expect(executeAiSkill).not.toHaveBeenCalled();
    const regenerate = host.querySelector<HTMLButtonElement>('.ai-skill-panel__actions button');
    expect(regenerate).toBeTruthy();
    regenerate!.click();
    await flushExecution();
    expect(executeAiSkill).toHaveBeenCalledOnce();
  });

  it('只在显式指定动作时自动执行，并在资源范围变化后以新材料重新执行', async () => {
    const resourceRefs = ref([{ type: 'bookmark' as const, id: '1' }]);
    const actions = ref<AiSkillPanelAction[]>([
      {
        id: 'analyze',
        label: '重新分析',
        skillId: 'search.summarize_selected',
        input: { instruction: '请分析书签《示例书签》，概括核心内容和关键信息。' },
      },
    ]);
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      render: () =>
        h(AiSkillPanel, {
          title: '资源分析',
          skillId: 'search.summarize_selected',
          surface: 'search',
          resourceRefs: resourceRefs.value,
          scopeLabel: `书签 · ${resourceRefs.value[0].id}`,
          actions: actions.value,
          showPrompt: false,
          autoRunActionId: 'analyze',
        }),
    });
    app.use(
      createI18n({
        legacy: false,
        locale: 'zh-CN',
        messages: {
          'zh-CN': {
            aiSkills: {
              processing: '处理中',
              retry: '重试',
              unavailableTitle: '暂不可用',
              unavailableDescription: '请稍后重试',
              errorTitle: '执行失败',
              quotaErrorTitle: '额度不足',
              retryLater: '请稍后重试',
              send: '发送',
              stop: '停止',
              promptPlaceholder: '请输入',
              sources: '来源 {count}',
              sourceFallback: '来源 {index}',
            },
          },
        },
      }),
    );
    app.use(createPinia());
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await flushExecution();
    expect(executeAiSkill).toHaveBeenCalledTimes(1);
    expect(executeAiSkill.mock.calls[0][0]).toMatchObject({
      skillId: 'search.summarize_selected',
      input: { instruction: '请分析书签《示例书签》，概括核心内容和关键信息。' },
      resourceRefs: [{ type: 'bookmark', id: '1' }],
    });
    expect(host.querySelector('textarea')).toBeNull();
    expect(host.textContent).not.toContain('重新分析');

    resourceRefs.value = [{ type: 'bookmark', id: '2' }];
    actions.value = [
      {
        id: 'analyze',
        label: '重新分析',
        skillId: 'search.summarize_selected',
        input: { instruction: '请分析书签《另一个书签》，概括核心内容和关键信息。' },
      },
    ];
    await nextTick();
    await flushExecution();

    expect(executeAiSkill).toHaveBeenCalledTimes(2);
    expect(executeAiSkill.mock.calls[1][0]).toMatchObject({
      input: { instruction: '请分析书签《另一个书签》，概括核心内容和关键信息。' },
      resourceRefs: [{ type: 'bookmark', id: '2' }],
    });
  });

  it('自动动作失败后只显示重试，不恢复成任务选择按钮', async () => {
    executeAiSkill.mockRejectedValueOnce(Object.assign(new Error('网页暂时无法读取'), { code: 'READ_FAILED' }));
    executeAiSkill.mockResolvedValueOnce(completedResponse('bookmark.summarize_page'));
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      render: () =>
        h(AiSkillPanel, {
          title: '书签内容分析',
          skillId: 'bookmark.summarize_page',
          surface: 'bookmark_manage',
          resourceRefs: [{ type: 'bookmark', id: '1' }],
          actions: [
            {
              id: 'summarize',
              label: '总结网页',
              input: { instruction: '总结当前网页' },
            },
          ],
          autoRunActionId: 'summarize',
        }),
    });
    app.use(
      createI18n({
        legacy: false,
        locale: 'zh-CN',
        messages: {
          'zh-CN': {
            aiSkills: {
              processing: '处理中',
              retry: '重试',
              unavailableTitle: '暂不可用',
              unavailableDescription: '请稍后重试',
              errorTitle: '执行失败',
              quotaErrorTitle: '额度不足',
              retryLater: '请稍后重试',
              send: '发送',
              stop: '停止',
              promptPlaceholder: '请输入',
              sources: '来源 {count}',
              sourceFallback: '来源 {index}',
            },
          },
        },
      }),
    );
    app.use(createPinia());
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await flushExecution();
    expect(host.textContent).toContain('网页暂时无法读取');
    expect(host.textContent).not.toContain('总结网页');
    const retry = Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.includes('重试'));
    expect(retry).toBeTruthy();
    retry?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flushExecution();
    expect(executeAiSkill).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain('分析完成');
  });

  it('展示服务端返回的精确覆盖统计，不把一个标签选择器误显示成一项材料', async () => {
    executeAiSkill.mockResolvedValueOnce({
      ...completedResponse('tag.analyze'),
      coverage: {
        complete: false,
        warnings: [],
        tagResourceCount: 51,
        readableResources: 38,
        requestedResources: 46,
        analyzedResources: 43,
        unreadableResources: 3,
        metadataOnlyResources: 5,
        truncatedResources: 2,
      },
    });
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      render: () =>
        h(AiSkillPanel, {
          title: '标签分析',
          skillId: 'tag.analyze',
          surface: 'tag_detail',
          resourceRefs: [{ type: 'tag', id: 'tag-1' }],
          scopeResourceCount: 46,
          scopeLabel: '共 46 份资料',
          actions: [{ id: 'analyze', label: '分析', input: {} }],
          autoRunActionId: 'analyze',
        }),
    });
    app.use(
      createI18n({
        legacy: false,
        locale: 'zh-CN',
        messages: {
          'zh-CN': {
            aiSkills: {
              processing: '处理中',
              retry: '重试',
              unavailableTitle: '暂不可用',
              unavailableDescription: '请稍后重试',
              errorTitle: '执行失败',
              quotaErrorTitle: '额度不足',
              retryLater: '请稍后重试',
              send: '发送',
              stop: '停止',
              promptPlaceholder: '请输入',
              sources: '来源 {count}',
              sourceFallback: '来源 {index}',
              coverageSummary: '已纳入分析 {analyzed}/{total} 项资料',
              coverageUnreadable: '{count} 项暂无可读正文',
              coverageMetadataOnly: '{count} 项仅使用元数据',
              coverageTruncated: '{count} 项正文按单项预算截取',
            },
            tagManage: { aiReadingScope: '本轮已读 {read} 份 · 共 {total} 份' },
          },
        },
      }),
    );
    app.use(createPinia());
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    await flushExecution();
    expect(host.querySelector('header [role="status"]')?.textContent).toBe('本轮已读 38 份 · 共 51 份');
    expect(host.textContent).toContain('3 项暂无可读正文');
    expect(host.textContent).toContain('5 项仅使用元数据');
    expect(host.textContent).toContain('2 项正文按单项预算截取');
  });
});

describe('AiSkillPanel 手动提问草稿', () => {
  it('外部禁用时同时阻止输入、快捷动作和自动执行', async () => {
    const host = mountPromptPanel({
      disabled: true,
      actions: [{ id: 'summarize', label: '分析资料', input: {} }],
      autoRunActionId: 'summarize',
    });

    await flushExecution();

    expect(executeAiSkill).not.toHaveBeenCalled();
    expect((host.querySelector('textarea') as HTMLTextAreaElement).disabled).toBe(true);
    expect(Array.from(host.querySelectorAll('button')).every((button) => button.disabled)).toBe(true);
  });

  it('外部禁用后也阻止已生成结果中的后续动作', async () => {
    const response = completedResponse('help.answer');
    response.availableActions = [{ id: 'apply', label: '应用结果' }];
    executeAiSkill.mockResolvedValueOnce(response);
    const disabled = ref(false);
    const resultAction = vi.fn();
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      render: () =>
        h(AiSkillPanel, {
          title: '问问轻笺助手',
          skillId: 'help.answer',
          surface: 'help.center',
          showPrompt: true,
          disabled: disabled.value,
          onResultAction: resultAction,
        }),
    });
    app.use(
      createI18n({
        legacy: false,
        locale: 'zh-CN',
        messages: {
          'zh-CN': {
            aiSkills: {
              processing: '处理中',
              retry: '重试',
              unavailableTitle: '暂不可用',
              unavailableDescription: '请稍后重试',
              errorTitle: '执行失败',
              quotaErrorTitle: '额度不足',
              retryLater: '请稍后重试',
              send: '发送',
              stop: '停止',
              promptPlaceholder: '请输入',
              sources: '来源 {count}',
              sourceFallback: '来源 {index}',
              continue: '继续',
            },
          },
        },
      }),
    );
    app.use(createPinia());
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    const textarea = await enterPrompt(host, '生成结果');
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushExecution();

    const apply = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('应用结果'),
    );
    expect(apply?.disabled).toBe(false);

    disabled.value = true;
    await nextTick();
    expect(apply?.disabled).toBe(true);
    apply?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(resultAction).not.toHaveBeenCalled();
  });

  it('只禁用问答输入时仍允许执行只读分析动作', async () => {
    const host = mountPromptPanel({
      promptDisabled: true,
      actions: [{ id: 'analyze', label: '分析资料', input: {} }],
    });

    const textarea = host.querySelector('textarea') as HTMLTextAreaElement;
    const analyze = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('分析资料'),
    );
    const submit = Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.includes('提问'));
    expect(textarea.disabled).toBe(true);
    expect(analyze?.disabled).toBe(false);
    expect(submit?.disabled).toBe(true);

    analyze?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flushExecution();
    expect(executeAiSkill).toHaveBeenCalledTimes(1);
  });

  it('目录范围变化后清空旧结果，并把服务端选择器随每次提问发送', async () => {
    const parentId = ref<string | null>('directory-1');
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      render: () =>
        h(AiSkillPanel, {
          title: '问一问当前目录',
          skillId: 'note.ask_directory',
          surface: 'note_library',
          showPrompt: true,
          resourceRefs: [],
          scopeSelector: { type: 'note_directory', parentId: parentId.value, includeDescendants: true },
          scopeLabel: `范围：${parentId.value}`,
        }),
    });
    app.use(
      createI18n({
        legacy: false,
        locale: 'zh-CN',
        messages: {
          'zh-CN': {
            aiSkills: {
              processing: '处理中',
              retry: '重试',
              unavailableTitle: '暂不可用',
              unavailableDescription: '请稍后重试',
              errorTitle: '执行失败',
              quotaErrorTitle: '额度不足',
              retryLater: '请稍后重试',
              send: '发送',
              stop: '停止',
              promptPlaceholder: '请输入',
              sources: '来源 {count}',
              sourceFallback: '来源 {index}',
            },
          },
        },
      }),
    );
    app.use(createPinia());
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    expect(host.textContent).toContain('范围：directory-1');
    let textarea = await enterPrompt(host, '总结这个目录');
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushExecution();
    expect(executeAiSkill.mock.calls[0][0]).toMatchObject({
      resourceRefs: [],
      scopeSelector: { type: 'note_directory', parentId: 'directory-1', includeDescendants: true },
    });
    expect(host.textContent).toContain('分析完成');

    parentId.value = 'directory-2';
    await nextTick();
    expect(host.textContent).not.toContain('分析完成');
    expect(host.textContent).toContain('范围：directory-2');
    textarea = await enterPrompt(host, '再总结一次');
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushExecution();
    expect(executeAiSkill.mock.calls[1][0]).toMatchObject({
      scopeSelector: { type: 'note_directory', parentId: 'directory-2', includeDescendants: true },
    });
  });

  it('余额仍有但不足以完成当前任务时展示独立说明，并隐藏无意义的原样重试', async () => {
    executeAiSkill.mockRejectedValueOnce(
      Object.assign(new Error('server message'), {
        code: 'AI_QUOTA_INSUFFICIENT_FOR_REQUEST',
        requiredTokens: 26_903,
        availableTokens: 21_700,
      }),
    );
    const host = mountPromptPanel({
      actions: [{ id: 'summarize', label: '摘要', input: {} }],
      autoRunActionId: 'summarize',
    });

    await flushExecution();

    expect(host.textContent).toContain('本次任务所需额度不足');
    expect(host.textContent).toContain('需要 26,903，可用 21,700，请分段处理');
    expect(Array.from(host.querySelectorAll('button')).some((button) => button.textContent?.includes('重试'))).toBe(
      false,
    );
  });

  it('支持在侧栏场景隐藏重复标题，并启用一体化对话输入框', () => {
    const host = mountPromptPanel({
      presentation: 'sidebar',
      composerVariant: 'chat',
      showHeader: false,
    });

    expect(host.querySelector('.ai-skill-panel__header')).toBeNull();
    expect(host.querySelector('.ai-skill-panel__composer')?.classList.contains('is-chat')).toBe(true);
    expect(host.querySelector('.ai-skill-panel')?.classList.contains('is-sidebar')).toBe(true);
  });

  it('关闭引用展示时隐藏角标与来源条', async () => {
    const response = completedResponse('help.answer');
    response.result = { kind: 'grounded_markdown', content: '满级每日额度为 80 万 [1]' };
    executeAiSkill.mockResolvedValueOnce(response);
    const host = mountPromptPanel({ showGrounding: false });
    await enterPrompt(host, '不同等级的权益是什么？');

    const submit = Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.includes('提问'));
    submit?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flushExecution();

    expect(host.textContent).toContain('满级每日额度为 80 万');
    expect(host.textContent).not.toContain('[1]');
    expect(host.textContent).not.toContain('来源 1');
  });

  it('标签提问立即移出输入框，生成中可起草下一问，重试只发送原问题', async () => {
    let fail!: (cause: Error) => void;
    executeAiSkill.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    const host = mountPromptPanel({ skillId: 'tag.ask', clearPromptOnSend: true });
    const textarea = await enterPrompt(host, '有哪些快手菜？');
    const enter = () => textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    enter();
    await nextTick();
    expect(textarea.value).toBe('');
    expect(textarea.disabled).toBe(false);
    expect(host.textContent).toContain('有哪些快手菜？');
    await enterPrompt(host, '有素菜吗？');
    enter();
    expect(executeAiSkill).toHaveBeenCalledTimes(1);
    fail(new Error('生成失败'));
    await flushExecution();
    host.querySelector<HTMLButtonElement>('.ai-skill-panel__retry')!.click();
    await flushExecution();
    expect(executeAiSkill.mock.calls[1][0].input.question).toBe('有哪些快手菜？');
    expect(textarea.value).toBe('有素菜吗？');
  });

  it('标签问题未发出且尚未输入下一问时恢复原文', async () => {
    executeAiSkill.mockRejectedValueOnce(Object.assign(new Error('网络未连接'), { code: 'OFFLINE' }));
    const host = mountPromptPanel({ skillId: 'tag.ask', clearPromptOnSend: true });
    const textarea = await enterPrompt(host, '有哪些快手菜？');
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushExecution();
    expect(textarea.value).toBe('有哪些快手菜？');
    expect(host.textContent).toContain('网络未连接');
  });

  it('回答失败时保留原问题，方便修改或重试', async () => {
    executeAiSkill.mockRejectedValueOnce(Object.assign(new Error('暂时无法回答'), { code: 'HELP_FAILED' }));
    const host = mountPromptPanel();
    const textarea = await enterPrompt(host, '怎么导出笔记？');

    const submit = Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.includes('提问'));
    submit?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flushExecution();

    expect(textarea.value).toBe('怎么导出笔记？');
    expect(host.textContent).toContain('暂时无法回答');
  });

  it.each(['AI_SKILL_THREAD_SCOPE_CONFLICT', 'AI_SKILL_THREAD_UNAVAILABLE'])(
    '连续问答遇到 %s 后废弃旧会话，下一次用户重试重新建会话',
    async (code) => {
      const first = completedResponse('note.ask_directory');
      first.threadId = 'thread-stale';
      executeAiSkill
        .mockResolvedValueOnce(first)
        .mockRejectedValueOnce(Object.assign(new Error('材料范围已变化'), { code }))
        .mockResolvedValueOnce(completedResponse('note.ask_directory'));
      const host = mountPromptPanel({
        skillId: 'note.ask_directory',
        surface: 'note_library',
        resourceRefs: [],
        scopeSelector: { type: 'note_directory', parentId: 'directory-1', includeDescendants: true },
      });

      let textarea = await enterPrompt(host, '第一个问题');
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await flushExecution();
      expect(executeAiSkill.mock.calls[0][0]).toMatchObject({ threadId: null });

      textarea = await enterPrompt(host, '材料更新后的问题');
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await flushExecution();
      expect(executeAiSkill.mock.calls[1][0]).toMatchObject({ threadId: 'thread-stale' });
      expect(host.textContent).toContain('材料范围已变化');

      textarea = await enterPrompt(host, '重新提问');
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await flushExecution();
      expect(executeAiSkill.mock.calls[2][0]).toMatchObject({ threadId: null });
    },
  );
});

describe('AiSkillPanel 连续问答', () => {
  const chat = (overrides: Record<string, unknown> = {}) =>
    mountPromptPanel({ clearPromptOnSend: true, keepTurns: true, composerVariant: 'chat', emptyText: '只查公开帮助', ...overrides });
  const answer = (content: string, title: string) => ({
    ...completedResponse('help.answer'),
    threadId: 'thread-1',
    result: { kind: 'grounded_markdown' as const, content },
    sources: [{ sourceId: title, title }],
  });
  const ask = async (host: HTMLElement, value: string) => {
    const textarea = await enterPrompt(host, value);
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    return textarea;
  };
  const texts = (host: HTMLElement, selector: string) =>
    Array.from(host.querySelectorAll(selector)).map((item) => item.textContent?.trim());
  const questions = (host: HTMLElement) => texts(host, '.ai-skill-panel__question');
  const button = (host: HTMLElement, label: string) =>
    Array.from(host.querySelectorAll('button')).find((item) => item.textContent?.includes(label));

  it('发送后问题立即移到对话里，追问时保留之前的回答、来源和提示', async () => {
    const first = { ...answer('先导出再导入', '导入书签'), coverage: { warnings: ['resource_content_truncated'] } };
    let finish!: (response: AiSkillResponse) => void;
    executeAiSkill
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce(answer('手机上也可以', '手机导出'));
    const host = chat({ processingText: '正在整理回答' });
    expect(host.textContent).toContain('只查公开帮助');

    const textarea = await ask(host, '怎么导入书签？');
    await nextTick();
    expect(textarea.value).toBe('');
    expect(questions(host)).toEqual(['怎么导入书签？']);
    expect(host.textContent).toContain('正在整理回答');
    expect(host.textContent).not.toContain('只查公开帮助');
    finish(first);
    await flushExecution();

    await ask(host, '手机上呢？');
    await flushExecution();
    expect(questions(host)).toEqual(['怎么导入书签？', '手机上呢？']);
    const answers = texts(host, '.ai-skill-panel__result');
    expect(answers[0]).toContain('先导出再导入');
    expect(answers[0]).toContain('aiSkills.coverage.resourceContentTruncated');
    expect(answers[1]).toContain('手机上也可以');
    expect(executeAiSkill.mock.calls.map(([request]) => request.threadId)).toEqual([null, 'thread-1']);
    expect(executeAiSkill.mock.calls.map(([request]) => request.input)).toEqual([
      { question: '怎么导入书签？' },
      { question: '手机上呢？', previousQuestions: ['怎么导入书签？'] },
    ]);
  });

  describe('本机保存', () => {
    const key = (userId: string) => `ai-conversation:help.answer:${userId}`;
    const saved = (userId: string) => JSON.parse(localStorage.getItem(key(userId)) || 'null');
    const signIn = async (id: string, extra = {}) => {
      Object.assign(useUserStore(), { id, role: 'user', ...extra });
      await nextTick();
    };
    const reopen = async (userId: string) => {
      cleanup?.();
      const host = chat();
      await signIn(userId);
      await nextTick();
      return host;
    };
    beforeEach(() => localStorage.clear());

    it('再次打开恢复上次的问答并接着问，只带最近三问，最多留十轮', async () => {
      let host = chat();
      await signIn('account-a');
      for (let i = 1; i <= 11; i++) {
        executeAiSkill.mockResolvedValueOnce({
          ...answer(`回答${i}`, '来源'),
          sources: [{ sourceId: 'a', title: '导入书签', excerpt: '整篇文章' }],
        });
        await ask(host, `问题${i}`);
        await flushExecution();
      }
      expect(executeAiSkill.mock.lastCall![0].input.previousQuestions).toEqual(['问题8', '问题9', '问题10']);
      expect(saved('account-a').turns).toHaveLength(10);
      expect(localStorage.getItem(key('account-a'))).not.toContain('整篇文章');

      host = await reopen('account-a');
      expect(questions(host)).toEqual(Array.from({ length: 10 }, (_, i) => `问题${i + 2}`));
      expect(host.textContent).toContain('回答11');
      executeAiSkill.mockResolvedValueOnce(answer('接上了', '来源'));
      await ask(host, '再问一句');
      await flushExecution();
      expect(executeAiSkill.mock.lastCall![0]).toMatchObject({
        threadId: 'thread-1',
        input: { previousQuestions: ['问题9', '问题10', '问题11'] },
      });
    });

    it('账号之间互不可见，访客和代看账号不保存', async () => {
      executeAiSkill.mockResolvedValue(answer('先导出再导入', '导入书签'));
      const host = chat();
      await signIn('shared-visitor', { role: 'visitor' });
      await ask(host, '访客的问题');
      await flushExecution();
      await signIn('account-b', { adminContext: { id: 'preview' } });
      await ask(host, '代看时的问题');
      await flushExecution();
      expect(localStorage.length).toBe(0);

      await signIn('account-a', { adminContext: null });
      await ask(host, '账号 A 的问题');
      await flushExecution();
      await signIn('account-c');
      expect(questions(host)).toEqual([]);
      await signIn('account-a');
      expect(questions(host)).toEqual(['账号 A 的问题']);
    });

    it('七天前的问答和损坏的内容不再恢复，并清掉', async () => {
      executeAiSkill.mockResolvedValue(answer('先导出再导入', '导入书签'));
      const host = chat();
      await signIn('account-a');
      await ask(host, '怎么导入书签？');
      await flushExecution();
      localStorage.setItem(key('account-a'), JSON.stringify({ ...saved('account-a'), savedAt: Date.now() - 7 * 86_400_000 }));
      expect(questions(await reopen('account-a'))).toEqual([]);
      expect(saved('account-a')).toBeNull();
      localStorage.setItem(key('account-a'), JSON.stringify({ savedAt: Date.now(), turns: [{ question: '只有问题' }] }));
      expect(questions(await reopen('account-a'))).toEqual([]);
      expect(saved('account-a')).toBeNull();
    });
  });

  it('停止后问题退回输入框并保留之前的问答，已经写了下一问时不覆盖', async () => {
    executeAiSkill.mockResolvedValueOnce(answer('先导出再导入', '导入书签'));
    const host = chat();
    await ask(host, '怎么导入书签？');
    await flushExecution();
    executeAiSkill.mockImplementation(() => new Promise(() => {}));

    const textarea = await ask(host, '写错的问题');
    await nextTick();
    button(host, '停止')!.click();
    await nextTick();
    expect(textarea.value).toBe('写错的问题');
    expect(questions(host)).toEqual(['怎么导入书签？']);
    expect(host.textContent).not.toContain('只查公开帮助');

    await ask(host, '写错的问题');
    await enterPrompt(host, '下一问');
    button(host, '停止')!.click();
    await nextTick();
    expect(textarea.value).toBe('下一问');
    expect(questions(host)).toEqual(['怎么导入书签？']);
  });

  it.each([
    ['没发出去', { code: 'OFFLINE' }],
    ['额度不足', { code: 'AI_QUOTA_EXCEEDED' }],
    ['需要登录', { code: 'AI_QUOTA_EXCEEDED', billingMode: 'permanent_only' }],
  ])('%s时把问题退回输入框，不留没有回答的提问', async (_label, cause) => {
    executeAiSkill.mockRejectedValueOnce(Object.assign(new Error('暂时不可用'), cause));
    const host = chat();
    const textarea = await ask(host, '怎么导入书签？');
    await flushExecution();
    expect(host.querySelector('[role="alert"]')).toBeTruthy();
    expect(textarea.value).toBe('怎么导入书签？');
    expect(questions(host)).toEqual([]);
  });

  it('其余失败把问题留在对话里，可以直接重试', async () => {
    executeAiSkill
      .mockRejectedValueOnce(Object.assign(new Error('暂时无法回答'), { code: 'HELP_FAILED' }))
      .mockResolvedValueOnce(answer('先导出再导入', '导入书签'));
    const host = chat();
    const textarea = await ask(host, '怎么导入书签？');
    await flushExecution();
    expect(textarea.value).toBe('');
    expect(questions(host)).toEqual(['怎么导入书签？']);
    host.querySelector<HTMLButtonElement>('.ai-skill-panel__retry')!.click();
    await flushExecution();
    expect(questions(host)).toEqual(['怎么导入书签？']);
    expect(host.textContent).toContain('先导出再导入');
  });

  it('首次识别出账号时保留已输入的内容，切换账号才清空', async () => {
    executeAiSkill.mockResolvedValue(answer('先导出再导入', '导入书签'));
    const host = chat();
    const user = useUserStore();
    const textarea = await enterPrompt(host, '网慢时先写好的问题');
    Object.assign(user, { id: 'account-a', role: 'user' });
    await nextTick();
    expect(textarea.value).toBe('网慢时先写好的问题');

    await ask(host, '怎么导入书签？');
    await flushExecution();
    await ask(host, '手机上呢？');
    await flushExecution();
    await enterPrompt(host, '还没发的内容');
    user.id = 'account-b';
    await nextTick();
    expect(questions(host)).toEqual([]);
    expect(textarea.value).toBe('');
    expect(host.textContent).not.toContain('先导出再导入');
  });

  it('访客提问后可以就地登录，登录后问题还在，退出登录才清空', async () => {
    executeAiSkill.mockRejectedValueOnce(
      Object.assign(new Error('quota'), { code: 'AI_QUOTA_EXCEEDED', billingMode: 'permanent_only' }),
    );
    const host = chat();
    const user = useUserStore();
    Object.assign(user, { id: 'shared-visitor', role: 'visitor' });
    const textarea = await ask(host, '怎么导入书签？');
    await flushExecution();

    host.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    const bookmark = bookmarkStore();
    expect(bookmark.isShowLogin).toBe(true);
    expect(bookmark.authModalTab).toBe('登录');

    Object.assign(user, { id: 'account-a', role: 'user' });
    await nextTick();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(textarea.value).toBe('怎么导入书签？');

    Object.assign(user, { id: 'shared-visitor', role: 'visitor' });
    await nextTick();
    expect(textarea.value).toBe('');
  });
});

describe('AiSkillPanel streaming', () => {
  it('完成前逐段展示，修复重置，成功后展示权威结果', async () => {
    let handlers: any;
    let complete!: (value: AiSkillResponse) => void;
    executeAiSkillStream.mockImplementation((_request, callbacks) => {
      handlers = callbacks;
      return new Promise((resolve) => {
        complete = resolve;
      });
    });
    const host = mountPromptPanel({ streaming: true });
    const input = await enterPrompt(host, '如何部署');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushExecution();
    expect(host.textContent).toContain('处理中');
    handlers.onDelta('第一段');
    await nextTick();
    expect(host.textContent).toContain('第一段');
    expect(host.textContent).not.toContain('处理中');
    handlers.onReset();
    await nextTick();
    expect(host.textContent).not.toContain('第一段');
    handlers.onDelta('修复段');
    await nextTick();
    const resultContainer = host.querySelector('.ai-skill-panel__result');
    complete(completedResponse('help.answer'));
    await flushExecution();
    expect(host.textContent).toContain('分析完成');
    expect(host.textContent).not.toContain('修复段');
    expect(host.querySelector('.ai-skill-panel__result')).toBe(resultContainer);
  });
  it('回答一次到齐时逐步写出，写完才给来源，期间可以接着问', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('no-preference') }));
    try {
      const content = '导入书签的步骤。'.repeat(20);
      executeAiSkillStream.mockImplementation(async (_request, callbacks) => {
        callbacks.onDelta(content);
        const response = completedResponse('help.answer');
        return { ...response, result: { kind: 'grounded_markdown', content } };
      });
      const host = mountPromptPanel({ streaming: true, keepTurns: true, clearPromptOnSend: true });
      const ask = async (text: string) => {
        const input = await enterPrompt(host, text);
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await vi.advanceTimersByTimeAsync(300);
      };
      const answers = () => Array.from(host.querySelectorAll('.ai-skill-panel__result'));
      await ask('怎么导入');
      const written = answers()[0].textContent!.trim();
      expect(written.length).toBeGreaterThan(10);
      expect(written.length).toBeLessThan(content.length);
      expect(answers()[0].getAttribute('aria-busy')).toBe('true');
      expect(host.querySelector('.ai-skill-result__caret')).not.toBeNull();
      expect(host.textContent).not.toContain('处理中');
      expect(host.textContent).not.toContain('来源 1');
      expect(host.textContent).not.toContain('停止');

      await ask('手机上呢');
      expect(answers()[0].textContent).toContain(content);
      expect(answers()[1].textContent!.trim().length).toBeLessThan(content.length);
      await vi.advanceTimersByTimeAsync(2000);
      expect(answers()[1].textContent).toContain(content);
      expect(answers()[1].textContent).toContain('来源 1');
      expect(answers()[1].getAttribute('aria-busy')).toBe('false');
      expect(host.querySelector('.ai-skill-result__caret')).toBeNull();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
  it('取消时清理中间结果并忽略迟到事件', async () => {
    let handlers: any;
    executeAiSkillStream.mockImplementation((_request, callbacks) => {
      handlers = callbacks;
      return new Promise(() => {});
    });
    const host = mountPromptPanel({ streaming: true });
    const input = await enterPrompt(host, '如何部署');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushExecution();
    handlers.onDelta('中间段');
    await nextTick();
    Array.from(host.querySelectorAll('button'))
      .find((button) => button.textContent?.includes('停止'))!
      .click();
    handlers.onDelta('迟到段');
    await nextTick();
    expect(handlers.signal.aborted).toBe(true);
    expect(host.textContent).not.toContain('中间段');
    expect(host.textContent).not.toContain('迟到段');
  });
});

describe('资料问答抽屉', () => {
  it.each([['note_library','note.batch_summarize'], ['search','search.summarize_selected'], ['tag_detail','tag.ask']])(
    '%s 打开时不调用，关键词和追问始终只展示一轮',
    async (surface, skillId) => {
      const follow = document.createElement('div');
      const host = mountPromptPanel({
        surface, skillId, review: follow, showHeader: false, streaming: true, clearPromptOnSend: true,
        resourceRefs: [{ type: surface === 'tag_detail' ? 'tag' : 'note', id: '1' }],
      });
      executeAiSkillStream.mockResolvedValue(completedResponse(skillId));
      await flushExecution();
      expect(executeAiSkillStream).not.toHaveBeenCalled();
      expect(host.querySelectorAll('.prompts button:enabled')).toHaveLength(2);
      host.querySelectorAll<HTMLButtonElement>('.preset')[1].click();
      await flushExecution();
      expect(executeAiSkillStream.mock.calls[0][0]).toMatchObject({ skillId, input: { question:'materialReview.keywordPrompt' } });
      expect(host.querySelector('.prompts')).toBeNull();
      expect(follow.querySelector('.askSend.primary_btn')).toBeTruthy();
      const input = await enterPrompt(follow, '再说具体一点');
      follow.querySelector<HTMLButtonElement>('.askSend')!.click();
      await flushExecution();
      expect(input.value).toBe('');
      expect(host.querySelectorAll('.ai-skill-panel__question')).toHaveLength(1);
      expect(host.querySelector('.prompts')).toBeNull();
      expect(host.querySelector('.ai-skill-panel__question')?.textContent).toBe('再说具体一点');
      expect(executeAiSkillStream).toHaveBeenCalledTimes(2);
    },
  );
});

describe('提交前的资料分析费用', () => {
  it.each([2, 0, null])('会员本日剩余 %s，普通账号无次数，仅读取必要的余额', async (resource) => {
    vi.spyOn(membership, 'getMembershipCenter').mockResolvedValue({
      active: resource !== null, remaining: resource === null ? null : { resource, workshop: 0, bookmark: 0 },
    } as membership.MembershipCenterData);
    const readQuota = vi.spyOn(http, 'apiBasePost').mockResolvedValue({
      status: 200, data: { quota: 200, used: 100, remaining: 100, pendingReservedTokens: 32, availableRemaining: 68 },
    } as any);
    const host = mountPromptPanel({ skillId: 'tag.ask', surface: 'tag_detail' });
    const user = useUserStore();
    user.id = 'ordinary';
    user.role = 'user';
    const text = () => host.querySelector('.ai-skill-panel__billing')?.textContent;
    if (resource === 2) {
      await vi.waitFor(() => expect(text()).toBe(zh.aiGuide.resourceFree));
      expect(readQuota).not.toHaveBeenCalled();
    } else {
      await vi.waitFor(() => expect(text()).toContain('当前可用 68'));
      expect(text()).toContain('临时预留 32');
      expect(text()).toContain(resource === 0 ? zh.aiGuide.resourceUsed : zh.toolbox.workbench.aiQuotaActualUsage);
    }
    expect(executeAiSkill).not.toHaveBeenCalled();
    user.role = 'visitor';
    await nextTick();
    expect(text()).toBeUndefined();
  });
});
