// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { build, type Rollup } from 'vite';
import { expect, it } from 'vitest';
import en from '../i18n/locales/en-US-core';
import zh from '../i18n/locales/zh-CN-core';
import splitEnglishLocale from './splitEnglishLocale';

const source = fileURLToPath(new URL('../', import.meta.url));
const texts = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(texts) : [];

it('中文首屏不带英文文案，英文包内容完整', async () => {
  const { output } = (await build({
    configFile: false,
    logLevel: 'silent',
    resolve: { alias: { '@': source } },
    plugins: [splitEnglishLocale()],
    build: {
      write: false,
      minify: false,
      rollupOptions: {
        input: source + 'i18n/index.ts',
        preserveEntrySignatures: 'strict',
        external: ['vue-i18n', /authStorage/],
      },
    },
  })) as Rollup.RollupOutput;
  const chunks = output.filter((item) => item.type === 'chunk');
  const first = chunks.find((item) => item.isEntry)!.code;
  const english = chunks.find((item) => item.facadeModuleId?.endsWith('/en-US-core.ts'))!.code;

  const shared = new Set(texts(zh));
  // 只取构建后写法不变的整句：短词会和标识符重名，引号会转义，数字可能由模板拼出。
  const sentences = texts(en).filter((text) => /^[a-z ,.]{24,}$/i.test(text) && !shared.has(text));
  expect(sentences.length).toBeGreaterThan(500);
  expect(sentences.filter((text) => first.includes(text))).toEqual([]);
  expect(sentences.filter((text) => !english.includes(text))).toEqual([]);
}, 30_000);
