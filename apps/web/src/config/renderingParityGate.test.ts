// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { compileStyle, parse } from '@vue/compiler-sfc';
import { describe, expect, it } from 'vitest';

const sourceRoot = resolve(process.cwd(), 'src');
const commonStyles = readFileSync(resolve(sourceRoot, 'assets/css/common.less'), 'utf8');
const baselineStyles = readFileSync(resolve(sourceRoot, 'assets/css/mobile-rendering-baseline.less'), 'utf8');
const androidEngineStyles = readFileSync(resolve(sourceRoot, 'assets/css/android-webview-compat.less'), 'utf8');
const styleIndex = readFileSync(resolve(sourceRoot, 'assets/css/index.less'), 'utf8');
const viteConfig = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf8');
const authModalStyles = readFileSync(resolve(sourceRoot, 'view/login/UserAuthModal.vue'), 'utf8');
const lotteryRevealSource = readFileSync(resolve(sourceRoot, 'components/growth/LotteryRevealStage.vue'), 'utf8');

function walk(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

function stripComments(source: string) {
  return source
    .replace(/<!--[\s\S]*?-->/gu, '')
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/(^|\s)\/\/.*$/gmu, '$1');
}

describe('移动浏览器与 App 渲染一致性门禁', () => {
  it('Android 引擎文件不再承载第二套可见样式', () => {
    const executableCss = androidEngineStyles.replace(/\/\*[\s\S]*?\*\//gu, '').trim();
    expect(executableCss).toBe('');
  });

  it('业务代码不能直接声明 Android WebView 视觉选择器', () => {
    const violations = walk(sourceRoot)
      .filter((path) => ['.vue', '.less', '.css', '.ts'].includes(extname(path)))
      .filter((path) => !path.endsWith('.test.ts'))
      .filter((path) => !path.endsWith('config/renderingProfile.ts'))
      .filter((path) => !path.endsWith('assets/css/mobile-rendering-baseline.less'))
      .filter((path) => !path.endsWith('assets/css/android-webview-compat.less'))
      .filter((path) => readFileSync(path, 'utf8').includes('light-note-android-webview'))
      .map((path) => relative(sourceRoot, path));

    expect(violations).toEqual([]);
  });

  it('scoped 样式不能在 global 结束后继续拼接业务后代', () => {
    const unsafeGlobalAncestor = /:global\([^)]*\)\s+[^\s,{]/u;
    const violations = walk(sourceRoot)
      .filter((path) => extname(path) === '.vue')
      .filter((path) => !path.endsWith('.test.ts'))
      .filter((path) => unsafeGlobalAncestor.test(stripComments(readFileSync(path, 'utf8'))))
      .map((path) => relative(sourceRoot, path));

    expect(violations).toEqual([]);

    const compiled = compileStyle({
      source: 'html.light-note-mobile-rendering .component-root { border: 0; }',
      filename: 'ScopedMobileProbe.vue',
      id: 'data-v-mobile-probe',
      scoped: true,
    });
    expect(compiled.errors).toEqual([]);
    expect(compiled.code).toContain('html.light-note-mobile-rendering .component-root[data-v-mobile-probe]');
    expect(compiled.code).not.toMatch(/html\.light-note-mobile-rendering\s*\{/u);
  });

  it('礼盒抽奖禁用动画选择器编译后仍只作用于揭晓组件', () => {
    const { descriptor } = parse(lotteryRevealSource, { filename: 'LotteryRevealStage.vue' });
    const style = descriptor.styles.find((item) => item.scoped);

    expect(style).toBeDefined();

    const compiled = compileStyle({
      // compileStyle runs outside Vite; resolve the same @ alias used by the build.
      source: style!.content.replace(/(['"])@\//g, `$1${sourceRoot.replaceAll('\\', '/')}/`),
      filename: resolve(sourceRoot, 'components/growth/LotteryRevealStage.vue'),
      id: 'data-v-lottery-gate',
      scoped: true,
      preprocessLang: style!.lang,
    });

    expect(compiled.errors).toEqual([]);
    const selectors: string[] = [];
    compiled.rawResult?.root.walkRules((rule) => {
      if (rule.selector.includes('.disable-animations')) selectors.push(...rule.selectors);
    });
    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) {
      expect(selector).toMatch(/^\.disable-animations\s+\.lr-stage(?:\s|\[|\.|:|>|~|\+|$)/u);
    }
    expect(compiled.code).not.toMatch(/\.disable-animations\s*\{[^}]*animation:\s*none/iu);
  });

  it('全局 UI 字体栈唯一且不再声明平台独占中文字体', () => {
    expect(commonStyles).toMatch(/--app-font-family:[\s\S]*?system-ui[\s\S]*?'Noto Sans SC'/u);
    expect(commonStyles).toMatch(/font-family:\s*var\(--app-font-family\)/u);

    const platformFontDeclarations = walk(sourceRoot)
      .filter((path) => ['.vue', '.less', '.css'].includes(extname(path)))
      .flatMap((path) =>
        readFileSync(path, 'utf8')
          .split('\n')
          .map((line, index) => ({ path, line, index: index + 1 })),
      )
      .filter(({ line }) => /font-family\s*:[^;]*(?:微软雅黑|Microsoft YaHei Light)/iu.test(line))
      .map(({ path, index }) => `${relative(sourceRoot, path)}:${index}`);

    expect(platformFontDeclarations).toEqual([]);
  });

  it('共享移动基线先于空的 Android 引擎层加载', () => {
    expect(styleIndex.indexOf("@import 'mobile-rendering-baseline.less'")).toBeGreaterThan(-1);
    expect(styleIndex.indexOf("@import 'mobile-rendering-baseline.less'")).toBeLessThan(
      styleIndex.indexOf("@import 'android-webview-compat.less'"),
    );
    expect(baselineStyles).toContain('html.light-note-mobile-rendering');
  });

  it('构建期颜色与字重回退变量全部由共享移动基线提供', () => {
    const colorCategories = [
      'background',
      'card-background',
      'panel-background',
      'menu-background',
      'input-background',
      'tag-background',
      'border',
      'text',
      'foreground',
      'muted',
      'primary',
      'todo',
      'bookmark',
      'note',
      'file',
      'tag',
      'warning',
      'danger',
      'success',
      'transparent',
      'white',
      'black',
    ];
    const softCategories = [
      'primary',
      'todo',
      'bookmark',
      'note',
      'file',
      'tag',
      'warning',
      'danger',
      'success',
      'border',
      'muted',
      'text',
    ];

    for (const category of colorCategories) {
      expect(baselineStyles, category).toContain(`--ln-android-color-mix-${category}:`);
    }
    for (const category of softCategories) {
      expect(baselineStyles, `${category}-soft-background`).toContain(
        `--ln-android-color-mix-${category}-soft-background:`,
      );
    }
    for (const kind of ['regular', 'medium', 'bold']) {
      expect(baselineStyles, kind).toContain(`--ln-android-font-weight-${kind}:`);
    }
  });

  it('浅色认证卡片使用不透明主题表面，移动端不会透出深色遮罩', () => {
    expect(authModalStyles).toMatch(/--auth-card-bg:\s*var\(--surface-raised-background\)/u);
    expect(authModalStyles).not.toMatch(/--auth-card-bg:\s*color-mix\(/u);
    expect(authModalStyles).toMatch(
      /--auth-card-border:\s*var\(--surface-border-color,\s*var\(--card-border-color\)\)/u,
    );
  });

  it('必要布局不再依赖旧 WebView 缺失的 :has()', () => {
    const violations = walk(sourceRoot)
      .filter((path) => ['.vue', '.less', '.css'].includes(extname(path)))
      .filter((path) => !path.endsWith('.test.ts'))
      .filter((path) => stripComments(readFileSync(path, 'utf8')).includes(':has('))
      .map((path) => relative(sourceRoot, path));

    expect(violations).toEqual([]);
  });

  it('CSS 数学函数内的减法必须显式使用 calc，避免构建后把像素差值改写成百分比', () => {
    const unsafeFunctionSubtraction =
      /(?:\b(?:min|max|clamp)\(|,)\s*(?:100%|100v[wh])\s*-\s*\d+(?:\.\d+)?(?:px|rem)\b/iu;
    const violations = walk(sourceRoot)
      .filter((path) => ['.vue', '.less', '.css'].includes(extname(path)))
      .filter((path) => unsafeFunctionSubtraction.test(stripComments(readFileSync(path, 'utf8'))))
      .map((path) => relative(sourceRoot, path));

    expect(violations).toEqual([]);
  });

  it('保留的容器查询有共享移动等价回退，新增容器查询必须先补门禁', () => {
    const containerQueryFiles = walk(sourceRoot)
      .filter((path) => ['.vue', '.less', '.css'].includes(extname(path)))
      .filter((path) => stripComments(readFileSync(path, 'utf8')).includes('@container'))
      .map((path) => relative(sourceRoot, path))
      .sort();
    const containerTypeFiles = walk(sourceRoot)
      .filter((path) => ['.vue', '.less', '.css'].includes(extname(path)))
      .filter((path) => /\bcontainer-(?:name|type)\s*:/u.test(stripComments(readFileSync(path, 'utf8'))))
      .map((path) => relative(sourceRoot, path))
      .sort();

    expect(containerQueryFiles).toEqual([
      'components/cloudSpace/fieldList.vue',
      'components/noteLibrary/library/NoteCard.vue',
      'components/noteLibrary/library/NoteListItem.vue',
      'components/tagSpace/TagSpaceResourceRow.vue',
      'components/workbenches/WorkbenchGrowth.vue',
      'components/workbenches/WorkbenchTodos.vue',
      'view/cloudSpace/cloudSpace.vue',
      'view/entitlementStore/EntitlementPurchaseHistory.vue',
      'view/membership/ServiceEvents.vue',
      'view/noteLibrary/NoteLibrary.vue',
      'view/settings/components/SettingsNotificationSection.vue',
      'view/tagDetail/TagDetail.vue',
    ]);
    expect(containerTypeFiles).toEqual([
      'components/cloudSpace/fieldList.vue',
      'components/home/CardPanel.vue',
      'components/workbenches/WorkbenchGrowth.vue',
      'components/workbenches/WorkbenchTodos.vue',
      'view/cloudSpace/cloudSpace.vue',
      'view/entitlementStore/EntitlementPurchaseHistory.vue',
      'view/membership/ServiceEvents.vue',
      'view/noteLibrary/NoteLibrary.vue',
      'view/tagDetail/TagDetail.vue',
    ]);
    expect(baselineStyles).not.toContain('.field-list .mobile-batch-actions');
    expect(baselineStyles).toContain('--bookmark-card-min-width: 260px !important');
    expect(baselineStyles).toContain('--file-card-min-width: 260px !important');
    expect(baselineStyles).toContain('--note-card-min-width: 320px !important');
    expect(readFileSync(resolve(sourceRoot, 'view/settings/Settings.vue'), 'utf8')).toContain(
      "'is-mobile-sub': isMobileSubPage",
    );
  });

  function compileScopedStyles(path: string, id: string) {
    const filename = resolve(sourceRoot, path);
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const style = descriptor.styles.find((item) => item.scoped);
    expect(style).toBeDefined();
    const compiled = compileStyle({
      source: style!.content.replace(/(['"])@\//g, `$1${sourceRoot.replaceAll('\\', '/')}/`),
      filename,
      id,
      scoped: true,
      preprocessLang: style!.lang,
    });
    expect(compiled.errors).toEqual([]);
    return { descriptor, root: compiled.rawResult!.root };
  }

  it.each([
    ['components/cloudSpace/fieldList.vue', '1150px', '.file-list-summary', 'display', 'block'],
    ['components/noteLibrary/library/NoteListItem.vue', '860px', '.note-row-end', 'grid-template-columns', 'var(--ui-layout-100, 100px)'],
    ['components/tagSpace/TagSpaceResourceRow.vue', '767px', '.resource-row-icon', 'grid-row', '1 / 3'],
    ['view/tagDetail/TagDetail.vue', '767px', '.resource-controls', 'flex-basis', '100%'],
    ['view/membership/ServiceEvents.vue', '900px', '.event', 'grid-template-columns', 'minmax(0, 1fr) auto'],
  ])('%s 的窄栏布局在不支持容器查询时也能按视口生效', (path, width, selector, property, value) => {
    const { root } = compileScopedStyles(path, 'data-v-narrow');
    const layouts = new Set<string>();
    root.walkAtRules((at) => {
      if (at.name !== 'container' && !(at.name === 'media' && at.params.includes(width))) return;
      at.walkRules((rule) => {
        if (!rule.selector.includes(selector + '[data-v-narrow]')) return;
        rule.walkDecls(property, (decl) => {
          if (decl.value === value) layouts.add(at.name);
        });
      });
    });
    expect(layouts).toEqual(new Set(['media', 'container']));
  });

  it('忽略容器查询时，笔记封面不跨列，图片保留正常文档流和卡片宽度', () => {
    const grid = compileScopedStyles('view/noteLibrary/NoteLibrary.vue', 'data-v-notes').root;
    const card = compileScopedStyles('components/noteLibrary/library/NoteCard.vue', 'data-v-notes').root;
    const widths: string[] = [];
    grid.walkRules((rule) => {
      if (!rule.selector.includes('.note-cover-item')) return;
      rule.walkDecls('grid-column', () => {
        expect(rule.parent).toMatchObject({ type: 'atrule', name: 'container' });
      });
    });
    card.walkRules((rule) => {
      if (!rule.selector.endsWith('.note-preview-media[data-v-notes]')) return;
      if (rule.parent?.type === 'atrule' && rule.parent.name === 'container') return;
      rule.walkDecls('position', (decl) => { expect(decl.value).not.toBe('absolute'); });
      rule.walkDecls('width', (decl) => { widths.push(decl.value); });
    });
    expect(widths).toContain('100%');
  });

  it('忽略容器查询后，聊天通知选项仍按两列自适应，移动端保留触控高度', () => {
    const { root } = compileScopedStyles('view/settings/components/SettingsNotificationSection.vue', 'data-v-alerts');
    const layout: string[] = [];
    const heights: string[] = [];
    root.walkRules((rule) => {
      if (rule.parent?.type === 'root' && rule.selector.endsWith('.community-notification-settings__rail')) {
        rule.walkDecls('grid-template-columns', (decl) => { layout.push(decl.value); });
      }
      if (rule.parent?.type === 'atrule' && rule.parent.name === 'media' &&
          rule.selector.endsWith('.community-notification-settings__option')) {
        rule.walkDecls('min-height', (decl) => { heights.push(decl.value); });
      }
    });
    expect(layout).toContain('repeat(2, minmax(0, 1fr))');
    expect(heights).toContain('var(--ui-control-44, 44px)');
  });

  it('忽略容器查询时，工作台待办保持单列，购买记录的长标题仍可换行', () => {
    const baseValues = (path: string, selector: string, property: string) => {
      const values: string[] = [];
      compileScopedStyles(path, 'data-v-base').root.each((rule) => {
        if (rule.type !== 'rule' || !rule.selector.endsWith(selector)) return;
        rule.walkDecls(property, (decl) => { values.push(decl.value); });
      });
      return values;
    };
    const todos = 'components/workbenches/WorkbenchTodos.vue';
    const orders = 'view/entitlementStore/EntitlementPurchaseHistory.vue';
    expect(baseValues(todos, '.today-action-row__main', 'grid-template-columns')).toEqual(['minmax(0, 1fr)']);
    // 双列只在宽屏增强，手机和平板不依赖容器查询。
    compileScopedStyles(todos, 'data-v-base').root.walkAtRules('container', (at) => {
      expect(at.parent).toMatchObject({ type: 'atrule', name: 'media', params: '(min-width: 1200px)' });
    });
    expect(baseValues(orders, '.purchase-order[data-v-base]', 'grid-template-columns')).toEqual([
      'auto minmax(0, 1fr) auto',
    ]);
    expect(baseValues(orders, '.purchase-order__main strong[data-v-base]', 'overflow-wrap')).toEqual(['anywhere']);
  });

  it('成长卡在没有容器查询时保留单列数据、下一步说明和可换行的结算摘要', () => {
    const { root } = compileScopedStyles('components/workbenches/WorkbenchGrowth.vue', 'data-v-growth-fallback');
    const base = new Map<string, Map<string, string>>();
    root.each((rule) => {
      if (rule.type !== 'rule') return;
      for (const selector of rule.selectors) {
        const declarations = base.get(selector) ?? new Map<string, string>();
        rule.walkDecls((decl) => {
          declarations.set(decl.prop, decl.value);
        });
        base.set(selector, declarations);
      }
    });
    const layout = (selector: string) => base.get(selector + '[data-v-growth-fallback]');
    expect(layout('.growth-insight')?.get('grid-template-columns')).toBe('minmax(0, 1fr)');
    expect(layout('.growth-insight__icon')?.get('display')).toBe('none');
    expect(layout('.growth-next__copy')?.get('grid-template-columns')).toBe('minmax(0, 1fr)');
    expect(layout('.growth-next__meta')?.get('grid-area')).toBeUndefined();
    expect(layout('.growth-next__meta')?.get('flex-wrap')).toBe('wrap');
    expect(layout('.growth-footer__summary.has-claimable')?.get('flex-wrap')).toBe('wrap');
  });

  it('云空间容器查询只增强桌面数量排版，无查询时仍有完整的独立行回退', () => {
    const { descriptor, root } = compileScopedStyles('view/cloudSpace/cloudSpace.vue', 'data-v-cloud-fallback');

    const fallback = new Map<string, Map<string, string>>();
    const querySelectors = new Set<string>();
    const containerOwners = new Set<string>();
    root.walkRules((rule) => {
      let conditional = false;
      let containerQuery = false;
      for (let parent = rule.parent; parent; parent = parent.parent) {
        if (parent.type !== 'atrule') continue;
        conditional = true;
        containerQuery ||= parent.name === 'container';
      }
      const declarations = new Map<string, string>();
      rule.walkDecls((declaration) => {
        declarations.set(declaration.prop, declaration.value);
        if (/^container-(?:type|name)$/u.test(declaration.prop)) containerOwners.add(rule.selector);
      });
      if (!conditional) fallback.set(rule.selector, declarations);
      if (containerQuery) {
        querySelectors.add(rule.selector);
        // The query may compact a working layout, but cannot hide content or provide its only sizing rules.
        expect([...declarations.keys()].sort()).toEqual(['flex', 'margin-left']);
      }
    });
    const countSelector = '.cloud-header-count[data-v-cloud-fallback]';
    const lineSelector = '.cloud-header-line[data-v-cloud-fallback]';
    expect([...querySelectors]).toEqual([lineSelector]);
    expect([...containerOwners]).toEqual(['.cloud-space-page--desktop[data-v-cloud-fallback] .resource-page-heading']);
    expect(
      fallback.get('.cloud-space-page--desktop[data-v-cloud-fallback] .resource-page-title-row')?.get('flex-wrap'),
    ).toBe('wrap');
    const countFallback = fallback.get(countSelector);
    expect(fallback.get(lineSelector)?.get('flex')?.trim().split(/\s+/u).at(-1)).toBe('100%');
    expect(fallback.get(lineSelector)?.get('min-width')).toBe('0');
    expect(countFallback?.get('min-width')).toBe('0');
    expect(countFallback?.get('white-space')).toBe('nowrap');
    expect(countFallback?.get('overflow')).toBe('hidden');
    expect(countFallback?.get('text-overflow')).toBe('ellipsis');

    const template = descriptor.template!.ast!;
    const countGuards: string[][] = [];
    const visit = (nodes: typeof template.children, guards: string[]) => {
      for (const node of nodes) {
        if (node.type !== 1) continue;
        const conditions = node.props.flatMap((prop) =>
          prop.type === 7 && prop.name === 'if' && prop.exp?.type === 4 ? [prop.exp.content] : [],
        );
        const activeGuards = [...guards, ...conditions];
        if (
          node.tag === 'CloudFileCountSummary' &&
          node.props.some(
            (prop) => prop.type === 6 && prop.name === 'class' && prop.value?.content === 'cloud-header-count',
          )
        ) {
          countGuards.push(activeGuards);
        }
        visit(node.children, activeGuards);
      }
    };
    visit(template.children, []);
    expect(countGuards).toHaveLength(1);
    expect(countGuards[0]).toContain('!bookmark.isMobile');
  });

  it('动态视口单位同时覆盖 CSS 声明和组件内联高度', () => {
    expect(viteConfig).toContain("import dynamicViewportFallback from './src/vite/dynamicViewportFallback'");
    expect(viteConfig).toContain('dynamicViewportFallback()');

    for (const path of [
      'components/base/BasicComponents/BDrawer.vue',
      'components/base/BasicComponents/BModal/BModal.vue',
    ]) {
      expect(readFileSync(resolve(sourceRoot, path), 'utf8'), path).toContain('resolveViewportUnitValue');
    }
  });

  it('移动端不预留旧 WebView 缺失的滚动条槽，关键方形装饰有显式尺寸回退', () => {
    const avatarStyles = readFileSync(resolve(sourceRoot, 'components/growth/AvatarFramePreview.vue'), 'utf8');

    expect(baselineStyles).toMatch(/scrollbar-gutter:\s*auto\s*!important/u);
    expect(baselineStyles).toMatch(/\.growth-page \.cal-cell\s*\{[\s\S]*?min-height:\s*42px/u);
    expect(avatarStyles).toMatch(
      /\.avatar-frame__portrait\s*\{[\s\S]*?width:\s*var\(--frame-display-avatar-size\);[\s\S]*?height:\s*var\(--frame-display-avatar-size\);/u,
    );
    expect(avatarStyles).toContain("'avatar-frame--motion-paused': isMotionPaused");
    // 可见性、观察范围及旧 WebView 回退由 AvatarFramePreview.loading.test.ts 挂载组件验证。
    expect(avatarStyles).toMatch(
      /\.avatar-frame--motion-paused \.avatar-frame__art[\s\S]*?animation:\s*none\s*!important/u,
    );
  });
});
