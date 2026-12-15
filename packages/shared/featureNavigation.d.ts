export const browserCaptureQuery: { section: 'agent'; panel: 'browser' };
export const featureShortcuts: readonly {
  id: string;
  key: string;
  platforms: readonly ('desktop' | 'mobile')[];
  requiresLogin: boolean;
  route: { path: string; query?: Record<string, string> };
  aliases: readonly string[];
}[];
export const featureShortcutItemsZh: Record<string, {
  title: string;
  location: string;
  description: string;
  hint?: string;
  mobileLocation?: string;
  emptyHint?: string;
}>;
