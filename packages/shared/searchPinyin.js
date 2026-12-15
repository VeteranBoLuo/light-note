import { pinyin } from 'pinyin-pro';

export function pinyinQuery(keyword) {
  const value = String(keyword ?? '')
    .trim()
    .toLowerCase();
  return /^[a-z][a-z0-9]{1,199}$/.test(value) ? value : '';
}

// Each syllable retains its source character, including UTF-16 offsets used by String.slice.
function readName(value) {
  const source = String(value ?? '');
  const trimmed = source.replace(/^[\s《〈「『【“"'(（]+/u, '');
  if (!/\p{Script=Han}/u.test(trimmed)) return [];
  const syllables = pinyin(trimmed, { type: 'array', toneType: 'none', v: true, nonZh: 'spaced' });
  let offset = source.length - trimmed.length;
  return Array.from(trimmed, (char, i) => {
    const start = offset;
    offset += char.length;
    const sound = String(syllables[i] || char).toLowerCase();
    return { start, end: offset, sound, initial: sound[0] };
  });
}

export function searchNameFields(value) {
  const parts = readName(value);
  // Search requests are capped at 200 characters.
  const key = (property) =>
    parts
      .map((part) => part[property])
      .join('')
      .split(/[^a-z0-9]/, 1)[0]
      .slice(0, 200);
  return { search_pinyin: key('sound'), search_initials: key('initial') };
}

export function withSearchName(record, field) {
  if (field && Object.hasOwn(record, field)) return { ...record, ...searchNameFields(record[field]) };
  // Only the authoritative name can set derived fields, including on partial updates.
  if (Object.hasOwn(record, 'search_pinyin') || Object.hasOwn(record, 'search_initials')) {
    const { search_pinyin, search_initials, ...rest } = record;
    return rest;
  }
  return record;
}

export function matchPinyin(value, keyword) {
  const query = pinyinQuery(keyword);
  if (!query) return null;
  const parts = readName(value);
  for (const property of ['sound', 'initial']) {
    let prefix = '';
    for (const part of parts) {
      prefix += part[property];
      if (prefix.startsWith(query)) return { start: parts[0].start, end: part.end, full: property === 'sound' };
      if (!query.startsWith(prefix)) break;
    }
  }
  return null;
}
