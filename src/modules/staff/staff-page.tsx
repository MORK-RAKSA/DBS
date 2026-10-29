import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import { FileSpreadsheet, Pencil, Plus, UploadCloud } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/data/data-table';
import { StatusBadge } from '@/components/data/status-badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { exportStaffXlsx, saveExportToDrive } from '@/services/exports/export';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Field, FormGrid } from '@/components/forms/field';
import { FormCard, RecordFormLayout } from '@/components/forms/record-form-layout';
import { AddressFields } from '@/components/forms/address-fields';
import { useCollection } from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { emptyAddress } from '@/data/cambodia';
import { getDb, getStore } from '@/services/runtime';
import { errorMessage } from '@/lib/utils';
import { loadStaffConfig, DEFAULT_POSITIONS } from '@/services/staff-config';
import type { CambodiaAddress, EmploymentStatus, EntityOf, Gender } from '@/types/domain';

export function StaffPage() {
  const { t } = useTranslation();
  const staff = useCollection('staff');
  const { can } = usePermissions();
  const navigate = useNavigate();
  const [exporting, setExporting] = useState(false);

  async function handleExport(target: 'download' | 'drive') {
    setExporting(true);
    try {
      const db = getDb();
      const res = exportStaffXlsx(db, { autoDownload: target === 'download' });
      if (target === 'drive') {
        await saveExportToDrive('attachments', res.fileName, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', res.uint8Array);
        toast.success(t('reports.exported') + ' (Google Drive / attachments)');
      } else {
        toast.success(t('reports.exported'));
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setExporting(false);
    }
  }

  const columns = useMemo<ColumnDef<EntityOf<'staff'>, unknown>[]>(
    () => [
      {
        id: 'name',
        header: t('common.name'),
        accessorFn: (member) => `${member.khmerName} ${member.englishName}`,
        cell: ({ row }) => (
          <div>
            <p className="font-medium">{row.original.khmerName}</p>
            <p className="text-xs text-muted-foreground">{row.original.englishName || '—'}</p>
          </div>
        ),
      },
      { accessorKey: 'staffCode', header: t('staff.code') },
      { accessorKey: 'jobTitle', header: t('staff.jobTitle') },
      { accessorKey: 'department', header: t('staff.department') },
      { accessorKey: 'phone', header: t('common.phone') },
      {
        accessorKey: 'employmentStatus',
        header: t('common.status'),
        cell: ({ row }) => <StatusBadge status={row.original.employmentStatus} />,
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: ({ row }) =>
          can('STAFF_UPDATE') ? (
            <div className="flex justify-end">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => {
                  navigate(`/staff/${row.original.id}/edit`);
                }}
                aria-label={t('common.edit')}
              >
                <Pencil className="size-4" />
              </Button>
            </div>
          ) : null,
      },
    ],
    [t, can, navigate],
  );

  return (
    <div>
      <PageHeader
        title={t('staff.title')}
        subtitle={t('staff.subtitle')}
        actions={
          <div className="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" loading={exporting}>
                  <FileSpreadsheet className="size-4" />
                  {t('common.export')}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => void handleExport('download')}>
                  <FileSpreadsheet className="size-4" />
                  {t('reports.exportXlsx')} (.xlsx)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void handleExport('drive')}>
                  <UploadCloud className="size-4" />
                  Save to Google Drive
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {can('STAFF_CREATE') ? (
              <Button
                onClick={() => {
                  navigate('/staff/new');
                }}
              >
                <Plus className="size-4" />
                {t('staff.add')}
              </Button>
            ) : null}
          </div>
        }
      />
      <DataTable
        data={staff}
        columns={columns}
        getRowId={(member) => member.id}
        searchPlaceholder={t('common.searchPlaceholder')}
        emptyTitle={t('common.noData')}
      />
      <p className="mt-3 text-xs text-muted-foreground">{t('staff.loginNote')}</p>
    </div>
  );
}

