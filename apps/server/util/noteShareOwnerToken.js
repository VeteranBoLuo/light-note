import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

function recoveryKeys() {
  const secrets = [process.env.NOTE_SHARE_RECOVERY_SECRET, process.env.AI_QUOTA_HASH_SECRET, process.env.SESSION_SECRET]
    .map((value) => value?.trim()).filter((value) => value?.length >= 32);
  return [...new Set(secrets)].map((secret) =>
    createHmac('sha256', secret).update('light-note:note-share:owner-recovery:v1').digest(),
  );
}

export function sealOwnerToken(id, token) {
  const [key] = recoveryKeys();
  if (!key) throw new Error('NOTE_SHARE_RECOVERY_KEY_UNAVAILABLE');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(String(id)));
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}

export function openOwnerToken(id, sealed) {
  if (!Buffer.isBuffer(sealed) || sealed.length <= 28) return null;
  for (const key of recoveryKeys()) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12));
      decipher.setAAD(Buffer.from(String(id)));
      decipher.setAuthTag(sealed.subarray(12, 28));
      return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]).toString('utf8');
    } catch {
      // Try the next configured key when transitioning to a dedicated recovery secret.
    }
  }
  return null;
}
