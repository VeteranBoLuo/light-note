import { streamStringField } from '../aiSkill/streamStringField.js';

export const translationDraftText = (input) => streamStringField(input, 'text');

export function restoreTranslationDraft(segment, text) {
  let value = text;
  for (const { token, value: original } of segment.tokens) value = value.replaceAll(token, original);
  // Never flash a half-generated protected code/link marker to the reader.
  const pending = value.indexOf('⟦');
  if (pending >= 0) value = value.slice(0, pending);
  return value;
}
