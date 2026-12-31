import { describe, expect, it, vi } from 'vitest';
import { inspectHtmlFile } from './communityHtmlPost';
import { buildCommunityHtmlDocument } from './htmlPreview';
import { feedOperation } from '@/api/communityFeedApi';
import { apiBasePost } from '@/http/request';

vi.mock('@/http/request', () => ({ apiBasePost: vi.fn(), apiBaseGet: vi.fn(), apiBasePut: vi.fn() }));

function file(content: string) {
  const bytes = new TextEncoder().encode(content);
  return Object.assign(new File([content], 'guide.html'), { arrayBuffer: async () => bytes.buffer });
}

describe('HTML feed posts', () => {
  it('prefers a marked banner over the header logo without executing the document', async () => {
    const source = file(`<title>更新指南</title><body><img src="data:image/png;base64,YQ==">
      <div class="cover"><img src="data:image/webp;base64,YWI="></div>
      <script>document.body.id='modified'</script></body>`);
    const info = await inspectHtmlFile(source);
    expect(info.title).toBe('更新指南');
    expect(info.cover).toMatchObject({ type: 'image/webp', size: 2 });
    expect(document.body.id).not.toBe('modified');
  });
  it('falls back to a heading and leaves a missing cover for manual selection', async () => {
    expect(await inspectHtmlFile(file('<body><h1>Guide</h1></body>'))).toEqual({ title: 'Guide' });
  });
  it.each(['<script src="other.js"></script>', '<img src="/app">', '<iframe></iframe>', '<form></form>'])(
    'does not accept a dependent page with %s',
    async (content) => {
      await expect(inspectHtmlFile(file('<body>' + content + '</body>'))).rejects.toThrow('htmlExternal');
    },
  );
  it('places the policy first, permits only the page script and anchor bridge, and omits remote content', () => {
    const source = '<body><a href="#next">Next</a><script>void 0</script><script src="other.js"></script></body>';
    const result = new DOMParser().parseFromString(buildCommunityHtmlDocument(source), 'text/html');
    const policy = result.head.firstElementChild?.getAttribute('content');
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("form-action 'none'");
    expect(policy).toContain("base-uri 'none'");
    expect(result.querySelectorAll('script[src]')).toHaveLength(0);
    expect(result.scripts).toHaveLength(2);
    expect(result.querySelector('a')?.getAttribute('href')).toBe('#next');
    for (const script of result.scripts) {
      expect(script.nonce).toBeTruthy();
      expect(policy).toContain("script-src 'nonce-" + script.nonce + "'");
    }
  });
  it('retries with the same request identity and keeps the HTML out of JSON metadata', async () => {
    vi.mocked(apiBasePost).mockResolvedValue({ status: 200, data: { status: 'published' }, msg: '' });
    const source = file('<body>private draft</body>');
    const submit = feedOperation('posts/html', { fileName: '指南.html', pinned: true }, 'post', source);
    await submit();
    await submit();
    const requests = vi.mocked(apiBasePost).mock.calls.map((call) => call[1] as FormData);
    const metadata = requests.map((request) => JSON.parse(String(request.get('metadata'))));
    expect(metadata[0]).toEqual({ requestId: expect.any(String), fileName: '指南.html', pinned: true });
    expect(metadata[1]).toEqual(metadata[0]);
    expect((requests[0].get('file') as File).size).toBe(source.size);
  });
});

it('limits reading images to the exact OBS object, without changing the script policy', () => {
  const path = 'https://test.obs.cn-south-1.myhuaweicloud.com/community/html-reader/v1/' + 'a'.repeat(64) + '.avif';
  const source = '<img src="data:,ln-reader-0">'.repeat(4);
  const result = new DOMParser().parseFromString(buildCommunityHtmlDocument(source, [path + '?signed']), 'text/html');
  const policy = result.head.firstElementChild?.getAttribute('content');
  expect(policy).toContain('img-src data: ' + path + ';');
  expect(policy).not.toContain('?signed');
  expect(result.images[0].src).toBe(path + '?signed');
  expect(result.images[3].getAttribute('loading')).toBe('lazy');
  expect(result.images[3].getAttribute('referrerpolicy')).toBe('no-referrer');
  expect(() => buildCommunityHtmlDocument(source, ['https://example.org/img'])).toThrow();
  expect(() => buildCommunityHtmlDocument(source, [path.replace('/community/', '/files/')])).toThrow();
});
