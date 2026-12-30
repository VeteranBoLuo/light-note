import { shallowRef } from 'vue';
import { createRetryableModuleLoader } from '@/utils/retryableModuleLoader';

type SearchPinyin = typeof import('@lightnote/shared/search-pinyin');

// 拼音词库压缩后仍有约 140KB，只有搜索会用到，不随首屏下载。
const library = shallowRef<SearchPinyin>();
const load = createRetryableModuleLoader<SearchPinyin>(
  () => import('@lightnote/shared/search-pinyin'),
  [/^\/assets\/searchPinyin-[\w-]+\.js$/, /\/packages\/shared\/searchPinyin\.js$/],
);

/** 打开搜索时预先取词库。取不到时照常按原文匹配，下次用到再取。 */
export async function loadSearchPinyin() {
  if (library.value) return;
  try {
    library.value = await load();
  } catch {
    /* 拼音只补充原文匹配，失败不打断搜索。 */
  }
}

/** 在模板或计算属性里读取。词库到货前返回空，到货后读取处自动重算。 */
export function searchPinyin(query: string) {
  if (!library.value && /^[a-z]/i.test(query)) void loadSearchPinyin();
  return library.value;
}
