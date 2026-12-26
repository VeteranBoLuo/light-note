// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openContentLinkInNewWindow } from './contentLinks';

describe('正文里的普通网址', () => {
  function render(html: string) {
    const root = document.createElement('article');
    root.innerHTML = html;
    return root;
  }

  function click(href: string, prevented = false) {
    const root = render(`<p><a href="${href}"><strong>链接</strong></a></p>`);
    root.addEventListener('click', (event) => {
      if (prevented) event.preventDefault();
      openContentLinkInNewWindow(event);
      event.preventDefault();
    });
    root.querySelector('strong')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const link = root.querySelector('a')!;
    return [link.getAttribute('target'), link.getAttribute('rel')];
  }

  it('点链接里的文字也在新窗口打开，并且不把轻笺页面交给对方', () => {
    expect(click('https://example.com/a')).toEqual(['_blank', 'noopener noreferrer']);
    expect(click('http://example.com')).toEqual(['_blank', 'noopener noreferrer']);
  });

  it.each(['#第一节', 'mailto:a@example.com', 'tel:10086', 'lightnote://note/n1'])('%s 保持原来的处理', (href) => {
    expect(click(href)).toEqual([null, null]);
  });

  it('已经由站内引用等处理过的点击不再改动', () => {
    expect(click('https://example.com/a', true)).toEqual([null, null]);
  });

  it.each([
    'components/FilePreview.vue',
    'components/community/CommunityMarkdown.vue',
    'components/noteLibrary/detail/Editor.vue',
    'components/noteLibrary/detail/NoteVersionHistory.vue',
    'components/noteLibrary/detail/NoteEditorWarmupPreview.vue',
    'components/noteLibrary/library/NoteReadonlyPreview.vue',
    'components/noteLibrary/template/NoteTemplateBodyPreview.vue',
    'view/share/NoteShareReader.vue',
  ])('%s 接入同一处理', (file) => {
    expect(readFileSync(resolve(process.cwd(), 'src', file), 'utf8')).toMatch(
      /@click="openContentLinkInNewWindow"|openContentLinkInNewWindow\(event\)/,
    );
  });
});
