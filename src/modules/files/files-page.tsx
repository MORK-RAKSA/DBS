import { classLabel } from '@/lib/school-labels';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Eye, FileText, Paperclip, ShieldAlert, Trash2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/primitives';
import { EmptyState } from '@/components/feedback/empty-state';
import { ConfirmDialog } from '@/components/data/confirm-dialog';
import { useCollection, useLookupMaps } from '@/hooks/use-data';
import { usePermissions } from '@/hooks/use-permissions';
import { deleteFile, fileObjectUrl } from '@/services/files/file-service';
import { formatDateTime } from '@/lib/date';
import { errorMessage } from '@/lib/utils';
import type { EntityOf } from '@/types/domain';

export function FilesPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'km' ? 'km' : 'en';
  const files = useCollection('files');
  const { can } = usePermissions();
  const { studentMap, classMap } = useLookupMaps();
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<{ url: string; record: EntityOf<'files'> } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<EntityOf<'files'> | null>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  const canSeeRestricted = can('FILE_RESTRICTED_VIEW');
  const rows = useMemo(
    () =>
      files
        .filter((file) => canSeeRestricted || !file.restricted)
        .filter((file) => !query.trim() || `${file.fileName} ${file.ownerType} ${file.mimeType}`.toLowerCase().includes(query.toLowerCase()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [files, query, canSeeRestricted],
  );

  function ownerLabel(file: EntityOf<'files'>): string {
    if (file.ownerType === 'student') return studentMap.get(file.ownerId)?.khmerName ?? t('students.title');
    if (file.ownerType === 'class') {
      const item = classMap.get(file.ownerId);
      return item ? classLabel(item) : t('classes.title');
    }
    return file.ownerType;
  }

  async function openPreview(record: EntityOf<'files'>) {
    try {
      const url = await fileObjectUrl(record);
      if (!url) {
        toast.error(t('files.localOnly'));
        return;
      }
      setPreview({ url, record });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function remove() {
    if (!pendingDelete) return;
    try {
      await deleteFile(pendingDelete);
      toast.success(t('common.savedLocally'));
      setPendingDelete(null);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <div>
      <PageHeader title={t('files.title')} subtitle={t('files.subtitle')} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('common.searchPlaceholder')}
          className="max-w-xs"
        />
        <Badge variant="muted">{rows.length}</Badge>
        <span className="ml-auto flex items-center gap-1 text-[11px] text-muted-foreground">
          <ShieldAlert className="size-3.5" />
          {t('files.allowed')} · {t('files.maxSize')}
        </span>
      </div>

      {rows.length === 0 ? (
        <EmptyState title={t('files.noFiles')} description={t('files.dropHint')} />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead>{t('common.name')}</TableHead>
                  <TableHead>{t('audit.entity')}</TableHead>
                  <TableHead>{t('common.status')}</TableHead>
                  <TableHead>{t('common.time')}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((file) => (
                  <TableRow key={file.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Paperclip className="size-3.5 shrink-0 text-muted-foreground" />
                        <div className="min-w-0">
                          <p className="max-w-[280px] truncate text-xs font-medium">{file.fileName}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {(file.size / 1024).toFixed(0)} KB · {file.mimeType}
                          </p>
                        </div>
                        {file.restricted ? <Badge variant="destructive">{t('files.restricted')}</Badge> : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">{ownerLabel(file)}</TableCell>
                    <TableCell>
                      <Badge variant={file.status === 'UPLOADED' ? 'success' : file.status === 'FAILED' ? 'destructive' : 'warning'}>
                        {t(`status.${file.status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-[11px] text-muted-foreground">
                      {formatDateTime(file.createdAt, language)}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon-sm" aria-label={t('common.preview')} onClick={() => void openPreview(file)}>
                          <Eye className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t('common.download')}
                          onClick={async () => {
                            const url = await fileObjectUrl(file);
                            if (!url) return toast.error(t('files.localOnly'));
                            const anchor = document.createElement('a');
                            anchor.href = url;
                            anchor.download = file.fileName;
                            anchor.click();
                            setTimeout(() => URL.revokeObjectURL(url), 4000);
                          }}
                        >
                          <Download className="size-4" />
                        </Button>
                        {can('FILE_DELETE') ? (
                          <Button variant="ghost" size="icon-sm" aria-label={t('common.delete')} onClick={() => setPendingDelete(file)}>
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Dialog open={Boolean(preview)} onOpenChange={(value) => !value && setPreview(null)}>
        {preview ? (
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-sm">
                <FileText className="size-4" />
                {preview.record.fileName}
              </DialogTitle>
            </DialogHeader>
            <div className="max-h-[70vh] overflow-auto rounded-md border bg-muted/20 p-2">
              {preview.record.mimeType.startsWith('image/') ? (
                <img src={preview.url} alt={preview.record.fileName} className="mx-auto max-h-[64vh] rounded object-contain" />
              ) : preview.record.mimeType === 'application/pdf' ? (
                <iframe src={preview.url} title={preview.record.fileName} className="h-[64vh] w-full rounded" />
              ) : (
                <p className="p-6 text-center text-sm text-muted-foreground">{t('files.previewUnavailable')}</p>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">{t('files.localOnly')}</p>
          </DialogContent>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(value) => !value && setPendingDelete(null)}
        title={t('files.deleteConfirm')}
        description={pendingDelete?.fileName}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        onConfirm={remove}
      />
    </div>
  );
}
