import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Camera,
  Pencil,
  DatabaseBackup,
  HardDriveDownload,
  UploadCloud,
  Lock,
  Moon,
  Save,
  Settings2,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  Flame,
  RefreshCw,
  UserCog,
  Users as UsersIcon,
} from 'lucide-react';
import {
  getFirebaseConfig,
  saveFirebaseConfig,
  isFirestoreConnected,
  migrateAllToFirestore,
} from '@/services/firebase/firestore';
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
import { useCollection, useSchool, useSettings } from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { useAppStore } from '@/stores/app-store';
import { PreviewDataControls } from '@/components/feedback/preview-data-controls';
import { SettingsDetails } from './settings-details';
import { StaffViewTab } from './staff-view-tab';
import { UsersViewTab } from './users-view-tab';
import { PermissionsViewTab } from './permissions-view-tab';
import { resizeImageToDataUrl } from '@/lib/image';
import {
  activeGoogleClientId,
  getDb,
  getStore,
  googleClientIdSource,
  googleClientSecretConfigured,
  lock,
  runtimeInfo,
  saveAppSettings,
  saveGoogleClientSecret,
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
  uploadBackupToDrive,
} from '@/services/backup';
import { loadDemoData } from '@/services/auth/demo-data';
import { ConfirmDialog } from '@/components/data/confirm-dialog';
import { formatDateTime } from '@/lib/date';
import { errorMessage } from '@/lib/utils';
import type { LanguageCode } from '@/types/domain';

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const school = useSchool();
  const settings = useSettings();
  const students = useCollection('students');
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

  const [driveType, setDriveType] = useState<'MY_DRIVE' | 'SHARED_DRIVE'>('MY_DRIVE');
  const [sharedDriveId, setSharedDriveId] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [secretConfigured, setSecretConfigured] = useState(false);
  const clientIdSource = googleClientIdSource();
  const [autoSync, setAutoSync] = useState(true);
  const [syncInterval, setSyncInterval] = useState(120);
  const [savingSync, setSavingSync] = useState(false);

  const [lateReason, setLateReason] = useState(false);
  const [lockTimeout, setLockTimeout] = useState(30);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);

  const [passphrase, setPassphrase] = useState('');
  const [passphraseConfirm, setPassphraseConfirm] = useState('');
  const [changingPassphrase, setChangingPassphrase] = useState(false);

  const [restoreOpen, setRestoreOpen] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreConfirm, setRestoreConfirm] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!school) return;
    setNameKm(school.nameKm);
    setNameEn(school.nameEn);
    setPrincipalName(school.principalName);
    setPhone(school.phone);
    setEmail(school.email);
    setStudentCodePrefix(school.studentCodePrefix);
    setDriveType(school.driveType);
    setSharedDriveId(school.driveSharedDriveId ?? '');
    setClientId(school.googleClientId);
    setLateReason(school.lateReasonRequired);
  }, [school]);

  useEffect(() => {
    if (!settings) return;
    setAutoSync(settings.autoSync);
    setSyncInterval(settings.syncIntervalSeconds);
    setLockTimeout(settings.lockTimeoutMinutes);
  }, [settings]);

  useEffect(() => {
    void googleClientSecretConfigured()
      .then(setSecretConfigured)
      .catch(() => undefined);
  }, [school?.googleClientId]);

  useEffect(() => {
    void getStore()
      .usage()
      .then(setUsage)
      .catch(() => setUsage(null));
  }, []);

  const [customFirebase, setCustomFirebase] = useState({
    apiKey: '',
    projectId: '',
    authDomain: '',
  });
  const [migratingFirebase, setMigratingFirebase] = useState(false);
  const [firebaseDialogOpen, setFirebaseDialogOpen] = useState(false);

  const firebaseConfig = useMemo(() => getFirebaseConfig(), []);
  const isFirebaseActive = isFirestoreConnected();

  async function handleMigrateToFirestore() {
    setMigratingFirebase(true);
    try {
      const db = getDb();
      const res = await migrateAllToFirestore(db);
      toast.success(`Successfully migrated and synced ${res.count} records to Firebase Firestore!`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setMigratingFirebase(false);
    }
  }

  function handleSaveFirebaseConfig() {
    if (!customFirebase.apiKey || !customFirebase.projectId) {
      toast.error('API Key and Project ID are required');
      return;
    }
    saveFirebaseConfig({
      apiKey: customFirebase.apiKey.trim(),
      projectId: customFirebase.projectId.trim(),
      authDomain:
        customFirebase.authDomain.trim() || `${customFirebase.projectId.trim()}.firebaseapp.com`,
      storageBucket: `${customFirebase.projectId.trim()}.appspot.com`,
      messagingSenderId: '',
      appId: '',
    });
    toast.success('Firebase configuration saved. Reloading...');
    setFirebaseDialogOpen(false);
    setTimeout(() => window.location.reload(), 600);
  }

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

  async function submitSync() {
    setSavingSync(true);
    try {
      await saveSchoolProfile({
        driveType,
        driveSharedDriveId: driveType === 'SHARED_DRIVE' ? sharedDriveId.trim() : null,
        googleClientId: clientId.trim(),
      });
      if (clientSecret.trim()) {
        await saveGoogleClientSecret(clientSecret);
        setClientSecret('');
      }
      setSecretConfigured(await googleClientSecretConfigured());
      await saveAppSettings({ autoSync, syncIntervalSeconds: syncInterval });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSavingSync(false);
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

  async function makeBackup(target: 'local' | 'drive' = 'local') {
    setBusy(true);
    try {
      if (target === 'drive') {
        const driveRes = await uploadBackupToDrive(getStore(), {
          appVersion: '1.0.0',
          deviceId: runtimeInfo().deviceId,
        });
        await saveAppSettings({ lastBackupAt: new Date().toISOString() });
        toast.success(
          `Encrypted DB backup saved to Google Drive (backups/${driveRes.fileName.replace(/\.smsbackup$/, '')}.db.enc)`,
        );
      } else {
        const { blob, result } = await createBackup(getStore(), {
          appVersion: '1.0.0',
          deviceId: runtimeInfo().deviceId,
        });
        downloadBackup(blob, result.fileName.replace(/\.smsbackup$/, '.db.enc'));
        await saveAppSettings({ lastBackupAt: new Date().toISOString() });
        toast.success(t('settings.createBackup'));
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function loadDemo() {
    setBusy(true);
    try {
      const summary = await loadDemoData(getDb());
      toast.success(
        `${summary.students} students · ${summary.teachers} teachers · ${summary.classes} classes`,
      );
      setDemoOpen(false);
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
          <PreviewDataControls />
          {!editingGeneral ? (
            <>
            <SettingsDetails
              school={school}
              settings={settings}
              actor={actor}
              secretConfigured={secretConfigured}
            />
            <Card><CardHeader><CardTitle>{t('settings.backup')}</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">{t('settings.backupHint')}</p><p className="text-xs text-muted-foreground">{t('settings.lastBackup')}: {settings?.lastBackupAt ? formatDateTime(settings.lastBackupAt, language) : '—'}</p><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" loading={busy} disabled={!can('BACKUP_MANAGE')} onClick={() => void makeBackup('local')}><HardDriveDownload className="size-4" />{t('settings.createBackup')}</Button><Button variant="outline" size="sm" disabled={!can('BACKUP_MANAGE')} onClick={() => setRestoreOpen(true)}><Upload className="size-4" />{t('settings.restoreBackup')}</Button></div></CardContent></Card>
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

                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm">{t('settings.drive')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <FormGrid columns={1} className="gap-3">
                      <Field label={t('settings.driveType')}>
                        <Select
                          value={driveType}
                          onValueChange={(value) =>
                            setDriveType(value as 'MY_DRIVE' | 'SHARED_DRIVE')
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="MY_DRIVE">{t('settings.myDrive')}</SelectItem>
                            <SelectItem value="SHARED_DRIVE">
                              {t('settings.sharedDrive')}
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                      {driveType === 'SHARED_DRIVE' ? (
                        <Field label={t('settings.sharedDriveId')} required>
                          <Input
                            value={sharedDriveId}
                            onChange={(event) => setSharedDriveId(event.target.value)}
                            placeholder="0AJ…"
                          />
                        </Field>
                      ) : null}
                      <Field
                        label={t('settings.clientId')}
                        description={
                          clientIdSource === 'env'
                            ? `Currently using VITE_GOOGLE_CLIENT_ID from .env (…${activeGoogleClientId().slice(-30)}). It takes priority over this field.`
                            : t('settings.clientIdHint')
                        }
                      >
                        <Input
                          value={clientId}
                          onChange={(event) => setClientId(event.target.value)}
                          placeholder="…apps.googleusercontent.com"
                        />
                      </Field>
                      <Field
                        label="Google OAuth client secret"
                        description={
                          secretConfigured
                            ? 'A secret is saved for this client. Enter a new value to replace it.'
                            : 'Required by Google for most client types. Stored encrypted on this device only.'
                        }
                      >
                        <Input
                          type="password"
                          autoComplete="off"
                          value={clientSecret}
                          onChange={(event) => setClientSecret(event.target.value)}
                          placeholder="GOCSPX-…"
                        />
                      </Field>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label={t('settings.syncInterval')}>
                          <Input
                            type="number"
                            min={30}
                            max={3600}
                            value={syncInterval}
                            onChange={(event) => setSyncInterval(Number(event.target.value) || 120)}
                          />
                        </Field>
                        <label className="flex items-end gap-2 pb-2 text-xs">
                          <Switch
                            checked={autoSync}
                            onCheckedChange={setAutoSync}
                            disabled={!editable}
                          />
                          {t('settings.autoSync')}
                        </label>
                      </div>
                    </FormGrid>
                    <p className="text-[11px] text-muted-foreground">{t('settings.driveHint')}</p>
                    <Button
                      onClick={submitSync}
                      loading={savingSync}
                      disabled={!editable}
                      size="sm"
                    >
                      {t('common.saveChanges')}
                    </Button>
                  </CardContent>
                </Card>

                {/* Firebase Firestore Card */}
                <Card className="border-amber-500/20 bg-amber-500/5">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Flame className="size-5 text-amber-500" />
                        <CardTitle className="text-sm font-semibold">
                          Firebase Firestore Centralized Sync
                        </CardTitle>
                      </div>
                      {isFirebaseActive ? (
                        <Badge variant="success" className="gap-1">
                          Connected
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">
                          Standby / Offline
                        </Badge>
                      )}
                    </div>
                    <CardDescription className="text-xs">
                      Firestore centralizes student, class, teacher, attendance, and exam score data
                      in real time across all online users.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {firebaseConfig?.projectId ? (
                      <div className="rounded-lg border bg-card p-3 text-xs space-y-1">
                        <p className="text-muted-foreground">Connected Firebase Project:</p>
                        <p className="font-mono font-medium">{firebaseConfig.projectId}</p>
                      </div>
                    ) : null}

                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        size="sm"
                        onClick={() => void handleMigrateToFirestore()}
                        loading={migratingFirebase}
                        className="gap-1.5"
                      >
                        <RefreshCw className="size-3.5" />
                        <span>Migrate All Local Data to Firestore</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setCustomFirebase({
                            apiKey: firebaseConfig?.apiKey ?? '',
                            projectId: firebaseConfig?.projectId ?? '',
                            authDomain: firebaseConfig?.authDomain ?? '',
                          });
                          setFirebaseDialogOpen(true);
                        }}
                      >
                        {firebaseConfig?.projectId
                          ? 'Configure Project'
                          : 'Connect Firebase Project'}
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
                      onClick={() => void makeBackup('local')}
                      loading={busy}
                      disabled={!can('BACKUP_MANAGE')}
                    >
                      <HardDriveDownload className="size-3.5" />
                      {t('settings.createBackup')} (.db.enc)
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void makeBackup('drive')}
                      loading={busy}
                      disabled={!can('BACKUP_MANAGE')}
                    >
                      <UploadCloud className="size-3.5" />
                      Save Encrypted DB to Drive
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
                  {students.length === 0 ? (
                    <div className="rounded-md border border-dashed p-2.5">
                      <p className="text-[11px] text-muted-foreground">{t('setup.demoDataHint')}</p>
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-2"
                        onClick={() => setDemoOpen(true)}
                        loading={busy}
                      >
                        {t('setup.demoData')}
                      </Button>
                    </div>
                  ) : null}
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

      <ConfirmDialog
        open={demoOpen}
        onOpenChange={setDemoOpen}
        title={t('setup.demoData')}
        description={t('setup.demoDataHint')}
        confirmLabel={t('common.confirm')}
        cancelLabel={t('common.cancel')}
        destructive={false}
        onConfirm={loadDemo}
      />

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
      <Dialog open={firebaseDialogOpen} onOpenChange={setFirebaseDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Flame className="size-5 text-amber-500" />
              <span>Connect Firebase Project</span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm">
            <p className="text-xs text-muted-foreground">
              Enter your Firebase project credentials from the Firebase Console (Project Settings →
              Web Apps).
            </p>
            <Field label="Firebase Project ID" required>
              <Input
                value={customFirebase.projectId}
                onChange={(e) =>
                  setCustomFirebase((prev) => ({ ...prev, projectId: e.target.value }))
                }
                placeholder="e.g. donbosco-school-app"
              />
            </Field>
            <Field label="Firebase Web API Key" required>
              <Input
                value={customFirebase.apiKey}
                onChange={(e) => setCustomFirebase((prev) => ({ ...prev, apiKey: e.target.value }))}
                placeholder="AIzaSy…"
              />
            </Field>
            <Field label="Auth Domain (optional)">
              <Input
                value={customFirebase.authDomain}
                onChange={(e) =>
                  setCustomFirebase((prev) => ({ ...prev, authDomain: e.target.value }))
                }
                placeholder="e.g. donbosco-school-app.firebaseapp.com"
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFirebaseDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={handleSaveFirebaseConfig}>{t('common.saveChanges')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
