type BatchMessage = { publicId: string; batchId?: string; status?: 'active' | 'recalled' };

export function chatBatchContinuations(messages: readonly BatchMessage[]): Set<string> {
  const continuations = new Set<string>();
  let previousBatch: string | undefined;
  for (const message of messages) {
    const batch = message.status === 'recalled' ? undefined : message.batchId;
    if (batch && batch === previousBatch) continuations.add(message.publicId);
    previousBatch = batch;
  }
  return continuations;
}
import type { CommunityChatAttachment, CommunityChatMessageReply } from '@/api/communityChatApi';


export function chatReplyAttachment(attachments: CommunityChatAttachment[]): CommunityChatMessageReply['attachment'] {
  if (attachments.length !== 1) return undefined;
  const [attachment] = attachments;
  return {
    fileName: attachment.fileName,
    imageUrl: attachment.kind === 'image' && attachment.availability === 'available' ? attachment.url : undefined,
  };
}
