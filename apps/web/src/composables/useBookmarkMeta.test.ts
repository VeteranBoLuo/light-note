import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ref } from 'vue';

// mock composable 的外部依赖(HTTP / 提示 / 埋点 / 弹窗)
const apiBasePost = vi.fn();
vi.mock('@/http/request', () => ({ apiBasePost: (...a: any[]) => apiBasePost(...a) }));
const preflightBookmarkUrl = vi.fn(async (url: string) => ({
  ok: true,
  url: /^https?:\/\//i.test(url) ? url : `https://${url}`,
}));
vi.mock('@/composables/useBookmarkUrlResolution', () => ({
  preflightBookmarkUrl: (...args: any[]) => preflightBookmarkUrl(...args),
}));
const messageSuccess = vi.fn();
const messageWarning = vi.fn();
const messageError = vi.fn();
const messageInfo = vi.fn();
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({
  default: {
    success: (...args: any[]) => messageSuccess(...args),
    warning: (...args: any[]) => messageWarning(...args),
    error: (...args: any[]) => messageError(...args),
    info: (...args: any[]) => messageInfo(...args),
  },
}));
const recordOperation = vi.fn();
vi.mock('@/api/commonApi', () => ({ recordOperation }));
const alertAlert = vi.fn();
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({
  default: { alert: (...a: any[]) => alertAlert(...a), destroy: vi.fn() },
}));
const { BOOKMARK_META_GENERATION_TIMEOUT_MS, useBookmarkMeta } = await import('@/composables/useBookmarkMeta');

function setup(tagOpts: any[] = []) {
  const bookmarkData = ref<any>({ url: 'https://x.com', name: '', description: '', relatedTags: [] });
  const tagOptions = ref<any[]>(tagOpts);
  const refreshTags = vi.fn().mockResolvedValue(tagOptions.value);
  const api = useBookmarkMeta({ bookmarkData, tagOptions, refreshTags });
  return { bookmarkData, tagOptions, refreshTags, ...api };
}

function mockSkillSuccess(fields: Record<string, unknown>, resultMeta: Record<string, unknown> = {}) {
  apiBasePost.mockImplementation(async (_url, request) => ({
    status: 200,
    data: {
      protocolVersion: 1,
      requestId: request.requestId,
      skillId: request.skillId,
      skillVersion: request.skillVersion,
      status: 'completed',
      threadId: null,
      scopeDigest: null,
      result: { kind: 'field_suggestions', fields, ...resultMeta },
      sources: [],
      coverage: null,
      availableActions: [],
      receipt: null,
      error: null,
    },
  }));
}

