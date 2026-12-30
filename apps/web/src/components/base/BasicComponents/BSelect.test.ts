import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import BSelect from './BSelect.vue';

const options = [
  { label: 'Disabled', value: 'disabled', disabled: true },
  { label: 'First available', value: 'first' },
  { label: 'Second available', value: 'second' },
];

let cleanup: (() => void) | undefined;

function mountSelect(
  showSearch = false,
  accessibility: { ariaLabel?: string; ariaLabelledby?: string } = {},
  mode: 'single' | 'multiple' = 'single',
  extraProps: Record<string, unknown> = {},
) {
  const value = ref<string | string[]>(mode === 'multiple' ? [] : '');
  const host = document.createElement('div');
  document.body.append(host);
  const app = createApp({
    setup() {
      return () =>
        h(BSelect, {
          options,
          showSearch,
          mode,
          ...extraProps,
          ...accessibility,
          value: value.value,
          'onUpdate:value': (nextValue: string | string[]) => {
            value.value = nextValue;
          },
        });
    },
  });
  app.use(
    createI18n({
      legacy: false,
      locale: 'en',
      messages: {
        en: {
          common: {
            noMatch: 'No matches',
            pleaseSelect: 'Please select',
            searchPlaceholder: 'Search',
          },
        },
      },
    }),
  );
  app.mount(host);
  cleanup = () => {
    app.unmount();
    host.remove();
  };
  return { host, value };
}

