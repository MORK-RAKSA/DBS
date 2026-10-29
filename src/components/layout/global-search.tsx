import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GraduationCap, Search, UserCog, Users } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { getDbOrNull } from '@/services/runtime';
import { useAppStore } from '@/stores/app-store';

interface Result {
  id: string;
  label: string;
  hint: string;
  to: string;
  icon: typeof Users;
}

export function GlobalSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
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
    for (const student of db.list('students')) {
      if (student.deleted) continue;
      if (
        matches(student.khmerName) ||
        matches(student.englishName) ||
        matches(student.studentCode)
      ) {
        found.push({
          id: student.id,
          label: student.khmerName,
          hint: `${student.studentCode} · ${student.englishName}`,
          to: `/students/${student.id}`,
          icon: Users,
        });
      }
    }
    for (const teacher of db.list('teachers')) {
      if (teacher.deleted) continue;
      if (matches(teacher.khmerName) || matches(teacher.englishName) || matches(teacher.teacherCode)) {
        found.push({
          id: teacher.id,
          label: teacher.khmerName,
          hint: `${teacher.teacherCode} · ${t('nav.teachers')}`,
          to: `/teachers?highlight=${teacher.id}`,
          icon: GraduationCap,
        });
      }
    }
    for (const member of db.list('staff')) {
      if (member.deleted) continue;
      if (matches(member.khmerName) || matches(member.englishName) || matches(member.staffCode)) {
        found.push({
          id: member.id,
          label: member.khmerName,
          hint: `${member.staffCode} · ${t('nav.staff')}`,
          to: `/settings?tab=staff`,
          icon: UserCog,
        });
      }
    }
    return found.slice(0, 20);
    // Recompute when local data changes, not only when the query changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, t, dbVersion]);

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
                  className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-muted"
                  onClick={() => {
                    onOpenChange(false);
                    navigate(result.to);
                  }}
                >
                  <Icon className="size-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{result.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{result.hint}</span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
