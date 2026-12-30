import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { describe, it, expect, vi } from 'vitest';
import { bitmapFrame, missingBitmapIcons, publishIcon } from './bookmarkIconMedia.js';

const filename = (bytes) => 'bookmark-icon-' + createHash('sha256').update(bytes).digest('hex') + '.png';
describe('public bookmark icon previews', () => {
  it('rejects private, mutable, mismatched, vector or malformed sources', async () => {
    const client = { getObjectMetadata: vi.fn(), putObject: vi.fn() };
    const input = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    for (const name of [
      'note.png',
      'bookmark-abc.ico',
      filename(input).replace('.png', '.svg'),
      filename(Buffer.from('other')),
    ])
      expect(await publishIcon(client, name, input)).toBeUndefined();
    expect(client.getObjectMetadata).not.toHaveBeenCalled();
    expect(bitmapFrame(input)).toBeUndefined();
    const bad = Buffer.alloc(30);
    bad.writeUInt32LE(65536);
    bad.writeUInt16LE(1, 4);
    bad.writeUInt32LE(900, 14);
    expect(bitmapFrame(bad)).toBeUndefined();
  });
  it('checks the full prefix before retrying only missing public previews', async () => {
    const names = ['a', 'b', 'c'].map((x) => filename(Buffer.from(x)));
    const client = {
      listObjects: vi.fn(async ({ Marker }) => ({
        CommonMsg: { Status: 200 },
        InterfaceResult: {
          NextMarker: Marker ? undefined : 'page-2',
          Contents: [{ Key: 'bookmark-icons/v1/' + names[Marker ? 1 : 0].slice(14, 78) + '.webp' }],
        },
      })),
    };
    expect(await missingBitmapIcons(client, [...names, 'note.png'])).toEqual([names[2]]);
    expect(client.listObjects).toHaveBeenCalledTimes(2);
  });
  it('publishes a bounded WebP, validates bytes, and reuses immutable content', async () => {
    const data = await readFile(new URL('../../web/public/icon-512.png', import.meta.url));
    let uploaded;
    const client = {
      getObjectMetadata: async () => ({ CommonMsg: { Status: uploaded ? 200 : 404 } }),
      putObject: vi.fn(async (params) => {
        const chunks = [];
        for await (const chunk of params.Body) chunks.push(chunk);
        uploaded = Buffer.concat(chunks);
        expect(uploaded.length).toBeLessThan(data.length);
        expect(uploaded.toString('ascii', 8, 12)).toBe('WEBP');
        expect(params).toMatchObject({
          Bucket: 'light-note-static-cn',
          ContentType: 'image/webp',
          ContentMD5: createHash('md5').update(uploaded).digest('base64'),
          ContentLength: uploaded.length,
        });
        return { CommonMsg: { Status: 200 } };
      }),
    };
    const name = filename(data);
    const first = await publishIcon(client, name, data);
    expect(first.Key).toBe('bookmark-icons/v1/' + name.slice(14, 78) + '.webp');
    expect(await publishIcon(client, name, data)).toMatchObject({ uploaded: false });
    expect(client.putObject).toHaveBeenCalledOnce();
  });
});
