import { describe, expect, it, vi } from 'vitest';
import {
  describeNoteLink,
  isPlainTextContent,
  normalizeNoteLinkInput,
  replaceNoteLinkText,
  saveNoteLink,
} from './noteLink';

function link(html: string) {
  const host = document.createElement('div');
  host.innerHTML = html;
  return host.querySelector('a') as HTMLAnchorElement;
}

describe('normalizeNoteLinkInput', () => {
  it.each([
    ['example.com', 'https://example.com'],
    [' example.com:8080/a?b=1#c ', 'https://example.com:8080/a?b=1#c'],
    ['http://nas/文件', 'http://nas/文件'],
    ['a@example.com', 'mailto:a@example.com'],
    ['a@example.com?subject=hi', 'mailto:a@example.com?subject=hi'],
    ['tel:10086', 'tel:10086'],
    ['#目录', '#目录'],
  ])('%s → %s', (input, output) => expect(normalizeNoteLinkInput(input)).toBe(output));

  it.each(['', '书签 整理', '书签', 'nas', 'https://', 'https://example.com 看看这个', 'javascript:alert(1)', 'data:text/html,x', '#'])(
    '拒绝 %s',
    (input) => expect(normalizeNoteLinkInput(input)).toBe(''),
  );
});

describe('describeNoteLink', () => {
  it('识别显示文字就是网址本身，忽略协议、结尾斜线、转码和光标占位', () => {
    expect(describeNoteLink(link('<a href="https://example.com/a/">example.com/a\uFEFF</a>')).bare).toBe(true);
    expect(describeNoteLink(link('<a href="https://example.com/%E4%B9%A6">https://example.com/书</a>')).bare).toBe(true);
    expect(describeNoteLink(link('<a href="https://example.com/a">example.com</a>')).bare).toBe(false);
  });

  it('邮箱只取地址，不算网址', () => {
    expect(describeNoteLink(link('<a href="mailto:a@example.com?subject=hi">写信</a>'))).toMatchObject({
      kind: 'mail', address: 'a@example.com', label: 'a@example.com', bare: false,
    });
  });
});

it('图片、公式和跨段内容不能当成一段纯文字', () => {
  const host = document.createElement('div');
  host.innerHTML = '<b>粗</b>体<br data-mce-bogus="1">';
  expect(isPlainTextContent(host)).toBe(true);
  for (const html of ['<img src="a.png">', '<p>a</p><p>b</p>', '<span contenteditable="false">x</span>', 'a<br>b']) {
    host.innerHTML = html;
    expect(isPlainTextContent(host)).toBe(false);
  }
});

it('换显示文字时保留包在外面的样式', () => {
  const anchor = link('<a href="https://example.com"><b><span style="color:red">旧</span></b></a>');
  replaceNoteLinkText(anchor, '新');
  expect(anchor.innerHTML).toBe('<b><span style="color:red">新</span></b>');
});

describe('saveNoteLink', () => {
  function createEditor(html: string) {
    const body = document.createElement('div');
    body.innerHTML = html;
    return {
      body,
      getBody: () => body,
      undoManager: { transact: vi.fn((run: () => void) => run()) },
      dom: {
        setAttrib: (element: Element, name: string, value: string) => element.setAttribute(name, value),
        createHTML: (_name: string, attrs: { href: string }, inner: string) => `<a href="${attrs.href}">${inner}</a>`,
        encode: (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;'),
      },
      selection: { moveToBookmark: vi.fn(), collapse: vi.fn() },
      execCommand: vi.fn(() => body.insertAdjacentHTML('beforeend', '<a href="https://new.example"><b>原文</b></a>')),
      insertContent: vi.fn((value: string) => body.insertAdjacentHTML('beforeend', value)),
    };
  }

  it('只改网址时不动原来的文字和样式', () => {
    const editor = createEditor('<a href="https://old.example"><b>原文</b></a>');
    const anchor = editor.body.querySelector('a')!;
    expect(saveNoteLink(editor, { anchor }, 'https://new.example', null)).toBe(anchor);
    expect(editor.body.innerHTML).toBe('<a href="https://new.example"><b>原文</b></a>');
    expect(editor.undoManager.transact).toHaveBeenCalledTimes(1);
  });

  it('选中文字没改时直接加链接，改过或没有选中时插入新文字，并找回新链接', () => {
    const editor = createEditor('<a href="https://new.example">已有</a>');
    const wrapped = saveNoteLink(editor, { anchor: null, bookmark: 'spot' }, 'https://new.example', null);
    expect(editor.selection.moveToBookmark).toHaveBeenCalledWith('spot');
    expect(editor.execCommand).toHaveBeenCalledWith('mceInsertLink', false, { href: 'https://new.example' });
    expect(wrapped?.innerHTML).toBe('<b>原文</b>');
    const inserted = saveNoteLink(editor, { anchor: null, bookmark: 'spot' }, 'https://new.example', '<新>');
    expect(inserted?.textContent).toBe('<新>');
    expect(editor.selection.collapse).toHaveBeenLastCalledWith(false);
  });
});
