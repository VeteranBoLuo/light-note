import type { TagRule } from '@lightnote/shared/auto-tags';
import { apiBasePost } from '@/http/request';
export type Service = 'health' | 'archive' | 'tags';
export interface ArchiveTarget {
  id: string;
  version: string;
}
export type ArchiveGroup = 'network' | 'access' | 'content' | 'other';
export interface ArchiveFailure {
  reason: string;
  group: ArchiveGroup;
  count: number;
  automatic: number;
  skipped: boolean;
}
export interface ArchiveIssue {
  id: string;
  title: string;
  reason: string;
  group: ArchiveGroup;
  attempts: number | null;
  atTime: string | null;
  retry: ArchiveTarget | null;
}
export interface ArchivePage {
  items: ArchiveIssue[];
  batch: ArchiveTarget[];
  more: boolean;
}
export interface ServiceEvent {
  retry?: ArchiveTarget | null;
  queued?: boolean;
  textOnly?: number;
  cursorId?: string;
  addedTags?: (string | null)[];
  title?: string | null;
  freeUses?: number | string;
  paidUses?: number | string | null;
  batch: string;
  target: string;
  service: Service;
  outcome: string;
  count: number;
  atTime: string;
  undone: string | null;
}
export interface EventDetail {
  id: string | null;
  title: string | null;
  outcome: string;
  details: { added: string[]; origins: string[]; usage?: { billing: 'free' | 'personal'; cost: number | null } } | null;
}
export interface Summary {
  active: boolean;
  revision: number;
  health: boolean;
  archive: boolean;
  tags: boolean;
  create: boolean;
  activeRules: number;
  broken: number;
  scope: 'new' | 'all';
  since: string;
  nextAt: string;
  counts: {
    archiveTotal: number;
    archiveSaved: number;
    archiveActive: number;
    archiveWaiting: number;
    total: number;
    missing: number;
    untagged: number;
    protectedCount: number;
    suspect: number;
  };
  metrics: Record<Service | 'credits' | 'uses' | 'undone', number>;
  events: ServiceEvent[];
  failures: ArchiveFailure[];
  latest: { service: Service; lastAt: string }[];
}
export interface Settings {
  revision: number;
  enabled: boolean;
  create: boolean;
  rules: TagRule[];
  ignored: string[];
  tags: { id: string; name: string; path: string }[];
}
export interface Suggestion {
  host: string;
  tag: string;
  count: number;
  hits: number;
}
export interface MatchRow {
  id: string;
  title: string;
  url: string;
  tags: string[];
  add: string[];
  extra: string[];
  others: string[];
}
export interface Preview {
  total: number;
  changed: number;
  overlap: number;
  items: MatchRow[];
  fingerprint: string;
}
export async function membershipService<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  const r = await apiBasePost(
    '/api/support/membership/services',
    { ...data, action },
    { silent: true, feedback: false },
  );
  if (r.status !== 200 || r.data == null) throw new Error(r.data?.code || 'SERVICE_UNAVAILABLE');
  return r.data;
}

export interface Board {
  creditEnabled?: boolean;
  run: {
    batch: string;
    state: 'running' | 'paused' | 'completed' | 'cancelled';
    scanned: number;
    processed: number;
    discovered: number;
    total?: number;
    skipped: number;
  } | null;
  queue: { fresh: number; waiting: number; waitingHistory: number };
  allowance: {
    pending?: boolean;
    manual: number;
    fresh: number;
    history: number;
    remaining: number;
    automatic: number;
    historical: number;
  };
}
