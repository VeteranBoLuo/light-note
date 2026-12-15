import type { CommunityChatAttachment, CommunityChatImage } from '@/api/communityChatApi';

export type ChatImageViewerImage = Pick<CommunityChatImage, 'publicId' | 'url' | 'width' | 'height'> & {
  expired?: boolean;
  fileName?: string;
};

export function communityChatExpiredPreviewUrl(attachment: CommunityChatAttachment) {
  return attachment.kind === 'image' && attachment.availability === 'expired' && attachment.expiredPreviewWebp
    ? `data:image/webp;base64,${attachment.expiredPreviewWebp}`
    : '';
}
