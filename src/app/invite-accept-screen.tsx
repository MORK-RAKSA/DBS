import { LoadingSpinner } from '@/components/feedback/loading-spinner';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, KeyRound, UserCheck } from 'lucide-react';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Badge } from '@/components/ui/primitives';
import {
  acceptInviteWithPassword,
  activeGoogleClientId,
  boot,
  getInviteDetails,
  signOut,
  startGoogleFlowWithInvite,
} from '@/services/runtime';
import { useAppStore } from '@/stores/app-store';
import { errorMessage } from '@/lib/utils';
import type { EntityOf } from '@/types/domain';

function extractToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('token=')) {
    try {
      const parsed = new URL(trimmed.startsWith('http') ? trimmed : `http://${trimmed}`);
      return (parsed.searchParams.get('token') || trimmed).trim();
    } catch {
      const match = trimmed.match(/token=([^&]+)/);
      if (match) return decodeURIComponent(match[1]).trim();
    }
  }
  return trimmed;
}

export function InviteAcceptScreen() {
  useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryToken = extractToken(searchParams.get('token') ?? '');
  const currentActor = useAppStore((state) => state.actor);

  const [tokenInput, setTokenInput] = useState(queryToken);
  const [token, setToken] = useState(queryToken);
  const [loading, setLoading] = useState(Boolean(queryToken));
  const [details, setDetails] = useState<{ user: EntityOf<'users'>; schoolName: string } | null>(
    null,
  );
  const [tokenError, setTokenError] = useState<string | null>(null);

  // Form states
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const cleanToken = extractToken(token);
      if (!cleanToken) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setTokenError(null);
      try {
        await boot();
        const data = await getInviteDetails(cleanToken);
        if (cancelled) return;
        if (!data) {
          setTokenError('This invitation link is invalid, expired, or has already been used.');
          setDetails(null);
        } else {
          setDetails(data);
          setUsername(data.user.username || data.user.email.split('@')[0] || '');
        }
      } catch (err) {
        if (!cancelled) {
          setTokenError(errorMessage(err));
          setDetails(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleActivatePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!username.trim() || username.trim().length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await acceptInviteWithPassword(token, {
        username: username.trim(),
        password,
        displayName: details?.user.displayName,
      });
      toast.success('Account activated! Welcome to the school management system.');
      navigate('/', { replace: true });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleInvite() {
    setSubmitting(true);
    setError(null);
    try {
      await startGoogleFlowWithInvite(token);
    } catch (cause) {
      setError(errorMessage(cause));
      setSubmitting(false);
    }
  }

  const activeClientId = activeGoogleClientId();

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-primary/10 via-background to-background p-4">
      <div className="w-full max-w-md space-y-4">
        <Card className="shadow-md">
          <CardHeader className="items-center text-center pb-4">
            <div className="mb-3 flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
              <img
                src="/school-crest.png"
                alt="School crest"
                className="size-full object-contain p-2"
              />
            </div>
            <CardTitle className="text-xl">
              {details?.schoolName || 'Don Bosco School Management'}
            </CardTitle>
            <CardDescription>
              {details ? 'Invitation Acceptance' : 'Activate Your School Account'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {currentActor ? (
              <div className="flex items-center justify-between rounded-lg border bg-muted/40 p-2.5 text-xs">
                <span className="truncate text-muted-foreground">
                  Signed in as{' '}
                  <strong className="text-foreground">{currentActor.displayName}</strong>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs text-destructive hover:bg-destructive/10"
                  onClick={() => void signOut()}
                >
                  Sign out
                </Button>
              </div>
            ) : null}

            {loading ? (
              <div className="flex flex-col items-center justify-center py-8 text-center text-sm text-muted-foreground gap-3">
                <LoadingSpinner />
                <p>Verifying invitation token…</p>
              </div>
            ) : !details ? (
              <div className="space-y-4">
                {tokenError && (
                  <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                    <AlertCircle className="size-4 shrink-0 mt-0.5" />
                    <p>{tokenError}</p>
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="token-input">Paste your invitation code or link</Label>
                  <Input
                    id="token-input"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="inv_... or http://.../invite?token=..."
                  />
                </div>
                <Button
                  className="w-full"
                  onClick={() => {
                    const clean = extractToken(tokenInput);
                    setToken(clean);
                  }}
                  disabled={!tokenInput.trim()}
                >
                  Verify Invitation
                </Button>
                <div className="pt-2 text-center">
                  <Button variant="ghost" size="sm" onClick={() => navigate('/')}>
                    Return to Sign In
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Invitee summary card */}
                <div className="rounded-lg border border-primary/20 bg-primary/5 p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground text-sm flex items-center gap-1.5">
                      <UserCheck className="size-4 text-primary" />
                      {details.user.displayName}
                    </span>
                    <Badge variant={details.user.role === 'ADMIN' ? 'default' : 'secondary'}>
                      {details.user.role}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground">{details.user.email}</p>
                  <p className="text-[11px] text-muted-foreground pt-1 border-t border-border/50">
                    Create your login credentials below or sign in directly with Google.
                  </p>
                </div>

                {error && (
                  <div className="rounded-md bg-destructive/10 p-3 text-xs text-destructive">
                    {error}
                  </div>
                )}

                {/* Form to set username and password */}
                <form onSubmit={handleActivatePassword} className="space-y-3 pt-1">
                  <div className="space-y-1.5">
                    <Label htmlFor="username" className="text-xs">
                      Choose Username
                    </Label>
                    <Input
                      id="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="e.g. sokha"
                      autoComplete="username"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="password" className="text-xs">
                      Choose Password
                    </Label>
                    <div className="relative">
                      <Input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 6 characters"
                        autoComplete="new-password"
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

                  <div className="space-y-1.5">
                    <Label htmlFor="confirm-password" className="text-xs">
                      Confirm Password
                    </Label>
                    <Input
                      id="confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      autoComplete="new-password"
                      required
                    />
                  </div>

                  <Button type="submit" className="w-full mt-2" loading={submitting}>
                    <KeyRound className="size-4" />
                    Activate Account & Sign In
                  </Button>
                </form>

                {/* Or sign in with Google */}
                {activeClientId && (
                  <div className="space-y-3 pt-2">
                    <div className="relative flex items-center justify-center text-xs text-muted-foreground">
                      <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-border" />
                      </div>
                      <span className="relative bg-card px-2">or continue with</span>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      className="w-full gap-2 text-xs"
                      onClick={handleGoogleInvite}
                      disabled={submitting}
                    >
                      <GoogleMark />
                      Sign in with Google ({details.user.email})
                    </Button>
                  </div>
                )}

                <div className="pt-2 text-center">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate('/')}
                    className="text-xs text-muted-foreground"
                  >
                    Back to Sign In
                  </Button>
                </div>
              </div>
            )}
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
