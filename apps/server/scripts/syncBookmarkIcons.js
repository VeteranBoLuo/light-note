import { readdir, readFile, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { isBitmapIcon, missingBitmapIcons, publishIcon } from '../util/bookmarkIconMedia.js';
import { obsClient } from '../util/obsClient.js';
import { DEFAULT_UPLOAD_DIR } from '../util/bookmarkIconStorage.js';

// No database mutation or source replacement. Only raster content under a verified public digest.
const mode = process.argv[2];
if (
  !['--sync', '--missing'].includes(mode) ||
  process.env.LIGHTNOTE_LOCAL_TEST === '1' ||
  process.env.LIGHTNOTE_RUNTIME_ENV !== 'production' ||
  process.env.OBS_BUCKET_NAME !== 'light-note-files'
)
  throw Error('Expected production --sync or --missing');
const files = (await readdir(DEFAULT_UPLOAD_DIR)).filter(isBitmapIcon);
const queue = mode === '--missing' ? await missingBitmapIcons(obsClient, files) : files;
const stats = { candidates: queue.length, verified: 0, uploaded: 0, skipped: 0, failed: 0, before: 0, after: 0 };
async function drain() {
  while (queue.length) {
    const name = queue.pop();
    try {
      const file = join(DEFAULT_UPLOAD_DIR, name);
      const info = await lstat(file);
      if (!info.isFile() || info.size > 4 * 1024 * 1024) {
        stats.skipped++;
        continue;
      }
      const result = await publishIcon(obsClient, name, await readFile(file));
      if (!result) {
        stats.skipped++;
        continue;
      }
      if (result.uploaded) stats.uploaded++;
      const response = await fetch('https://light-note-static-cn.obs.cn-south-1.myhuaweicloud.com/' + result.Key, {
        method: 'HEAD',
        headers: { Origin: 'https://boluo66.top' },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      const size = Number(response.headers.get('content-length'));
      if (
        response.status !== 200 ||
        !(size > 0) ||
        response.headers.get('content-type') !== 'image/webp' ||
        response.headers.get('access-control-allow-origin') !== '*' ||
        !response.headers.get('cache-control')?.includes('immutable')
      )
        throw Error('ICON_CHECK_FAILED');
      stats.before += info.size;
      stats.after += size;
      stats.verified++;
    } catch (error) {
      if (!stats.failed)
        console.error(
          ['ICON_METADATA_FAILED', 'ICON_CONVERSION_FAILED', 'ICON_UPLOAD_FAILED', 'ICON_CHECK_FAILED'].includes(
            error.message,
          )
            ? error.message
            : 'ICON_SYNC_FAILED',
        );
      stats.failed++;
    }
    if ((stats.verified + stats.skipped + stats.failed) % 1000 === 0)
      console.log('icon progress', stats.verified, stats.failed);
    if (stats.failed >= 30 && stats.verified < 10) break;
  }
}
await Promise.all([drain(), drain()]);
obsClient.close();
console.log(stats);
if (stats.failed) process.exitCode = 1;
