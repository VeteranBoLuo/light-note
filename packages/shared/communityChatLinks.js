// Only explicit http(s) URLs. ASCII-only characters let a link end at adjacent Chinese text or punctuation.
const LINK_PATTERN = /https?:\/\/[\w\-.~:/?#[\]@!$&()*+,;=%]+/gi;

const count = (value, char) => value.split(char).length - 1;

/** Sentence punctuation and an unmatched closing bracket after a URL belong to the surrounding text. */
function trimLinkEnd(value) {
  let end = value.length;
  while (end > 0) {
    const body = value.slice(0, end),
      last = body[end - 1];
    if (".,;:!?".includes(last)) end--;
    else if (last === ")" && count(body, "(") < count(body, ")")) end--;
    else if (last === "]" && count(body, "[") < count(body, "]")) end--;
    else break;
  }
  return value.slice(0, end);
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      Boolean(url.hostname)
    );
  } catch {
    return false;
  }
}

export function splitChatMessageLinks(text) {
  const parts = [];
  let cursor = 0;
  for (const match of text.matchAll(LINK_PATTERN)) {
    const value = trimLinkEnd(match[0]),
      start = match.index ?? 0;
    if (!isHttpUrl(value)) continue;
    if (start > cursor)
      parts.push({ type: "text", value: text.slice(cursor, start) });
    parts.push({ type: "link", value });
    cursor = start + value.length;
  }
  if (cursor < text.length)
    parts.push({ type: "text", value: text.slice(cursor) });
  return parts;
}
