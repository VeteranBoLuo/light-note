import { createApp, h, nextTick, type App } from 'vue';
import { createRouter, createMemoryHistory, RouterView } from 'vue-router';
import { createI18n } from 'vue-i18n';
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { manorAdminZh } from '@/i18n/locales/manorAdmin';
import { createManorAdminFixture } from '@/e2e/manorAdminFixture';
const api = vi.hoisted(() => ({
  status: vi.fn(),
  overview: vi.fn(),
  players: vi.fn(),
  player: vi.fn(),
  ops: vi.fn(),
  save: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock('@/store', () => ({ bookmarkStore: () => ({ isMobile: false }) }));
vi.mock('@/api/manorAdminApi', () => ({
  getManorAdminStatus: api.status,
  getManorAdminOverview: api.overview,
  getManorAdminPlayers: api.players,
  getManorAdminPlayer: api.player,
  getManorAdminOperations: api.ops,
  setManorAdminRuntime: api.save,
}));
vi.mock('@/components/base/BasicComponents/BModal/Alert', () => ({ default: { alert: api.confirm } }));
vi.mock('@/components/base/BasicComponents/BMessage/BMessage', () => ({ default: { success: vi.fn() } }));
vi.mock('@/components/admin/AdminDataPage.vue', () => ({
  default: { setup: (_p: any, c: any) => () => h('main', [c.slots.actions?.(), c.slots.default?.()]) },
}));
vi.mock('@/components/base/BasicComponents/BDrawer.vue', () => ({
  default: {
    props: ['open', 'title'],
    setup: (p: any, c: any) => () =>
      p.open ? h('section', { role: 'dialog' }, [h('h2', p.title), c.slots.default?.()]) : null,
  },
}));
vi.mock('@/components/base/BasicComponents/BInput.vue', () => ({
  default: {
    props: ['value', 'placeholder'],
    emits: ['update:value', 'enter'],
    setup: (p: any, c: any) => () =>
      h('input', {
        value: p.value,
        placeholder: p.placeholder,
        onInput: (e: any) => c.emit('update:value', e.target.value),
        onKeydown: (e: any) => {
          if (e.key === 'Enter') c.emit('enter');
        },
      }),
  },
}));
vi.mock('@/components/base/BasicComponents/BSelect.vue', () => ({
  default: {
    props: ['value', 'options'],
    emits: ['update:value'],
    setup: (p: any, c: any) => () =>
      h(
        'select',
        { value: p.value, onChange: (e: any) => c.emit('update:value', e.target.value) },
        p.options.map((o: any) => h('option', { value: o.value }, o.label)),
      ),
  },
}));
vi.mock('@/components/base/BasicComponents/BTabs.vue', () => ({
  default: {
    props: ['activeTab', 'options'],
    emits: ['change'],
    setup: (p: any, c: any) => () =>
      h(
        'nav',
        p.options.map((o: any) => h('button', { onClick: () => c.emit('change', o.key) }, o.label)),
      ),
  },
}));
vi.mock('@/components/base/BasicComponents/BTable/BTable.vue', () => ({
  default: {
    props: ['data', 'columns'],
    setup: (p: any, c: any) => () =>
      h(
        'div',
        p.data.map((r: any) =>
          h(
            'article',
            p.columns.map((column: any) =>
              h('div', c.slots.bodyCell?.({ column, record: r }) || String(r[column.key] || '')),
            ),
          ),
        ),
      ),
  },
}));
import ManorManagement from './ManorManagement.vue';

let app: App | undefined, root: HTMLDivElement, fixture: ReturnType<typeof createManorAdminFixture>;
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await nextTick();
};
const button = (label: string) => [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
async function mount(tab = 'overview') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/manor', component: ManorManagement }],
  });
  await router.push({ path: '/manor', query: { tab } });
  root = document.createElement('div');
  document.body.append(root);
  app = createApp(RouterView)
    .use(router)
    .use(
      createI18n({
        legacy: false,
        locale: 'zh-CN',
        messages: { 'zh-CN': { manorAdmin: manorAdminZh, common: { refresh: '刷新' } } },
      }),
    );
  app.mount(root);
  await flush();
  return router;
}
beforeEach(() => {
  vi.clearAllMocks();
  fixture = createManorAdminFixture();
  api.status.mockImplementation(async () => structuredClone(fixture.runtime));
  api.overview.mockImplementation(async () => fixture.overview());
  api.players.mockResolvedValue({ items: fixture.players.slice(0, 2), total: 86, page: 1 });
  api.ops.mockResolvedValue({ items: fixture.ops, nextCursor: null });
  api.player.mockImplementation(async (id: string) => fixture.player(id));
  api.save.mockResolvedValue({ ...fixture.runtime, mode: 'maintenance', revision: 2 });
});
afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = '';
});
describe('庄园管理按目标与修订展示真实结果', () => {
  it('通过玩家入口读取详情，不调用正式玩法写接口', async () => {
    await mount('players');
    button('查看').click();
    await vi.waitFor(() => expect(api.player).toHaveBeenCalledOnce());
    await flush();
    expect(api.player).toHaveBeenCalledWith('u_demo_001', expect.any(AbortSignal));
    expect(root.textContent).toContain('春风的庄园');
    expect(root.textContent).toContain('查看不会领取奖励');
    expect(api.save).not.toHaveBeenCalled();
  });
  it('切换页签后迟到的列表不能覆盖当前记录', async () => {
    let resolve!: (value: any) => void;
    api.players.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    await mount('players');
    button('操作记录').click();
    await flush();
    resolve({ items: [{ userId: 'stale', alias: '错误旧用户' }], total: 1, page: 1 });
    await flush();
    expect(root.textContent).not.toContain('错误旧用户');
    expect(root.textContent).toContain('出售作物');
  });
  it.each(['查询', '重置'])('翻页中点击%s，即使筛选未变也回到首页并忽略迟到的记录', async (action) => {
    let finishSecondPage!: () => void;
    const first = { items: [{ ...fixture.ops[0], alias: '首页玩家' }], nextCursor: 'second' };
    api.ops.mockImplementation(async ({ cursor }) => {
      if (!cursor) return first;
      return new Promise((resolve) => {
        finishSecondPage = () => resolve({ items: [{ ...fixture.ops[0], alias: '第二页玩家' }], nextCursor: null });
      });
    });
    await mount('operations');
    button('下一页').click();
    await flush();
    expect(api.ops.mock.calls[1][0].cursor).toBe('second');
    button(action).click();
    await flush();
    finishSecondPage();
    await flush();
    expect(api.ops.mock.calls.map(([request]) => request.cursor)).toEqual([null, 'second', null]);
    expect(button('上一页').disabled).toBe(true);
    expect(root.textContent).toContain('首页玩家');
    expect(root.textContent).not.toContain('第二页玩家');
  });
  it('更换筛选失败时不把上个条件的玩家冒充为新结果', async () => {
    const router = await mount('players');
    expect(root.textContent).toContain('春风');
    api.players.mockRejectedValueOnce(new Error('unavailable'));
    await router.replace({ query: { tab: 'players', search: '不存在的用户' } });
    await flush();
    expect(root.textContent).not.toContain('春风');
    expect(root.textContent).toContain('请求未完成，请重试');
  });
  it('维护修改只有确认后提交，携带原配置修订和原因', async () => {
    await mount('settings');
    const select = root.querySelector('select')!;
    select.value = 'maintenance';
    select.dispatchEvent(new Event('change'));
    const reason = root.querySelector('input[placeholder]') as HTMLInputElement;
    reason.value = '公开前维护验收测试';
    reason.dispatchEvent(new Event('input'));
    await flush();
    button('保存运行设置').click();
    expect(api.save).not.toHaveBeenCalled();
    const confirmation = api.confirm.mock.calls[0][0];
    await confirmation.onOk();
    await flush();
    expect(api.save).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'maintenance',
        expectedRevision: 1,
        confirmed: true,
        reason: '公开前维护验收测试',
      }),
    );
    expect(root.textContent).not.toContain('有未保存修改');
  });
  it('保存响应未知时保留原因，只读取当前状态而不自动再次写入', async () => {
    await mount('settings');
    const select = root.querySelector('select')!;
    select.value = 'maintenance';
    select.dispatchEvent(new Event('change'));
    const reason = root.querySelector('input[placeholder]') as HTMLInputElement;
    reason.value = '公开前维护验收测试';
    reason.dispatchEvent(new Event('input'));
    await flush();
    api.save.mockRejectedValue({ code: 'NETWORK_ERROR' });
    button('保存运行设置').click();
    await api.confirm.mock.calls[0][0].onOk();
    await flush();
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(root.textContent).toContain('暂未确认保存结果');
    expect(reason.value).toBe('公开前维护验收测试');
  });
  it('未声明统计覆盖时人数显示未知而非假零值', async () => {
    fixture.runtime.coverageStartedAt = null;
    await mount();
    expect(root.textContent).toContain('行为统计覆盖起点尚未确认');
    const active = [...root.querySelectorAll('article')].find((el) => el.textContent?.includes('有操作人数'));
    expect(active?.querySelector('strong')?.textContent).toBe('—');
  });
  it('账号收入卡用描边、图标与文字标记偏高账号，点击行打开同一玩家详情入口', async () => {
    await mount();
    const card = root.querySelector('.manor-earners')!;
    expect(card.querySelector('h3')?.textContent).toBe('账号收入 · 近 7 天');
    const rows = [...card.querySelectorAll<HTMLButtonElement>('.manor-earner-row')];
    expect(rows).toHaveLength(6);
    const flagged = rows.filter((row) => row.classList.contains('is-flagged'));
    expect(flagged.map((row) => row.querySelector('strong')?.textContent)).toEqual([
      '薄荷',
      '一位昵称特别长、用来检查换行与截断的庄园示例玩家',
    ]);
    for (const row of flagged) {
      expect(row.textContent).toContain('明显偏高，建议排查');
      // SvgIcon 以遮罩元素渲染，图标位于胶囊文字之前。
      expect(row.querySelector('.manor-earner-flag .b-chip__content')?.firstElementChild).toBeTruthy();
    }
    const boundary = rows.find((row) => row.querySelector('strong')?.textContent === '春风')!;
    expect(boundary.classList.contains('is-flagged')).toBe(false);
    expect(boundary.textContent).not.toContain('明显偏高');
    const zeroIncome = rows.find((row) => row.querySelector('strong')?.textContent === '晴川')!;
    expect(zeroIncome.querySelector('.manor-earner-amount b')?.textContent).toBe('0');
    flagged[0].click();
    await vi.waitFor(() => expect(api.player).toHaveBeenCalledOnce());
    await flush();
    expect(api.player).toHaveBeenCalledWith('u_demo_002', expect.any(AbortSignal));
    expect(root.textContent).toContain('薄荷的庄园');
  });
  it('账号收入为空显示暂无记录，查询失败显示未完成而非空', async () => {
    const report = fixture.overview();
    api.overview.mockResolvedValueOnce({ ...report, earners: { ...report.earners!, items: [] } });
    await mount();
    expect(root.querySelector('.manor-earners')?.textContent).toContain('暂无记录');
    app?.unmount();
    document.body.innerHTML = '';
    api.overview.mockResolvedValueOnce({ ...report, earners: null, failures: ['earners'] });
    await mount();
    const card = root.querySelector('.manor-earners')!;
    expect(card.textContent).toContain('请求未完成，请重试');
    expect(card.textContent).not.toContain('暂无记录');
    expect(root.textContent).toContain('部分统计来源暂不可用');
  });
  it('运行设置显示开放范围', async () => {
    await mount('settings');
    expect(root.textContent).toContain('开放范围内部账号');
    fixture.runtime.audience = 'all';
    button('刷新').click();
    await flush();
    expect(root.textContent).toContain('开放范围全部账号');
  });
  it('已知的零积分收支显示为零，与不可用分开', async () => {
    api.overview.mockResolvedValueOnce({ ...fixture.overview(), finances: { issued: 0, spent: 0, trend: [] } });
    await mount();
    for (const label of ['庄园积分产出', '庄园积分消耗']) {
      const metric = [...root.querySelectorAll('article')].find((el) => el.textContent?.includes(label));
      expect(metric?.querySelector('strong')?.textContent).toBe('0');
    }
    expect(root.textContent).toContain('净产出 0');
  });
});
