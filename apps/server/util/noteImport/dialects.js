/**
 * 各家笔记软件自己的写法，转成轻笺能显示的 Markdown。
 * 这里只处理文字，图片和链接最终由 parser 统一落地。
 */
const HIDDEN_PROPERTIES = new Set(['title', 'tag', 'tags', 'cssclass', 'cssclasses', 'publish', 'position']);
const unquote = (value) => {
  const text = value.trim();
  return /^(["']).*\1$/s.test(text) && text.length > 1 ? text.slice(1, -1) : text;
};

/** 只认“一行一个属性”的常见写法；认不出就当作正文，不丢内容。 */
export function splitFrontMatter(source) {
  const match = source.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/);
  if (!match) return { body: source, properties: [] };
  const properties = [];
  let current = null;
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const item = line.match(/^\s*-\s+(.*)$/);
    if (current && item) {
      current.values.push(unquote(item[1]));
      continue;
    }
    if (current && /^\s/.test(line)) {
      current.values.push(line.trim());
      continue;
    }
    const pair = line.match(/^([^\s:][^:]*):(?:\s+(.*))?$/);
    if (!pair) return { body: source, properties: [] };
    const value = (pair[2] || '').trim();
    const list = value.match(/^\[(.*)\]$/s);
    current = {
      key: unquote(pair[1]),
      values: list ? list[1].split(',').map(unquote).filter(Boolean) : /^[|>][+-]?$/.test(value) || !value ? [] : [unquote(value)],
    };
    properties.push(current);
  }
  return { body: source.slice(match[0].length), properties };
}

export const readTags = (values) => [
  ...new Set(
    values
      .flatMap((value) => value.split(/[,，]/))
      .flatMap((value) => (value.includes('#') ? value.split(/\s+/) : [value]))
      .map((value) => value.trim().replace(/^#+/, '').trim())
      .filter((value) => value && value.length <= 50),
  ),
];

/** 日期、作者这类属性留在正文最前面，不能因为换了软件就没了。 */
export const formatProperties = (properties) =>
  properties
    .filter(({ key, values }) => values.length && !HIDDEN_PROPERTIES.has(key.toLowerCase()))
    .map(({ key, values }) => `> **${key.replace(/([*_`[\]])/g, '\\$1')}** ${values.join('、')}`)
    .join('  \n');

const FENCE = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}|~{3,})(.*)$/;
/** 代码里的方括号和等号不是笔记语法，必须原样保留。 */
export function outsideCode(source, transform) {
  const parts = [];
  let text = [];
  let fence = null;
  const flush = () => {
    if (!text.length) return;
    let rest = text.join('\n');
    let output = '';
    for (;;) {
      const match = rest.match(/(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\1(?!`)/);
      if (!match) break;
      output += transform(rest.slice(0, match.index)) + match[0];
      rest = rest.slice(match.index + match[0].length);
    }
    parts.push(output + transform(rest));
    text = [];
  };
  for (const line of source.split('\n')) {
    const mark = line.match(FENCE);
    if (fence) {
      parts.push(line);
      if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) fence = null;
    } else if (mark && !(mark[1][0] === '`' && mark[2].includes('`'))) {
      flush();
      fence = mark[1];
      parts.push(line);
    } else text.push(line);
  }
  flush();
  return parts.join('\n');
}

const escapeLabel = (value) => value.replace(/([\\[\]])/g, '\\$1');
const encodePath = (value) =>
  `/${value
    .split('/')
    .map((part) => encodeURIComponent(part).replace(/[()']/g, (mark) => `%${mark.charCodeAt(0).toString(16)}`))
    .join('/')}`;

/** Obsidian：双链、嵌入图片、高亮、隐藏批注和提示块。 */
export function convertObsidian(source, find, onMissing) {
  return outsideCode(source, (segment) =>
    segment
      .replace(/%%([\s\S]*?)%%/g, (_, text) => `<!--${text.replaceAll('--', '- -')}-->`)
      .replace(/(!?)\[\[([^[\]\n]+)\]\]/g, (raw, embed, inner) => {
        if (/^\s/.test(inner)) return raw;
        const [target, ...rest] = inner.split(/\\?\|/);
        const alias = rest.join('|').trim();
        const [file, ...heading] = target.split('#');
        const label = alias || [file, ...heading].map((part) => part.trim()).filter(Boolean).join(' › ');
        const hit = file.trim() ? find(file) : null;
        if (hit?.type === 'image')
          return `![${escapeLabel(/^\d+(x\d+)?$/.test(alias) ? '' : alias)}](${encodePath(hit.path)})`;
        if (hit) return `[${escapeLabel(label)}](${encodePath(hit.path)})`;
        if (!file.trim()) return label;
        // 找不到的图片交给图片处理统一提示；找不到的笔记保留文字。
        if (embed && /\.(png|jpe?g|gif|webp|svg|bmp|avif|heic|tiff?)$/i.test(file.trim()))
          return `![](${encodePath(file.trim())})`;
        onMissing(file.trim());
        return label;
      })
      .replace(/==(?=\S)([^=\n]+?)(?<=\S)==/g, '<mark>$1</mark>')
      .replace(/^((?:>[ \t]?)+)\[!([\w-]+)\][+-]?[ \t]*(.*)$/gm, (_, quote, type, title) => {
        const name = title.trim() || type[0].toUpperCase() + type.slice(1).toLowerCase();
        return `${quote}**${name}**\n${quote.trimEnd()}`;
      })
      .replace(/[ \t]\^[\w-]{4,}[ \t]*$/gm, ''),
  );
}

/** Notion：提示块写成 HTML，页面属性挤在标题下面一段里。 */
export function convertNotion(source) {
  const tags = [];
  const body = source
    .replace(/\r\n/g, '\n')
    .replace(/^<aside>\n([\s\S]*?)\n<\/aside>$/gm, (_, text) =>
      text
        .trim()
        .split('\n')
        .map((line) => `> ${line}`.trimEnd())
        .join('\n'),
    )
    .replace(/^(\s*#\s[^\n]*\n\s*\n)((?:[^\s#>|*\-\d][^:\n]{0,40}: [^\n]*(?:\n|$))+)(?=\n|$)/, (_, heading, block) => {
      const properties = block
        .trim()
        .split('\n')
        .map((line) => {
          const at = line.indexOf(': ');
          return { key: line.slice(0, at).trim(), values: [line.slice(at + 2).trim()].filter(Boolean) };
        });
      for (const { key, values } of properties) if (/^(tags?|标签)$/i.test(key)) tags.push(...readTags(values));
      const visible = formatProperties(properties.filter(({ key }) => !/^(tags?|标签)$/i.test(key)));
      return `${heading}${visible}${visible ? '\n' : ''}`;
    });
  return { body, tags };
}
