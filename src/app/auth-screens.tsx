import { PageLoading } from '@/app/page-loading';
import { LoadingSpinner } from '@/components/feedback/loading-spinner';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Copy, Eye, EyeOff, KeyRound, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/input';
import { Badge } from '@/components/ui/primitives';
import { useAppStore } from '@/stores/app-store';
import {
  getDb,
  handleOAuthRedirect,
  signInEvaluation,
  signInWithPassword,
  activeGoogleClientId,
  startGoogleFlow,
  unlockWithPassphrase,
  unlockWithRecovery,
} from '@/services/runtime';
import { errorMessage } from '@/lib/utils';

export function BootScreen() {
  const { t } = useTranslation();
  const message = useAppStore((state) => state.bootMessage);
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background">
      <PageLoading message={message || t('app.loading')} className="min-h-0 py-0" />
    </div>
  );
}

export function FatalScreen() {
  const { t } = useTranslation();
  const error = useAppStore((state) => state.fatalError);
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="size-5" />
            {t('common.errorBoundaryTitle')}
          </CardTitle>
          <CardDescription>{t('common.errorBoundaryBody')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <pre className="max-h-40 overflow-auto rounded-md bg-muted p-3 text-xs">{error}</pre>
          <Button onClick={() => window.location.reload()}>{t('common.reloadScreen')}</Button>
        </CardContent>
      </Card>
    </div>
  );
}

