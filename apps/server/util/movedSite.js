import { requireBookmarkUrl } from './bookmarkUrl.js';

// 这些地址本来就是用来跳转的，跳过去不代表收藏的网站变了。写去掉 www. 和 m. 之后的主机名。
const SHORT_LINK_HOSTS = new Set(
  `xhslink.com xhslink.cn b23.tv v.douyin.com v.kuaishou.com tb.cn s.click.taobao.com u.jd.com 3.cn t.cn url.cn dwz.cn
   suo.im a.app.qq.com surl.amap.com 163cn.tv t.co bit.ly goo.gl maps.app.goo.gl g.co forms.gle tinyurl.com is.gd ow.ly
   buff.ly youtu.be git.io aka.ms go.microsoft.com lnkd.in amzn.to doi.org dx.doi.org hdl.handle.net purl.org w3id.org`.split(
    /\s+/u,
  ),
);
// 停在登录或验证页只说明要先登录，看不出网站有没有变。
const SIGN_IN_PAGE =
  /(?:^|[./_-])(?:login|signin|sign-in|passport|sso|cas|auth|oauth|accounts?|captcha|verify)(?:[./_-]|$)/iu;

const siteHost = (url) => url.hostname.toLowerCase().replace(/^(?:www|m|wap|mobile)\.(?=[^.]+\.)/u, '');

/**
 * 收藏的网址最后停在另一个网站时，返回可以直接保存的新网址，否则返回 null。
 * 只比较主机名：http 改 https、加减 www、同一网站换路径都不算；主站跳到自己的子站多半是按地区分站
 * （58.com → sz.58.com），服务器所在地的结果不能代表用户，也不算。
 */
export function movedSiteUrl(originalUrl, resolvedUrl) {
  if (!resolvedUrl) return null;
  try {
    const target = requireBookmarkUrl(resolvedUrl, { allowTextExtraction: false }).canonicalUrl;
    const next = new URL(target);
    const from = siteHost(new URL(requireBookmarkUrl(originalUrl, { allowTextExtraction: false }).canonicalUrl));
    const to = siteHost(next);
    if (from === to || to.endsWith(`.${from}`) || SHORT_LINK_HOSTS.has(from)) return null;
    return SIGN_IN_PAGE.test(next.hostname + next.pathname) ? null : target;
  } catch {
    // 新网址无效或超过书签网址的长度上限，换不了也就不提示。
    return null;
  }
}
