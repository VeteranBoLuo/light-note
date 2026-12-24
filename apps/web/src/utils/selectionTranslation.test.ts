import { beforeEach, describe, expect, it } from 'vitest';
import {
  isChineseText,
  readTargetLanguage,
  rememberTargetLanguage,
  targetLanguageOptions,
} from './selectionTranslation';

describe('选段翻译的目标语言', () => {
  beforeEach(() => localStorage.clear());

  it.each([
    ['在笔记里直接写 mermaid 代码块', true],
    ['The word 笺 means a small sheet of paper', false],
    ['翻訳機能を利用できます', false],
    ['2026-12-24 14:28', false],
  ])('按主要文字判断原文语言：%s', (text, expected) => {
    expect(isChineseText(text)).toBe(expected);
  });

  it('外文默认译成界面语言，中文默认译成英文', () => {
    expect(readTargetLanguage('Read before you save', 'zh-CN')).toBe('zh-CN');
    expect(readTargetLanguage('先读再存', 'zh-CN')).toBe('en');
    expect(readTargetLanguage('Relire avant de créer', 'en-US')).toBe('en');
    expect(readTargetLanguage('Read before you save', 'en-US')).toBe('zh-CN');
  });

  it('分别记住中文和外文原文上次选的语言', () => {
    rememberTargetLanguage('先读再存', 'ja');
    expect(readTargetLanguage('换一段中文', 'zh-CN')).toBe('ja');
    expect(readTargetLanguage('Read before you save', 'zh-CN')).toBe('zh-CN');
  });

  it('语言名称跟随界面语言，中文按字形区分', () => {
    const labels = (locale: string) => targetLanguageOptions(locale).slice(0, 3).map((item) => item.label);
    expect(labels('zh-CN')).toEqual(['简体中文', '繁体中文', '英语']);
    expect(labels('en-US')).toEqual(['Simplified Chinese', 'Traditional Chinese', 'English']);
  });

  it('忽略已经不支持的旧值', () => {
    rememberTargetLanguage('先读再存', 'xx');
    expect(readTargetLanguage('先读再存', 'zh-CN')).toBe('en');
  });
});