export function LockScreen() {
  const { t } = useTranslation();
  const [passphrase, setPassphrase] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const school = useAppStore((state) => state.school);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (useRecovery) await unlockWithRecovery(passphrase);
      else await unlockWithPassphrase(passphrase);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-primary/10 via-background to-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center text-center">
          <div className="mb-3 flex size-12 items-center justify-center rounded-xl bg-primary/12 text-primary">
            <img
              src="/school-crest.png"
              alt="School crest"
              className="size-full object-contain p-2"
            />
          </div>
          <CardTitle className="text-xl">{t('auth.locked')}</CardTitle>
          <CardDescription>
            {school
              ? document.documentElement.lang === 'en'
                ? school.nameEn
                : school.nameKm
              : t('app.name')}
            {' · '}
            {t('auth.lockedHint')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="unlock-secret">
                {useRecovery ? t('auth.recoveryCode') : t('auth.passphrase')}
              </Label>
              <div className="relative">
                <Input
                  id="unlock-secret"
                  type={show ? 'text' : 'password'}
                  autoFocus
                  value={passphrase}
                  onChange={(event) => setPassphrase(event.target.value)}
                  placeholder={useRecovery ? 'xxxxx-xxxxx-xxxxx' : '••••••••'}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted"
                  onClick={() => setShow((value) => !value)}
                  aria-label={show ? 'Hide' : 'Show'}
                >
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
            {error ? (
              <p
                className="rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {error}
              </p>
            ) : null}
            <Button
              type="submit"
              className="w-full"
              loading={busy}
              disabled={passphrase.length < 4}
            >
              <KeyRound className="size-4" />
              {busy ? t('auth.unlocking') : t('auth.unlock')}
            </Button>
            <button
              type="button"
              className="w-full text-center text-xs text-primary hover:underline"
              onClick={() => {
                setUseRecovery((value) => !value);
                setError(null);
                setPassphrase('');
              }}
            >
              {useRecovery ? t('auth.usePassphrase') : t('auth.useRecovery')}
            </button>
            <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
              {t('auth.offlineUnlockHint')}
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function SignInScreen() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const school = useAppStore((state) => state.school);
  const authError = useAppStore((state) => state.authError);
  const evaluationAllowed = useAppStore((state) => state.evaluationAllowed);
  const [users, setUsers] = useState<{ id: string; name: string; role: string; email: string }[]>(
    [],
  );
  const [error, setError] = useState<string | null>(null);

  // Form states
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    try {
      const db = getDb();
      setUsers(
        db
          .list('users')
          .filter((user) => !user.deleted && user.status === 'ACTIVE')
          .map((user) => ({
            id: user.id,
            name: user.displayName,
            role: user.role,
            email: user.email,
          })),
      );
    } catch {
      setUsers([]);
    }
  }, []);

  const activeClientId = activeGoogleClientId();
  const googleConfigured =
    activeClientId.length > 0 || (school?.googleClientId ?? '').trim().length > 0;

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!identifier.trim()) {
      setError('Please enter your username or email.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setBusy(true);
    try {
      await signInWithPassword(identifier, password);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleLogin() {
    setBusy(true);
    setError(null);
    try {
      await startGoogleFlow('SIGN_IN');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-primary/10 via-background to-background p-4">
      <div className="w-full max-w-md space-y-4">
        <Card className="shadow-md">
          <CardHeader className="items-center text-center pb-3">
            <div className="mb-3 flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
              <img
                src="/school-crest.png"
                alt="School crest"
                className="size-full object-contain p-2"
              />
            </div>
            <CardTitle className="text-xl">
              {school
                ? document.documentElement.lang === 'en'
                  ? school.nameEn
                  : school.nameKm
                : t('app.name')}
            </CardTitle>
            <CardDescription>{t('auth.signInHint')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {authError || error ? (
              <p
                className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive"
                role="alert"
              >
                {authError ?? error}
              </p>
            ) : null}

            {/* Username / Email & Password Form */}
            <form onSubmit={handlePasswordLogin} className="space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="login-identifier" className="text-xs font-medium">
                  Username or Email
                </Label>
                <Input
                  id="login-identifier"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="admin or name@school.edu.kh"
                  autoComplete="username"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="login-password" className="text-xs font-medium">
                  Password
                </Label>
                <div className="relative">
                  <Input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" className="w-full mt-1" loading={busy}>
                <KeyRound className="size-4" />
                Sign In
              </Button>
            </form>

            {/* Quick Helper Credentials */}
            <div className="rounded-lg border border-border/60 bg-muted/40 px-2.5 py-1.5 text-center text-[11px] text-muted-foreground">
              <span className="font-medium text-foreground">Admin:</span>{' '}
              <code className="font-mono text-primary font-semibold">admin</code> · Password:{' '}
              <code className="font-mono text-primary font-semibold">admin1234</code>
            </div>

            {/* Divider */}
            <div className="relative flex items-center justify-center text-xs text-muted-foreground">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-border" />
              </div>
              <span className="relative bg-card px-2">or continue with</span>
            </div>

            {/* Google Sign In Button */}
            <Button
              type="button"
              variant="outline"
              className="w-full gap-2 text-xs"
              loading={busy}
              onClick={handleGoogleLogin}
              disabled={!googleConfigured}
            >
              <GoogleMark />
              {t('auth.signInGoogle')}
            </Button>

            {/* Link to Invitation Activation */}
            <div className="pt-2 text-center text-xs text-muted-foreground">
              <span>Have an invitation link? </span>
              <Link to="/invite" className="text-primary font-medium hover:underline">
                Activate your account
              </Link>
            </div>

            {/* Evaluation Demo Mode */}
            {evaluationAllowed && users.length > 0 ? (
              <div className="space-y-2 border-t pt-3">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Sparkles className="size-3.5" />
                  {t('auth.demoMode')}
                </p>
                {users.slice(0, 4).map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    onClick={async () => {
                      setBusy(true);
                      setError(null);
                      try {
                        await signInEvaluation(user.id);
                      } catch (cause) {
                        setError(errorMessage(cause));
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    <span>
                      <span className="block font-medium">{user.name}</span>
                      <span className="block text-xs text-muted-foreground">{user.email}</span>
                    </span>
                    <Badge variant={user.role === 'ADMIN' ? 'default' : 'secondary'}>
                      {t(`roles.${user.role}`)}
                    </Badge>
                  </button>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.44a5.5 5.5 0 0 1-2.39 3.62v3h3.86c2.26-2.09 3.58-5.17 3.58-8.86Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.86-3c-1.07.72-2.44 1.15-4.09 1.15-3.14 0-5.8-2.12-6.75-4.98H1.27v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.25 14.27a7.2 7.2 0 0 1 0-4.54v-3.1H1.27a12 12 0 0 0 0 10.74l3.98-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.27 6.63l3.98 3.1C6.2 6.87 8.86 4.75 12 4.75Z"
      />
    </svg>
  );
}

export function AuthCallbackScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [status, setStatus] = useState<'working' | 'done' | 'error'>('working');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');
    const googleError = params.get('error');
    if (googleError) {
      setStatus('error');
      setMessage(googleError);
      return;
    }
    if (!code || !state) {
      setStatus('error');
      setMessage('Missing authorization code.');
      return;
    }
    if (window.opener) {
      window.opener.postMessage({ type: 'sms-oauth', code, state }, window.location.origin);
      window.close();
      return;
    }
    handleOAuthRedirect(code, state)
      .then(() => {
        setStatus('done');
        setMessage(t('common.savedLocally'));
        window.setTimeout(() => navigate('/', { replace: true }), 800);
      })
      .catch((cause: unknown) => {
        setStatus('error');
        setMessage(errorMessage(cause));
      });
  }, [navigate, t]);

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-sm text-center">
        <CardHeader className="items-center">
          <div className="mb-2">
            {status === 'working' ? (
              <LoadingSpinner />
            ) : status === 'done' ? (
              <CheckCircle2 className="size-8 text-success" />
            ) : (
              <AlertTriangle className="size-8 text-destructive" />
            )}
          </div>
          <CardTitle>
            {status === 'working'
              ? t('auth.unlocking')
              : status === 'done'
                ? t('auth.signIn')
                : t('common.errorBoundaryTitle')}
          </CardTitle>
          {message ? <CardDescription>{message}</CardDescription> : null}
        </CardHeader>
        <CardContent>
          <Button
            variant="outline"
            className="w-full"
            onClick={() => navigate('/', { replace: true })}
          >
            {t('common.continue')}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export function RecoveryCodeScreen() {
  const { t } = useTranslation();
  const code = useAppStore((state) => state.recoveryCode);
  const [copied, setCopied] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  if (!code) return null;
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>{t('setup.recoveryTitle')}</CardTitle>
          <CardDescription>{t('setup.recoveryWarning')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-3">
            <code className="min-w-0 flex-1 break-all font-mono text-sm">{code}</code>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(code).catch(() => undefined);
                setCopied(true);
              }}
            >
              <Copy className="size-3.5" />
              {copied ? t('auth.copied') : t('auth.copy')}
            </Button>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
              className="mt-1"
            />
            {t('auth.iSavedIt')}
          </label>
          <Button
            className="w-full"
            disabled={!acknowledged}
            onClick={() => useAppStore.getState().patch({ recoveryCode: null })}
          >
            {t('common.continue')}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
