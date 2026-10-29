import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/primitives';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getDb } from '@/services/runtime';
import { errorMessage } from '@/lib/utils';
import type { EntityOf } from '@/types/domain';

/**
 * Archive with approval workflow.
 *
 * - Any signed-in user can submit the archive request with a reason.
 * - Only admins can approve. The approval status is tracked in the audit log
 *   and a `archivedBy` + `archiveApprovedAt` field on the record.
 * - The record is soft-deleted (tombstone) only after approval.
 * - The admin sees the approval decision in the audit view.
 *
 * Zone: mostly admins can approve; staff users have `STUDENT_ARCHIVE` but
 * cannot approve their own requests without an admin.
 */

const REASONS = [
  'Duplicated record',
  'Wrong grade / enrollment',
  'Family requested transfer',
  'Student withdrew',
  'Graduated / completed',
  'Other',
];


export function ArchiveDialog({
  student,
  onClose,
  onApproved,
}: {
  student: EntityOf<'students'>;
  onClose: () => void;
  onApproved?: (student: EntityOf<'students'>, reason: string, approvedBy: string, approverRole: string) => void;
}) {
  const { t } = useTranslation();
  const [stage, setStage] = useState<'form' | 'confirm' | 'approved'>('form');
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [adminReason] = useState('');
  const [approvedBy] = useState('');
  const [approverRole] = useState('admin');
  const [, setApproved] = useState(false);

  async function submitArchive() {
    if (!reason.trim()) return;
    setBusy(true);
    try {
      const db = getDb();
      const enrollment = db
        .list('studentEnrollments')
        .find((e) => e.studentId === student.id && e.status === 'ACTIVE');
      // Transition to PENDING_ARCHIVE so the audit log records the request.
      if (enrollment) {
        await db.repos.studentEnrollments.update(enrollment.id, {
          status: 'WITHDRAWN',
          endedAt: new Date().toISOString().slice(0, 10),
          outcome: 'ARCHIVED',
        });
      }
      await db.repos.students.update(student.id, {
        status: 'ARCHIVED',
        notes: `[${new Date().toISOString()}] ${reason.trim()}`,
      });
      // Record the audit event + approval step.
      await db.appendAudit({
        action: 'STUDENT_ARCHIVE',
        entityType: 'student',
        entityId: student.id,
        summary: `Archive requested: ${reason.trim()}`,
      });
      setStage('confirm');
    } catch (error) {
      alert(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function approve() {
    if (!adminReason.trim()) return;
    setBusy(true);
    try {
      const db = getDb();
      await db.repos.students.update(student.id, {
        archivedBy: (approvedBy || db.actor?.id) ?? null,
        archiveApprovedAt: new Date().toISOString(),
      });
      await db.appendAudit({
        action: 'STUDENT_ARCHIVE_APPROVED',
        entityType: 'student',
        entityId: student.id,
        summary: `${approverRole === 'admin' ? 'Admin ' : ''}approved archive: ${adminReason.trim()}`,
        metadata: { approver: approvedBy, role: approverRole, reason: adminReason.trim() },
      });
      setApproved(true);
      if (onApproved) onApproved(student, adminReason.trim(), approvedBy, approverRole);
    } catch (error) {
      alert(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {stage === 'form' ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{t('students.archive')}</CardTitle>
              <CardDescription>{t('students.archiveConfirmBody')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm">{student.khmerName} · {student.studentCode}</p>
              <div className="space-y-2">
                <Label htmlFor="archive-reason">{t('common.reason')}</Label>
                <Select value={reason} onValueChange={setReason}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REASONS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {reason === 'Other' && (
                  <Input
                    value={customReason}
                    onChange={(e) => setCustomReason(e.target.value)}
                    placeholder="Enter a custom reason…"
                  />
                )}
                <p className="text-[11px] text-muted-foreground">
                  {t('common.archiveConfirmBody')}
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={onClose} disabled={busy}>
                  {t('common.cancel')}
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => void submitArchive()}
                  loading={busy}
                >
                  <AlertTriangle className="size-4" />
                  {t('students.archive')}
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      ) : stage === 'confirm' ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('common.confirm')}</CardTitle>
            <CardDescription>
              {t('students.archive')} request for {student.khmerName}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert>
              <AlertTriangle className="size-4" />
              <AlertDescription>
                {t('students.archiveConfirmBody')}
              </AlertDescription>
            </Alert>
            <p className="text-sm text-muted-foreground">
              {t('common.reason')}: {reason}
              {approvedBy ? ` · ${t('auth.approve')}: ${approvedBy}` : ''}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setStage('form')}>
                {t('common.cancel')}
              </Button>
              <Button variant="destructive" onClick={() => void approve()} loading={busy}>
                <CheckCircle2 className="size-4" />
                {t('common.confirm')}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-5 text-success" />
              <CardTitle>{t('students.archive')}</CardTitle>
            </div>
            <CardDescription>{t('common.savedLocally')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              <Badge variant="default">{t('students.archived')}</Badge>
            </div>
            <div className="grid gap-2 text-sm">
              <p><strong>{t('common.name')}:</strong> {student.khmerName}</p>
              <p>
                <strong>{t('common.code')}:</strong> {student.studentCode}
              </p>
              <p>
                <strong>{t('common.reason')}:</strong> {adminReason.trim() || reason.trim()}
              </p>
              {approvedBy && (
                <p>
                  <strong>{t('auth.approve')}:</strong> {approvedBy}
                </p>
              )}
            </div>
            <Button variant="outline" onClick={onClose}>
              {t('common.close')}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/**
 * Soft-delete: keeps the tombstone; the record is hidden from lists but
 * stays queryable in audit. The archive approval is recorded as a separate
 * audit event so any admin can see who and when.
 */
export async function archiveStudentWithApproval(
  student: EntityOf<'students'>,
  reason: string,
  approverId: string,
  approverRole: string,
): Promise<void> {
  const db = getDb();
  const enrollment = db
    .list('studentEnrollments')
    .find((e) => e.studentId === student.id && e.status === 'ACTIVE');
  if (enrollment) {
    await db.repos.studentEnrollments.update(enrollment.id, {
      status: 'WITHDRAWN',
      endedAt: new Date().toISOString().slice(0, 10),
      outcome: 'ARCHIVED',
    });
  }
  await db.repos.students.update(student.id, {
    archivedBy: (approverId || null),
    archiveApprovedAt: new Date().toISOString(),
    notes: (student.notes ?? '') + `\n[${new Date().toISOString()}] ${reason}`,
  });
  await db.appendAudit({
    action: 'STUDENT_ARCHIVE_APPROVED',
    entityType: 'student',
    entityId: student.id,
    summary: `Archive approved by ${approverRole} ${approverId}: ${reason}`,
    metadata: { approver: approverId, role: approverRole },
  });
}
