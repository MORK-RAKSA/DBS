import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '@/lib/toast';
import { Download, Eye, FileText, Loader2, Paperclip, Trash2, Upload, ZoomIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useCollection } from '@/hooks/use-data';
import { deleteFile, fileObjectUrl, uploadFile } from '@/services/files/file-service';
import { errorMessage } from '@/lib/utils';
import { ALLOWED_DOCUMENT_TYPES } from '@/lib/constants';
import { cn } from '@/lib/utils';
import type { FileRecord } from '@/types/domain';

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface AttachedFileItemProps {
  file: FileRecord;
  readOnly?: boolean;
  onDelete?: () => void;
  onPreview: (url: string, file: FileRecord) => void;
}

function AttachedFileItem({ file, readOnly, onDelete, onPreview }: AttachedFileItemProps) {
  const { t } = useTranslation();
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const isImage = file.mimeType.startsWith('image/');

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    if (isImage) {
      setLoading(true);
      fileObjectUrl(file)
        .then((res) => {
          if (active && res) {
            createdUrl = res;
            setUrl(res);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [file.id, file.localCacheKey, file.driveFileId, isImage]);

  return (
    <li className="flex items-center justify-between gap-3 rounded-lg border bg-card p-2 text-sm shadow-xs transition-colors hover:bg-muted/40">
      <div className="flex min-w-0 items-center gap-2.5">
        {isImage ? (
          <button
            type="button"
            onClick={() => url && onPreview(url, file)}
            className="group relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/60 transition-transform active:scale-95"
            title={t('common.preview', 'Click to preview')}
          >
            {url ? (
              <>
                <img src={url} alt={file.fileName} className="size-full object-cover" />
                <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                  <ZoomIn className="size-4 text-white" />
                </span>
              </>
            ) : loading ? (
              <Loader2 className="size-4 animate-spin text-muted-foreground" />
            ) : (
              <FileText className="size-4 text-muted-foreground" />
            )}
          </button>
        ) : (
          <div className="flex size-10 shrink-0 items-center justify-center rounded-md border bg-muted/40">
            <Paperclip className="size-4 text-muted-foreground" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              'truncate font-medium text-foreground',
              isImage && url && 'cursor-pointer hover:underline',
            )}
            onClick={() => isImage && url && onPreview(url, file)}
          >
            {file.fileName}
          </p>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>{formatFileSize(file.size)}</span>
            <span>·</span>
            <span className="uppercase text-[10.5px] font-medium tracking-wider">
              {t(`status.${file.status}`)}
            </span>
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {isImage && url ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1 px-2 text-xs font-medium text-primary hover:bg-primary/10"
            onClick={() => onPreview(url, file)}
          >
            <Eye className="size-3.5" />
            <span className="hidden sm:inline">{t('common.preview', 'Preview')}</span>
          </Button>
        ) : null}

        {url ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 text-muted-foreground hover:text-foreground"
            asChild
            title={t('common.download', 'Download')}
          >
            <a href={url} download={file.fileName} target="_blank" rel="noopener noreferrer">
              <Download className="size-3.5" />
            </a>
          </Button>
        ) : null}

        {!readOnly ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 text-destructive hover:bg-destructive/10"
            onClick={onDelete}
            title={t('common.delete')}
          >
            <Trash2 className="size-3.5" />
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function FileUpload({
  ownerType,
  ownerId,
  restricted = false,
  label,
  compact = false,
  readOnly = false,
  onUploaded,
}: {
  ownerType: string;
  ownerId: string;
  restricted?: boolean;
  label?: string;
  compact?: boolean;
  readOnly?: boolean;
  onUploaded?: () => void;
}) {
  const { t } = useTranslation();
  const files = useCollection('files');
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [previewState, setPreviewState] = useState<{ url: string; file: FileRecord } | null>(null);

  const attached = files.filter((file) => file.ownerType === ownerType && file.ownerId === ownerId);

  async function handleFiles(list: FileList | null) {
    if (!list || list.length === 0 || readOnly) return;
    setBusy(true);
    try {
      for (const file of Array.from(list)) {
        const record = await uploadFile({ file, ownerType, ownerId, restricted });
        if (record.status === 'FAILED') {
          toast.warning(record.failureReason || t('files.queued'));
        } else if (record.status === 'UPLOADED') {
          toast.success(t('files.uploaded'));
        } else {
          toast.info(t('files.queued'));
        }
      }
      onUploaded?.();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="space-y-3">
      {!readOnly ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click();
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragOver(false);
            void handleFiles(event.dataTransfer.files);
          }}
          className={cn(
            'flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 text-center transition-colors',
            compact ? 'py-3' : 'py-6',
            dragOver ? 'border-primary bg-primary/5' : 'hover:bg-muted/50',
          )}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ALLOWED_DOCUMENT_TYPES.join(',')}
            className="hidden"
            onChange={(event) => void handleFiles(event.target.files)}
          />
          {busy ? (
            <Loader2 className="mb-2 size-5 animate-spin text-primary" />
          ) : (
            <Upload className="mb-2 size-5 text-muted-foreground" />
          )}
          <p className="text-sm font-medium">{label ?? t('files.upload')}</p>
          <p className="text-[11px] text-muted-foreground">
            {t('files.allowed')} · {t('files.maxSize')}
          </p>
        </div>
      ) : null}

      {attached.length > 0 ? (
        <ul className="space-y-1.5">
          {attached.map((file) => (
            <AttachedFileItem
              key={file.id}
              file={file}
              readOnly={readOnly}
              onPreview={(url, f) => setPreviewState({ url, file: f })}
              onDelete={async () => {
                await deleteFile(file);
                onUploaded?.();
              }}
            />
          ))}
        </ul>
      ) : readOnly ? (
        <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          <FileText className="mx-auto mb-1.5 size-6 text-muted-foreground/60" />
          <p>{t('files.noFiles', 'No files or images attached')}</p>
        </div>
      ) : null}

      {/* Image Preview Modal */}
      <Dialog open={!!previewState} onOpenChange={(open) => !open && setPreviewState(null)}>
        {previewState ? (
          <DialogContent wide className="max-w-3xl p-4 sm:p-6">
            <DialogHeader className="mb-3">
              <DialogTitle className="flex items-center gap-2 truncate text-base">
                <FileText className="size-4 shrink-0 text-primary" />
                <span className="truncate">{previewState.file.fileName}</span>
              </DialogTitle>
            </DialogHeader>

            <div className="flex max-h-[70vh] min-h-[240px] items-center justify-center overflow-hidden rounded-lg bg-black/90 p-2">
              <img
                src={previewState.url}
                alt={previewState.file.fileName}
                className="max-h-[66vh] w-auto max-w-full rounded object-contain shadow-md"
              />
            </div>

            <DialogFooter className="mt-4 flex-row items-center justify-between gap-2 sm:justify-between">
              <span className="text-xs text-muted-foreground">
                {formatFileSize(previewState.file.size)} · {previewState.file.mimeType}
              </span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" asChild>
                  <a href={previewState.url} download={previewState.file.fileName}>
                    <Download className="mr-1.5 size-3.5" />
                    {t('common.download', 'Download')}
                  </a>
                </Button>
                <Button size="sm" onClick={() => setPreviewState(null)}>
                  {t('common.close', 'Close')}
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}
