import { expect, it, vi } from 'vitest';
import { resetSearchIdentity } from '@/api/searchCache';
import { rememberMobileSearch, takeMobileSearch } from './useMobileGlobalSearch';

vi.mock('@/store', () => ({ useUserStore: vi.fn() }));

const from = '/inbox?tab=todo';
const note = '/noteLibrary/123';
it('只在原页面从同一篇笔记返回时恢复一次搜索', () => {
  rememberMobileSearch(from, note, '旅行', 120);
  expect(takeMobileSearch(from, note)).toMatchObject({ keyword: '旅行', top: 120 });
  expect(takeMobileSearch(from, note)).toBeUndefined();
});

it.each([['/home', note], [from, '/noteLibrary/456'], [from, null]])('其他导航不重新打开搜索 %s %s', (path, forward) => {
  rememberMobileSearch(from, note, '旅行', 120);
  expect(takeMobileSearch(path!, forward)).toBeUndefined();
  expect(takeMobileSearch(from, note)).toBeUndefined();
});

it('身份变化后不能恢复上个账号的搜索词', () => {
  rememberMobileSearch(from, note, '旅行', 120);
  resetSearchIdentity();
  expect(takeMobileSearch(from, note)).toBeUndefined();
});
