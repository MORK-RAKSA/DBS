import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/lib/toast';

type Stage = 'checking' | 'current' | 'available' | 'downloading' | 'installing' | 'restart' | 'error';

export function DesktopUpdates() {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [stage, setStage] = useState<Stage>('checking');
  const [version, setVersion] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const update = useRef<Update | null>(null);
  const recheck = useRef<() => void>(() => undefined);

  useEffect(() => {
    let active = true;
    let checking = false;

    async function checkForUpdate() {
      setOnline(navigator.onLine);
      if (!navigator.onLine || checking || update.current) return;
      checking = true;
      setStage('checking');
      try {
        const candidate = await check({ timeout: 15_000 });
        if (!active) {
          await candidate?.close().catch(() => undefined);
          return;
        }
        update.current = candidate;
        setVersion(candidate?.version ?? '');
        setStage(candidate ? 'available' : 'current');
      } catch {
        if (active) setStage('error');
      } finally {
        checking = false;
      }
    }

    recheck.current = () => void checkForUpdate();

    function onNetworkChange() {
      setOnline(navigator.onLine);
      if (navigator.onLine) void checkForUpdate();
    }

    let timer: number | undefined;
    void invoke<boolean>('desktop_updates_enabled').then((available) => {
      if (!active || !available) return;
      setEnabled(true);
      void checkForUpdate();
      timer = window.setInterval(() => void checkForUpdate(), 60 * 60_000);
      window.addEventListener('online', onNetworkChange);
      window.addEventListener('offline', onNetworkChange);
    }).catch(() => undefined);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('online', onNetworkChange);
      window.removeEventListener('offline', onNetworkChange);
      const candidate = update.current;
      update.current = null;
      void candidate?.close().catch(() => undefined);
    };
  }, []);

  async function restartApp() {
    try {
      await relaunch();
    } catch {
      toast.error(t('updates.restartError'));
    }
  }

  async function installUpdate() {
    const candidate = update.current;
    if (!candidate || !navigator.onLine || stage !== 'available') return;
    setStage('downloading');
    setProgress(null);
    let total = 0;
    let received = 0;
    try {
      await candidate.downloadAndInstall((event) => {
        if (event.event === 'Started') total = event.data.contentLength ?? 0;
        if (event.event === 'Progress' && total > 0) {
          received += event.data.chunkLength;
          setProgress(Math.min(100, Math.floor(received * 100 / total)));
        }
        if (event.event === 'Finished') setStage('installing');
      });
      setStage('restart');
      await restartApp();
    } catch {
      update.current = null;
      await candidate.close().catch(() => undefined);
      setStage('error');
    }
  }

  if (!enabled) return null;

  const busy = stage === 'downloading' || stage === 'installing';
  const available = stage === 'available' && online;
  const status = !online && !busy && stage !== 'restart' ? 'offline' : stage;
  const label = available ? t('updates.update') : t('updates.title');

  return (
    <>
      <Button
        variant={available ? 'default' : 'outline'}
        size="sm"
        title={label}
        aria-label={label}
        onClick={() => setOpen(true)}
      >
        <Download aria-hidden />
        <span className="hidden sm:inline">{label}</span>
      </Button>
      <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }}>
        <DialogContent showCloseButton={!busy}>
          <DialogHeader>
            <DialogTitle>{t('updates.title')}</DialogTitle>
            <DialogDescription>
              <span aria-live="polite">{t(`updates.${status}`, { version })}</span>
            </DialogDescription>
          </DialogHeader>
          {stage === 'downloading' && progress !== null ? (
            <progress aria-label={t('updates.progress')} className="w-full" max={100} value={progress} />
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              {t('common.close')}
            </Button>
            {available ? (
              <Button onClick={() => void installUpdate()}>{t('updates.install')}</Button>
            ) : stage === 'restart' ? (
              <Button onClick={() => void restartApp()}>{t('updates.restartButton')}</Button>
            ) : online && !busy ? (
              <Button onClick={() => recheck.current()} disabled={stage === 'checking'}>
                {t('updates.check')}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
