import {
  COMMUNITY_CHAT_INLINE_EMOJI_MAX_PER_MESSAGE,
  COMMUNITY_CHAT_INLINE_EMOJI_MAX_RAW_LENGTH,
  communityChatInlineEmojiLogicalLength,
  countCommunityChatInlineEmojis,
  findUnknownCommunityChatInlineEmojiTokens,
} from '@lightnote/shared/community-chat-inline-emojis';
import { resolveCommunityChatOfficialSticker } from '@lightnote/shared/community-chat-stickers';
import { CommunityChatError } from './communityChatAccessService.js';

export const COMMUNITY_CHAT_RECALL_WINDOW_SECONDS = 120;

const MAX_MESSAGE_LENGTH = 2000;
const STICKER_SOURCES = ['official', 'custom'];
const CUSTOM_STICKER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const chatError = (code, status, zh, en) => new CommunityChatError(code, status, zh, en);

export function normalizeStickerSource(value, messageKind) {
  const source = String(value || '').trim();
  if (messageKind !== 'sticker') {
    if (source)
      throw chatError(
        'INVALID_STICKER_MESSAGE',
        400,
        '文字消息不能携带表情来源',
        'Text messages cannot include a sticker source',
      );
    return null;
  }
  if (!STICKER_SOURCES.includes(source)) {
    throw chatError('INVALID_STICKER_SOURCE', 400, '表情来源无效', 'Invalid sticker source');
  }
  return source;
}

export function normalizeStickerKey(value, messageKind, stickerSource) {
  const stickerKey = String(value || '').trim();
  if (messageKind !== 'sticker') {
    if (stickerKey)
      throw chatError(
        'INVALID_STICKER_MESSAGE',
        400,
        '文字消息不能携带表情标识',
        'Text messages cannot include a sticker key',
      );
    return null;
  }
  if (stickerSource === 'official') {
    const officialSticker = resolveCommunityChatOfficialSticker(stickerKey);
    if (!officialSticker) {
      throw chatError('OFFICIAL_STICKER_NOT_FOUND', 400, '官方表情不存在', 'Official sticker not found');
    }
    return officialSticker.key;
  }
  const publicId = stickerKey.toLowerCase();
  if (!CUSTOM_STICKER_ID_PATTERN.test(publicId)) {
    throw chatError('INVALID_STICKER_KEY', 400, '自定义表情标识无效', 'Invalid custom sticker identifier');
  }
  return publicId;
}

export function normalizeMessageContent(value, options) {
  const content = String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  return validateMessageContent(content, options);
}

export function validateMessageContent(content, { allowEmpty = false, allowInlineEmoji = true } = {}) {
  const rawLength = Array.from(content).length;
  if (rawLength > COMMUNITY_CHAT_INLINE_EMOJI_MAX_RAW_LENGTH) {
    throw chatError(
      'MESSAGE_TOO_LONG',
      400,
      `消息不能超过 ${MAX_MESSAGE_LENGTH} 个字符`,
      `Messages cannot exceed ${MAX_MESSAGE_LENGTH} characters`,
    );
  }
  const unknownTokens = findUnknownCommunityChatInlineEmojiTokens(content);
  if (unknownTokens.length) {
    throw chatError('INLINE_EMOJI_NOT_FOUND', 400, '消息中包含不可用的小表情', 'Message contains an unavailable emoji');
  }
  const inlineEmojiCount = countCommunityChatInlineEmojis(content);
  if (!allowInlineEmoji && inlineEmojiCount) {
    throw chatError(
      'INLINE_EMOJI_NOT_ALLOWED',
      400,
      '当前消息类型不能使用小表情',
      'Inline emoji are not allowed in this message type',
    );
  }
  if (inlineEmojiCount > COMMUNITY_CHAT_INLINE_EMOJI_MAX_PER_MESSAGE) {
    throw chatError(
      'TOO_MANY_INLINE_EMOJIS',
      400,
      `每条消息最多使用 ${COMMUNITY_CHAT_INLINE_EMOJI_MAX_PER_MESSAGE} 个小表情`,
      `A message can include at most ${COMMUNITY_CHAT_INLINE_EMOJI_MAX_PER_MESSAGE} inline emoji`,
    );
  }
  const length = communityChatInlineEmojiLogicalLength(content);
  if (!length && !allowEmpty) {
    throw chatError('MESSAGE_EMPTY', 400, '消息内容不能为空', 'Message content cannot be empty');
  }
  if (length > MAX_MESSAGE_LENGTH) {
    throw chatError(
      'MESSAGE_TOO_LONG',
      400,
      `消息不能超过 ${MAX_MESSAGE_LENGTH} 个字符`,
      `Messages cannot exceed ${MAX_MESSAGE_LENGTH} characters`,
    );
  }
  return content;
}

export function summarizeChatReplyAttachment(attachments) {
  if (attachments?.length !== 1) return undefined;
  const [attachment] = attachments;
  return {
    fileName: attachment.fileName,
    ...(attachment.kind === 'image' && attachment.url && { imageUrl: attachment.url }),
  };
}
