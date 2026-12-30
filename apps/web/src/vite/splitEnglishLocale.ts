import type { Plugin } from 'vite';

const ENGLISH_ENTRY = /\/i18n\/locales\/en-US[\w-]*\.ts$/;
const LOCALE_FILE = /\/i18n\/locales\/[\w-]+\.ts$/;
const COPY = '?en';

/**
 * 多数语言文件把中英文案写在一起，中文随首屏加载时会把英文也带进主包。
 * 构建时给英文包引用的语言文件各复制一份，两份分别只留下用到的导出，英文文案就只跟英文包下载。
 */
export default function splitEnglishLocale(): Plugin {
  return {
    name: 'lightnote-split-english-locale',
    apply: 'build',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!importer || !source.startsWith('.')) return;
      const copied = importer.endsWith(COPY);
      const file = copied ? importer.slice(0, -COPY.length) : importer;
      if (!copied && !ENGLISH_ENTRY.test(file)) return;
      const resolved = await this.resolve(source, file, { skipSelf: true });
      return resolved && LOCALE_FILE.test(resolved.id) ? { ...resolved, id: resolved.id + COPY } : resolved;
    },
  };
}
