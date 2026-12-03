import { execFile } from 'node:child_process';
import { dirname } from 'node:path';
import { performance } from 'node:perf_hooks';
import { promisify } from 'node:util';
import {
  COMMUNITY_CHAT_EXPIRED_PREVIEW_MAX_BYTES,
  COMMUNITY_CHAT_EXPIRED_PREVIEW_MAX_EDGE,
} from '@lightnote/shared/community-chat-attachments';
import { buildFilePreviewChildEnv } from './filePreview/runtime.js';
import { safeImageSize } from './safeImageSize.js';

const run = promisify(execFile);
const PROFILES = [
  [COMMUNITY_CHAT_EXPIRED_PREVIEW_MAX_EDGE, 56],
  [COMMUNITY_CHAT_EXPIRED_PREVIEW_MAX_EDGE, 40],
  [192, 48],
];
const BUDGET_MS = 1500;
const MAX_CONCURRENT_ENCODERS = 4;
let activeEncoders = 0;

/** Receives only a validated upload in the server's private temporary directory. */
export async function encodeCommunityChatExpiredPreview(filePath, extension) {
  if (activeEncoders >= MAX_CONCURRENT_ENCODERS) return null;
  activeEncoders += 1;
  try {
    const tempDir = dirname(filePath);
    const deadline = performance.now() + BUDGET_MS;
    const env = {
      ...buildFilePreviewChildEnv(tempDir),
      MAGICK_TEMPORARY_PATH: tempDir,
      MAGICK_THREAD_LIMIT: '1',
      MAGICK_MEMORY_LIMIT: '64MiB',
      MAGICK_MAP_LIMIT: '128MiB',
      MAGICK_DISK_LIMIT: '256MiB',
    };
    for (const [edge, quality] of PROFILES) {
      const timeout = Math.floor(deadline - performance.now());
      if (timeout <= 0) return null;
      const { stdout: webp } = await run(
        process.env.NOTE_IMAGE_MAGICK_BIN || process.env.AI_OCR_MAGICK_BIN || 'convert',
        [
          `${extension}:${filePath}[0]`, '-auto-orient', '-thumbnail', `${edge}x${edge}>`,
          '-blur', '0x1.3', '-strip', '-quality', String(quality), 'webp:-',
        ],
        { encoding: 'buffer', env, timeout, killSignal: 'SIGKILL', maxBuffer: 32 * 1024, windowsHide: true },
      );
      if (!webp.length || webp.length > COMMUNITY_CHAT_EXPIRED_PREVIEW_MAX_BYTES) continue;
      const { type, width, height } = safeImageSize(webp);
      return type === 'webp' && width > 0 && height > 0 && Math.max(width, height) <= edge ? webp : null;
    }
    return null;
  } catch {
    // The original upload stays usable if optional preview encoding fails.
    return null;
  } finally {
    activeEncoders -= 1;
  }
}
