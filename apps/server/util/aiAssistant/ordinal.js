// 草稿和资料共用从 1 开始的序号。无法解析时返回 0，不猜测目标。
export function ordinal(text) {
  if (/^[1-9]\d{0,2}$/u.test(text)) return Number(text);
  const digit = (s) => '一二三四五六七八九'.indexOf(s) + 1;
  if (/^[一二三四五六七八九]$/u.test(text)) return digit(text);
  const tens = /^([二三四五六七八九]?)十([一二三四五六七八九]?)$/u.exec(text);
  return tens ? (tens[1] ? digit(tens[1]) : 1) * 10 + (tens[2] ? digit(tens[2]) : 0) : 0;
}

// 只校验独立的序号引用。标题、页码和正文里的数字不产生位置约束，也不能扩大选集。
export function selectionPosition(text) {
  const match =
    /^(?:请帮我|请|帮我)?(?:阅读|读取|查看|打开|读|看|(?:我)?(?:改)?选(?:择)?)?\s*第\s*([零〇一二三四五六七八九十\d]+)\s*(?:篇|份|个|项|条)(?:笔记|资料|书签)?[。!？?]?$/u.exec(
      text.trim().normalize('NFKC'),
    );
  return match ? ordinal(match[1]) : null;
}

export function outsideSelection(text, size) {
  const position = selectionPosition(text);
  return position !== null && (!position || position > size);
}
