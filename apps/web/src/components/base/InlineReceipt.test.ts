import { afterEach, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import InlineReceipt, { type Receipt } from './InlineReceipt.vue';
import { bookmarkImportReceipt, checkinReceipt, downloadReceipt } from '@/utils/actionReceipts';
import zh from '@/i18n/locales/zh-CN';

const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': zh } });
const { t } = i18n.global;
afterEach(() => vi.useRealTimers());

it('普通成功自动收起，展开详情及有跳过项时保留，手动关闭可清空结果', async () => {
  vi.useFakeTimers();
  const result = ref<Receipt | null>(bookmarkImportReceipt(t, { createdBookmarks: 2, createdTags: 4 }, vi.fn()));
  const host = document.createElement('div');
  const receiptButton = (label: string) =>
    [...host.querySelectorAll('button')].find((button) => button.textContent!.includes(label))!;
  const app = createApp({
    render: () =>
      h(InlineReceipt, {
        modelValue: result.value,
        'onUpdate:modelValue': (value: Receipt | null) => {
          result.value = value;
        },
      }),
  });
  app.use(i18n).mount(host);
  try {
    expect(host.textContent).toContain('新增书签 2');
    receiptButton('查看详情').click();
    await nextTick();
    await vi.advanceTimersByTimeAsync(13000);
    expect(host.textContent).toContain('新增标签 4');
    result.value = { text: '已完成' };
    await nextTick();
    await vi.advanceTimersByTimeAsync(13000);
    expect(result.value).toBeNull();
    result.value = bookmarkImportReceipt(t, { skippedInvalidUrls: 3 }, vi.fn());
    await nextTick();
    await vi.advanceTimersByTimeAsync(13000);
    expect(host.textContent).toContain('跳过 3 个无效地址');
    host.querySelectorAll('button')[1].click();
    await nextTick();
    expect(result.value).toBeNull();
  } finally {
    app.unmount();
  }
});

it('导入了新书签就保留整理入口，只更新旧书签时不提示', async () => {
  vi.useFakeTimers();
  const organize = vi.fn();
  const result = ref<Receipt | null>(bookmarkImportReceipt(t, { createdBookmarks: 2 }, organize));
  const host = document.createElement('div');
  const app = createApp({
    render: () =>
      h(InlineReceipt, {
        modelValue: result.value,
        'onUpdate:modelValue': (value: Receipt | null) => {
          result.value = value;
        },
      }),
  });
  app.use(i18n).mount(host);
  try {
    await vi.advanceTimersByTimeAsync(13000);
    const action = [...host.querySelectorAll('button')].find((button) => button.textContent!.includes('整理书签'))!;
    action.click();
    expect(organize).toHaveBeenCalledOnce();

    result.value = bookmarkImportReceipt(t, { updatedBookmarks: 5 }, organize);
    await nextTick();
    expect(host.textContent).not.toContain('整理书签');
    await vi.advanceTimersByTimeAsync(13000);
    expect(result.value).toBeNull();
  } finally {
    app.unmount();
  }
});

it.each([
  { name: '有新增', data: { createdBookmarks: 14, skippedInvalidUrls: 1 }, tone: 'success' },
  { name: '只有更新', data: { updatedBookmarks: 5, skippedInvalidUrls: 1 }, tone: 'success' },
  { name: '一条都没导进去', data: { skippedInvalidUrls: 1 }, tone: 'warning' },
])('导入跳过无效地址时说明条数并保留，$name按$tone显示', ({ data, tone }) => {
  expect(bookmarkImportReceipt(t, data, vi.fn())).toMatchObject({ tone, persistent: true, hint: '跳过 1 个无效地址' });
});

it('签到合并里程碑，开启升级庆祝时不再重复升级提示', () => {
  const data = {
    expGained: 20,
    pointsEarned: 30,
    milestone: { days: 7, points: 80, storageMb: 30, cards: 1 },
    leveledUp: true,
    growth: { level: 3, name: '新等级' },
  };
  const result = checkinReceipt(t, data, false);
  expect(result.text).toBe('签到成功');
  expect(result.rewards.map((reward) => reward.label)).toEqual(['经验 +20', '积分 +30']);
  expect(result.hint).toContain('积分 +80');
  expect(result.hint).toContain('补签卡 +1');
  expect(result.hint).not.toContain('新等级');
  expect(checkinReceipt(t, data, true).hint).toContain('新等级');
});

it('签到只列实际到账的奖励，无奖励时保留成功反馈', () => {
  const pointsOnly = checkinReceipt(t, { expGained: 0, pointsEarned: 10 }, false);
  expect(pointsOnly.rewards.map((reward) => reward.label)).toEqual(['积分 +10']);
  expect(checkinReceipt(t, { expGained: 0 }, false)).toMatchObject({ text: '签到成功', rewards: [] });
});

it('下载仅报告提交，取消仍保留已提交和失败数，兼容旧版本 App', () => {
  expect(downloadReceipt(t, 3, 0, false, true).text).toContain('3 个文件已开始下载');
  expect(downloadReceipt(t, 3, 0, false, false).text).toContain('已提交 3');
  expect(downloadReceipt(t, 3, 2, false, false).tone).toBe('warning');
  expect(downloadReceipt(t, 3, 2, true, false)).toMatchObject({
    persistent: true,
    hint: '已提交 3 个文件 · 失败 2 个',
  });
});