function pressKey(target: HTMLElement, key: string, init: KeyboardEventInit = {}) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
}

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe('BSelect keyboard interaction', () => {
  it('专用触发器使用标准面板时保留数值类型，切换后只标记当前选项', async () => {
    const { host, value } = mountSelect(false, {}, 'single', {
      standardPanel: true,
      options: [{ label: '20 条/页', value: 20 }, { label: '50 条/页', value: 50 }],
    });
    const trigger = host.querySelector<HTMLElement>('[role="combobox"]')!;
    trigger.focus();
    for (const size of [20, 50]) {
      trigger.click();
      await nextTick();
      pressKey(trigger, size === 20 ? 'Home' : 'End');
      pressKey(trigger, 'Enter');
      await nextTick();
      expect(value.value).toBe(size);
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      trigger.click();
      await nextTick();
      const ticks = document.querySelectorAll('[role="option"] .select-tick');
      expect(ticks).toHaveLength(1);
      expect(ticks[0].closest('[aria-selected="true"]')?.textContent).toContain(String(size));
      pressKey(trigger, 'Escape');
      await nextTick();
      expect(document.activeElement).toBe(trigger);
    }
  });

  it('整行选择时点击字段名也能打开，选中后仍保留原始值和无障碍名称', async () => {
    const { host, value } = mountSelect(false, {}, 'single', { variant: 'row', rowLabel: '保存位置' });
    const trigger = host.querySelector<HTMLElement>('[role="combobox"]')!;
    expect(trigger.getAttribute('aria-label')).toBe('保存位置');
    host.querySelector<HTMLElement>('.select-row-label')!.click();
    await nextTick();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    document.querySelectorAll<HTMLElement>('[role="option"]')[1].click();
    await nextTick();
    expect(value.value).toBe('first');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.textContent).toContain('First available');
  });

  it('标准表单可连续选择多个搜索结果，Escape 收起面板并将焦点还给原字段', async () => {
    const { host, value } = mountSelect(true, { ariaLabel: '关联标签' }, 'multiple', {
      variant: 'default',
      searchInDropdown: true,
    });
    const trigger = host.querySelector<HTMLElement>('[role="combobox"]')!;
    pressKey(trigger, 'ArrowDown');
    await nextTick();
    const search = document.querySelector<HTMLInputElement>('.select-search-input')!;
    expect(document.activeElement).toBe(search);
    for (const query of ['First', 'Second']) {
      search.value = query;
      search.dispatchEvent(new Event('input'));
      await nextTick();
      pressKey(search, 'Enter');
      await nextTick();
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
    }
    expect(value.value).toEqual(['first', 'second']);
    pressKey(search, 'Escape');
    await nextTick();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it.each([
    { showSearch: true, searchInDropdown: true },
    { showSearch: true, searchInDropdown: false },
    { showSearch: false, searchInDropdown: false },
  ])('多选点击后首次 Escape 只收起选项，再次按键交给外层 $showSearch/$searchInDropdown', async ({ showSearch, searchInDropdown }) => {
    const { host, value } = mountSelect(showSearch, {}, 'multiple', { searchInDropdown });
    const trigger = host.querySelector<HTMLElement>('.select-trigger')!;
    trigger.focus();
    trigger.click();
    await nextTick();
    const search = document.querySelector<HTMLInputElement>('.select-search-input');
    search?.focus();
    const option = document.querySelector<HTMLElement>('[role="option"]:not(.is-disabled)')!;
    const down = new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true });
    // jsdom 不会自动执行浏览器 mousedown 的默认失焦行为。
    if (option.dispatchEvent(down)) (document.activeElement as HTMLElement).blur();
    option.click();
    await nextTick();
    expect(document.activeElement).toBe(search || trigger);
    expect(value.value).toEqual(['first']);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    try {
      pressKey(document.activeElement as HTMLElement, 'Escape');
      await nextTick();
      expect(outer).not.toHaveBeenCalled();
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(trigger);
      expect(value.value).toEqual(['first']);
      pressKey(trigger, 'Escape');
      expect(outer).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener('keydown', outer);
    }
  });

  it('没有焦点的多选点击会把焦点交回触发器，不主动打开搜索输入法', async () => {
    const { host } = mountSelect(true, {}, 'multiple', { searchInDropdown: true });
    const trigger = host.querySelector<HTMLElement>('.select-trigger')!;
    trigger.click();
    await nextTick();
    document.querySelector<HTMLElement>('[role="option"]:not(.is-disabled)')!.click();
    await nextTick();
    expect(document.activeElement).toBe(trigger);
  });

  it('紧凑筛选区分默认空字符串和数值 0，切回默认项后仍能识别选中项', async () => {
    const { host } = mountSelect(false, {}, 'single', {
      variant: 'compact',
      options: [
        { label: '全部优先级', value: '' },
        { label: '低', value: 0 },
      ],
    });
    const trigger = host.querySelector<HTMLElement>('[role="combobox"]')!;
    for (const label of ['全部优先级', '低', '全部优先级']) {
      trigger.click();
      await nextTick();
      expect(trigger.textContent).toContain(label);
      const selected = document.querySelectorAll('[role="option"][aria-selected="true"]');
      expect(selected).toHaveLength(1);
      expect(selected[0].textContent).toContain(label);
      document.querySelector<HTMLElement>('[role="option"][aria-selected="false"]')!.click();
      await nextTick();
    }
  });

  it.each([
    ['默认 280px', undefined, '280px'],
    ['选项固定、需要一眼看全时可以调高', 480, '480px'],
    ['调得再高也不超出可视区', 2000, `${window.innerHeight - 4}px`],
  ])('面板高度上限：%s', async (_, dropdownMaxHeight, expected) => {
    const { host } = mountSelect(false, {}, 'single', { variant: 'compact', dropdownMaxHeight });
    host.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(document.querySelector<HTMLElement>('.select-dropdown')!.style.maxHeight).toBe(expected);
  });

  it.each([
    ['', 500],
    ['600', 700],
    ['700', 800],
    ['800', 900],
  ])('根据所属浮层 %s 设置菜单层级，并在重新打开时重新计算', async (parentLayer, expectedLayer) => {
    const { host } = mountSelect();
    host.style.position = 'relative';
    host.style.zIndex = parentLayer;
    const trigger = host.querySelector<HTMLElement>('.select-trigger')!;
    trigger.click();
    await nextTick();
    const dropdown = document.body.querySelector<HTMLElement>('.select-dropdown')!;
    expect(dropdown.style.zIndex).toBe(String(expectedLayer));
    pressKey(trigger, 'Escape');
    await nextTick();
    host.style.zIndex = '';
    trigger.click();
    await nextTick();
    expect(dropdown.style.zIndex).toBe('500');
  });

  it('搜索多选保留可聚焦 combobox 触发器并支持键盘打开', async () => {
    const { host } = mountSelect(true, { ariaLabel: '选择标签' }, 'multiple');
    const trigger = host.querySelector<HTMLElement>('.select-trigger')!;
    expect(trigger.getAttribute('role')).toBe('combobox');
    expect(trigger.tabIndex).toBe(0);
    expect(trigger.getAttribute('aria-label')).toBe('选择标签');
    trigger.focus();
    pressKey(trigger, 'ArrowDown');
    await nextTick();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(document.body.querySelector('.select-search-input')).not.toBeNull();
  });

  it('单选的下拉搜索支持输入后回车选中，并将焦点还给触发器', async () => {
    const { host, value } = mountSelect(true, { ariaLabel: 'Choose a list' }, 'single', { searchInDropdown: true });
    const trigger = host.querySelector<HTMLElement>('[role="combobox"]')!;
    trigger.focus();
    pressKey(trigger, 'Enter');
    await nextTick();

    const search = document.activeElement as HTMLInputElement;
    expect(search).toBeInstanceOf(HTMLInputElement);
    search.value = 'Second';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    expect([...document.body.querySelectorAll('[role="option"]')].map((option) => option.textContent)).toEqual([
      'Second available',
    ]);

    pressKey(search, 'Enter');
    await nextTick();
    expect(value.value).toBe('second');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('支持为 Teleport 下拉层附加业务样式类', async () => {
    const { host } = mountSelect(false, {}, 'single', { dropdownClassName: 'time-select-dropdown' });
    host.querySelector<HTMLElement>('.select-trigger')?.click();
    await nextTick();

    expect(document.body.querySelector('.select-dropdown.time-select-dropdown')).not.toBeNull();
  });

  it('鼠标打开时不把第一项伪装成悬停态', async () => {
    const { host } = mountSelect();
    const trigger = host.querySelector<HTMLElement>('.select-trigger');

    trigger?.click();
    await nextTick();

    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    expect(trigger?.hasAttribute('aria-activedescendant')).toBe(false);
    expect(document.body.querySelector('.select-option.is-active')).toBeNull();
  });

  it('opens with ArrowDown, skips disabled options, and selects the active option with Enter', async () => {
    const { host, value } = mountSelect();
    const trigger = host.querySelector<HTMLElement>('.select-trigger');
    expect(trigger).not.toBeNull();

    pressKey(trigger!, 'ArrowDown');
    await nextTick();
    expect(trigger!.getAttribute('aria-expanded')).toBe('true');
    expect(trigger!.getAttribute('aria-activedescendant')).toMatch(/-option-1$/);

    pressKey(trigger!, 'ArrowDown');
    await nextTick();
    expect(trigger!.getAttribute('aria-activedescendant')).toMatch(/-option-2$/);

    pressKey(trigger!, 'Enter');
    await nextTick();
    expect(value.value).toBe('second');
    expect(trigger!.getAttribute('aria-expanded')).toBe('false');
  });

  it('exposes the searchable trigger as a combobox and supports keyboard selection', async () => {
    const { host, value } = mountSelect(true, { ariaLabel: 'Choose scope' });
    const input = host.querySelector<HTMLInputElement>('.select-search-inline');
    expect(input).not.toBeNull();
    expect(input!.getAttribute('role')).toBe('combobox');
    expect(input!.getAttribute('aria-label')).toBe('Choose scope');

    pressKey(input!, 'ArrowDown');
    await nextTick();
    expect(input!.getAttribute('aria-expanded')).toBe('true');
    expect(input!.getAttribute('aria-activedescendant')).toMatch(/-option-1$/);

    pressKey(input!, 'Enter');
    await nextTick();
    expect(value.value).toBe('first');
  });

  it('搜索输入变化时向业务层发送 search 事件', async () => {
    const onSearch = vi.fn();
    const { host } = mountSelect(true, {}, 'single', { onSearch, allowClear: true });
    const input = host.querySelector<HTMLInputElement>('.select-search-inline');
    expect(input).not.toBeNull();

    input!.value = 'second';
    input!.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    expect(onSearch).toHaveBeenCalledWith('second');
    expect(input!.getAttribute('aria-expanded')).toBe('true');

    host.querySelector<HTMLElement>('.select-clear')?.click();
    await nextTick();
    expect(onSearch).toHaveBeenLastCalledWith('');
    expect(input!.value).toBe('');
  });

  it('可输入单选支持精确输入、单数字补零，并拒绝选项范围外的值', async () => {
    const onValidityChange = vi.fn();
    const numericOptions = Array.from({ length: 24 }, (_, index) => {
      const value = String(index).padStart(2, '0');
      return { label: value, value };
    });
    const { host, value } = mountSelect(false, {}, 'single', {
      options: numericOptions,
      editable: true,
      inputmode: 'numeric',
      maxlength: 2,
      onValidityChange,
    });
    const input = host.querySelector<HTMLInputElement>('.select-search-inline');
    expect(input).not.toBeNull();
    expect(input!.inputMode).toBe('numeric');
    expect(input!.maxLength).toBe(2);

    input!.value = '16';
    input!.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    expect(value.value).toBe('16');
    expect(input!.getAttribute('aria-invalid')).toBeNull();
    expect(input!.getAttribute('aria-expanded')).toBe('false');

    input!.value = '99';
    input!.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    expect(value.value).toBe('16');
    expect(input!.getAttribute('aria-invalid')).toBe('true');
    expect(onValidityChange).toHaveBeenLastCalledWith(false);

    input!.value = '7';
    input!.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    expect(input!.getAttribute('aria-invalid')).toBeNull();
    input!.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    await nextTick();
    expect(value.value).toBe('07');
    expect(input!.value).toBe('');
    expect(input!.getAttribute('aria-invalid')).toBeNull();
    expect(onValidityChange).toHaveBeenLastCalledWith(true);
  });

  it('按需在聚焦时把当前值写入输入框并完整选中，同时保留全部候选项', async () => {
    const numericOptions = Array.from({ length: 24 }, (_, index) => {
      const value = String(index).padStart(2, '0');
      return { label: value, value };
    });
    const { host, value } = mountSelect(false, {}, 'single', {
      options: numericOptions,
      editable: true,
      selectOnFocus: true,
    });
    value.value = '12';
    await nextTick();

    const input = host.querySelector<HTMLInputElement>('.select-search-inline');
    input!.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    input!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await nextTick();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    expect(input!.value).toBe('12');
    expect(input!.selectionStart).toBe(0);
    expect(input!.selectionEnd).toBe(2);
    expect(document.body.querySelectorAll('.select-option')).toHaveLength(24);
    expect(input!.classList.contains('is-select-on-focus')).toBe(true);
  });

  it.each(['.select-trigger', '.select-suffix'])(
    '点击全选控件的 %s 同样聚焦并选中数字，重复点击不关闭',
    async (target) => {
      const { host, value } = mountSelect(false, {}, 'single', {
        options: [
          { label: '09', value: '09' },
          { label: '10', value: '10' },
        ],
        editable: true,
        selectOnFocus: true,
      });
      value.value = '09';
      await nextTick();
      const input = host.querySelector<HTMLInputElement>('.select-search-inline')!;
      for (let attempt = 0; attempt < 2; attempt++) {
        host.querySelector<HTMLElement>(target)!.click();
        await nextTick();
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        expect(document.activeElement).toBe(input);
        expect([input.selectionStart, input.selectionEnd]).toEqual([0, 2]);
        expect(input.value).toBe('09');
        expect(input.getAttribute('aria-expanded')).toBe('true');
        expect(document.body.querySelectorAll('.select-option')).toHaveLength(2);
      }
    },
  );

  it('可输入单选按 Escape 放弃非法草稿并恢复当前选中值', async () => {
    const { host, value } = mountSelect(false, {}, 'single', {
      options: [
        { label: '00', value: '00' },
        { label: '30', value: '30' },
      ],
      editable: true,
    });
    value.value = '30';
    await nextTick();
    const input = host.querySelector<HTMLInputElement>('.select-search-inline');
    input!.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    input!.value = '99';
    input!.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    pressKey(input!, 'Escape');
    await nextTick();
    expect(value.value).toBe('30');
    expect(input!.value).toBe('');
    expect(input!.placeholder).toBe('30');
    expect(input!.getAttribute('aria-invalid')).toBeNull();
  });

  it('阻止冒泡的弹层内切换兄弟选择器时只保留当前下拉', async () => {
    const timeOptions = Array.from({ length: 24 }, (_, index) => {
      const value = String(index).padStart(2, '0');
      return { label: value, value };
    });
    const firstValue = ref('10');
    const secondValue = ref('21');
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        const selectProps = { options: timeOptions, editable: true, inputmode: 'numeric' as const, maxlength: 2 };
        return () =>
          h(
            'div',
            {
              onClick: (event: MouseEvent) => event.stopPropagation(),
            },
            [
              h(BSelect, {
                ...selectProps,
                value: firstValue.value,
                'onUpdate:value': (value: string) => (firstValue.value = value),
              }),
              h(BSelect, {
                ...selectProps,
                value: secondValue.value,
                'onUpdate:value': (value: string) => (secondValue.value = value),
              }),
            ],
          );
      },
    });
    app.use(
      createI18n({
        legacy: false,
        locale: 'en',
        messages: {
          en: { common: { noMatch: 'No matches', pleaseSelect: 'Please select', searchPlaceholder: 'Search' } },
        },
      }),
    );
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    const inputs = host.querySelectorAll<HTMLInputElement>('.select-search-inline');
    const suffixes = host.querySelectorAll<HTMLElement>('.select-suffix');
    suffixes[0]?.click();
    await nextTick();
    expect(inputs[0]?.getAttribute('aria-expanded')).toBe('true');

    suffixes[1]?.click();
    await nextTick();
    expect(inputs[0]?.getAttribute('aria-expanded')).toBe('false');
    expect(inputs[1]?.getAttribute('aria-expanded')).toBe('true');

    inputs[0]?.focus();
    await nextTick();
    expect(inputs[0]?.getAttribute('aria-expanded')).toBe('true');
    expect(inputs[1]?.getAttribute('aria-expanded')).toBe('false');
  });

  it('加载时在控件后缀显示进度并暴露 busy 状态', async () => {
    const { host } = mountSelect(true, {}, 'single', { loading: true, allowClear: true });
    const trigger = host.querySelector<HTMLElement>('.select-trigger');
    const input = host.querySelector<HTMLInputElement>('.select-search-inline');

    expect(trigger?.getAttribute('aria-busy')).toBe('true');
    expect(input?.getAttribute('aria-busy')).toBe('true');
    expect(host.querySelector('.select-loading')).not.toBeNull();
    expect(host.querySelector('.select-clear')).toBeNull();
  });

  it('does not select an active option when Enter confirms an IME candidate', async () => {
    const { host, value } = mountSelect(true, {}, 'multiple');
    host.querySelector<HTMLElement>('.select-trigger')?.click();
    await nextTick();
    const input = document.body.querySelector<HTMLInputElement>('.select-search-input');
    expect(input).not.toBeNull();

    input!.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    expect(input!.hasAttribute('aria-activedescendant')).toBe(false);

    pressKey(input!, 'Enter', { isComposing: true });
    await nextTick();
    expect(value.value).toEqual([]);
  });

  it('forwards an aria-labelledby relationship to a non-searchable combobox', () => {
    const { host } = mountSelect(false, { ariaLabelledby: 'scope-label' });
    const trigger = host.querySelector<HTMLElement>('.select-trigger');
    expect(trigger?.getAttribute('aria-labelledby')).toBe('scope-label');
  });

  it('多选用户标签可显式启用 tag 语义色', async () => {
    const { host } = mountSelect(false, {}, 'multiple', { chipTone: 'tag' });
    const trigger = host.querySelector<HTMLElement>('.select-trigger');
    trigger?.click();
    await nextTick();
    document.body.querySelectorAll<HTMLElement>('.select-option')[1]?.click();
    await nextTick();

    expect(host.querySelector('.b-select')?.classList.contains('is-tag-tone')).toBe(true);
    expect(host.querySelector('.select-tag')?.textContent).toContain('First available');
  });

  it('disabled 时不进入焦点顺序、不打开下拉，也不允许清空或选择', async () => {
    const value = ref<string | string[]>('first');
    const host = document.createElement('div');
    document.body.append(host);
    const app = createApp({
      setup() {
        return () =>
          h(BSelect, {
            options,
            disabled: true,
            allowClear: true,
            value: value.value,
            'onUpdate:value': (nextValue: string | string[]) => {
              value.value = nextValue;
            },
          });
      },
    });
    app.use(
      createI18n({
        legacy: false,
        locale: 'en',
        messages: {
          en: { common: { noMatch: 'No matches', pleaseSelect: 'Please select', searchPlaceholder: 'Search' } },
        },
      }),
    );
    app.mount(host);
    cleanup = () => {
      app.unmount();
      host.remove();
    };

    const trigger = host.querySelector<HTMLElement>('.select-trigger');
    expect(trigger?.getAttribute('tabindex')).toBe('-1');
    expect(trigger?.getAttribute('aria-disabled')).toBe('true');
    trigger?.click();
    pressKey(trigger!, 'ArrowDown');
    host.querySelector<HTMLElement>('.clear-icon')?.click();
    await nextTick();
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    expect(value.value).toBe('first');
  });
});
