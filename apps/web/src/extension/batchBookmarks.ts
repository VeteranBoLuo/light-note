import { resolveBookmarkUrlInput } from '@lightnote/shared';
import type { CapturedTab } from './types';

export interface BatchBookmarkTab extends CapturedTab {
  host: string;
}

export async function readBatchBookmarkTabs() {
  const tabs = await chrome.tabs.query({ currentWindow: true, windowType: 'normal' });
  const items: BatchBookmarkTab[] = [];
  const seenUrls = new Set<string>();
  let skipped = 0;
  let repeated = 0;

  for (const tab of tabs.sort((left, right) => left.index - right.index)) {
    const url = resolveBookmarkUrlInput(tab.url, { allowTextExtraction: false }).canonicalUrl;
    if (!url || tab.id === undefined) {
      skipped++;
      continue;
    }
    if (seenUrls.has(url)) {
      repeated++;
      continue;
    }
    seenUrls.add(url);
    const host = new URL(url).host;
    items.push({ tabId: tab.id, url, host, title: tab.title?.trim().slice(0, 255) || host });
  }
  return { items, skipped, repeated };
}
