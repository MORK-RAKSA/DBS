import type { ScheduleEntry, SchedulePeriod } from '@/types/domain';
export type LessonSpan = Pick<ScheduleEntry, 'periodId' | 'endPeriodId'>;
export function scheduleSpan(entry: LessonSpan, periods: SchedulePeriod[]) {
  const first = periods.find((item) => item.id === entry.periodId);
  const last = periods.find((item) => item.id === (entry.endPeriodId || entry.periodId));
  if (
    !first ||
    !last ||
    first.endTime <= first.startTime ||
    last.endTime <= last.startTime ||
    first.isBreak ||
    last.isBreak ||
    last.startTime < first.startTime
  )
    return null;
  const covered = periods
    .filter((item) => item.startTime >= first.startTime && item.endTime <= last.endTime)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  if (
    covered.some((item) => item.isBreak) ||
    covered.some((item, index) => index > 0 && item.startTime !== covered[index - 1]!.endTime)
  )
    return null;
  return {
    startTime: first.startTime,
    endTime: last.endTime,
    periodIds: covered.map((item) => item.id),
  };
}
export function entryCoversPeriod(
  entry: LessonSpan,
  periodId: string,
  periods: SchedulePeriod[],
): boolean {
  return scheduleSpan(entry, periods)?.periodIds.includes(periodId) ?? entry.periodId === periodId;
}
export function lessonSpansOverlap(
  a: LessonSpan,
  b: LessonSpan,
  periods: SchedulePeriod[],
): boolean {
  const first = scheduleSpan(a, periods);
  const second = scheduleSpan(b, periods);
  return first && second
    ? first.startTime < second.endTime && second.startTime < first.endTime
    : a.periodId === b.periodId;
}

export function lessonMinutes(entry: LessonSpan, periods: SchedulePeriod[]): number {
  const span = scheduleSpan(entry, periods);
  if (!span) return 0;
  const minutes = (time: string) => {
    const [hour, minute] = time.split(':').map(Number);
    return hour! * 60 + minute!;
  };
  return minutes(span.endTime) - minutes(span.startTime);
}
