import { describe, expect, it } from 'vitest';
import { resolveFileCategory, resolveFilePreviewType } from '@lightnote/shared/file-category';
import icon from '@/config/icon';
import { getFileIcon } from './fileIcon';

const { fileIcon, fileFormatIcon } = icon.cloudSpace;

describe('文件图标', () => {
  it('同一格式的扩展名和 MIME 共享取图函数，未知后缀不增加缓存项', () => {
    const size = fileFormatIcon.size;
    const html = fileFormatIcon.get('html');
    expect(fileFormatIcon.get('htm')).toBe(html);
    expect(fileFormatIcon.get('text/html')).toBe(html);
    expect(getFileIcon({ fileName: '页面.htm' })).toBe(html?.());
    expect(getFileIcon({ fileName: '资料.unknown' })).toBe(fileIcon.other);
    expect(fileFormatIcon.size).toBe(size);
  });

  it('同属文本的文件有不同图标，保留分类和预览策略', () => {
    const files = ['HTML', 'md', 'json', 'txt', 'js', 'ts'].map((ext) => ({ fileName: `资料.v2.${ext}` }));
    expect(new Set(files.map(getFileIcon)).size).toBe(files.length);
    for (const file of files) {
      expect(resolveFileCategory(file)).toBe('text');
      expect(getFileIcon(file)).not.toBe(fileIcon.text);
    }
    expect(resolveFilePreviewType(files[0])).toBe('html');
    expect(resolveFilePreviewType(files[1])).toBe('text');
  });

  it.each([
    ['html', 'HTM', 'text/html'],
    ['md', 'markdown', 'text/markdown'],
    ['jpg', 'jpeg', 'image/jpeg'],
    ['yaml', 'yml', 'application/yaml'],
    ['gz', 'tar.gz', 'application/gzip'],
  ])('统一 %s 的别名、独立后缀和无后缀 MIME', (extension, alias, fileType) => {
    const expected = getFileIcon({ fileName: 'file.' + extension });
    expect(getFileIcon({ fileName: '版本 (1).' + alias + ' ', fileType: 'text/plain' })).toBe(expected);
    expect(getFileIcon({ ext: '.' + alias })).toBe(expected);
    expect(getFileIcon({ fileName: '资料', fileType: fileType.toUpperCase() + '; charset=utf-8' })).toBe(expected);
  });

  it('文件名优先于过时的后缀、MIME 和历史分类，重命名后重新识别', () => {
    const file = { fileName: '网页.txt', fileType: 'text/html', ext: 'html', category: 'word' };
    expect(getFileIcon(file)).toBe(getFileIcon({ fileName: '说明.txt' }));
    file.fileName = '网页.html';
    expect(getFileIcon(file)).toBe(getFileIcon({ fileType: 'text/html' }));
    file.fileName = '网页.unknown';
    expect(getFileIcon(file)).toBe(fileIcon.text);
  });

  it('未配置格式按 MIME 或历史分类兜底，无有效信息使用通用图标', () => {
    expect(getFileIcon({ fileName: 'a.custom', fileType: 'audio/custom' })).toBe(fileIcon.audio);
    expect(getFileIcon({ fileName: 'a.custom', category: 'compress' })).toBe(fileIcon.compress);
    expect(getFileIcon({ fileName: 'a.constructor' })).toBe(fileIcon.other);
    expect(getFileIcon(null)).toBe(fileIcon.other);
    expect(getFileIcon()).toBe(fileIcon.other);
  });

  it('所有配置都可由文件元信息解析，专属图标均为有效 SVG', () => {
    const parser = new DOMParser();
    const checked = new Set<string>();
    for (const [key, getIcon] of fileFormatIcon) {
      const svg = getIcon();
      const file = key.includes('/') ? { fileType: key } : { fileName: '示例.' + key };
      expect(getFileIcon(file), key).toBe(svg);
      if (checked.has(svg)) continue;
      expect(svg, key).not.toBe(icon.nullImg);
      expect(parser.parseFromString(svg, 'image/svg+xml').documentElement.localName, key).toBe('svg');
      checked.add(svg);
    }
  });
});
