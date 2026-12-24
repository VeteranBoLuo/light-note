import { TOOLBOX_TRANSLATION_LANGUAGES } from '@lightnote/shared/toolbox-protocol';

const STORAGE_KEY = 'lightnote.note-selection.target-language';

/** 以中文为主才算中文原文：夹带几个汉字的外文、带假名的日文都按外文处理。 */
export function isChineseText(text: string) {
  const count = (pattern: RegExp) => text.match(pattern)?.length ?? 0;
  const han = count(/\p{Script=Han}/gu);
  const kana = count(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu);
  const latinWords = count(/\p{Script=Latin}+/gu);
  return han > latinWords + kana * 2;
}

// 中文和外文原文分开记：上次把中文译成英文，不该让下一段英文也默认译成英文。
const storageKey = (text: string) => `${STORAGE_KEY}.${isChineseText(text) ? 'zh' : 'foreign'}`;

/** 选段译文的默认语言：优先用上次给同类原文选的语言，否则译成界面语言；原文就是界面语言时在中英之间互译。 */
export function readTargetLanguage(text: string, locale: string) {
  try {
    const last = localStorage.getItem(storageKey(text));
    if (last && TOOLBOX_TRANSLATION_LANGUAGES.includes(last)) return last;
  } catch {}
  if (isChineseText(text)) return 'en';
  // 英文界面下，没有其他文字的字母（如 é、й）就当作英文原文。
  const looksEnglish = !/(?![a-z])\p{L}/iu.test(text);
  return locale.startsWith('zh') || looksEnglish ? 'zh-CN' : 'en';
}

export function rememberTargetLanguage(text: string, language: string) {
  try {
    localStorage.setItem(storageKey(text), language);
  } catch {}
}

// 浏览器把 zh-CN 叫作「中文（中国）」，按字形取名才是「简体中文」，与知识工坊一致。
const scriptCode: Record<string, string> = { 'zh-CN': 'zh-Hans', 'zh-TW': 'zh-Hant' };

export function targetLanguageOptions(locale: string) {
  const names = new Intl.DisplayNames([locale], { type: 'language' });
  return TOOLBOX_TRANSLATION_LANGUAGES.map((value) => ({ value, label: names.of(scriptCode[value] || value) || value }));
}