function StaffForm({ member, onClose }: { member: EntityOf<'staff'> | null; onClose: () => void }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    staffCode: member?.staffCode ?? '',
    khmerName: member?.khmerName ?? '',
    englishName: member?.englishName ?? '',
    gender: (member?.gender ?? 'FEMALE') as Gender,
    dateOfBirth: member?.dateOfBirth ?? '',
    phone: member?.phone ?? '',
    email: member?.email ?? '',
    jobTitle: member?.jobTitle ?? '',
    department: member?.department ?? '',
    employmentStatus: (member?.employmentStatus ?? 'ACTIVE') as EmploymentStatus,
    joiningDate: member?.joiningDate ?? new Date().toISOString().slice(0, 10),
    responsibilities: (member?.responsibilities ?? []).join(', '),
    address: (member?.address ?? emptyAddress()) as CambodiaAddress,
    notes: member?.notes ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [positions, setPositions] = useState<typeof DEFAULT_POSITIONS | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const config = await loadStaffConfig(getStore());
        setPositions(config.positions);
      } catch {
        setPositions(DEFAULT_POSITIONS);
      }
    })();
  }, []);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const db = getDb();
      const payload = {
        staffCode:
          form.staffCode.trim() ||
          member?.staffCode ||
          `S-${String(db.list('staff').length + 1).padStart(4, '0')}`,
        khmerName: form.khmerName,
        englishName: form.englishName,
        gender: form.gender,
        dateOfBirth: form.dateOfBirth || null,
        phone: form.phone,
        email: form.email,
        jobTitle: form.jobTitle,
        department: form.department,
        employmentStatus: form.employmentStatus,
        joiningDate: form.joiningDate,
        responsibilities: form.responsibilities
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
        address: form.address,
        notes: form.notes,
      };
      if (member) await db.repos.staff.update(member.id, payload);
      else await db.repos.staff.create({ ...payload, photoFileId: null });
      toast.success(t('common.savedLocally'));
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormCard className="space-y-5">
      <div className="space-y-4">
        <FormGrid columns={3}>
          <Field label={t('staff.code')} hint="Auto if blank">
            <Input value={form.staffCode} onChange={(event) => setForm({ ...form, staffCode: event.target.value })} />
          </Field>
          <Field label={t('staff.khmerName')} required>
            <Input value={form.khmerName} onChange={(event) => setForm({ ...form, khmerName: event.target.value })} autoFocus />
          </Field>
          <Field label={t('staff.englishName')}>
            <Input value={form.englishName} onChange={(event) => setForm({ ...form, englishName: event.target.value })} />
          </Field>
          <Field label={t('staff.jobTitle')} required>
            
                <Select value={form.jobTitle} onValueChange={(jobTitle) => setForm({ ...form, jobTitle })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {positions?.map((position) => (
                      <SelectItem key={position.id} value={position.nameEn}>
                        {position.nameKm} ({position.department})
                      </SelectItem>
                    ))}
                    <SelectItem value="OTHER">{t('common.other')}</SelectItem>
                  </SelectContent>
                </Select>
          </Field>
          <Field label={t('staff.department')}>
            <Input value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} />
          </Field>
          <Field label={t('common.gender')}>
            <Select value={form.gender} onValueChange={(value) => setForm({ ...form, gender: value as Gender })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(['MALE', 'FEMALE', 'OTHER'] as const).map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`genders.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('common.dateOfBirth')}>
            <Input type="date" value={form.dateOfBirth} onChange={(event) => setForm({ ...form, dateOfBirth: event.target.value })} />
          </Field>
          <Field label={t('common.phone')}>
            <Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
          </Field>
          <Field label={t('common.email')}>
            <Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </Field>
          <Field label={t('teachers.joiningDate')}>
            <Input type="date" value={form.joiningDate} onChange={(event) => setForm({ ...form, joiningDate: event.target.value })} />
          </Field>
          <Field label={t('common.status')}>
            <Select
              value={form.employmentStatus}
              onValueChange={(value) => setForm({ ...form, employmentStatus: value as EmploymentStatus })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(['ACTIVE', 'ON_LEAVE', 'RESIGNED', 'RETIRED'] as const).map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`status.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('staff.responsibilities')} hint="Comma separated">
            <Input value={form.responsibilities} onChange={(event) => setForm({ ...form, responsibilities: event.target.value })} />
          </Field>
        </FormGrid>
        <AddressFields value={form.address} onChange={(address) => setForm({ ...form, address })} />
        <Field label={t('common.notes')}>
          <Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} rows={2} />
        </Field>
        {error ? <p className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive">{error}</p> : null}
      </div>
      <div className="-mx-5 -mb-6 flex flex-col-reverse items-stretch gap-2 border-t bg-card/95 px-5 py-3 backdrop-blur sm:-mx-6 sm:flex-row sm:items-center sm:justify-end sm:px-6">
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button onClick={submit} loading={busy} disabled={!form.khmerName.trim() || !form.jobTitle.trim()}>
          {t('common.save')}
        </Button>
      </div>
    </FormCard>
  );
}

export function StaffFormPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const staff = useCollection('staff');
  const member = id ? staff.find((item) => item.id === id) ?? null : null;
  const editing = Boolean(id);

  return (
    <RecordFormLayout
      backTo="/staff"
      backLabel={t('common.back')}
      title={editing ? t('staff.edit') : t('staff.add')}
      description={t('staff.subtitle')}
    >
      <StaffForm member={member} onClose={() => navigate('/staff')} />
    </RecordFormLayout>
  );
}
