export type ChatMessageTextPart =
  { type: "text"; value: string } | { type: "link"; value: string };
export function splitChatMessageLinks(text: string): ChatMessageTextPart[];
