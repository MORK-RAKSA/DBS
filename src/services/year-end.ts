import type { SchoolDatabase } from '@/services/db/database';
import type { EntityOf, PromotionOutcome } from '@/types/domain';
import { AppError } from '@/services/db/errors';

export interface YearEndDraftDecision {
  studentId: string;
  fromGrade: number;
  fromClassId: string | null;
  outcome: PromotionOutcome;
  toGrade: number | null;
  toClassId: string | null;
  note: string;
}

export interface YearEndInput {
  academicYearId: string;
  nextAcademicYearId: string | null;
  decisions: YearEndDraftDecision[];
}

export interface YearEndSummary {
  promoted: number;
  repeating: number;
  graduated: number;
  transferred: number;
  withdrawn: number;
}

/**
 * Applies a year-end transition.
 *
 * Safety properties:
 *  - refused if an APPLIED run already exists for the academic year
 *  - every decision is persisted before any enrollment is touched, so an
 *    interruption can be diagnosed and re-applied
 *  - new enrollments are idempotent (a student never gets two enrollments in
 *    the same academic year)
 *  - historical enrollments are closed, never deleted
 */
export async function applyYearEnd(
  db: SchoolDatabase,
  input: YearEndInput,
): Promise<{ runId: string; summary: YearEndSummary }> {
  const year = db.list('academicYears').find((item) => item.id === input.academicYearId);
  if (!year) throw new AppError('Academic year not found.', 'NOT_FOUND');
  if (input.decisions.length === 0) throw new AppError('No decisions to apply.', 'VALIDATION');

  const existing = db
    .list('yearEndRuns')
    .find((run) => run.academicYearId === input.academicYearId && run.status === 'APPLIED');
  if (existing) {
    throw new AppError('A year-end run has already been applied for this academic year.', 'RULE_VIOLATION');
  }

  const requiresNextYear = input.decisions.some(
    (decision) => decision.outcome === 'PROMOTED' || decision.outcome === 'REPEATING',
  );
  if (requiresNextYear && !input.nextAcademicYearId) {
    throw new AppError('Select the next academic year for promoted students.', 'VALIDATION');
  }
  if (input.nextAcademicYearId === input.academicYearId) {
    throw new AppError('The next academic year must be different.', 'VALIDATION');
  }

  const summary: YearEndSummary = {
    promoted: 0,
    repeating: 0,
    graduated: 0,
    transferred: 0,
    withdrawn: 0,
  };

  const run = await db.repos.yearEndRuns.create({
    academicYearId: input.academicYearId,
    nextAcademicYearId: input.nextAcademicYearId,
    status: 'DRAFT',
    decisionIds: [],
    appliedAt: null,
    summary,
  });

  const decisionIds: string[] = [];
  for (const draft of input.decisions) {
    const created = await db.repos.promotionDecisions.create({
      studentId: draft.studentId,
      fromAcademicYearId: input.academicYearId,
      fromGrade: draft.fromGrade,
      fromClassId: draft.fromClassId,
      toAcademicYearId:
        draft.outcome === 'PROMOTED' || draft.outcome === 'REPEATING'
          ? input.nextAcademicYearId
          : null,
      toGrade: draft.toGrade,
      toClassId: draft.toClassId,
      outcome: draft.outcome,
      note: draft.note,
    });
    decisionIds.push(created.id);
  }
  await db.repos.yearEndRuns.update(run.id, { decisionIds });

  const yearEndDate = year.endDate;
  for (const draft of input.decisions) {
    const student = db.list('students').find((item) => item.id === draft.studentId);
    if (!student) continue;
    const currentEnrollment = db
      .list('studentEnrollments')
      .find(
        (item) =>
          item.studentId === draft.studentId &&
          item.academicYearId === input.academicYearId &&
          item.status === 'ACTIVE',
      );

    if (currentEnrollment) {
      await db.repos.studentEnrollments.update(currentEnrollment.id, {
        status:
          draft.outcome === 'TRANSFERRED'
            ? 'TRANSFERRED'
            : draft.outcome === 'WITHDRAWN'
              ? 'WITHDRAWN'
              : 'COMPLETED',
        endedAt: yearEndDate,
        outcome: draft.outcome,
      });
    }

    if (draft.outcome === 'PROMOTED' || draft.outcome === 'REPEATING') {
      const alreadyEnrolled = db
        .list('studentEnrollments')
        .find(
          (item) =>
            item.studentId === draft.studentId &&
            item.academicYearId === input.nextAcademicYearId &&
            item.status === 'ACTIVE',
        );
      if (!alreadyEnrolled && input.nextAcademicYearId && draft.toGrade) {
        await db.repos.studentEnrollments.create({
          studentId: draft.studentId,
          academicYearId: input.nextAcademicYearId,
          gradeNumber: draft.toGrade,
          classId: draft.toClassId,
          status: 'ACTIVE',
          enrolledAt: yearEndDate,
          endedAt: null,
          outcome: null,
          notes: `Created by year-end promotion from ${year.label}.`,
        });
      }
      await db.repos.students.update(draft.studentId, { status: 'ACTIVE' });
      if (draft.outcome === 'PROMOTED') summary.promoted += 1;
      else summary.repeating += 1;
    } else if (draft.outcome === 'GRADUATED') {
      await db.repos.students.update(draft.studentId, { status: 'GRADUATED' });
      summary.graduated += 1;
    } else if (draft.outcome === 'TRANSFERRED') {
      await db.repos.students.update(draft.studentId, { status: 'TRANSFERRED' });
      summary.transferred += 1;
    } else {
      await db.repos.students.update(draft.studentId, { status: 'WITHDRAWN' });
      summary.withdrawn += 1;
    }
  }

  await db.repos.yearEndRuns.update(run.id, {
    status: 'APPLIED',
    appliedAt: new Date().toISOString(),
    summary,
  });
  await db.repos.academicYears.update(year.id, { status: 'CLOSED' });

  if (input.nextAcademicYearId) {
    const next = db.list('academicYears').find((item) => item.id === input.nextAcademicYearId);
    if (next) await db.repos.academicYears.update(next.id, { status: 'ACTIVE' });
    const school = db.school();
    if (school) await db.repos.school.update(school.id, { currentAcademicYearId: input.nextAcademicYearId });
  }

  return { runId: run.id, summary };
}

export function yearEndRunsFor(db: SchoolDatabase, academicYearId: string): EntityOf<'yearEndRuns'>[] {
  return db.list('yearEndRuns').filter((run) => run.academicYearId === academicYearId);
}
