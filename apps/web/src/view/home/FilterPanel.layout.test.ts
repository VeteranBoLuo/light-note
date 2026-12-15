import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(resolve(process.cwd(), 'src/view/home/FilterPanel.vue'), 'utf8').replace(/var\(--ui-(?:space|control|layout|font|card)-\d+, (\d+px)\)/g, '$1');

describe('书签标签树排版', () => {
  it('可拖拽时用操作提示替代重复的标签名 title', () => {
    expect(source).toContain(`:title="tagDraggable ? t('home.dragTagHint') : undefined"`);
    expect(source.match(/<div\s+class="category-item"[\s\S]*?(?=\n\s*>)/)?.[0]).not.toContain(':title="item.name"');
    expect(source).toContain(':draggable="tagDraggable"');
  });

  it('桌面标签采用与相邻资源侧栏一致的紧凑扫描密度', () => {
    expect(source).toContain(':size="bookmark.isMobile ? 18 : 17"');
    expect(source).toMatch(
      /@media \(min-width: 768px\)[\s\S]*?\.category-item \{[\s\S]*?height:\s*34px;[\s\S]*?margin:\s*2px 0;[\s\S]*?padding:\s*0 8px;[\s\S]*?gap:\s*2px;[\s\S]*?color:\s*var\(--desc-color\);[\s\S]*?font-size:\s*13px;[\s\S]*?font-weight:\s*400;/,
    );
  });

  it('默认、悬停、键盘焦点和选中状态都有明确层级', () => {
    expect(source).toMatch(/<BButton\s+type="text"\s+class="bookmark-tag-select"[\s\S]*?@click="handleClickTag\(item\)"/);
    expect(source).toContain('.category-item:hover, .filter-all-entry:hover { .workspace-navigation-hover(); }');
    expect(source).toMatch(
      /\.bookmark-tag-select\.b_btn:focus-visible \{[\s\S]*?outline:\s*2px solid var\(--workspace-purple-stat\)/,
    );
    expect(source).toContain('.category-item.is-current, .filter-all-entry.active { .workspace-navigation-selected(); }');
    expect(source).not.toContain(':focus-within');
    expect(source).not.toContain('backgroundColor: (bookmark.tagData as any)?.id === item.id');
  });

  it('移动端继续保留原有触控高度和实色选中信号', () => {
    expect(source).toMatch(
      /@media \(max-width: 767px\)[\s\S]*?\.category-item \{[\s\S]*?min-height:\s*54px;[\s\S]*?padding:\s*8px 10px;/,
    );
    expect(source).toContain('v-if="bookmark.isMobile && bookmark.tagData?.id === item.id"');
  });
});
