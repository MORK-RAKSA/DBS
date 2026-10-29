import { readPreviewManifest } from '@/services/auth/preview-data';
import { useEffect } from 'react';
import { ErrorBoundary } from '@/app/error-boundary';
import {
  BootScreen,
  FatalScreen,
  LockScreen,
  RecoveryCodeScreen,
  SignInScreen,
} from '@/app/auth-screens';
import { AppShell } from '@/components/layout/app-shell';
import { useAppStore } from '@/stores/app-store';
import { boot, getDbOrNull } from '@/services/runtime';

export function App() {
  const store = useAppStore();
  const { phase, recoveryCode } = store;
  const actorRole = store.actor?.role;

  useEffect(() => {
    void boot();
  }, []);

  useEffect(() => {
    if (phase !== 'ready' || !actorRole) return;
    const db = getDbOrNull();
    if (!db) return;
    let mounted = true;
    void (async () => {
      const previous = await readPreviewManifest(db);
      if (mounted) useAppStore.getState().patch({ previewState: previous?.state ?? 'none' });
    })().catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [phase, actorRole]);

  if (phase === 'fatal') {
    return (
      <ErrorBoundary>
        <FatalScreen />
      </ErrorBoundary>
    );
  }

  if (phase === 'booting') {
    return <BootScreen />;
  }

  if (phase === 'setup' || phase === 'signedOut') {
    return <SignInScreen />;
  }

  if (phase === 'locked') {
    return <LockScreen />;
  }

  if (recoveryCode) {
    return <RecoveryCodeScreen />;
  }

  if (phase !== 'ready' || !getDbOrNull()) {
    return <BootScreen />;
  }

  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
