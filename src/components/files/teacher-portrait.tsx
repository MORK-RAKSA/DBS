import { useEffect, useState } from 'react';
import { useCollection } from '@/hooks/use-data';
import { fileObjectUrl } from '@/services/files/file-service';
import { cn } from '@/lib/utils';
import type { Teacher } from '@/types/domain';

export function TeacherPortrait({ teacher, className }: { teacher: Teacher; className?: string }) {
  const files = useCollection('files');
  const photo = files.find((file) => file.id === teacher.photoFileId);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setUrl(null);
    if (photo)
      void fileObjectUrl(photo)
        .then((value) => {
          objectUrl = value;
          if (cancelled) {
            if (value) URL.revokeObjectURL(value);
          } else setUrl(value);
        })
        .catch(() => undefined);
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photo]);
  return (
    <div
      className={cn(
        'flex w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-primary/10 text-2xl font-semibold text-primary',
        teacher.photoAspectRatio === '4:6' ? 'aspect-[4/6]' : 'aspect-[3/4]',
        className,
      )}
    >
      {url ? (
        <img src={url} alt={teacher.khmerName} className="size-full object-cover" />
      ) : (
        <span>{teacher.khmerName.charAt(0)}</span>
      )}
    </div>
  );
}
