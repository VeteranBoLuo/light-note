import { beforeEach, expect, it, vi } from 'vitest';
import { readHtmlPost } from './htmlPosts.js';
import { cachedReading, splitReadingImages, warmReading } from './htmlReading.js';
import { putObjectBodyToObs } from '../obsClient.js';

const store = vi.hoisted(() => new Map());
vi.mock('../redisClient.js', () => ({
  default: {
    isReady: true,
    get: async (key) => store.get(key),
    set: async (key, value, opts) => {
      if (opts.NX && store.has(key)) return null;
      store.set(key, value);
      return 'OK';
    },
  },
}));
vi.mock('../obsClient.js', () => ({
  putObjectBodyToObs: vi.fn(),
  createDownloadSignedUrl: ({ objectKey }) => ({ url: objectKey + '?signed' }),
}));

const id = '62111c41-3405-47c2-b8ca-5079313a211f';
const src = 'data:image/gif;base64,' + Buffer.from('GIF89a' + 'x'.repeat(55000)).toString('base64');
const source = '<body><img src="' + src + '"></body>';
const env = { COMMUNITY_FEED_ENABLED: 'true', COMMUNITY_CHAT_ENABLED: 'true', COMMUNITY_CHAT_ACCESS_MODE: 'public' };
beforeEach(() => {
  store.clear();
  vi.mocked(putObjectBodyToObs).mockReset();
});

it('extracts only raster img sources, deduplicates and preserves script literals', () => {
  const rest = '<script>"' + source + '"</script><img src="data:image/png;base64,YQ==">';
  const { document, assets } = splitReadingImages(source + source + rest);
  expect(assets.size).toBe(1);
  expect(document).toBe('<body><img src="data:,ln-reader-0"></body>'.repeat(2) + rest);
});

it('never caches signed URLs and checks access before returning a published revision', async () => {
  await Promise.all([warmReading(id, 12, source), warmReading(id, 12, source)]);
  expect(putObjectBodyToObs).toHaveBeenCalledTimes(1);
  expect([...store.values()].join('')).not.toContain('?signed');
  expect(await cachedReading(id, 13)).toBeNull();
  const query = vi
    .fn()
    .mockResolvedValueOnce([[{ id: 12 }]])
    .mockResolvedValueOnce([[]])
    .mockResolvedValueOnce([[{ id: 12 }]])
    .mockResolvedValueOnce([[{ document: Buffer.from(source) }]]);
  const read = (reader) => readHtmlPost({ id, db: { query }, input: { revision: '1', reader }, env });
  expect((await read('1')).images[0]).toMatch(/\.gif\?signed$/);
  await expect(read('1')).rejects.toMatchObject({ code: 'COMMUNITY_CONTENT_UNAVAILABLE' });
  expect(await read()).toEqual({ document: source });
});

it('does not advertise partial uploads or sign arbitrary objects', async () => {
  vi.mocked(putObjectBodyToObs).mockRejectedValueOnce(new Error('failed'));
  await warmReading(id, 1, source);
  expect(await cachedReading(id, 1)).toBeNull();
  store.set('community:html:v1:' + id + ':1', JSON.stringify({ document: '', names: ['../private'] }));
  expect(await cachedReading(id, 1)).toBeNull();
});
