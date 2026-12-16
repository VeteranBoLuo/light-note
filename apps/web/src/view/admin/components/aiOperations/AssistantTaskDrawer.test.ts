import { afterEach, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { createPinia } from 'pinia';
import zhCN from '@/i18n/locales/zh-CN';
import AssistantTaskDrawer from './AssistantTaskDrawer.vue';

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('@/http/request', () => ({ apiBasePost: post }));

function response(id = 'second', taskId = 'task-A', accounting = 'reconciled') {
  const first = id === 'first';
  return {
    status: 200,
    data: {
      execution: { id, surface: 'assistant', chargedTokens: first ? 0 : 13, providerCallCount: 1, durationMs: 980 },
      assistantTrace: {
        taskId,
        taskVersion: 2,
        policyRevision: 3,
        tokenLimit: 5000,
        chargedTokens: 13,
        heldTokens: 0,
        calls: 2,
        state: 'completed',
        attempts: [
          {
            executionId: 'first',
            action: 'start',
            outcome: 'clarification',
            calls: 1,
            chargedTokens: 0,
            heldTokens: 0,
            accounting: 'reconciled',
          },
          {
            executionId: 'second',
            action: 'clarify',
            outcome: 'delivered',
            calls: 1,
            chargedTokens: 13,
            heldTokens: 0,
            accounting,
            expectedTokens: 13,
          },
        ],
      },
      calls: [
        {
          sequenceNo: 1,
          provider: 'test',
          model: 'model-' + id,
          stageType: 'model_generation',
          status: 'success',
          usageStatus: 'reported',
          billingScope: first ? 'platform' : 'user',
          promptTokens: 10,
          completionTokens: 3,
          totalTokens: 13,
        },
      ],
      inputDiagnostics: { url: 'private-url' },
      failure: { message: 'private-answer' },
    },
  };
}

let cleanup: () => void;
afterEach(() => {
  cleanup?.();
  post.mockReset();
});
function mount() {
  const id = ref('second');
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp(() =>
    h(AssistantTaskDrawer, {
      executionId: id.value,
      onClose: () => {
        id.value = '';
      },
    }),
  );
  app.use(createPinia());
  app.use(createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zhCN } }));
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return id;
}
const text = () => document.body.textContent || '';
async function click(label: string) {
  const button = Array.from(document.querySelectorAll('button')).find((item) => item.textContent?.includes(label));
  expect(button).toBeDefined();
  button!.click();
  await nextTick();
}
const shows = (content: string) => vi.waitFor(() => expect(text()).toContain(content));

it('按任务汇总，不展示诊断里的私人内容，快速切换时迟到的追问不能覆盖新选择', async () => {
  const slow = Promise.withResolvers<unknown>();
  post.mockResolvedValueOnce(response()).mockReturnValueOnce(slow.promise).mockResolvedValueOnce(response());
  mount();
  await shows('model-second');
  expect(text()).toContain('澄清问题不扣用户额度');
  expect(text()).not.toMatch(/private-/);
  await click('首次提问');
  await click('补充答复');
  slow.resolve(response('first'));
  await nextTick();
  expect(text()).toContain('model-second');
  expect(text()).not.toContain('model-first');
  expect(post.mock.calls.map(([url, body]) => [url, body])).toEqual(
    ['second', 'first', 'second'].map((executionId) => ['/api/admin/ai-operations/executions/detail', { executionId }]),
  );
});

it('账务异常不冒充实扣，刷新被拒立即清空，再次读取不得混入其他任务', async () => {
  post
    .mockResolvedValueOnce(response('second', 'task-A', 'discrepancy'))
    .mockRejectedValueOnce({ status: 403 })
    .mockResolvedValueOnce(response('second', 'task-B'));
  mount();
  await shows('实际扣额待核实');
  expect(text()).toContain('应扣 13 tokens');
  await click('刷新');
  await shows('暂时读不到');
  expect(text()).not.toContain('task-A');
  await click('刷新');
  await nextTick();
  expect(text()).not.toMatch(/task-B|model-second/);
  expect(post).toHaveBeenCalledTimes(3);
});

it('切号关闭时作废未完成的读取，旧任务详情不能污染新账号', async () => {
  const late = Promise.withResolvers<unknown>();
  post.mockReturnValueOnce(late.promise).mockResolvedValueOnce(response('first', 'task-B'));
  const id = mount();
  await nextTick();
  id.value = '';
  await nextTick();
  id.value = 'first';
  await shows('task-B');
  late.resolve(response());
  await nextTick();
  await nextTick();
  expect(text()).not.toMatch(/task-A|model-second/);
  expect(text()).toContain('平台承担');
});

it('请求号不匹配或合计不一致时不渲染，允许按原执行号重试', async () => {
  const broken = response();
  broken.data.assistantTrace.chargedTokens = 26;
  post.mockResolvedValueOnce(response('first')).mockResolvedValueOnce(broken).mockResolvedValueOnce(response());
  mount();
  await shows('暂时读不到');
  await click('刷新');
  await nextTick();
  expect(text()).not.toMatch(/model-|task-A/);
  await click('刷新');
  await shows('model-second');
});

it('预留前结束的执行不伪造任务，异常缺失关联不能冒充零扣费', async () => {
  const original = response();
  const entry = {
    ...original.data.execution,
    status: 'failed',
    quotaSettlementStatus: 'not_used',
    chargedTokens: 0,
    providerCallCount: 0,
  };
  post.mockResolvedValueOnce({ status: 200, data: { execution: entry, calls: [] } }).mockResolvedValueOnce({
    status: 200,
    data: { execution: { ...entry, chargedTokens: 13 }, calls: [] },
  });
  mount();
  await shows('调用模型前终止');
  expect(text()).not.toContain('任务上限');
  await click('刷新');
  await shows('暂时读不到');
  expect(text()).not.toContain('调用模型前终止');
});
