import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import { CalendarOff, Check, Plus, X } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/data/data-table';
import { StatusBadge } from '@/components/data/status-badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Field, FormGrid } from '@/components/forms/field';
import { useCollection, useStudentRows } from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { getDb } from '@/services/runtime';
import { applyLeaveAttendance } from '@/services/attendance-integration';
import { formatDate } from '@/lib/date';
import { errorMessage } from '@/lib/utils';
import type { EntityOf, LeaveType } from '@/types/domain';

const LEAVE_TYPES: LeaveType[] = ['FAMILY', 'TRAVEL', 'RELIGIOUS', 'MEDICAL', 'EMERGENCY', 'OTHER'];

export function LeavePage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const rows = useStudentRows();
  const requests = useCollection('leaveRequests');
  const { can } = usePermissions();
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(params.get('new') === '1');
  const [decision, setDecision] = useState<{ request: EntityOf<'leaveRequests'>; approve: boolean } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (params.get('new') === '1') {
      setOpen(true);
      setParams({}, { replace: true });
    }
  }, [params, setParams]);

  const studentMap = useMemo(() => new Map(rows.map((row) => [row.student.id, row.student])), [rows]);

  const columns = useMemo<ColumnDef<EntityOf<'leaveRequests'>, unknown>[]>(
    () => [
      {
        id: 'student',
        header: t('leave.student'),
        accessorFn: (request) => studentMap.get(request.studentId)?.khmerName,
        cell: ({ row }) => (
          <div>
            <p className="font-medium">{studentMap.get(row.original.studentId)?.khmerName ?? '—'}</p>
            <p className="text-xs text-muted-foreground">{t(`leave.types.${row.original.leaveType}`)}</p>
          </div>
        ),
      },
      {
        id: 'dates',
        header: t('common.dateRange'),
        accessorFn: (request) => request.startDate,
        cell: ({ row }) => (
          <span className="text-sm">
            {formatDate(row.original.startDate, language)} – {formatDate(row.original.endDate, language)}
          </span>
        ),
      },
      { accessorKey: 'reason', header: t('leave.reason'), cell: ({ row }) => <span className="line-clamp-2 max-w-[240px] text-xs">{row.original.reason}</span> },
      { accessorKey: 'guardianName', header: t('leave.guardianName'), cell: ({ row }) => row.original.guardianName || '—' },
      { accessorKey: 'status', header: t('leave.status'), cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            {can('LEAVE_REQUEST_APPROVE') && row.original.status === 'PENDING' ? (
              <>
                <Button variant="ghost" size="icon-sm" onClick={() => setDecision({ request: row.original, approve: true })} aria-label={t('leave.approve')}>
                  <Check className="size-4 text-success" />
                </Button>
                <Button variant="ghost" size="icon-sm" onClick={() => setDecision({ request: row.original, approve: false })} aria-label={t('leave.reject')}>
                  <X className="size-4 text-destructive" />
                </Button>
              </>
            ) : null}
          </div>
        ),
      },
    ],
    [t, language, studentMap, can],
  );

  async function submitDecision() {
    if (!decision) return;
    setBusy(true);
    try {
      const db = getDb();
      const { request, approve } = decision;
      const updated = await db.repos.leaveRequests.update(request.id, {
        status: approve ? 'APPROVED' : 'REJECTED',
        history: [
          ...request.history,
          {
            at: new Date().toISOString(),
            by: db.actor?.email ?? 'system',
            action: approve ? 'APPROVED' : 'REJECTED',
            note,
          },
        ].slice(-50),
      });
      if (approve) {
        const result = await applyLeaveAttendance(db, updated);
        toast.success(t('leave.attendanceApplied', { count: result.written }));
        if (result.errors.length > 0) toast.warning(result.errors[0]!);
      } else {
        toast.success(t('common.savedLocally'));
      }
      setDecision(null);
      setNote('');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title={t('leave.title')}
        subtitle={t('leave.subtitle')}
        actions={
          can('LEAVE_REQUEST_CREATE') ? (
            <Button onClick={() => setOpen(true)}>
              <Plus className="size-4" />
              {t('leave.add')}
            </Button>
          ) : null
        }
      />
      <DataTable
        data={requests}
        columns={columns}
        getRowId={(request) => request.id}
        searchPlaceholder={t('common.searchPlaceholder')}
        emptyTitle={t('leave.noRequests')}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        {open ? <LeaveForm onClose={() => setOpen(false)} /> : null}
      </Dialog>

      <Dialog open={Boolean(decision)} onOpenChange={(value) => !value && setDecision(null)}>
        {decision ? (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{decision.approve ? t('leave.approve') : t('leave.reject')}</DialogTitle>
            </DialogHeader>
            <p className="text-sm">
              {studentMap.get(decision.request.studentId)?.khmerName} ·{' '}
              {formatDate(decision.request.startDate, language)} –{' '}
              {formatDate(decision.request.endDate, language)}
            </p>
            <Field label={t('common.notes')} className="mt-3">
              <Textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} />
            </Field>
            {decision.approve ? (
              <p className="mt-2 text-[11px] text-muted-foreground">{t('leave.attendanceApplied', { count: '' })}</p>
            ) : null}
            <DialogFooter>
              <Button variant="outline" onClick={() => setDecision(null)} disabled={busy}>{t('common.cancel')}</Button>
              <Button
                variant={decision.approve ? 'default' : 'destructive'}
                onClick={submitDecision}
                loading={busy}
              >
                {decision.approve ? t('leave.approve') : t('leave.reject')}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
        <CalendarOff className="size-3.5" />
        {t('leave.subtitle')}
      </p>
    </div>
  );
}

function LeaveForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const rows = useStudentRows();
  const [studentId, setStudentId] = useState('');
  const [leaveType, setLeaveType] = useState<LeaveType>('FAMILY');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const db = getDb();
      await db.repos.leaveRequests.create({
        studentId,
        leaveType,
        startDate,
        endDate,
        reason,
        guardianName,
        guardianPhone,
        attachmentFileIds: [],
        status: 'PENDING',
        history: [
          {
            at: new Date().toISOString(),
            by: db.actor?.email ?? 'system',
            action: 'CREATED',
            note: '',
          },
        ],
        linkedAttendanceIds: [],
      });
      toast.success(t('common.savedLocally'));
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{t('leave.add')}</DialogTitle>
      </DialogHeader>
      <div className="space-y-4">
        <FormGrid>
          <Field label={t('leave.student')} required>
            <Select value={studentId} onValueChange={setStudentId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {rows.map((row) => (
                  <SelectItem key={row.student.id} value={row.student.id}>
                    {row.student.khmerName} · {row.student.studentCode}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('leave.type')}>
            <Select value={leaveType} onValueChange={(value) => setLeaveType(value as LeaveType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {LEAVE_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>{t(`leave.types.${type}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('leave.startDate')} required>
            <Input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          </Field>
          <Field label={t('leave.endDate')} required>
            <Input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
          </Field>
          <Field label={t('leave.guardianName')}>
            <Input value={guardianName} onChange={(event) => setGuardianName(event.target.value)} />
          </Field>
          <Field label={t('leave.guardianPhone')}>
            <Input value={guardianPhone} onChange={(event) => setGuardianPhone(event.target.value)} />
          </Field>
        </FormGrid>
        <Field label={t('leave.reason')} required>
          <Textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={3} />
        </Field>
        <p className="text-[11px] text-muted-foreground">{t('leave.attendanceApplied', { count: '' })}</p>
        {error ? <p className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">{error}</p> : null}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
        <Button onClick={submit} loading={busy} disabled={!studentId || !reason.trim() || endDate < startDate}>
          {t('common.save')}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
