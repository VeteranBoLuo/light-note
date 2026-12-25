import { createApp, h, nextTick, reactive, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { treePickerZh } from '@/i18n/locales/treePicker';
import { treePickerRows, treePickerTrail, type TreePickerNode } from './treePicker';

vi.mock('@/components/base/SvgIcon/src/SvgIcon.vue', () => ({ default: { render: () => null } }));
const { default: TreePicker } = await import('./TreePicker.vue');

const node = (id: string, depth: number, label: string, extra: Partial<TreePickerNode> = {}): TreePickerNode => ({
  id, depth, label, icon: 'x', ...extra,
});
const nodes = [
  node('root', 1, '笔记库'),
  node('a', 1, '项目资料'),
  node('a1', 2, '例会纪要'),
  node('a11', 3, '第三周例会'),
  node('b', 1, '草稿', { disabled: true, note: '当前位置' }),
];
const cleanups: Array<() => void> = [];
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

async function mountPicker(props: Record<string, unknown> = {}) {
  const selected = ref<string[]>([]);
  const host = document.body.appendChild(document.createElement('div'));
  const app = createApp({
    render: () =>
      h(TreePicker, {
        nodes, label: '目标', searchPlaceholder: '搜索', ...props,
        selected: selected.value,
        'onUpdate:selected': (next: string[]) => (selected.value = next),
      }),
  });
  app.use(createI18n({ legacy: false, locale: 'zh-CN', missingWarn: false, messages: { 'zh-CN': { treePicker: treePickerZh } } }));
  app.directive('auto-scrollbar', {});
  app.mount(host);
  cleanups.push(() => (app.unmount(), host.remove()));
  await nextTick();
  const targets = () => [...host.querySelectorAll<HTMLElement>('.tree-picker__target')];
  return {
    host, selected, targets,
    labels: () => [...host.querySelectorAll('.tree-picker__label')].map((item) => item.textContent),
    pick: async (text: string) => {
      targets().find((item) => item.textContent?.includes(text))!.click();
      await nextTick();
    },
    search: async (value: string) => {
      const input = host.querySelector('input')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await nextTick();
      await nextTick();
    },
  };
}

describe('树形选择器', () => {
  it('按层级折叠；搜索平铺命中项并带上级路径，输入斜杠按完整路径查找', () => {
    expect(treePickerRows(nodes, new Set()).map((row) => row.node.id)).toEqual(['root', 'a', 'b']);
    expect(treePickerRows(nodes, new Set(['a'])).map((row) => row.node.id)).toEqual(['root', 'a', 'a1', 'b']);
    expect(treePickerRows(nodes, new Set(), '例会').map((row) => [row.parentPath, row.label])).toEqual([
      ['项目资料', ['', '例会', '纪要']],
      ['项目资料 / 例会纪要', ['第三周', '例会', '']],
    ]);
    expect(treePickerRows(nodes, new Set(), '资料/例会').map((row) => row.node.id)).toEqual(['a1', 'a11']);
    expect(treePickerTrail(nodes, 'a11').map((item) => item.label)).toEqual(['项目资料', '例会纪要', '第三周例会']);
  });

  it('首次展开到指定位置，禁用项不能选中', async () => {
    const x = await mountPicker({ reveal: ['a11'] });
    expect(x.labels()).toEqual(['笔记库', '项目资料', '例会纪要', '第三周例会', '草稿']);
    await x.pick('草稿');
    expect(x.selected.value).toEqual([]);
    await x.pick('例会纪要');
    expect(x.selected.value).toEqual(['a1']);
  });

  it('自动展开只做一次，数据刷新后保留用户收起的层级；没有层级时不留箭头位置', async () => {
    const props = reactive({ nodes, reveal: ['a1', 'c1'] });
    const x = await mountPicker(props);
    x.host.querySelector<HTMLElement>('[aria-expanded="true"]')!.click();
    await nextTick();
    props.nodes = [...nodes, node('c', 1, '归档'), node('c1', 2, '去年')];
    await nextTick();
    expect(x.labels()).toEqual(['笔记库', '项目资料', '草稿', '归档', '去年']);
    props.nodes = [node('root', 1, '笔记库'), node('b', 1, '草稿')];
    await nextTick();
    expect(x.host.querySelector('.tree-picker__toggle')).toBeNull();
  });

  it('单选目标被搜索隐藏时取消选择，多选保留已勾选项', async () => {
    const single = await mountPicker();
    await single.pick('项目资料');
    await single.search('例会');
    expect(single.selected.value).toEqual([]);

    const multiple = await mountPicker({ multiple: true });
    await multiple.pick('项目资料');
    await multiple.search('例会');
    await multiple.pick('例会纪要');
    expect(multiple.selected.value).toEqual(['a', 'a1']);
    await multiple.pick('例会纪要');
    expect(multiple.selected.value).toEqual(['a']);
  });

  it('方向键移动焦点并展开收起，跳过禁用项', async () => {
    const x = await mountPicker();
    const press = async (key: string) => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await nextTick();
    };
    x.host.querySelector('input')!.focus();
    await press('ArrowDown');
    await press('ArrowDown');
    expect(document.activeElement?.textContent).toContain('项目资料');
    await press('ArrowRight');
    expect(x.labels()).toContain('例会纪要');
    await press('ArrowDown');
    await press('ArrowDown');
    expect(document.activeElement?.textContent).toContain('例会纪要');
    await press('ArrowUp');
    await press('ArrowLeft');
    expect(x.labels()).not.toContain('例会纪要');
  });
});
