import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '@/lib/toast';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/data/confirm-dialog';
import { useAppStore } from '@/stores/app-store';
import { getDb } from '@/services/runtime';
import {
  readPreviewManifest,
  removePreviewData,
  seedPreviewData,
} from '@/services/auth/preview-data';
import { errorMessage } from '@/lib/utils';

export function PreviewDataControls() {
  const { t } = useTranslation();
  const status = useAppStore((state) => state.previewState);
  const role = useAppStore((state) => state.actor?.role);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (role !== 'ADMIN') return null;
  async function load() {
    setBusy(true);
    useAppStore.getState().patch({ previewState: 'loading' });
    try {
      await seedPreviewData(getDb());
      const manifest = await readPreviewManifest(getDb());
      useAppStore.getState().patch({ previewState: manifest?.state ?? 'none' });
      toast.success(t('preview.ready'));
    } catch (error) {
      useAppStore.getState().patch({ previewState: 'error' });
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      await removePreviewData(getDb());
      useAppStore.getState().patch({ previewState: 'removed' });
      setConfirm(false);
      toast.success(t('preview.removed'));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-xl border border-warning/40 bg-warning/5 p-4">
      <h2 className="text-sm font-semibold">{t('preview.title')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('preview.hint')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => void load()}
          loading={busy || status === 'loading'}
          disabled={status === 'active' || status === 'error'}
        >
          {t(status === 'loading' ? 'preview.loading' : 'preview.load')}
        </Button>
        {status === 'active' || status === 'error' ? (
          <Button variant="outline" size="sm" onClick={() => setConfirm(true)} disabled={busy}>
            {t('preview.remove')}
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('preview.remove')}
        description={t('preview.removeBody')}
        confirmLabel={t('preview.remove')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void remove()}
      />
    </section>
  );
}
