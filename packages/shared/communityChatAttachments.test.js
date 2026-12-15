import { describe, expect, it } from "vitest";
import {
  COMMUNITY_CHAT_ATTACHMENT_MAX_COUNT,
  COMMUNITY_CHAT_ATTACHMENT_MAX_PENDING_PER_USER,
  COMMUNITY_CHAT_ATTACHMENT_MAX_TOTAL_BYTES,
  COMMUNITY_CHAT_ATTACHMENT_PENDING_HOURS,
  COMMUNITY_CHAT_ATTACHMENT_RETENTION_DAYS,
  COMMUNITY_CHAT_BLOCKED_FILE_EXTENSIONS,
  COMMUNITY_CHAT_BLOCKED_FILE_MIME_TYPES,
  COMMUNITY_CHAT_IMAGE_MAX_BYTES,
  groupCommunityChatAttachments,
} from "./communityChatAttachments.js";

describe("community chat attachment contract", () => {
  it("keeps client and server limits in one immutable contract", () => {
    expect(COMMUNITY_CHAT_ATTACHMENT_MAX_COUNT).toBe(4);
    expect(COMMUNITY_CHAT_ATTACHMENT_MAX_TOTAL_BYTES).toBe(20 * 1024 * 1024);
    expect(COMMUNITY_CHAT_ATTACHMENT_MAX_PENDING_PER_USER).toBe(12);
    expect(COMMUNITY_CHAT_ATTACHMENT_PENDING_HOURS).toBe(24);
    expect(COMMUNITY_CHAT_ATTACHMENT_RETENTION_DAYS).toBe(30);
    expect(COMMUNITY_CHAT_IMAGE_MAX_BYTES).toBe(5 * 1024 * 1024);
    expect(Object.isFrozen(COMMUNITY_CHAT_BLOCKED_FILE_EXTENSIONS)).toBe(true);
    expect(Object.isFrozen(COMMUNITY_CHAT_BLOCKED_FILE_MIME_TYPES)).toBe(true);
    expect(COMMUNITY_CHAT_BLOCKED_FILE_EXTENSIONS).toEqual(
      expect.arrayContaining(["exe", "apk", "dmg", "sh"]),
    );
  });

  it("keeps images with text and preserves the order of each group", () => {
    const image1 = { kind: "image", publicId: "image-1" };
    const image2 = { kind: "image", publicId: "image-2" };
    const file = { kind: "file", publicId: "file-1" };
    const attachments = [image1, file, image2];
    expect(groupCommunityChatAttachments([image1, image2], { hasText: true, groupTextWithImages: true })).toEqual([
      { hasText: true, attachments: [image1, image2] },
    ]);
    expect(groupCommunityChatAttachments(attachments, { hasText: true, groupTextWithImages: true })).toEqual([
      { hasText: true, attachments: [image1, image2] },
      { hasText: false, attachments: [file] },
    ]);
    expect(groupCommunityChatAttachments(attachments, { hasText: false, groupTextWithImages: true })).toEqual(
      attachments.map((attachment) => ({ hasText: false, attachments: [attachment] })),
    );
    expect(groupCommunityChatAttachments(attachments, { hasText: true })).toEqual([
      { hasText: true, attachments: [] },
      ...attachments.map((attachment) => ({ hasText: false, attachments: [attachment] })),
    ]);
  });
});
