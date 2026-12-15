import DOMPurify from 'dompurify';

export function appendPageTextToMarkdown(current: string, incoming: string): string {
  if (!current) return incoming;
  const separator = current.endsWith('\n\n') ? '' : current.endsWith('\n') ? '\n' : '\n\n';
  return `${current}${separator}${incoming}`;
}

export function pageTextToSafeHtml(value: string): string {
  const container = document.createElement('div');
  String(value || '')
    .split(/\n{2,}/u)
    .forEach((block) => {
      const paragraph = document.createElement('p');
      block.split('\n').forEach((line, index) => {
        if (index > 0) paragraph.append(document.createElement('br'));
        paragraph.append(document.createTextNode(line));
      });
      container.append(paragraph);
    });
  return DOMPurify.sanitize(container.innerHTML);
}

export function appendPageTextToHtml(current: string, incoming: string, hasCurrentBody: boolean): string {
  const separator = hasCurrentBody ? '<p><br></p>' : '';
  return DOMPurify.sanitize(`${current}${separator}${pageTextToSafeHtml(incoming)}`);
}

/** Persist only the links explicitly retained in the editor. */
export function appendNoteSources(content: string, type: 'markdown' | 'html', sources: { url: string }[] = []) {
  const urls = sources.flatMap(({ url }) => {
    try {
      const parsed = new URL(url);
      return ['http:', 'https:'].includes(parsed.protocol) ? [parsed.href] : [];
    } catch {
      return [];
    }
  });
  if (!urls.length) return content;
  if (type === 'markdown') return appendPageTextToMarkdown(content, urls.map((url) => '<' + url + '>').join('\n\n'));
  const links = document.createElement('div');
  for (const url of urls) {
    const link = document.createElement('a');
    link.href = link.textContent = url;
    links.appendChild(document.createElement('p')).appendChild(link);
  }
  return DOMPurify.sanitize(content + links.innerHTML);
}
