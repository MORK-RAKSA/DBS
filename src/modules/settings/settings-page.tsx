import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Camera,
  Pencil,
  DatabaseBackup,
  HardDriveDownload,
  Lock,
  Moon,
  Save,
  Settings2,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  UserCog,
  Users as UsersIcon,
} from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Field, FormGrid } from '@/components/forms/field';
import {
  Avatar,
  Badge,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/primitives';
import { useSchool, useSettings } from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { useAppStore } from '@/stores/app-store';
import { SettingsDetails } from './settings-details';
import { StaffViewTab } from './staff-view-tab';
import { UsersViewTab } from './users-view-tab';
import { PermissionsViewTab } from './permissions-view-tab';
import { resizeImageToDataUrl } from '@/lib/image';
import {
  getStore,
  lock,
  runtimeInfo,
  saveAppSettings,
  saveSchoolProfile,
  setLanguagePreference,
  setThemePreference,
  updateUserAvatar,
} from '@/services/runtime';
import { changePassphrase } from '@/services/crypto/vault';
import {
  createBackup,
  downloadBackup,
  parseBackup,
  restoreBackup,
} from '@/services/backup';
import { formatDateTime } from '@/lib/date';
import { errorMessage } from '@/lib/utils';
import type { LanguageCode } from '@/types/domain';

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const school = useSchool();
  const settings = useSettings();
  const { can } = usePermissions();
  const editable = can('SETTINGS_MANAGE');
  const [editingGeneral, setEditingGeneral] = useState(false);
  const actor = useAppStore((state) => state.actor);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab =
    rawTab && ['general', 'staff', 'users', 'permissions'].includes(rawTab)
      ? (rawTab as 'general' | 'staff' | 'users' | 'permissions')
      : 'general';

  const handleTabChange = (val: string) => {
    setSearchParams(val === 'general' ? {} : { tab: val });
  };

  const [nameKm, setNameKm] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [principalName, setPrincipalName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [studentCodePrefix, setStudentCodePrefix] = useState('');
  const [savingSchool, setSavingSchool] = useState(false);

  const [lateReason, setLateReason] = useState(false);
  const [lockTimeout, setLockTimeout] = useState(30);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);

  const [passphrase, setPassphrase] = useState('');
  const [passphraseConfirm, setPassphraseConfirm] = useState('');
  const [changingPassphrase, setChangingPassphrase] = useState(false);

  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreConfirm, setRestoreConfirm] = useState('');
  const [savingZoom, setSavingZoom] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!school) return;
    setNameKm(school.nameKm);
    setNameEn(school.nameEn);
    setPrincipalName(school.principalName);
    setPhone(school.phone);
    setEmail(school.email);
    setStudentCodePrefix(school.studentCodePrefix);
    setLateReason(school.lateReasonRequired);
  }, [school]);

  useEffect(() => {
    if (!settings) return;
    setLockTimeout(settings.lockTimeoutMinutes);
  }, [settings]);

  useEffect(() => {
    void getStore()
      .usage()
      .then(setUsage)
      .catch(() => setUsage(null));
  }, []);

  const schoolDays = useMemo(
    () => (school?.schoolDays ?? []).map((day) => t(`weekdays.short.${day}`)).join(' · '),
    [school?.schoolDays, t],
  );

  async function submitSchool() {
    setSavingSchool(true);
    try {
      await saveSchoolProfile({
        nameKm,
        nameEn,
        principalName,
        phone,
        email,
        studentCodePrefix,
        lateReasonRequired: lateReason,
      });
      setEditingGeneral(false);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSavingSchool(false);
    }
  }

  async function submitSecurity() {
    setChangingPassphrase(true);
    try {
      if (passphrase.length < 8) throw new Error(t('validation.tooShort'));
      if (passphrase !== passphraseConfirm) throw new Error(t('auth.wrongPassphrase'));
      await changePassphrase(getStore(), passphrase);
      await saveAppSettings({ lockTimeoutMinutes: lockTimeout });
      setPassphrase('');
      setPassphraseConfirm('');
      toast.success(t('settings.saved'));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setChangingPassphrase(false);
    }
  }

  async function changeZoom(value: string) {
    if (savingZoom) return;
    setSavingZoom(true);
    try {
      await saveAppSettings({ zoomPercent: Number(value) });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSavingZoom(false);
    }
  }

  async function makeBackup() {
    setBusy(true);
    try {
      const { blob, result } = await createBackup(getStore(), {
        appVersion: '1.0.0',
        deviceId: runtimeInfo().deviceId,
      });
      downloadBackup(blob, result.fileName.replace(/\.smsbackup$/, '.db.enc'));
      await saveAppSettings({ lastBackupAt: new Date().toISOString() });
      toast.success(t('settings.createBackup'));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function performRestore() {
    if (!restoreFile || restoreConfirm !== 'RESTORE') return;
    setBusy(true);
    try {
      const raw = await restoreFile.text();
      const archive = parseBackup(raw);
      if (archive.format !== 'sms-local-backup') throw new Error('Unsupported backup format.');
      await restoreBackup(getStore(), archive);
      toast.success(t('settings.saved'));
      setTimeout(() => window.location.reload(), 800);
    } catch (error) {
      toast.error(errorMessage(error));
      setBusy(false);
    }
  }

  async function handleAvatarSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose a valid image file (JPG, PNG, WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image is too large. Please select an image under 5 MB.');
      return;
    }
    setUploadingAvatar(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 320, 320, 0.88);
      await updateUserAvatar(dataUrl);
      toast.success(t('auth.avatarUpdated', 'Profile photo updated!'));
    } catch {
      toast.error('Failed to update profile photo.');
    } finally {
      setUploadingAvatar(false);
      if (e.target) e.target.value = '';
    }
  }

  return (
    <div>
      <PageHeader
        title={t('settings.title')}
        subtitle={t('settings.subtitle')}
        actions={
          <>
            <Button variant="outline" onClick={() => lock()}>
              <Lock className="size-4" />
              {t('settings.lockNow')}
            </Button>
            {activeTab === 'general' && editable ? (
              <Button variant="outline" onClick={() => setEditingGeneral((value) => !value)}>
                <Pencil className="size-4" />
                {t(editingGeneral ? 'settings.closeEditor' : 'settings.editSettings')}
              </Button>
            ) : null}
            {activeTab === 'general' && editingGeneral ? (
              <Button onClick={submitSchool} loading={savingSchool} disabled={!editable}>
                <Save className="size-4" />
                {t('common.saveChanges')}
              </Button>
            ) : null}
          </>
        }
      />

      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-4">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 max-w-2xl h-auto p-1 gap-1">
          <TabsTrigger value="general" className="gap-2 py-2">
            <Settings2 className="size-4" />
            <span>{t('settings.tabs.general') || 'General'}</span>
          </TabsTrigger>
          <TabsTrigger value="staff" className="gap-2 py-2">
            <UserCog className="size-4" />
            <span>{t('settings.tabs.staff') || 'Staff'}</span>
          </TabsTrigger>
          <TabsTrigger value="users" className="gap-2 py-2">
            <UsersIcon className="size-4" />
            <span>{t('settings.tabs.users') || 'Users'}</span>
          </TabsTrigger>
          <TabsTrigger value="permissions" className="gap-2 py-2">
            <ShieldCheck className="size-4" />
            <span>{t('settings.tabs.permissions') || 'Permissions'}</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="space-y-4 focus-visible:outline-none">
          {can('SETTINGS_MANAGE') ? (
            <Card>
              <CardHeader><CardTitle>{t('settings.applicationZoom')}</CardTitle></CardHeader>
              <CardContent>
                <Select
                  value={String(settings?.zoomPercent ?? 100)}
                  onValueChange={(value) => void changeZoom(value)}
                >
                  <Field label={t('settings.displayScale')} hint={t('settings.zoomSavedHint')}>
                    <SelectTrigger
                      aria-disabled={savingZoom || undefined}
                      className="max-w-48 font-medium tabular-nums aria-disabled:opacity-50"
                    >
                      <SelectValue />
                    </SelectTrigger>
                  </Field>
                  <SelectContent
                    align="start"
                    sideOffset={4}
                    collisionPadding={8}
                    data-application-zoom-picker
                    className="max-h-[min(20rem,var(--radix-select-content-available-height))] tabular-nums"
                  >
                    {Array.from({ length: 17 }, (_, index) => 70 + index * 5).map((percent) => (
                      <SelectItem
                        key={percent}
                        value={String(percent)}
                        className="data-[state=checked]:bg-primary/10 data-[state=checked]:font-semibold data-[state=checked]:text-primary"
                      >
                        {percent}%
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </CardContent>
            </Card>
          ) : null}
          {!editingGeneral ? (
            <>
            <SettingsDetails
              school={school}
              settings={settings}
              actor={actor}
            />
            <Card><CardHeader><CardTitle>{t('settings.backup')}</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">{t('settings.backupHint')}</p><p className="text-xs text-muted-foreground">{t('settings.lastBackup')}: {settings?.lastBackupAt ? formatDateTime(settings.lastBackupAt, language) : '—'}</p><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" loading={busy} disabled={!can('BACKUP_MANAGE')} onClick={() => void makeBackup()}><HardDriveDownload className="size-4" />{t('settings.createBackup')}</Button><Button variant="outline" size="sm" disabled={!can('BACKUP_MANAGE')} onClick={() => setRestoreOpen(true)}><Upload className="size-4" />{t('settings.restoreBackup')}</Button></div></CardContent></Card>
            </>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              <Card className="xl:col-span-2">
                <CardHeader>
                  <CardTitle className="text-sm">
                    {t('auth.profile', 'Your Profile & Avatar')}
                  </CardTitle>
                  <CardDescription>
                    {t(
                      'auth.profileDesc',
                      'Manage your account avatar picture and profile display.',
                    )}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => void handleAvatarSelect(e)}
                  />
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-4">
                      <Avatar
                        name={actor?.displayName ?? '?'}
                        src={actor?.avatarUrl}
                        className="size-16 rounded-full text-base ring-2 ring-primary/20 sm:size-20"
                      />
                      <div>
                        <h3 className="font-semibold text-foreground">{actor?.displayName}</h3>
                        <p className="text-xs text-muted-foreground">{actor?.email}</p>
                        <div className="mt-1.5 flex items-center gap-2">
                          <Badge variant={actor?.role === 'ADMIN' ? 'default' : 'secondary'}>
                            {actor?.role ? t(`roles.${actor.role}`) : ''}
                          </Badge>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => avatarInputRef.current?.click()}
                        disabled={uploadingAvatar}
                      >
                        <Camera className="size-4" />
                        {uploadingAvatar
                          ? t('common.loading')
                          : actor?.avatarUrl
                            ? t('auth.changeAvatar', 'Change Photo')
                            : t('auth.uploadAvatar', 'Upload Photo')}
                      </Button>
                      {actor?.avatarUrl ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:bg-destructive/10"
                          onClick={async () => {
                            try {
                              await updateUserAvatar(null);
                              toast.success(t('auth.avatarRemoved', 'Profile photo removed'));
                            } catch {
                              toast.error('Failed to remove photo.');
                            }
                          }}
                        >
                          <Trash2 className="size-4" />
                          {t('auth.removeAvatar', 'Remove')}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">{t('settings.school')}</CardTitle>
                  <CardDescription>{t('settings.subtitle')}</CardDescription>
                </CardHeader>
                <CardContent>
                  <FormGrid>
                    <Field label={t('settings.schoolNameKm')} required>
                      <Input value={nameKm} onChange={(event) => setNameKm(event.target.value)} />
                    </Field>
                    <Field label={t('settings.schoolNameEn')} required>
                      <Input value={nameEn} onChange={(event) => setNameEn(event.target.value)} />
                    </Field>
                    <Field label={t('settings.principal')}>
                      <Input
                        value={principalName}
                        onChange={(event) => setPrincipalName(event.target.value)}
                      />
                    </Field>
                    <Field label={t('settings.phone')}>
                      <Input value={phone} onChange={(event) => setPhone(event.target.value)} />
                    </Field>
                    <Field label={t('settings.email')}>
                      <Input
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                      />
                    </Field>
                    <Field label={t('setup.studentCodePrefix')} hint={t('students.codeHint')}>
                      <Input
                        value={studentCodePrefix}
                        onChange={(event) => setStudentCodePrefix(event.target.value.toUpperCase())}
                        maxLength={10}
                      />
                    </Field>
                  </FormGrid>

                  <div className="mt-4 space-y-3 rounded-lg border bg-muted/30 p-3">
                    <p className="text-xs font-medium">{t('settings.schoolWeek')}</p>
                    <p className="text-xs text-muted-foreground">{schoolDays || '—'}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {t('settings.schoolWeekHint')}
                    </p>
                    <Button asChild size="sm" variant="outline">
                      <Link to="/schedules">
                        <Settings2 className="size-3.5" />
                        {t('schedule.configTitle')}
                      </Link>
                    </Button>
                  </div>

                  <label className="mt-4 flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-xs">
                    <span>{t('settings.lateReason')}</span>
                    <Switch
                      checked={lateReason}
                      onCheckedChange={setLateReason}
                      disabled={!editable}
                    />
                  </label>
                </CardContent>
              </Card>

              <div className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm">{t('settings.appearance')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Field label={t('settings.language')}>
                      <Select
                        value={language}
                        onValueChange={(value) => void setLanguagePreference(value as LanguageCode)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="km">{t('settings.khmer')}</SelectItem>
                          <SelectItem value="en">{t('settings.english')}</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                    <div className="flex gap-2">
                      <Button
                        variant={settings?.theme === 'light' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => void setThemePreference('light')}
                      >
                        <Sun className="size-3.5" />
                        {t('settings.light')}
                      </Button>
                      <Button
                        variant={settings?.theme === 'dark' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => void setThemePreference('dark')}
                      >
                        <Moon className="size-3.5" />
                        {t('settings.dark')}
                      </Button>
                      <Button
                        variant={settings?.theme === 'system' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => void setThemePreference('system')}
                      >
                        {t('settings.systemTheme')}
                      </Button>
                    </div>
                  </CardContent>
                </Card>

              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">{t('settings.security')}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <FormGrid>
                    <Field label={t('settings.newPassphrase')} required>
                      <Input
                        type="password"
                        value={passphrase}
                        onChange={(event) => setPassphrase(event.target.value)}
                        autoComplete="new-password"
                      />
                    </Field>
                    <Field label={t('auth.confirmPassphrase')} required>
                      <Input
                        type="password"
                        value={passphraseConfirm}
                        onChange={(event) => setPassphraseConfirm(event.target.value)}
                        autoComplete="new-password"
                      />
                    </Field>
                    <Field label={t('settings.autoLock')}>
                      <Input
                        type="number"
                        min={1}
                        max={240}
                        value={lockTimeout}
                        onChange={(event) => setLockTimeout(Number(event.target.value) || 30)}
                      />
                    </Field>
                  </FormGrid>
                  <p className="text-[11px] text-muted-foreground">
                    {t('setup.passphraseWarning')}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={submitSecurity}
                      loading={changingPassphrase}
                      disabled={!passphrase || !passphraseConfirm}
                    >
                      <ShieldCheck className="size-3.5" />
                      {t('settings.changePassphrase')}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => lock()}>
                      <Lock className="size-3.5" />
                      {t('settings.lockNow')}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">{t('settings.backup')}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-xs text-muted-foreground">{t('settings.backupHint')}</p>
                  <div className="text-xs">
                    <p>
                      {t('settings.lastBackup')}:{' '}
                      {settings?.lastBackupAt
                        ? formatDateTime(settings.lastBackupAt, language)
                        : '—'}
                    </p>
                    <p className="text-muted-foreground">
                      {t('settings.dataFolder')}:{' '}
                      {usage ? `${(usage.used / 1024 / 1024).toFixed(1)} MB` : '—'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      onClick={() => void makeBackup()}
                      loading={busy}
                      disabled={!can('BACKUP_MANAGE')}
                    >
                      <HardDriveDownload className="size-3.5" />
                      {t('settings.createBackup')} (.db.enc)
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRestoreOpen(true)}
                      disabled={!can('BACKUP_MANAGE')}
                    >
                      <Upload className="size-3.5" />
                      {t('settings.restoreBackup')}
                    </Button>
                  </div>
                  <div className="rounded-md border border-warning/40 bg-warning/10 p-2 text-[11px]">
                    <p className="flex items-center gap-1 font-medium">
                      <DatabaseBackup className="size-3.5" />
                      {t('settings.dangerZone')}
                    </p>
                    <p className="mt-1 text-muted-foreground">{t('settings.restoreWarning')}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    <Badge variant="muted">AES-256-GCM</Badge>
                    <Badge variant="muted">PBKDF2-SHA256</Badge>
                    <Badge variant="muted">
                      {t('common.device')}: {runtimeInfo().deviceId.slice(0, 8)}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        <TabsContent value="staff" className="focus-visible:outline-none">
          <StaffViewTab />
        </TabsContent>

        <TabsContent value="users" className="focus-visible:outline-none">
          <UsersViewTab />
        </TabsContent>

        <TabsContent value="permissions" className="focus-visible:outline-none">
          <PermissionsViewTab />
        </TabsContent>
      </Tabs>

      <Dialog
        open={restoreOpen}
        onOpenChange={(value) => {
          setRestoreOpen(value);
          if (!value) {
            setRestoreFile(null);
            setRestoreConfirm('');
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settings.restoreBackup')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="rounded-md bg-destructive/8 px-3 py-2 text-xs text-destructive">
              {t('settings.restoreWarning')}
            </p>
            <Field label={t('common.uploadFile')} required>
              <Input
                type="file"
                accept=".smsbackup,.enc,.db,application/json"
                onChange={(event) => setRestoreFile(event.target.files?.[0] ?? null)}
              />
            </Field>
            <Field label={t('settings.restoreConfirm')} required>
              <Input
                value={restoreConfirm}
                onChange={(event) => setRestoreConfirm(event.target.value)}
                placeholder="RESTORE"
              />
            </Field>
            <p className="text-[11px] text-muted-foreground">{t('auth.recoveryCodeHint')}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRestoreOpen(false)} disabled={busy}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={performRestore}
              loading={busy}
              disabled={!restoreFile || restoreConfirm !== 'RESTORE'}
            >
              {t('common.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
