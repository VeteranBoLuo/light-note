export type ExtensionResourceType = 'bookmark' | 'note' | 'file' | 'todo';
export type ExtensionEntry = ExtensionResourceType | 'batch';

export interface ExtensionUser {
  id: string;
  alias?: string;
  email?: string;
  role?: string;
  headPicture?: string;
}

export interface ExtensionSession {
  sid: string;
  deviceId: string;
  user: ExtensionUser;
}

export interface CapturedTab {
  tabId: number;
  url: string;
  title: string;
}

export interface CapturedPage extends CapturedTab {
  selection: string;
}

export interface PreparedPageTextCapture extends CapturedTab {
  originPattern: string;
}

export interface CapturedPageText extends CapturedTab {
  text: string;
  truncated: boolean;
}

export interface ExtensionSuccess {
  type: ExtensionResourceType;
  resourceId?: string;
  title: string;
  hostname?: string;
  count?: number;
  duplicate?: boolean;
  inbox?: boolean;
}

export interface ExtensionOperationReceipt {
  key: string;
  fingerprint: string;
}

export interface BookmarkDraft {
  mode: 'formal' | 'inbox';
  url: string;
  name: string;
  description: string;
  selectedTagIds: string[];
  selectedNewTags: string[];
  suggestedNewTags?: string[];
  operations?: Partial<Record<'formal' | 'inbox', ExtensionOperationReceipt>>;
}

export interface NoteDraft {
  title: string;
  content: string;
  type: 'markdown' | 'html';
  addToInbox: boolean;
  sources?: Array<Pick<CapturedTab, 'title' | 'url'>>;
  operation?: ExtensionOperationReceipt;
}
