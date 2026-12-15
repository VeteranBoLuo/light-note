import { randomUUID } from 'node:crypto';
import { groupCommunityChatAttachments } from '@lightnote/shared/community-chat-attachments';

export function createCommunityChatMessageParts({
  content,
  attachments,
  splitAttachments,
  groupTextWithImages,
  hasText = Boolean(content),
}) {
  if (splitAttachments !== true) return null;
  const groups = groupCommunityChatAttachments(attachments, { hasText, groupTextWithImages: groupTextWithImages === true });
  if (groups.length < 2) return null;
  const parts = groups.map((group) => ({
    publicId: randomUUID(),
    content: group.hasText ? content : '',
    attachments: group.attachments,
  }));
  return { id: parts[0].publicId, parts };
}

export function getCommunityChatAttachmentTargets(batch, messageIds) {
  const targets = new Map();
  for (const part of batch.parts) {
    const messageId = messageIds.get(part.publicId);
    for (const [position, attachment] of part.attachments.entries()) {
      targets.set(attachment, { messageId, position });
    }
  }
  return targets;
}
