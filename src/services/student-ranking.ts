export interface RankedScore {
  studentId: string;
  score: number | null;
  rank: number | null;
}
/** Competition ranking: ties share the same rank (1, 1, 3). Missing scores are unranked. */
export function rankScores(scores: { studentId: string; score: number | null }[]): RankedScore[] {
  const sorted = [...scores].sort(
    (a, b) =>
      (b.score ?? -Infinity) - (a.score ?? -Infinity) || a.studentId.localeCompare(b.studentId),
  );
  let lastScore: number | null = null;
  let lastRank = 0;
  return sorted.map((item, index) => {
    if (item.score == null || !Number.isFinite(item.score)) return { ...item, rank: null };
    if (item.score !== lastScore) {
      lastRank = index + 1;
      lastScore = item.score;
    }
    return { ...item, rank: lastRank };
  });
}
export function rankLabel(rank: number | null, language: string): string {
  if (rank == null) return '—';
  if (language.startsWith('km'))
    return rank <= 5
      ? `ទី${String(rank).replace(/\d/g, (digit) => '០១២៣៤៥៦៧៨៩'[Number(digit)]!)}`
      : String(rank);
  return rank <= 5 ? ['1st', '2nd', '3rd', '4th', '5th'][rank - 1]! : String(rank);
}
