import { expect, it, vi } from 'vitest';

vi.mock('./fetchWebMeta.js', () => ({ checkUrlLiveness: vi.fn() }));
const { movedSiteUrl } = await import('./movedSite.js');

it.each([
  ['https://juejin.im/post/1', 'https://juejin.cn/post/1'],
  ['http://chat.openai.com', 'https://chatgpt.com/?model=auto'],
  ['juejin.im', 'https://juejin.cn/frontend'],
  // 子站跳到主站：产品多半已经下线。
  ['https://tongyi.aliyun.com/', 'https://www.aliyun.com/benefit'],
])('停在另一个网站时给出新网址 %s', (from, to) => {
  expect(movedSiteUrl(from, to)).toBe(to);
});

it.each([
  ['没有跳转', 'https://example.com/', undefined],
  ['只改了 https 或路径', 'http://example.com/a', 'https://example.com/b'],
  ['加减 www 或手机版', 'https://example.com/a', 'https://m.example.com/a'],
  ['主站跳到自己的地区分站', 'https://www.58.com/', 'https://sz.58.com/'],
  ['短链接本来就会跳', 'https://b23.tv/abc', 'https://www.bilibili.com/video/BV1'],
  ['小红书分享链接', 'http://xhslink.cn/o/abc', 'https://www.xiaohongshu.com/explore/1'],
  ['停在登录域名', 'https://mail.example.com/', 'https://accounts.example.org/'],
  ['停在登录页', 'https://example.com/doc', 'https://sso.example.org/cas/login?service=x'],
  ['新网址超过书签长度上限', 'https://example.com/', `https://example.org/?q=${'a'.repeat(260)}`],
  ['新网址无效', 'https://example.com/', 'javascript:alert(1)'],
])('不算跳到别处：%s', (_, from, to) => {
  expect(movedSiteUrl(from, to)).toBeNull();
});

it('路径里含有相近单词不会被当成登录页', () => {
  const to = 'https://example.org/authors/verified-builds';
  expect(movedSiteUrl('https://example.com/', to)).toBe(to);
});

it('返回的新网址就是保存时的写法，页面看到什么就存什么', () => {
  expect(movedSiteUrl('https://juejin.im/', 'https://juejin.cn/')).toBe('https://juejin.cn');
});
