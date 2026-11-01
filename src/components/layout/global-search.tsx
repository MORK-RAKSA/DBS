import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GraduationCap, Search, UserCog, Users } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/primitives';
import { getDbOrNull } from '@/services/runtime';
import { useAppStore } from '@/stores/app-store';
import { gradeLabel, classLabel } from '@/lib/school-labels';

interface Result {
  id: string;
  label: string;
  hint: string;
  to: string;
  icon: typeof Users;
  badge?: string;
}

export function GlobalSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const dbVersion = useAppStore((state) => state.dbVersion);
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const results = useMemo<Result[]>(() => {
    const db = getDbOrNull();
    const needle = query.trim().toLowerCase();
    if (!db || needle.length < 2) return [];
    const matches = (text: string) => text.toLowerCase().includes(needle);
    const found: Result[] = [];

    const school = db.school();
    const currentYearId = school?.currentAcademicYearId;
    const enrollments = db.list('studentEnrollments');
    const classes = db.list('classes');
    const classMap = new Map(classes.map((c) => [c.id, c]));

    // Pre-resolve active enrollment by student
    const studentEnrollmentMap = new Map<string, (typeof enrollments)[number]>();
    for (const enrollment of enrollments) {
      if (enrollment.deleted) continue;
      const existing = studentEnrollmentMap.get(enrollment.studentId);
      if (!existing) {
        studentEnrollmentMap.set(enrollment.studentId, enrollment);
      } else {
        const isCurrentYear = enrollment.academicYearId === currentYearId;
        const existingIsCurrentYear = existing.academicYearId === currentYearId;
        if (isCurrentYear && !existingIsCurrentYear) {
          studentEnrollmentMap.set(enrollment.studentId, enrollment);
        } else if (isCurrentYear === existingIsCurrentYear) {
          if (enrollment.status === 'ACTIVE' && existing.status !== 'ACTIVE') {
            studentEnrollmentMap.set(enrollment.studentId, enrollment);
          } else if (
            enrollment.status === existing.status &&
            enrollment.enrolledAt > existing.enrolledAt
          ) {
            studentEnrollmentMap.set(enrollment.studentId, enrollment);
          }
        }
      }
    }

    for (const student of db.list('students')) {
      if (student.deleted) continue;
      const enrollment = studentEnrollmentMap.get(student.id);
      const gradeText = enrollment ? gradeLabel(enrollment.gradeNumber, language) : '';
      const cls = enrollment?.classId ? classMap.get(enrollment.classId) : null;
      const classText = cls ? classLabel(cls, language) : '';
      const classBadge = cls ? `${gradeText} · ${classText}` : gradeText;

      if (
        matches(student.khmerName) ||
        matches(student.englishName) ||
        matches(student.studentCode) ||
        (gradeText && matches(gradeText)) ||
        (classText && matches(classText)) ||
        (cls && matches(cls.label))
      ) {
        const hintParts = [student.studentCode];
        if (student.englishName) hintParts.push(student.englishName);
        if (classBadge) hintParts.push(classBadge);

        found.push({
          id: student.id,
          label: student.khmerName,
          hint: hintParts.join(' · '),
          badge: classBadge,
          to: `/students/${student.id}`,
          icon: Users,
        });
      }
    }
    for (const teacher of db.list('teachers')) {
      if (teacher.deleted) continue;
      if (matches(teacher.khmerName) || matches(teacher.englishName) || matches(teacher.teacherCode)) {
        const hintParts = [teacher.teacherCode];
        if (teacher.englishName) hintParts.push(teacher.englishName);

        found.push({
          id: teacher.id,
          label: teacher.khmerName,
          hint: hintParts.join(' · '),
          badge: t('nav.teachers'),
          to: `/teachers?highlight=${teacher.id}`,
          icon: GraduationCap,
        });
      }
    }
    for (const member of db.list('staff')) {
      if (member.deleted) continue;
      if (matches(member.khmerName) || matches(member.englishName) || matches(member.staffCode)) {
        const hintParts = [member.staffCode];
        if (member.englishName) hintParts.push(member.englishName);

        found.push({
          id: member.id,
          label: member.khmerName,
          hint: hintParts.join(' · '),
          badge: t('nav.staff'),
          to: `/settings?tab=staff`,
          icon: UserCog,
        });
      }
    }
    return found.slice(0, 20);
    // Recompute when local data changes, not only when the query changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, t, dbVersion, language]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-0 overflow-hidden shadow-2xl">
        <DialogTitle className="sr-only">{t('common.search')}</DialogTitle>
        <div className="flex items-center gap-2 border-b px-4">
          <Search className="size-4 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('students.searchPlaceholder')}
            className="h-12 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
          />
        </div>
        <div className="max-h-[50vh] overflow-y-auto p-2">
          {query.trim().length < 2 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              {t('common.keyboardHint')}
            </p>
          ) : results.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              {t('common.noResults')}
            </p>
          ) : (
            results.map((result) => {
              const Icon = result.icon;
              return (
                <button
                  key={`${result.to}-${result.id}`}
                  type="button"
                  className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left hover:bg-muted"
                  onClick={() => {
                    onOpenChange(false);
                    navigate(result.to);
                  }}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Icon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{result.label}</span>
                      <span className="block truncate text-xs text-muted-foreground">{result.hint}</span>
                    </span>
                  </div>
                  {result.badge ? (
                    <Badge variant="secondary" className="shrink-0 text-[11px] font-normal">
                      {result.badge}
                    </Badge>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
