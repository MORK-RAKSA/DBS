import { useTranslation } from 'react-i18next';
import { Avatar, Badge } from '@/components/ui/primitives';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { AppSettings, SchoolProfile } from '@/types/domain';
import type { Actor } from '@/services/db/repository';

export function SettingsDetails({
  school,
  settings,
  actor,
  secretConfigured,
}: {
  school: SchoolProfile | null;
  settings: AppSettings | null;
  actor: Actor | null;
  secretConfigured: boolean;
}) {
  const { t, i18n } = useTranslation();
  const rows = (items: [string, string | number | null | undefined][]) => (
    <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1.5 break-words text-sm font-medium">{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
  const yesNo = (value?: boolean) => t(value ? 'common.yes' : 'common.no');
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle>{t('auth.profile')}</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center gap-4">
          <Avatar name={actor?.displayName ?? '?'} src={actor?.avatarUrl} className="size-16" />
          <div>
            <p className="font-semibold">{actor?.displayName}</p>
            <p className="mt-1 text-sm text-muted-foreground">{actor?.email}</p>
            <Badge className="mt-2">{actor?.role ? t(`roles.${actor.role}`) : '—'}</Badge>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('settings.school')}</CardTitle>
        </CardHeader>
        <CardContent>
          {rows([
            [t('settings.schoolNameKm'), school?.nameKm],
            [t('settings.schoolNameEn'), school?.nameEn],
            [t('settings.principal'), school?.principalName],
            [t('settings.phone'), school?.phone],
            [t('settings.email'), school?.email],
            [t('setup.studentCodePrefix'), school?.studentCodePrefix],
            [
              t('settings.schoolWeek'),
              school?.schoolDays.map((day) => t(`weekdays.short.${day}`)).join(' · '),
            ],
            [t('settings.lateReason'), yesNo(school?.lateReasonRequired)],
          ])}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('settings.appearance')}</CardTitle>
        </CardHeader>
        <CardContent>
          {rows([
            [
              t('settings.language'),
              t(i18n.language.startsWith('km') ? 'settings.khmer' : 'settings.english'),
            ],
            [
              t('settings.appearance'),
              t(
                settings?.theme === 'dark'
                  ? 'settings.dark'
                  : settings?.theme === 'system'
                    ? 'settings.systemTheme'
                    : 'settings.light',
              ),
            ],
            [
              t('settings.autoLock'),
              `${settings?.lockTimeoutMinutes ?? 30} ${t('settings.minutes')}`,
            ],
          ])}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('sync.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          {rows([
            [
              t('sync.driveType'),
              t(school?.driveType === 'SHARED_DRIVE' ? 'settings.sharedDrive' : 'settings.myDrive'),
            ],
            [t('settings.sharedDriveId'), school?.driveSharedDriveId],
            [t('settings.autoSync'), yesNo(settings?.autoSync)],
            [
              t('settings.syncInterval'),
              `${settings?.syncIntervalSeconds ?? 120} ${t('settings.seconds')}`,
            ],
            [
              t('settings.googleClientId'),
              school?.googleClientId ? t('settings.configured') : t('settings.notConfigured'),
            ],
            [
              t('settings.clientSecret'),
              t(secretConfigured ? 'settings.configured' : 'settings.notConfigured'),
            ],
          ])}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('settings.security')}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm font-medium">AES-256-GCM</p>
          <p className="mt-2 text-sm text-muted-foreground">{t('settings.detailsHint')}</p>
        </CardContent>
      </Card>
    </div>
  );
}
