import pool from '../../db/index.js';
import { getUserSpaceMb } from '../growth.js';
import { BYTES_PER_MB, getStorageUsageBreakdown } from '../storageUsage.js';

export async function getCloudStorageOverview(userId, role) {
  const [usage, quotaMB] = await Promise.all([getStorageUsageBreakdown(pool, userId), getUserSpaceMb(userId, role)]);
  const quotaBytes = Math.round(quotaMB * BYTES_PER_MB);
  return {
    quotaMB,
    quotaBytes,
    usedBytes: usage.totalBytes,
    activeBytes: usage.activeBytes,
    trashBytes: usage.trashBytes,
    remainingBytes: Math.max(0, quotaBytes - usage.totalBytes),
    sharedWithTrash: true,
  };
}
