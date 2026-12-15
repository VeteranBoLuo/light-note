import { describe, expect, it } from 'vitest';
import { updateLogMarkdownSummaryItems } from './updateLogSummary';

describe('更新日志摘要', () => {
  it('按标题顺序提取，忽略多段说明、列表、引用和代码块', () => {
    const markdown = [
      '## **目录树**交互',
      '第一段',
      '',
      '第二段',
      '- 示例',
      '> ## 引用',
      '```',
      '# 代码注释',
      '```',
      '### [云空间](/cloud) 与 `file_name`',
    ].join('\n');
    expect(updateLogMarkdownSummaryItems(markdown)).toEqual(['目录树交互', '云空间 与 file_name']);
    expect(updateLogMarkdownSummaryItems(markdown, 1)).toEqual(['目录树交互']);
  });

  it('没有标题和列表时仍按行生成摘要', () => {
    expect(updateLogMarkdownSummaryItems('第一项\n\n第二项')).toEqual(['第一项', '第二项']);
  });

  it('从 Markdown 列表生成兼容摘要，并忽略独立图片', () => {
    expect(
      updateLogMarkdownSummaryItems(
        ['1. **新增** [图片上传](https://example.com)', '- [x] 修复编辑回显', '![截图](/image.png)'].join('\n'),
        4,
      ),
    ).toEqual(['新增 图片上传', '修复编辑回显']);
  });
});
