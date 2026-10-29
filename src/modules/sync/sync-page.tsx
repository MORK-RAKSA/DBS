import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, Cloud, CloudOff, Folder, HardDrive, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/primitives';
import { EmptyState } from '@/components/feedback/empty-state';
import { useAppStore } from '@/stores/app-store';
import { useSchool, useDbVersion } from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { connectDrive, getDbOrNull, resolveConflict, syncNow } from '@/services/runtime';
import { formatDateTime } from '@/lib/date';
import { cn, errorMessage } from '@/lib/utils';
import type { ConflictRecord } from '@/types/domain';

const SYNC_FOLDERS = [
  'config',
  'users',
  'permissions',
  'students',
  'parents',
  'teachers',
  'staff',
  'grades',
  'classes',
  'subjects',
  'teacher-assignments',
  'homeroom-assignments',
  'schedules',
  'academic-years',
  'school-calendar',
  'vacations',
  'attendance',
  'sick-reports',
  'leave-requests',
  'promotion-history',
  'attachments',
  'sync/events',
  'sync/checkpoints',
  'sync/conflicts',
  'audit-logs',
  'backups',
];

export function SyncPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const school = useSchool();
  const syncState = useAppStore((state) => state.syncState);
  const syncing = useAppStore((state) => state.syncing);
  const online = useAppStore((state) => state.online);
  const driveKind = useAppStore((state) => state.driveKind);
  const conflicts = useAppStore((state) => state.conflicts);
  const { can } = usePermissions();
  const version = useDbVersion();
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<'queue' | 'conflicts' | 'drive'>(
    conflicts.length > 0 ? 'conflicts' : 'queue'
  );

  const outbox = useMemo(() => {
    void version;
    try {
      return getDbOrNull()?.outbox.all() ?? [];
    } catch {
      return [];
    }
  }, [version]);

  async function runSync() {
    setBusy(true);
    try {
      const db = getDbOrNull();
      if (!db) {
        toast.error('The school database is not ready.');
        return;
      }
      for (const op of db.outbox.failed()) {
        await db.outbox.markAttempt(op.opId, {
          status: 'PENDING',
          attempts: 0,
          lastError: '',
          nextAttemptAt: null,
        });
      }
      await syncNow();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function connect() {
    setBusy(true);
    try {
      await connectDrive();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function retryFailed() {
    const db = getDbOrNull();
    if (!db) {
      toast.error('The school database is not ready.');
      return;
    }
    const failed = db.outbox.failed();
    for (const op of failed) {
      await db.outbox.markAttempt(op.opId, {
        status: 'PENDING',
        attempts: 0,
        lastError: '',
        nextAttemptAt: null,
      });
    }
    toast.success(t('sync.retry'));
    await runSync();
  }

  async function discardFailed() {
    const db = getDbOrNull();
    if (!db) return;
    for (const op of db.outbox.failed()) {
      await db.outbox.remove(op.opId);
    }
    await db.saveSyncState({});
    toast.success(t('sync.clearFailed'));
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('sync.title')}
        subtitle={t('sync.subtitle')}
        actions={
          <>
            <Button variant="outline" onClick={connect} loading={busy} disabled={!can('SYNC_MANAGE')}>
              <Cloud className="size-4" />
              {driveKind === 'google' ? t('sync.driveConnected') : t('sync.connectDrive')}
            </Button>
            <Button onClick={runSync} loading={syncing || busy} disabled={!can('SYNC_MANAGE')}>
              <RefreshCw className="size-4" />
              {t('sync.syncNow')}
            </Button>
          </>
        }
      />

      {driveKind === 'local' ? (
        <div className="flex items-start gap-2 rounded-lg border border-info/40 bg-info/10 px-3 py-2 text-xs">
          <HardDrive className="mt-0.5 size-4 shrink-0 text-info" />
          <div>
            <p className="font-medium">{t('sync.testMode')}</p>
            <p className="text-muted-foreground">{t('sync.testModeHint')}</p>
          </div>
        </div>
      ) : null}

      {conflicts.length > 0 ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => setActiveTab('conflicts')}
          onKeyDown={(e) => e.key === 'Enter' && setActiveTab('conflicts')}
          className="flex cursor-pointer items-start justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs transition-colors hover:bg-destructive/15"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-4 shrink-0 text-destructive" />
            <p className="font-medium text-destructive">{t('sync.conflictBanner', { count: conflicts.length })}</p>
          </div>
          <span className="text-[11px] underline underline-offset-2 text-destructive font-medium">Review & Resolve</span>
        </div>
      ) : null}

      {/* Overview Stat Cards - Clickable to switch tabs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={t('sync.lastSync')}
          value={syncState.lastSyncAt ? formatDateTime(syncState.lastSyncAt, language) : t('sync.never')}
          icon={online ? Cloud : CloudOff}
          onClick={() => setActiveTab('drive')}
          active={activeTab === 'drive'}
        />
        <Stat
          label={t('sync.pendingOps')}
          value={String(outbox.length)}
          icon={RefreshCw}
          subtext={outbox.length > 0 ? 'Queued for upload' : 'All changes synced'}
          onClick={() => setActiveTab('queue')}
          active={activeTab === 'queue'}
        />
        <Stat
          label={t('sync.conflicts')}
          value={String(conflicts.length)}
          icon={AlertTriangle}
          tone={conflicts.length ? 'destructive' : undefined}
          subtext={conflicts.length > 0 ? 'Action required' : 'No conflicts'}
          onClick={() => setActiveTab('conflicts')}
          active={activeTab === 'conflicts'}
        />
        <button
          type="button"
          onClick={() => setActiveTab('drive')}
          className={cn(
            'rounded-xl border bg-card p-3.5 text-left shadow-sm transition-all cursor-pointer hover:border-primary/50 hover:shadow',
            activeTab === 'drive' ? 'border-primary ring-1 ring-primary' : 'border-border/80',
          )}
        >
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>{t('sync.networkOnline')}</span>
            {online ? (
              <span className="relative flex size-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500" />
              </span>
            ) : (
              <span className="inline-flex size-2.5 rounded-full bg-slate-400" />
            )}
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className={cn('text-sm font-semibold', online ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground')}>
              {online ? t('sync.networkOnline') : t('sync.networkOffline')}
            </span>
            {syncing && <RefreshCw className="size-3.5 animate-spin text-info" />}
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {online ? (syncing ? t('sync.syncing') : 'Connected to cloud') : 'Offline · local safe'}
          </p>
        </button>
      </div>

      {/* Tabs Interface */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as 'queue' | 'conflicts' | 'drive')}
        className="space-y-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b pb-3">
          <TabsList className="h-10 bg-muted/60 p-1">
            <TabsTrigger
              value="queue"
              className="gap-2 px-3.5 py-1.5 font-medium data-[state=active]:bg-card data-[state=active]:shadow-sm"
            >
              <RefreshCw className={cn('size-3.5', syncing && 'animate-spin text-primary')} />
              <span>{t('sync.queue')}</span>
              {outbox.length > 0 ? (
                <span className="ml-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                  {outbox.length}
                </span>
              ) : null}
            </TabsTrigger>

            <TabsTrigger
              value="conflicts"
              className="gap-2 px-3.5 py-1.5 font-medium data-[state=active]:bg-card data-[state=active]:shadow-sm"
            >
              <AlertTriangle
                className={cn('size-3.5', conflicts.length > 0 ? 'text-destructive' : 'text-muted-foreground')}
              />
              <span>{t('sync.conflictTitle')}</span>
              {conflicts.length > 0 ? (
                <span className="ml-1 rounded-full bg-destructive px-2 py-0.5 text-[10px] font-semibold text-destructive-foreground animate-pulse">
                  {conflicts.length}
                </span>
              ) : null}
            </TabsTrigger>

            <TabsTrigger
              value="drive"
              className="gap-2 px-3.5 py-1.5 font-medium data-[state=active]:bg-card data-[state=active]:shadow-sm"
            >
              <Cloud className="size-3.5 text-muted-foreground" />
              <span>{t('sync.driveAccount')}</span>
            </TabsTrigger>
          </TabsList>

          {activeTab === 'queue' && (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={retryFailed}
                disabled={outbox.every((op) => op.status !== 'FAILED') || !can('SYNC_MANAGE')}
              >
                {t('sync.retry')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={discardFailed}
                disabled={outbox.every((op) => op.status !== 'FAILED') || !can('SYNC_MANAGE')}
              >
                <Trash2 className="size-3.5" />
                {t('sync.clearFailed')}
              </Button>
            </div>
          )}
        </div>

        {/* Tab 1: Queue (ផ្លូវរង់ចាំ) */}
        <TabsContent value="queue" className="mt-0 space-y-3">
          <Card>
            <CardHeader className="flex-row items-center justify-between pb-3">
              <div>
                <CardTitle className="text-sm font-semibold">{t('sync.queue')}</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">{t('sync.localChangesSafe')}</p>
              </div>
              <Badge variant={outbox.length > 0 ? 'warning' : 'outline'}>
                {outbox.length} {outbox.length === 1 ? 'operation' : 'operations'}
              </Badge>
            </CardHeader>
            <CardContent>
              {outbox.length === 0 ? (
                <EmptyState title={t('sync.noQueue')} description={t('sync.localChangesSafe')} />
              ) : (
                <div className="max-h-[460px] overflow-auto rounded-md border">
                  <Table>
                    <TableHeader className="sticky top-0 bg-muted/80 backdrop-blur">
                      <TableRow className="hover:bg-transparent">
                        <TableHead>{t('audit.entity')}</TableHead>
                        <TableHead>{t('audit.action')}</TableHead>
                        <TableHead>{t('common.status')}</TableHead>
                        <TableHead>{t('common.time')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {outbox.map((op) => (
                        <TableRow key={op.opId}>
                          <TableCell className="font-mono text-[11px]">
                            {op.entityType}
                            <span className="block text-muted-foreground">{op.entityId.slice(0, 8)}</span>
                          </TableCell>
                          <TableCell className="text-xs">{op.action}</TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                op.status === 'FAILED'
                                  ? 'destructive'
                                  : op.status === 'INFLIGHT'
                                    ? 'info'
                                    : 'warning'
                              }
                            >
                              {op.status}
                            </Badge>
                            {op.lastError ? (
                              <span
                                className="mt-1 block max-w-[260px] truncate text-[10px] text-destructive"
                                title={op.lastError}
                              >
                                {op.lastError}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-[11px] text-muted-foreground">
                            {formatDateTime(op.createdAt, language)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Conflicts (ជម្លោះទិន្នន័យ) */}
        <TabsContent value="conflicts" className="mt-0 space-y-4">
          <div className="rounded-lg border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">{t('sync.conflictTitle')}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">{t('sync.autoMergeNote')}</p>
              </div>
              <Badge variant={conflicts.length > 0 ? 'destructive' : 'outline'}>
                {conflicts.length} {conflicts.length === 1 ? 'conflict' : 'conflicts'}
              </Badge>
            </div>
          </div>

          {conflicts.length === 0 ? (
            <EmptyState title={t('sync.noConflicts')} description={t('sync.conflictExplain')} />
          ) : (
            <div className="space-y-4">
              {conflicts.map((conflict) => (
                <ConflictCard
                  key={conflict.id}
                  conflict={conflict}
                  language={language}
                  canResolve={can('SYNC_MANAGE')}
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* Tab 3: Drive & Folders */}
        <TabsContent value="drive" className="mt-0 space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <Cloud className="size-4 text-primary" />
                  <span>{t('sync.driveAccount')}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <Row
                  label={t('sync.driveType')}
                  value={school?.driveType === 'SHARED_DRIVE' ? t('settings.sharedDrive') : t('settings.myDrive')}
                />
                <Row
                  label={t('sync.rootFolder')}
                  value={school?.driveFolderId ? `${school.driveFolderId.slice(0, 16)}…` : '—'}
                />
                <Row
                  label={t('sync.lastPush')}
                  value={syncState.lastPushAt ? formatDateTime(syncState.lastPushAt, language) : '—'}
                />
                <Row
                  label={t('sync.lastPull')}
                  value={syncState.lastPullAt ? formatDateTime(syncState.lastPullAt, language) : '—'}
                />
                <Row
                  label={t('common.status')}
                  value={syncing ? t('sync.syncing') : t(`sync.${syncState.status.toLowerCase()}`)}
                />
                {syncState.lastError ? (
                  <p className="rounded-md bg-destructive/10 p-2 text-[11px] text-destructive">
                    {syncState.lastError}
                  </p>
                ) : null}
                <div className="pt-2">
                  <Button asChild variant="outline" size="sm" className="w-full">
                    <Link to="/settings">{t('settings.drive')}</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <Folder className="size-4 text-primary" />
                  <span>{t('sync.folderStructure')}</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-[11px] text-muted-foreground">
                  Google Drive cloud directory hierarchy:
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-[300px] overflow-y-auto pr-1">
                  {SYNC_FOLDERS.map((folder) => (
                    <div
                      key={folder}
                      className="flex items-center gap-1.5 rounded-md border border-border/60 bg-muted/30 px-2 py-1.5 font-mono text-[11px] text-muted-foreground"
                    >
                      <Folder className="size-3 shrink-0 text-muted-foreground/70" />
                      <span className="truncate">{folder}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Stat({
  label,
  value,
  icon: Icon,
  tone,
  subtext,
  onClick,
  active,
}: {
  label: string;
  value: string;
  icon: typeof Cloud;
  tone?: 'destructive';
  subtext?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        'rounded-xl border bg-card p-3.5 text-left shadow-sm transition-all',
        onClick ? 'cursor-pointer hover:border-primary/50 hover:shadow' : 'cursor-default',
        active ? 'border-primary ring-1 ring-primary' : 'border-border/80',
      )}
    >
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Icon className={cn('size-3.5', tone === 'destructive' && 'text-destructive')} />
        <span>{label}</span>
      </div>
      <p className={cn('mt-1 truncate text-sm font-semibold', tone === 'destructive' ? 'text-destructive' : 'text-foreground')}>
        {value}
      </p>
      {subtext ? <p className="mt-0.5 text-[11px] text-muted-foreground">{subtext}</p> : null}
    </button>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

function ConflictCard({
  conflict,
  language,
  canResolve,
}: {
  conflict: ConflictRecord;
  language: 'km' | 'en';
  canResolve: boolean;
}) {
  const { t } = useTranslation();
  const [choices, setChoices] = useState<Record<string, 'LOCAL' | 'REMOTE'>>({});
  const [busy, setBusy] = useState(false);
  const [customizing, setCustomizing] = useState(false);

  async function resolve(resolution: 'LOCAL' | 'REMOTE' | 'MERGED') {
    setBusy(true);
    try {
      await resolveConflict(conflict.id, resolution, choices);
      toast.success(t('sync.resolved'));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const isFileRecord = conflict.entityType === 'files';
  const localIsNewer = conflict.localUpdatedAt >= conflict.remoteUpdatedAt;
  const recommendedChoice: 'LOCAL' | 'REMOTE' = isFileRecord || localIsNewer ? 'LOCAL' : 'REMOTE';

  const friendlyType =
    conflict.entityType === 'files'
      ? 'File Attachment'
      : conflict.entityType === 'students'
        ? 'Student Record'
        : conflict.entityType === 'teachers'
          ? 'Teacher'
          : conflict.entityType === 'staff'
            ? 'Staff Member'
            : conflict.entityType === 'classes'
              ? 'Class'
              : conflict.entityType === 'subjects'
                ? 'Subject'
                : conflict.entityType;

  const recommendationText = isFileRecord
    ? 'This attachment was uploaded to Google Drive on this device. Keeping "This Device" is recommended.'
    : localIsNewer
      ? `This device has the newer modification (${formatDateTime(conflict.localUpdatedAt, language)}). Keeping "This Device" is recommended.`
      : `The other device has the newer modification (${formatDateTime(conflict.remoteUpdatedAt, language)}). Keeping "Other Device" is recommended.`;

  return (
    <Card className="border-warning/40 shadow-sm overflow-hidden">
      <div className="bg-warning/10 px-4 py-2.5 border-b border-warning/20 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertTriangle className="size-4 text-warning-foreground dark:text-warning" />
          <span className="font-semibold text-xs text-foreground">
            Conflict in {friendlyType} · <span className="font-mono text-[11px]">{conflict.entityId.slice(0, 8)}</span>
          </span>
        </div>
        <Badge variant="destructive">{t('sync.conflict')}</Badge>
      </div>

      <CardContent className="space-y-4 p-4">
        {/* Recommendation Box */}
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs">
          <p className="font-semibold text-primary flex items-center gap-1.5">
            <Check className="size-4 text-primary" />
            <span>Recommendation: {recommendedChoice === 'LOCAL' ? 'Keep This Device' : 'Keep Other Device'}</span>
          </p>
          <p className="mt-1 text-muted-foreground text-[11px]">{recommendationText}</p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => void resolve(recommendedChoice)}
            loading={busy}
            disabled={!canResolve}
            className="font-medium shadow-sm"
          >
            <Check className="size-3.5" />
            {recommendedChoice === 'LOCAL' ? 'Keep This Device (Recommended)' : 'Keep Other Device (Recommended)'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void resolve(recommendedChoice === 'LOCAL' ? 'REMOTE' : 'LOCAL')}
            disabled={busy || !canResolve}
          >
            {recommendedChoice === 'LOCAL' ? 'Keep Other Device' : 'Keep This Device'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setCustomizing(!customizing)}
            className="text-xs text-muted-foreground ml-auto"
          >
            {customizing ? 'Hide Field Details' : 'Review Field Details'}
          </Button>
        </div>

        {/* Detailed Fields Table (Expandable / Optional) */}
        {customizing ? (
          <div className="space-y-2 pt-2 border-t">
            <p className="text-[11px] text-muted-foreground">Select field-by-field if you wish to mix values from both devices:</p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">{t('sync.conflictFields')}</TableHead>
                  <TableHead className="text-xs">{t('sync.localValue')}</TableHead>
                  <TableHead className="text-xs">{t('sync.remoteValue')}</TableHead>
                  <TableHead className="text-xs text-right">Choose</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {conflict.fields.map((field) => (
                  <TableRow key={field.field}>
                    <TableCell className="text-xs font-medium font-mono">{field.field}</TableCell>
                    <TableCell className="max-w-[220px] break-words text-xs">
                      <span className={choices[field.field] === 'LOCAL' ? 'font-semibold text-primary' : ''}>
                        {field.localValue || '—'}
                      </span>
                    </TableCell>
                    <TableCell className="max-w-[220px] break-words text-xs">
                      <span className={choices[field.field] === 'REMOTE' ? 'font-semibold text-primary' : ''}>
                        {field.remoteValue || '—'}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant={choices[field.field] === 'LOCAL' ? 'default' : 'outline'}
                          size="sm"
                          className="h-7 text-xs px-2"
                          disabled={!canResolve}
                          onClick={() => setChoices((value) => ({ ...value, [field.field]: 'LOCAL' }))}
                        >
                          This Device
                        </Button>
                        <Button
                          variant={choices[field.field] === 'REMOTE' ? 'default' : 'outline'}
                          size="sm"
                          className="h-7 text-xs px-2"
                          disabled={!canResolve}
                          onClick={() => setChoices((value) => ({ ...value, [field.field]: 'REMOTE' }))}
                        >
                          Other Device
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {Object.keys(choices).length > 0 && (
              <div className="pt-2 flex justify-end">
                <Button size="sm" onClick={() => void resolve('MERGED')} disabled={busy || !canResolve} loading={busy}>
                  Apply Selected Field Choices
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