describe('useBookmarkMeta.generateBookmarkMeta', () => {
  it('失败保留输入，改网址清除旧错误，再次识别可恢复', async () => {
    apiBasePost.mockRejectedValueOnce({
      response: {
        status: 422,
        data: { status: 422, msg: 'temporarily unreadable', data: { code: 'BOOKMARK_PAGE_READ_TEMPORARY' } },
      },
    });
    const state = setup();
    state.bookmarkData.value.name = '手写名称';
    state.bookmarkData.value.description = '手写说明';
    await state.generateBookmarkMeta();
    expect(state.recognitionFailure.value?.retryable).toBe(true);
    expect(state.bookmarkData.value).toMatchObject({ name: '手写名称', description: '手写说明' });
    state.bookmarkData.value.url = 'https://example.org/new';
    expect(state.recognitionFailure.value).toBeNull();
    mockSkillSuccess({ name: '新结果', description: '新说明' });
    await state.generateBookmarkMeta();
    expect(state.recognitionFailure.value).toBeNull();
    state.applySuggestions(['name']);
    expect(state.bookmarkData.value.name).toBe('新结果');
  });

  beforeEach(() => {
    apiBasePost.mockReset();
    preflightBookmarkUrl.mockClear();
    alertAlert.mockReset();
    messageSuccess.mockReset();
    messageWarning.mockReset();
    messageError.mockReset();
    messageInfo.mockReset();
    recordOperation.mockReset();
  });

  it('回填 name/description,只勾选候选内存在的推荐标签(白名单过滤)', async () => {
    mockSkillSuccess({ name: 'N', description: 'D', matchedTagIds: ['t1', 'ghost'], newTags: [] });
    const t = setup([{ label: 'T1', value: 't1' }]);
    await t.generateBookmarkMeta();
    expect(t.bookmarkData.value).toMatchObject({ name: '', description: '', relatedTags: [] });
    expect(t.suggestions.value.map(item => item.text)).toEqual(['N', 'D']);
    t.applySuggestions(['name', 'description']);
    expect(t.bookmarkData.value.name).toBe('N');
    expect(t.bookmarkData.value.description).toBe('D');
    expect(t.bookmarkData.value.relatedTags).toEqual(['t1']); // ghost 不在候选,被过滤
    expect(alertAlert).not.toHaveBeenCalled();
  });

  it('允许单选，保留手写内容，取消或改网址后旧建议失效', async () => {
    const t = setup();
    mockSkillSuccess({ name: '建议标题', description: '建议说明' });
    t.bookmarkData.value.name = '我的标题';
    await t.generateBookmarkMeta();
    t.applySuggestions(['description']);
    expect(t.bookmarkData.value).toMatchObject({ name: '我的标题', description: '建议说明' });
    t.undoBookmarkMeta();
    await t.generateBookmarkMeta();
    t.bookmarkData.value.description = '手写';
    expect(t.suggestions.value.map(item => item.field)).toEqual(['name']);
    t.dismissSuggestions();
    t.applySuggestions(['name']);
    expect(t.bookmarkData.value.name).toBe('我的标题');
    await t.generateBookmarkMeta();
    t.bookmarkData.value.url = 'https://other.example';
    t.applySuggestions(['name', 'description']);
    expect(t.suggestions.value).toEqual([]);
    expect(t.bookmarkData.value).toMatchObject({ name: '我的标题', description: '手写' });
  });

  it('确认后更新已有内容，撤销准确恢复且不影响标签', async () => {
    mockSkillSuccess({ name: 'AI 名称', description: 'AI 描述', matchedTagIds: ['t1'] });
    const t = setup([{ label: '标签', value: 't1' }]);
    t.bookmarkData.value.name = ' 原名称 ';
    await t.generateBookmarkMeta();
    expect(t.bookmarkData.value.name).toBe(' 原名称 ');
    t.applySuggestions(['name', 'description']);
    expect(t.bookmarkData.value.name).toBe('AI 名称');
    expect(t.updatedFields.value).toEqual(['name', 'description']);
    expect(alertAlert).not.toHaveBeenCalled();
    t.undoBookmarkMeta();
    expect(t.bookmarkData.value.name).toBe(' 原名称 ');
    expect(t.bookmarkData.value.description).toBe('');
    expect(t.bookmarkData.value.relatedTags).toEqual(['t1']);
    expect(t.canUndoMeta.value).toBe(false);
  });

  it('空结果保留原文，相同结果不产生撤销；手写或改网址清除撤销', async () => {
    const t = setup();
    t.bookmarkData.value.name = '原文';
    mockSkillSuccess({ name: '原文', description: '' });
    await t.generateBookmarkMeta();
    expect(t.canUndoMeta.value).toBe(false);
    mockSkillSuccess({ name: '', description: '描述' });
    await t.generateBookmarkMeta();
    t.applySuggestions(['description']);
    expect(t.bookmarkData.value.name).toBe('原文');
    expect(t.updatedFields.value).toEqual(['description']);
    t.bookmarkData.value.relatedTags = ['manual'];
    expect(t.canUndoMeta.value).toBe(true);
    t.bookmarkData.value.name = '手写';
    expect(t.canUndoMeta.value).toBe(false);
    mockSkillSuccess({ name: '新名称' });
    await t.generateBookmarkMeta();
    t.applySuggestions(['name']);
    t.bookmarkData.value.url = 'https://new.example';
    expect(t.canUndoMeta.value).toBe(false);
  });

  it('再次识别失败保留旧撤销，成功替换后只撤销最近一次', async () => {
    const t = setup();
    mockSkillSuccess({ name: '第一次' });
    await t.generateBookmarkMeta();
    t.applySuggestions(['name']);
    apiBasePost.mockRejectedValueOnce(new Error('failed'));
    await t.generateBookmarkMeta();
    expect(t.canUndoMeta.value).toBe(true);
    mockSkillSuccess({ name: '第二次' });
    await t.generateBookmarkMeta();
    t.applySuggestions(['name']);
    t.undoBookmarkMeta();
    expect(t.bookmarkData.value.name).toBe('第一次');
  });

  it.each(['edit', 'url', 'dispose', 'stop'])('慢请求期间 %s 不会覆盖更新后的目标或手写字段', async (action) => {
    const t = setup();
    mockSkillSuccess({ name: 'AI', description: '描述', newTags: ['新标签'] });
    const success = apiBasePost.getMockImplementation()!;
    let finish!: () => void;
    apiBasePost.mockImplementation(
      (...args) =>
        new Promise((resolve) => {
          finish = async () => resolve(await success(...args));
        }),
    );
    const pending = t.generateBookmarkMeta();
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    if (action === 'edit') {
      t.bookmarkData.value.name = '手写';
      t.bookmarkData.value.name = ''; // 改回原值仍视为手动编辑
    } else if (action === 'url') t.bookmarkData.value.url = 'https://new.example';
    else if (action === 'dispose') t.disposeBookmarkMeta();
    else t.stopBookmarkMetaGeneration();
    finish();
    await pending;
    t.applySuggestions(['name', 'description']);
    expect(t.bookmarkData.value.name).toBe('');
    expect(t.bookmarkData.value.description).toBe(action === 'edit' ? '描述' : '');
    if (action !== 'edit') expect(alertAlert).not.toHaveBeenCalled();
    else expect(messageInfo).toHaveBeenCalledWith('已保留你刚修改的内容');
  });

  it('旧撤销在新请求期间禁用，停止后恢复', async () => {
    const t = setup();
    mockSkillSuccess({ name: 'AI' });
    await t.generateBookmarkMeta();
    t.applySuggestions(['name']);
    let finish!: (value: any) => void;
    preflightBookmarkUrl.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = t.generateBookmarkMeta();
    expect(t.canUndoMeta.value).toBe(false);
    t.undoBookmarkMeta();
    expect(t.bookmarkData.value.name).toBe('AI');
    t.stopBookmarkMetaGeneration();
    expect(t.canUndoMeta.value).toBe(true);
    finish({ ok: true, url: 'https://stale.example' });
    await pending;
    expect(t.bookmarkData.value.url).toBe('https://x.com');
    t.undoBookmarkMeta();
    expect(t.bookmarkData.value.name).toBe('');
  });

  it('勾选标签遵守 ≤4 上限', async () => {
    mockSkillSuccess({ name: '', description: '', matchedTagIds: ['a', 'b', 'c', 'd', 'e'], newTags: [] });
    const t = setup(['a', 'b', 'c', 'd', 'e'].map((v) => ({ label: v, value: v })));
    await t.generateBookmarkMeta();
    expect(t.bookmarkData.value.relatedTags.length).toBe(4);
  });

  it('强相关新标签统一弹一次确认，并完整列出本轮可创建项', async () => {
    mockSkillSuccess({ name: '', description: '', matchedTagIds: [], newTags: ['前端', '工具'] });
    const t = setup([]);
    await t.generateBookmarkMeta();
    expect(alertAlert).toHaveBeenCalledTimes(1);
    const arg = alertAlert.mock.calls[0][0];
    expect(arg.content).toContain('前端');
    expect(arg.content).toContain('工具');
  });

  it('新标签在用户确认前不创建，确认后才创建并加入当前书签预选', async () => {
    mockSkillSuccess({ name: '', description: '', matchedTagIds: [], newTags: ['前端', '搜索'] });
    const t = setup([]);

    await t.generateBookmarkMeta();

    expect(apiBasePost.mock.calls.filter(([url]) => url === '/api/bookmark/addTag')).toHaveLength(0);
    apiBasePost.mockResolvedValue({ status: 200 });
    t.refreshTags.mockImplementation(async () => {
      t.tagOptions.value = [
        { label: '前端', value: 'tag-front-end' },
        { label: '搜索', value: 'tag-search' },
      ];
      return t.tagOptions.value;
    });
    const confirmAction = alertAlert.mock.calls[0][0].footer.find((item: any) => item.type === 'primary');
    await confirmAction.function();

    expect(apiBasePost).toHaveBeenCalledWith('/api/bookmark/addTag', { name: '前端' });
    expect(apiBasePost).toHaveBeenCalledWith('/api/bookmark/addTag', { name: '搜索' });
    expect(t.bookmarkData.value.relatedTags).toEqual(['tag-front-end', 'tag-search']);
  });

  it('已有标签与新标签同时强相关时仍提示用户确认创建新标签', async () => {
    mockSkillSuccess({ name: '', description: '', matchedTagIds: ['existing'], newTags: ['新主题'] });
    const t = setup([{ label: '已有', value: 'existing' }]);
    await t.generateBookmarkMeta();
    expect(t.bookmarkData.value.relatedTags).toEqual(['existing']);
    expect(alertAlert).toHaveBeenCalledTimes(1);
    expect(alertAlert.mock.calls[0][0].content).toContain('新主题');
  });

  it('重复识别只替换上一次由 AI 加入的标签，保留用户手动标签', async () => {
    const options = ['manual', 'a', 'b', 'c', 'd', 'e'].map((value) => ({ label: value, value }));
    const t = setup(options);
    t.bookmarkData.value.relatedTags = ['manual'];

    mockSkillSuccess({ name: '', description: '', matchedTagIds: ['a', 'b', 'c'], newTags: [] });
    await t.generateBookmarkMeta();
    expect(t.bookmarkData.value.relatedTags).toEqual(['manual', 'a', 'b', 'c']);

    t.bookmarkData.value.url = 'https://second.example';
    mockSkillSuccess({ name: '', description: '', matchedTagIds: ['d', 'e'], newTags: [] });
    await t.generateBookmarkMeta();
    expect(t.bookmarkData.value.relatedTags).toEqual(['manual', 'd', 'e']);
  });

  it('新一轮没有强相关标签时清除旧 AI 预选，但不清除手动标签', async () => {
    const t = setup([
      { label: '手动', value: 'manual' },
      { label: '旧推荐', value: 'old-ai' },
    ]);
    t.bookmarkData.value.relatedTags = ['manual'];
    mockSkillSuccess({ name: '', description: '', matchedTagIds: ['old-ai'], newTags: [] });
    await t.generateBookmarkMeta();
    expect(t.bookmarkData.value.relatedTags).toEqual(['manual', 'old-ai']);

    mockSkillSuccess({ name: '本轮有效名称', description: '本轮有效说明', matchedTagIds: [], newTags: [] });
    await t.generateBookmarkMeta();
    t.applySuggestions(['name', 'description']);
    expect(t.bookmarkData.value.relatedTags).toEqual(['manual']);
  });

  it.each([
    {},
    { name: '', description: '', matchedTagIds: [], newTags: [] },
    { name: ' ', description: '\n', matchedTagIds: [''], newTags: [' '] },
  ])('空结果保留已有输入和标签，不记录成功或采纳：%j', async (fields) => {
    const state = setup([{ label: '手动标签', value: 'manual' }]);
    state.bookmarkData.value.name = '手写名称';
    state.bookmarkData.value.description = '手写说明';
    state.bookmarkData.value.relatedTags = ['manual'];
    mockSkillSuccess(fields);
    await state.generateBookmarkMeta();
    expect(state.recognitionFailure.value).not.toBeNull();
    expect(state.bookmarkData.value).toMatchObject({
      name: '手写名称',
      description: '手写说明',
      relatedTags: ['manual'],
    });
    expect(messageSuccess).not.toHaveBeenCalled();
    expect(recordOperation).not.toHaveBeenCalled();
  });

  it('url 为空时不发请求', async () => {
    const t = setup([]);
    t.bookmarkData.value.url = '';
    await t.generateBookmarkMeta();
    expect(apiBasePost).not.toHaveBeenCalled();
  });

  it('展示 Skill API 已脱敏的业务错误，不把权限拒绝伪装成识别失败', async () => {
    apiBasePost.mockRejectedValueOnce({
      code: 'ERR_BAD_REQUEST',
      response: {
        status: 403,
        data: {
          status: 403,
          msg: '当前账号不能使用该 AI 能力',
          data: { code: 'AI_SKILL_ROLE_FORBIDDEN' },
        },
      },
    });
    const t = setup([]);

    await t.generateBookmarkMeta();

    expect(t.recognitionFailure.value?.message).toBe('当前账号不能使用该 AI 能力');
  });

  it('网页访问验证失败时展示明确原因，且不回填推测内容', async () => {
    apiBasePost.mockRejectedValueOnce({
      response: {
        status: 422,
        data: {
          status: 422,
          msg: '网页触发了访问验证或拒绝自动读取，请稍后重试或手动填写书签信息',
          data: { code: 'BOOKMARK_PAGE_ACCESS_PROTECTED' },
        },
      },
    });
    const t = setup([]);

    await t.generateBookmarkMeta();

    expect(t.recognitionFailure.value).toMatchObject({ message: '此网页需要登录或限制了自动读取', retryable: false });
    expect(t.bookmarkData.value.name).toBe('');
    expect(t.bookmarkData.value.description).toBe('');
  });

  it('未知本地异常继续使用安全兜底，不展示技术错误内容', async () => {
    preflightBookmarkUrl.mockRejectedValueOnce(new Error('internal implementation detail'));
    const t = setup([]);

    await t.generateBookmarkMeta();

    expect(t.recognitionFailure.value?.message).toBe('智能识别未完成');
  });

  it('AI 本地协议校验异常也使用安全兜底，不展示响应结构细节', async () => {
    apiBasePost.mockResolvedValueOnce({ status: 200, data: { unexpected: true } });
    const t = setup([]);

    await t.generateBookmarkMeta();

    expect(t.recognitionFailure.value?.message).toBe('智能识别未完成');
    expect(messageError).not.toHaveBeenCalledWith(expect.stringContaining('protocolVersion'));
  });

  it('url 未带协议头时自动补 https:// 再请求(允许用户只填 keep.com)', async () => {
    mockSkillSuccess({ name: '', description: '', matchedTagIds: [], newTags: [] });
    const t = setup([]);
    t.bookmarkData.value.url = 'keep.com';
    await t.generateBookmarkMeta();
    expect(t.bookmarkData.value.url).toBe('https://keep.com');
    expect(apiBasePost).toHaveBeenCalledWith(
      '/api/ai/skills/execute',
      expect.objectContaining({
        protocolVersion: 1,
        skillId: 'bookmark.parse_url',
        input: { url: 'https://keep.com' },
        scope: { resourceRefs: [] },
        client: expect.objectContaining({ surface: 'bookmark.form' }),
      }),
      { signal: expect.any(AbortSignal), silent: true },
    );
  });

  it('智能识别短链后把表单地址更新为服务端解析出的真实落地地址', async () => {
    const finalUrl =
      'https://www.xiaohongshu.com/explore/6a753a7c00000000050305b0?xsec_token=token&xsec_source=app_share';
    preflightBookmarkUrl.mockResolvedValueOnce({
      ok: true,
      url: 'https://xhslink.cn/o/7rNw5RKnE8e',
    });
    mockSkillSuccess({
      url: finalUrl,
      name: '真实标题',
      description: '真实描述',
      matchedTagIds: [],
      newTags: [],
    });
    const t = setup([]);
    t.bookmarkData.value.url = 'http://xhslink.cn/o/7rNw5RKnE8e';

    await t.generateBookmarkMeta();

    expect(t.bookmarkData.value.url).toBe(finalUrl);
  });

  it('网址检查与确认阶段不冒充 AI 生成中，并阻止重复发起检查', async () => {
    let finishPreflight: ((result: { ok: boolean; url?: string; cancelled?: boolean }) => void) | undefined;
    preflightBookmarkUrl.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishPreflight = resolve;
        }),
    );
    mockSkillSuccess({ name: '', description: '', matchedTagIds: [], newTags: [] });
    const t = setup([]);

    const pending = t.generateBookmarkMeta();
    await vi.waitFor(() => expect(preflightBookmarkUrl).toHaveBeenCalledTimes(1));
    expect(t.resolvingUrl.value).toBe(true);
    expect(t.generating.value).toBe(false);
    expect(apiBasePost).not.toHaveBeenCalled();

    await t.generateBookmarkMeta();
    expect(preflightBookmarkUrl).toHaveBeenCalledTimes(1);

    finishPreflight?.({ ok: true, url: 'https://x.com' });
    await vi.waitFor(() => expect(apiBasePost).toHaveBeenCalledTimes(1));
    await pending;

    expect(t.resolvingUrl.value).toBe(false);
    expect(t.generating.value).toBe(false);
  });

  it('网址检查被取消后立即恢复空闲状态且不调用 AI', async () => {
    preflightBookmarkUrl.mockResolvedValueOnce({ ok: false, cancelled: true });
    const t = setup([]);

    await t.generateBookmarkMeta();

    expect(t.resolvingUrl.value).toBe(false);
    expect(t.generating.value).toBe(false);
    expect(apiBasePost).not.toHaveBeenCalled();
  });

  it('用户点击停止后会真正中止请求，不回填任何识别结果', async () => {
    let requestSignal: AbortSignal | undefined;
    apiBasePost.mockImplementation((_url, _data, options) => {
      requestSignal = options.signal;
      return new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => reject({ code: 'ERR_CANCELED' }), { once: true });
      });
    });
    const t = setup([]);

    const pending = t.generateBookmarkMeta();
    await vi.waitFor(() => expect(apiBasePost).toHaveBeenCalledTimes(1));
    expect(t.resolvingUrl.value).toBe(false);
    expect(t.generating.value).toBe(true);
    t.stopBookmarkMetaGeneration();
    await pending;

    expect(requestSignal?.aborted).toBe(true);
    expect(t.generating.value).toBe(false);
    expect(t.bookmarkData.value.name).toBe('');
    expect(messageInfo).toHaveBeenCalledTimes(1);
    expect(messageError).not.toHaveBeenCalled();
  });

  it('超过等待上限会自动中止并给出超时提示', async () => {
    vi.useFakeTimers();
    try {
      apiBasePost.mockImplementation(
        (_url, _data, options) =>
          new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => reject({ code: 'ERR_CANCELED' }), { once: true });
          }),
      );
      const t = setup([]);
      const pending = t.generateBookmarkMeta();
      await Promise.resolve();
      await Promise.resolve();
      expect(apiBasePost).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(BOOKMARK_META_GENERATION_TIMEOUT_MS);
      await pending;

      expect(t.generating.value).toBe(false);
      expect(t.recognitionFailure.value).toMatchObject({
        retryable: true,
        message: '网页暂时无法读取，智能识别未完成',
      });
      expect(messageError).not.toHaveBeenCalled();
      expect(messageInfo).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
