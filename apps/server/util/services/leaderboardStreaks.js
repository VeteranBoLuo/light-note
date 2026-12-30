// A frozen award slot proves qualification under that period's policy, even before payout.
// Use the original position, not the monthly payout order. Period ends are exclusive.
export function summarizePodiums(rows) {
  const best = { week: 0, month: 0 };
  const latest = {};
  let weeklyPodiums = 0;
  let lastPodiumEnd;
  let podiumRun = 0;
  let bestWeeklyPodiumStreak = 0;
  for (const { board, start, end, position } of rows) {
    if (board === 'week') {
      weeklyPodiums++;
      podiumRun = lastPodiumEnd === start ? podiumRun + 1 : 1;
      lastPodiumEnd = end;
      bestWeeklyPodiumStreak = Math.max(bestWeeklyPodiumStreak, podiumRun);
    }
    if (Number(position) !== 1) continue;
    const prior = latest[board];
    const count = prior?.end === start ? prior.count + 1 : 1;
    latest[board] = { start, end, count };
    best[board] = Math.max(best[board], count);
  }
  return {
    latest, best, weeklyPodiums, bestWeeklyPodiumStreak,
    hasVictory: Number(Boolean(best.week || best.month)),
    // Four units represent either four weeks or two months. Never add the paths.
    victoryProgress: Math.min(4, Math.max(best.week, best.month * 2)),
  };
}

export async function readPodiums(db, userId) {
  try {
    const [rows] = await db.query(
      `SELECT p.board, DATE_FORMAT(p.period_key, '%Y-%m-%d') AS start,
              DATE_FORMAT(p.period_end, '%Y-%m-%d') AS endDate, r.position
         FROM leaderboard_periods p
         JOIN leaderboard_results r ON r.board=p.board AND r.period_key=p.period_key AND r.user_id=?
        WHERE p.state IN ('frozen','complete') AND p.mode='reward' AND r.reward_slot IS NOT NULL
          AND ((p.board='week' AND r.position BETWEEN 1 AND 3) OR (p.board='month' AND r.position=1))
        ORDER BY p.board, p.period_key`,
      [userId],
    );
    return summarizePodiums(rows.map(row => ({ ...row, end: row.endDate })));
  } catch (error) {
    if (error.code === 'ER_NO_SUCH_TABLE') return summarizePodiums([]);
    throw error;
  }
}

export function streakAt(history, board, start) {
  const run = history.latest[board];
  return run?.start === start && run.count >= 2 ? { streak: run.count } : {};
}
