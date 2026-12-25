import { describe, expect, it } from 'vitest';
import {
  createShareToken,
  getFileShareState,
  hashShareAccessCode,
  hashShareToken,
  normalizeFileShareInput,
  normalizeShareExpiry,
  verifyShareAccessCode,
} from './fileSharePolicy.js';

describe('file share policy', () => {
  it('creates URL-safe opaque tokens and only exposes their hash for storage', () => {
    const token = createShareToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(hashShareToken(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashShareToken(token)).not.toContain(token);
  });

  it('hashes and verifies access codes without storing the original code', async () => {
    const encoded = await hashShareAccessCode('A12345');
    expect(encoded).not.toContain('A12345');
    expect(await verifyShareAccessCode('A12345', encoded)).toBe(true);
    expect(await verifyShareAccessCode('A12346', encoded)).toBe(false);
  });

  it('defaults to seven days and validates limits and access code shape', () => {
    expect(normalizeFileShareInput({})).toMatchObject({
      expiresInSeconds: 7 * 86400,
      maxAccessCount: null,
      maxDownloadCount: null,
    });
    expect(() => normalizeFileShareInput({ expiresInDays: 365 })).toThrow('SHARE_EXPIRY_INVALID');
    expect(() => normalizeFileShareInput({ accessCode: '12' })).toThrow('SHARE_ACCESS_CODE_INVALID');
    expect(() => normalizeFileShareInput({ maxDownloadCount: 0 })).toThrow('SHARE_DOWNLOAD_LIMIT_INVALID');
  });

  it('自定义到期时间按绝对时刻换算，拒绝过去、超过一年和没有时区的时间', () => {
    const now = Date.parse('2026-12-25T14:20:00+08:00');
    expect(normalizeShareExpiry({ expiresAt: '2026-12-26T23:59:00+08:00' }, now)).toBe((33 * 60 + 39) * 60);
    expect(normalizeShareExpiry({ expiresAt: '2026-12-26T15:59:00.000Z', expiresInDays: 1 }, now)).toBe(
      (33 * 60 + 39) * 60,
    );
    // 一年后的同一天 23:59 可选，再晚一天不行。
    expect(normalizeShareExpiry({ expiresAt: '2027-12-25T23:59:00+08:00' }, now)).toBeGreaterThan(365 * 86400);
    for (const expiresAt of [
      '2027-12-26T23:59:00+08:00',
      '2026-12-25T14:20:30+08:00',
      '2026-12-01T00:00:00Z',
      '2027-01-01 23:59:00',
      'forever',
      0,
    ]) {
      expect(() => normalizeShareExpiry({ expiresAt }, now)).toThrow('SHARE_EXPIRY_INVALID');
    }
  });

  it('distinguishes revoked, expired, deleted and exhausted shares', () => {
    const active = {
      status: 'active',
      revoked_at: null,
      file_del_flag: 0,
      expires_at: new Date(Date.now() + 60_000),
      access_count: 0,
      max_access_count: null,
      download_count: 0,
      max_download_count: null,
    };
    expect(getFileShareState(active)).toBe('active');
    expect(getFileShareState({ ...active, status: 'revoked' })).toBe('revoked');
    expect(getFileShareState({ ...active, expires_at: new Date(Date.now() - 1) })).toBe('expired');
    expect(getFileShareState({ ...active, file_del_flag: 1 })).toBe('file_unavailable');
    expect(getFileShareState({ ...active, max_access_count: 1, access_count: 1 })).toBe('access_limit_reached');
    expect(getFileShareState({ ...active, max_download_count: 2, download_count: 2 })).toBe(
      'download_limit_reached',
    );
    expect(
      getFileShareState(
        { ...active, max_access_count: 1, access_count: 1, max_download_count: 1, download_count: 1 },
        Date.now(),
        'session',
      ),
    ).toBe('active');
  });
});
