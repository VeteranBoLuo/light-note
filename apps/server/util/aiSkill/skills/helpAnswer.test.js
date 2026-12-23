import { describe, expect, it, vi } from 'vitest';
import helpAnswer from './helpAnswer.js';

describe('help.answer', () => {
  it('无刷新模式使用419万赠礼和平台简报规则，剔除等待每日刷新的旧说明', async () => {
    vi.stubEnv('AI_DAILY_QUOTA_MODE', 'off');
    vi.stubEnv('AI_LEVEL_GIFT_MODE', 'on');
    try {
      const prepared = await helpAnswer.prepare({ input: { question: '15级的 AI 额度还每天刷新吗？' },
        dependencies: { retrieveHelp: vi.fn().mockResolvedValue([{ id: 'old', title: '旧额度', content: '每日 AI 额度会刷新，用完等待每日重置。' }]) } });
      expect(prepared.sources).toHaveLength(1);
      expect(prepared.sources[0].excerpt).toContain('累计赠礼 419 万 tokens');
      expect(prepared.sources[0].excerpt).toContain('Root、test、游客、系统账号不自动领赠礼');
      expect(prepared.sources[0].excerpt).toContain('用户扣量为 0');
      expect(JSON.stringify(prepared.messages)).not.toContain('等待每日重置');
    } finally { vi.unstubAllEnvs(); }
  });

  it('注册分界前后按真实发放表标记本人档位，游客和代管只看到公开规则', async () => {
    vi.stubEnv('AI_DAILY_QUOTA_MODE', 'off');
    vi.stubEnv('AI_LEVEL_GIFTS_V2_EFFECTIVE_AT', '2026-12-08T00:00:00+08:00');
    vi.resetModules();
    try {
      const { default: skill } = await import('./helpAnswer.js');
      const query = vi.fn();
      const dependencies = {
        database: { query },
        retrieveHelp: vi.fn().mockResolvedValue([{ id: 'old-gift', title: '旧赠额', content: '注册赠送 12 万。' }]),
      };
      const identity = { actorUserId: 'self-account', subjectUserId: 'self-account', actorRole: 'user' };
      const input = { question: '新老用户注册时 Lv.1 和 Lv.15 的赠礼是多少？' };
      for (const [created, first, total] of [
        ['2026-12-07T15:59:59.999Z', 12, 419],
        ['2026-12-07T16:00:00.000Z', 5, 120],
      ]) {
        query.mockResolvedValueOnce([[{ create_time: new Date(created) }]]);
        const prepared = await skill.prepare({ input, context: { identity }, dependencies });
        expect(query).toHaveBeenLastCalledWith(expect.any(String), ['self-account']);
        expect(prepared.sources).toHaveLength(1);
        const applicable = prepared.sources[0].excerpt.split('（当前账号适用）：')[1].split('北京时间')[0];
        expect(applicable).toContain(`Lv.1 本级一次性赠礼 ${first} 万`);
        expect(applicable).toContain(`累计赠礼 ${total} 万`);
        expect(JSON.stringify(prepared.messages)).not.toContain(created);
        expect(JSON.stringify(prepared.messages)).not.toContain('self-account');
      }
      query.mockResolvedValueOnce([[]]);
      const missing = await skill.prepare({ input, context: { identity }, dependencies });
      expect(missing.sources[0].excerpt).not.toContain('当前账号适用');
      query.mockClear();
      for (const other of [{ ...identity, actorRole: 'visitor' }, { ...identity, subjectUserId: 'another-account' }]) {
        const { sources } = await skill.prepare({ input, context: { identity: other }, dependencies });
        expect(sources[0].excerpt).toContain('前注册的普通账号');
        expect(sources[0].excerpt).toContain('起注册的普通账号');
        expect(sources[0].excerpt).not.toContain('当前账号适用');
      }
      await skill.prepare({ input: { question: '怎么导出笔记？' }, context: { identity }, dependencies });
      expect(query).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it('强制只检索公开帮助资料', async () => {
    const retrieveHelp = vi.fn().mockResolvedValue([{ id: 'h-1', title: '帮助', content: '公开说明' }]);
    const prepared = await helpAnswer.prepare({
      input: { question: '怎么导出？' },
      dependencies: { retrieveHelp },
    });
    expect(retrieveHelp).toHaveBeenCalledWith('怎么导出？', []);
    expect(prepared.sources[0].resourceType).toBe('help');
    expect(prepared.sources[0].target.path).toBe('/help?article=h-1');
    expect(prepared.messages[0].content).toContain('不能读取或推测用户的笔记');
  });

  it('追问带上最近几问找文章，超过三问或内容不合规时拒绝', async () => {
    const input = helpAnswer.validateInput({ question: ' 手机上呢？ ', previousQuestions: ['怎么导出？'] });
    const retrieveHelp = vi.fn().mockResolvedValue([{ id: 'h-1', title: '帮助', content: '公开说明' }]);
    await helpAnswer.prepare({ input, dependencies: { retrieveHelp } });
    expect(retrieveHelp).toHaveBeenCalledWith('手机上呢？', ['怎么导出？']);
    expect(helpAnswer.validateInput({ question: '怎么导出？' }).previousQuestions).toEqual([]);
    for (const previousQuestions of ['怎么导出？', ['一', '二', '三', '四'], [''], ['长'.repeat(501)]]) {
      expect(() => helpAnswer.validateInput({ question: '手机上呢？', previousQuestions })).toThrow();
    }
  });

  it.each([
    ['没有命中文章', []],
    ['文章没写到', [{ id: 'a', title: '意见反馈', content: '遇到故障时提交反馈。' }]],
  ])('%s：只说帮助中心没有说明，不说轻笺没有这个功能，并给出反馈入口', async (_name, hits) => {
    const prepared = await helpAnswer.prepare({
      input: { question: '有会员吗？' },
      dependencies: { retrieveHelp: vi.fn().mockResolvedValue(hits) },
    });
    expect(prepared.messages[0].content).toContain('不能说轻笺没有、不支持或没有入口');
    expect(prepared.messages[0].content).toContain('https://boluo66.top/opinions');
    expect(prepared.messages[0].content).not.toContain('${');
  });

  it.each([
    ['好的，谢谢！', []],
    ['OK, thanks', []],
    ['嗯嗯，谢谢你', []],
    [`${'嗯'.repeat(400)}怎么弄`, ['怎么导出？']],
    ['好的，那手机上呢？', ['怎么导出？']],
    ['行不行？', ['怎么导出？']],
  ])('%s：只有纯寒暄不带前文', async (question, expected) => {
    const retrieveHelp = vi.fn().mockResolvedValue([]);
    await helpAnswer.prepare({ input: { question, previousQuestions: ['怎么导出？'] }, dependencies: { retrieveHelp } });
    expect(retrieveHelp).toHaveBeenCalledWith(question, expected);
  });

  it('历史已失效时告诉模型前面问过什么，历史还在时不重复提供', async () => {
    const input = { question: '满级呢？', previousQuestions: ['云空间有多大？'] };
    const dependencies = { retrieveHelp: vi.fn().mockResolvedValue([{ id: 'h-1', title: '帮助', content: '公开说明' }]) };
    const prompt = async (history) =>
      (await helpAnswer.prepare({ input, context: { history }, dependencies })).messages[1].content;
    expect(await prompt([])).toMatch(/^用户此前依次问过.*\n- 云空间有多大？\n\n问题：满级呢？/u);
    expect(await prompt([{ role: 'user', content: '云空间有多大？' }])).toMatch(/^问题：满级呢？/u);
  });

  it('追问等级权益时同样以运行时规则为准，并给出全部等级', async () => {
    const prepared = await helpAnswer.prepare({
      input: { question: '满级呢？', previousQuestions: ['Lv.5 的云空间有多大？'] },
      dependencies: { retrieveHelp: vi.fn().mockResolvedValue([]) },
    });
    expect(prepared.sources[0].title).toBe('当前成长等级权益');
    expect(prepared.messages[1].content).toContain('Lv.15 文圣');
  });

  it.each(['你好', '不存在的功能', '帮我写一篇小说'])('无公开命中 %s 交给模型友好引导，不附加假来源与无效动作', async (question) => {
    const prepared = await helpAnswer.prepare({
      input: { question },
      dependencies: { retrieveHelp: vi.fn().mockResolvedValue([]) },
    });
    expect(prepared.modelCalled).not.toBe(false);
    expect(prepared.result).toBeUndefined();
    expect(prepared.sources).toEqual([]);
    expect(prepared.coverage).toEqual({ complete: false, warnings: [] });
    expect(prepared.availableActions).toBeUndefined();
    expect(prepared.messages[1]).toEqual({ role: 'user', content: question });
    expect(prepared.messages[0].content).toContain('不得编造产品功能');
  });

  it('等级权益问题优先使用运行时规则，并剔除仍声称满级 200 万的旧知识', async () => {
    const prepared = await helpAnswer.prepare({
      input: { question: '不同等级的权益是什么？15级 AI 额度有多少？' },
      dependencies: {
        retrieveHelp: vi.fn().mockResolvedValue([
          {
            id: 'stale-growth-help',
            title: '旧等级权益',
            content: 'Lv.15 每日 AI 额度为 200 万 tokens。',
          },
          { id: 'other-help', title: '成长说明', content: '升级需要积累经验。' },
        ]),
      },
    });

    expect(prepared.sources.map((source) => source.resourceId)).toEqual([
      '52d9bd49-6bb0-4ac8-a4fb-65c2d80401c7',
      'other-help',
    ]);
    expect(prepared.sources[0].target).toBeUndefined();
    expect(prepared.messages[1].content).toContain('Lv.15 文圣');
    expect(prepared.messages[1].content).toContain('每日 AI 额度 50 万 tokens');
    expect(prepared.messages[1].content).toContain('云空间 20 GB');
    expect(prepared.messages[1].content).not.toContain('200 万 tokens');
    expect(prepared.messages[0].content).toContain('运行时规则生成');
  });

  it('普通帮助问题不注入无关的成长权益资料', async () => {
    const retrieveHelp = vi.fn().mockResolvedValue([{ id: 'export', title: '导出笔记', content: '打开更多菜单。' }]);
    const prepared = await helpAnswer.prepare({
      input: { question: '怎么导出笔记？' },
      dependencies: { retrieveHelp },
    });

    expect(prepared.sources).toHaveLength(1);
    expect(prepared.sources[0].resourceId).toBe('export');
    expect(prepared.messages[1].content).not.toContain('当前成长等级权益');
  });
});
