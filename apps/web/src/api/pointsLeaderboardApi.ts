import { apiBaseGet } from '@/http/request';

export type LeaderboardType = 'week' | 'month' | 'total';
export type LeaderboardPeriod = 'current' | 'previous';

export interface LeaderboardRange {
  start: string;
  end: string;
}

export interface LeaderboardHonor {
  streak?: number;
  podiumStreak?: number;
  board: 'week' | 'month';
  rank: number;
  range: LeaderboardRange;
}

export interface LeaderboardEntry {
  rank: number;
  nickname: string;
  communityId: string | null;
  avatar: string | null;
  score: number;
  activeDays: number;
  qualified: boolean;
  isMe: boolean;
  champion: boolean;
  previousMonthChampion?: boolean;
  streak?: number;
  podiumStreak?: number;
  previousWeekRank?: 1 | 2 | 3 | null;
  rewardSlot: number | null;
  rewardPoints: number;
  rewardStorageMb?: number;
  rewardState: 'none' | 'pending' | 'paid' | 'skipped';
}

export type LeaderboardRow = LeaderboardEntry | { rank: number; unavailable: true; rewardSlot?: number };

export interface LeaderboardRewardSummary {
  mode: 'observation' | 'reward' | 'scheduled';
  qualifiedCount: number;
  slots: number;
  paidSlots: number;
  pendingSlots?: number;
  opensOn?: string;
}

export interface LeaderboardData {
  board: LeaderboardType;
  phase: 'live' | 'closing' | 'settled';
  range: LeaderboardRange | null;
  previousAvailable: boolean;
  canParticipate?: boolean;
  rows: LeaderboardRow[];
  mine: (LeaderboardEntry & { sources?: Record<string, number>; gapToPrevious?: number }) | null;
  ownDays: number;
  total: number;
  registeredUserCount?: number;
  scoreAtLastSeat?: number | null;
  weekly: LeaderboardRewardSummary | null;
  monthly?: LeaderboardRewardSummary | null;
  rules: { limit: number; minimumScore: number; minimumDays: number; prizes: number[]; storagePrizes?: number[] };
}

export async function getPointsLeaderboard(board: LeaderboardType, period: LeaderboardPeriod, signal: AbortSignal) {
  const response = await apiBaseGet('/api/growth/leaderboard', { board, period }, { signal, silent: true });
  if (response.status !== 200 || !response.data) throw new Error('LEADERBOARD_LOAD_FAILED');
  return response.data as LeaderboardData;
}

export async function getWeeklyLeaderboardRank(signal: AbortSignal) {
  const response = await apiBaseGet('/api/growth/leaderboard/weekly-rank', {}, { signal, silent: true });
  if (response.status !== 200 || !response.data) throw new Error('LEADERBOARD_LOAD_FAILED');
  return response.data as { canParticipate: boolean; rank: number | null };
}
