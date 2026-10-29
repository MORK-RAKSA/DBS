import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { Briefcase, Calendar, Eye, Mail, MapPin, Phone, UserCheck, Users } from 'lucide-react';
import { DataTable } from '@/components/data/data-table';
import { StatusBadge } from '@/components/data/status-badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/primitives';
import { useCollection } from '@/hooks/use-data';
import { formatDate } from '@/lib/date';
import type { EntityOf } from '@/types/domain';

export function StaffViewTab() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const staff = useCollection('staff');
  const [selectedStaff, setSelectedStaff] = useState<EntityOf<'staff'> | null>(null);

  const activeStaffCount = useMemo(
    () => staff.filter((s) => s.employmentStatus === 'ACTIVE').length,
    [staff],
  );

  const departmentsCount = useMemo(() => {
    const depts = new Set(staff.map((s) => s.department).filter(Boolean));
    return depts.size;
  }, [staff]);

  const columns = useMemo<ColumnDef<EntityOf<'staff'>, unknown>[]>(
    () => [
      {
        id: 'name',
        header: t('common.name'),
        accessorFn: (member) => `${member.khmerName} ${member.englishName}`,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => setSelectedStaff(row.original)}
            className="text-left group cursor-pointer"
          >
            <p className="font-medium group-hover:text-primary transition-colors">{row.original.khmerName}</p>
            <p className="text-xs text-muted-foreground">{row.original.englishName || '—'}</p>
          </button>
        ),
      },
      {
        accessorKey: 'staffCode',
        header: t('staff.code'),
        cell: ({ row }) => <span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded">{row.original.staffCode}</span>,
      },
      { accessorKey: 'jobTitle', header: t('staff.jobTitle') },
      {
        accessorKey: 'department',
        header: t('staff.department'),
        cell: ({ row }) => row.original.department || '—',
      },
      {
        accessorKey: 'phone',
        header: t('common.phone'),
        cell: ({ row }) => row.original.phone || '—',
      },
      {
        accessorKey: 'joiningDate',
        header: t('teachers.joiningDate'),
        cell: ({ row }) => formatDate(row.original.joiningDate, language),
      },
      {
        accessorKey: 'employmentStatus',
        header: t('common.status'),
        cell: ({ row }) => <StatusBadge status={row.original.employmentStatus} />,
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setSelectedStaff(row.original)}
              aria-label={t('common.view') || 'View Details'}
            >
              <Eye className="size-4" />
            </Button>
          </div>
        ),
      },
    ],
    [t, language],
  );

  return (
    <div className="space-y-4">
      {/* Informational banner and quick stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border bg-card p-3.5 flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Users className="size-5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t('nav.staff')}</p>
            <p className="text-lg font-bold">{staff.length}</p>
          </div>
        </div>
        <div className="rounded-xl border bg-card p-3.5 flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <UserCheck className="size-5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t('status.ACTIVE')}</p>
            <p className="text-lg font-bold">{activeStaffCount}</p>
          </div>
        </div>
        <div className="rounded-xl border bg-card p-3.5 flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
            <Briefcase className="size-5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t('staff.department')}</p>
            <p className="text-lg font-bold">{departmentsCount}</p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-sm">{t('staff.title')}</h3>
            <p className="text-xs text-muted-foreground">{t('staff.subtitle')}</p>
          </div>
          <Badge variant="outline" className="text-xs font-normal">
            {t('common.viewOnly') || 'Read-Only View'}
          </Badge>
        </div>

        <DataTable
          data={staff}
          columns={columns}
          getRowId={(member) => member.id}
          searchPlaceholder={t('common.searchPlaceholder')}
          emptyTitle={t('common.noData')}
        />
      </div>

      {/* Read-Only Staff Member Detail Dialog */}
      <Dialog open={Boolean(selectedStaff)} onOpenChange={(val) => !val && setSelectedStaff(null)}>
        {selectedStaff ? (
          <DialogContent wide>
            <DialogHeader>
              <div className="flex items-center justify-between gap-4">
                <DialogTitle className="text-base font-bold">
                  {t('staff.title')} · {selectedStaff.khmerName}
                </DialogTitle>
                <StatusBadge status={selectedStaff.employmentStatus} />
              </div>
            </DialogHeader>

            <div className="space-y-4 max-h-[72vh] overflow-y-auto pr-1 scrollbar-thin">
              {/* Header profile banner */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 rounded-xl border bg-muted/20 p-4">
                <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary/15 text-lg font-bold text-primary">
                  {(selectedStaff.khmerName || '?')[0]}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <h2 className="text-lg font-bold truncate">{selectedStaff.khmerName}</h2>
                  <p className="text-sm text-muted-foreground truncate">{selectedStaff.englishName || '—'}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-muted-foreground">
                    <span className="font-mono bg-muted px-1.5 py-0.5 rounded font-medium text-foreground">
                      {selectedStaff.staffCode}
                    </span>
                    <span className="flex items-center gap-1">
                      <Briefcase className="size-3" /> {selectedStaff.jobTitle}
                    </span>
                    {selectedStaff.department ? (
                      <span className="bg-primary/10 text-primary px-1.5 py-0.5 rounded text-[11px] font-medium">
                        {selectedStaff.department}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Information Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border p-3 bg-card space-y-1">
                  <p className="text-xs text-muted-foreground">{t('common.gender')}</p>
                  <p className="font-medium">{t(`genders.${selectedStaff.gender}`)}</p>
                </div>
                <div className="rounded-lg border p-3 bg-card space-y-1">
                  <p className="text-xs text-muted-foreground">{t('common.dateOfBirth')}</p>
                  <p className="font-medium">
                    {selectedStaff.dateOfBirth ? formatDate(selectedStaff.dateOfBirth, language) : '—'}
                  </p>
                </div>
                <div className="rounded-lg border p-3 bg-card space-y-1">
                  <p className="text-xs text-muted-foreground">{t('common.phone')}</p>
                  <p className="font-medium flex items-center gap-1.5">
                    <Phone className="size-3.5 text-muted-foreground" />
                    {selectedStaff.phone || '—'}
                  </p>
                </div>
                <div className="rounded-lg border p-3 bg-card space-y-1">
                  <p className="text-xs text-muted-foreground">{t('common.email')}</p>
                  <p className="font-medium flex items-center gap-1.5">
                    <Mail className="size-3.5 text-muted-foreground" />
                    {selectedStaff.email || '—'}
                  </p>
                </div>
                <div className="rounded-lg border p-3 bg-card space-y-1">
                  <p className="text-xs text-muted-foreground">{t('teachers.joiningDate')}</p>
                  <p className="font-medium flex items-center gap-1.5">
                    <Calendar className="size-3.5 text-muted-foreground" />
                    {formatDate(selectedStaff.joiningDate, language)}
                  </p>
                </div>
                <div className="rounded-lg border p-3 bg-card space-y-1">
                  <p className="text-xs text-muted-foreground">{t('common.status')}</p>
                  <p className="font-medium">{t(`status.${selectedStaff.employmentStatus}`)}</p>
                </div>
              </div>

              {/* Responsibilities */}
              {selectedStaff.responsibilities && selectedStaff.responsibilities.length > 0 ? (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase text-muted-foreground">
                    {t('staff.responsibilities')}
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedStaff.responsibilities.map((resp, i) => (
                      <Badge key={i} variant="secondary" className="px-2.5 py-1 text-xs">
                        {resp}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Address */}
              {selectedStaff.address?.provinceCode ? (
                <div className="rounded-lg border p-3 bg-card space-y-1">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <MapPin className="size-3.5" />
                    {t('common.address')}
                  </p>
                  <p className="text-sm font-medium">
                    {[
                      selectedStaff.address.snapshot.villageKm,
                      selectedStaff.address.snapshot.communeKm,
                      selectedStaff.address.snapshot.districtKm,
                      selectedStaff.address.snapshot.provinceKm,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </div>
              ) : null}

              {/* Notes */}
              {selectedStaff.notes ? (
                <div className="rounded-lg border p-3 bg-card space-y-1">
                  <p className="text-xs text-muted-foreground">{t('common.notes')}</p>
                  <p className="text-xs leading-relaxed whitespace-pre-wrap">{selectedStaff.notes}</p>
                </div>
              ) : null}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setSelectedStaff(null)}>
                {t('common.close')}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}
