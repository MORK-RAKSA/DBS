import { nowIso } from '@/lib/date';
import { withRetry } from './retry';
import {
  DRIVE_FOLDERS,
  DriveError,
  type DriveFileContent,
  type DriveFileMeta,
  type DrivePort,
  type DriveStructure,
  type DriveUploadResult,
} from './types';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface GoogleDriveConfig {
  clientId: string;
  driveType: 'MY_DRIVE' | 'SHARED_DRIVE';
  sharedDriveId: string | null;
  rootFolderName: string;
  /** Called for each request; must return a valid access token. */
  getAccessToken: () => Promise<string>;
  /** Called after a 401 so the session can refresh once. */
  refreshAccessToken?: () => Promise<string | null>;
}

interface DriveFileResource {
  id: string;
  name: string;
  parents?: string[];
  modifiedTime?: string;
  version?: string;
  size?: string;
  md5Checksum?: string;
  mimeType?: string;
  trashed?: boolean;
}

/**
 * Google Drive API v3 implementation.
 *
 * Structure: one file per record under `entities/<collection>/<uuid>.json`,
 * plus human-readable folders for browsing in Drive. School data is never
 * merged into a single JSON document.
 *
 * Shared Drives: every request sets supportsAllDrives and corpora=drive with
 * driveId; My Drive uses corpora=user. Folder permissions are NOT changed by
 * this client — an Admin must share the school folder with approved staff
 * Google accounts. See docs/GOOGLE_DRIVE_SETUP.md.
 */
export class GoogleDriveClient implements DrivePort {
  readonly kind = 'google' as const;
  private folderCache = new Map<string, string>();
  private rootId: string | null = null;
  private refreshed = false;

  constructor(private readonly config: GoogleDriveConfig) {}

  private params(extra: Record<string, string> = {}): string {
    const params = new URLSearchParams({
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      ...extra,
    });
    return params.toString();
  }

  private async token(forceRefresh = false): Promise<string> {
    if (forceRefresh && this.config.refreshAccessToken && !this.refreshed) {
      this.refreshed = true;
      const refreshed = await this.config.refreshAccessToken();
      if (refreshed) return refreshed;
    }
    return this.config.getAccessToken();
  }

  private async request(
    path: string,
    init: RequestInit = {},
    { raw = false }: { raw?: boolean } = {},
  ): Promise<Response> {
    return withRetry(async () => {
      const token = await this.token();
      const response = await fetch(path, {
        ...init,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init.headers ?? {}),
        },
      });
      if (response.ok) return response;
      if (response.status === 401) {
        const refreshed = await this.config.refreshAccessToken?.().catch(() => null);
        if (refreshed) {
          const retry = await fetch(path, {
            ...init,
            headers: { Authorization: `Bearer ${refreshed}`, ...(init.headers ?? {}) },
          });
          if (retry.ok) return retry;
        }
        throw new DriveError('Google authorization expired. Sign in again.', 401, false, undefined, 'AUTH');
      }
      if (response.status === 404 && raw) throw new DriveError('File not found', 404, false);
      const body = (await response.json().catch(() => ({}))) as {
        error?: { message?: string; errors?: { reason?: string }[] };
      };
      const reason = body.error?.errors?.[0]?.reason;
      const retryAfterHeader = response.headers.get('retry-after');
      const retryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : undefined;
      const retryable =
        response.status === 429 ||
        response.status >= 500 ||
        (response.status === 403 &&
          ['rateLimitExceeded', 'userRateLimitExceeded', 'backendError'].includes(reason ?? ''));
      throw new DriveError(
        body.error?.message ?? `Google Drive request failed (${response.status})`,
        response.status,
        retryable,
        retryAfterMs,
        reason,
      );
    });
  }

  private driveQuery(extra: Record<string, string>): Record<string, string> {
    const base: Record<string, string> = { ...extra };
    if (this.config.driveType === 'SHARED_DRIVE' && this.config.sharedDriveId) {
      base.corpora = 'drive';
      base.driveId = this.config.sharedDriveId;
    } else {
      base.corpora = 'user';
    }
    return base;
  }

  async ensureStructure(): Promise<DriveStructure> {
    const rootId = await this.ensureRootFolder();
    const folders: Record<string, string> = {};
    // Create parents before children.
    const ordered = [...DRIVE_FOLDERS].sort((a, b) => a.split('/').length - b.split('/').length);
    for (const key of ordered) {
      folders[key] = await this.ensureFolder(key, rootId);
    }
    return {
      rootFolderId: rootId,
      folders,
      driveType: this.config.driveType,
    };
  }

  private async ensureRootFolder(): Promise<string> {
    if (this.rootId) return this.rootId;
    const query = this.driveQuery({
      q: `name = '${escapeQuery(this.config.rootFolderName)}' and mimeType = '${FOLDER_MIME}' and trashed = false`,
      fields: 'files(id,name,parents)',
      pageSize: '10',
    });
    const response = await this.request(`${API}/files?${this.params(query)}`);
    const data = (await response.json()) as { files?: DriveFileResource[] };
    const existing = data.files?.[0];
    if (existing) {
      this.rootId = existing.id;
      return existing.id;
    }
    const created = await this.createFolder(this.config.rootFolderName, null, 'root');
    this.rootId = created;
    return created;
  }

  async ensureFolder(key: string, parentId?: string): Promise<string> {
    const cached = this.folderCache.get(key);
    if (cached) return cached;
    const parent = parentId ?? (await this.ensureRootFolder());
    if (key.includes('/')) {
      const [head, ...rest] = key.split('/');
      const headId = await this.ensureFolder(head!, parent);
      return this.ensureFolder(rest.join('/'), headId);
    }
    const query = this.driveQuery({
      q: `name = '${escapeQuery(key)}' and mimeType = '${FOLDER_MIME}' and '${parent}' in parents and trashed = false`,
      fields: 'files(id,name)',
      pageSize: '10',
    });
    const response = await this.request(`${API}/files?${this.params(query)}`);
    const data = (await response.json()) as { files?: DriveFileResource[] };
    const existing = data.files?.[0];
    if (existing) {
      this.folderCache.set(key, existing.id);
      return existing.id;
    }
    const created = await this.createFolder(key, key, parent);
    this.folderCache.set(key, created);
    return created;
  }

  private async createFolder(name: string, appFolderKey: string | null, parentId: string): Promise<string> {
    const response = await this.request(
      `${API}/files?${this.params({ fields: 'id,name' })}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          mimeType: FOLDER_MIME,
          parents: [parentId],
          appProperties: appFolderKey ? { smsFolderKey: appFolderKey } : undefined,
        }),
      },
    );
    const data = (await response.json()) as DriveFileResource;
    return data.id;
  }

  async listFiles(folderKey: string, modifiedSince?: string | null): Promise<DriveFileMeta[]> {
    const folderId = await this.ensureFolder(folderKey);
    const files: DriveFileMeta[] = [];
    let pageToken: string | undefined;
    do {
      const query = this.driveQuery({
        q: [
          `'${folderId}' in parents`,
          'trashed = false',
          "mimeType != 'application/vnd.google-apps.folder'",
          modifiedSince ? `modifiedTime > '${modifiedSince}'` : '',
        ]
          .filter(Boolean)
          .join(' and '),
        fields: 'nextPageToken,files(id,name,parents,modifiedTime,version,size,md5Checksum)',
        pageSize: '1000',
        orderBy: 'modifiedTime',
        ...(pageToken ? { pageToken } : {}),
      });
      const response = await this.request(`${API}/files?${this.params(query)}`);
      const data = (await response.json()) as {
        nextPageToken?: string;
        files?: DriveFileResource[];
      };
      for (const file of data.files ?? []) {
        files.push({
          id: file.id,
          name: file.name,
          parentId: file.parents?.[0] ?? folderId,
          modifiedTime: file.modifiedTime ?? nowIso(),
          version: Number(file.version ?? 0),
          size: Number(file.size ?? 0),
          md5Checksum: file.md5Checksum,
        });
      }
      pageToken = data.nextPageToken;
    } while (pageToken);
    return files;
  }

  async download(fileId: string): Promise<DriveFileContent | null> {
    try {
      const metaResponse = await this.request(
        `${API}/files/${encodeURIComponent(fileId)}?${this.params({
          fields: 'id,name,parents,modifiedTime,version,size,md5Checksum',
        })}`,
      );
      const meta = (await metaResponse.json()) as DriveFileResource;
      const contentResponse = await this.request(
        `${API}/files/${encodeURIComponent(fileId)}?${this.params({ alt: 'media' })}`,
        {},
        { raw: true },
      );
      return {
        meta: {
          id: meta.id,
          name: meta.name,
          parentId: meta.parents?.[0] ?? '',
          modifiedTime: meta.modifiedTime ?? nowIso(),
          version: Number(meta.version ?? 0),
          size: Number(meta.size ?? 0),
          md5Checksum: meta.md5Checksum,
        },
        content: await contentResponse.text(),
      };
    } catch (error) {
      if (error instanceof DriveError && error.status === 404) return null;
      throw error;
    }
  }

  async upload(options: {
    folderKey: string;
    fileName: string;
    content: string;
    existingFileId?: string | null;
  }): Promise<DriveUploadResult> {
    if (options.existingFileId) {
      return this.update(options.existingFileId, options.content);
    }
    const folderId = await this.ensureFolder(options.folderKey);
    const boundary = `sms-${crypto.randomUUID()}`;
    const metadata = {
      name: options.fileName,
      parents: [folderId],
      mimeType: 'application/json',
      appProperties: { sms: 'true' },
    };
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
      `${options.content}\r\n--${boundary}--`;
    const response = await this.request(
      `${UPLOAD_API}/files?${this.params({
        uploadType: 'multipart',
        fields: 'id,modifiedTime,version',
      })}`,
      {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      },
    );
    const data = (await response.json()) as DriveFileResource & { etag?: string };
    return {
      id: data.id,
      modifiedTime: data.modifiedTime ?? nowIso(),
      version: Number(data.version ?? 0),
      etag: response.headers.get('etag') ?? data.etag,
    };
  }

  async update(fileId: string, content: string, etag?: string): Promise<DriveUploadResult> {
    const response = await this.request(
      `${UPLOAD_API}/files/${encodeURIComponent(fileId)}?${this.params({
        uploadType: 'media',
        fields: 'id,modifiedTime,version',
      })}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(etag ? { 'If-Match': etag } : {}),
        },
        body: content,
      },
    );
    const data = (await response.json()) as DriveFileResource & { etag?: string };
    return {
      id: data.id,
      modifiedTime: data.modifiedTime ?? nowIso(),
      version: Number(data.version ?? 0),
      etag: response.headers.get('etag') ?? data.etag,
    };
  }

  async remove(fileId: string): Promise<void> {
    await this.request(
      `${API}/files/${encodeURIComponent(fileId)}?${this.params()}`,
      { method: 'DELETE' },
    );
  }

  async quota(): Promise<{ used: number; limit: number } | null> {
    try {
      const response = await this.request(`${API}/about?${this.params({ fields: 'storageQuota' })}`);
      const data = (await response.json()) as {
        storageQuota?: { usage?: string; limit?: string };
      };
      return {
        used: Number(data.storageQuota?.usage ?? 0),
        limit: Number(data.storageQuota?.limit ?? 0),
      };
    } catch {
      return null;
    }
  }

  /* ------------------------------------------------------------- attachments */

  /** Uploads a binary attachment (photo/document) and returns its Drive id. */
  async uploadBinary(options: {
    fileName: string;
    mimeType: string;
    bytes: Uint8Array;
    folderKey: string;
  }): Promise<DriveUploadResult> {
    const folderId = await this.ensureFolder(options.folderKey);
    const boundary = `sms-bin-${crypto.randomUUID()}`;
    const metadata = {
      name: options.fileName,
      parents: [folderId],
      mimeType: options.mimeType,
      appProperties: { smsAttachment: 'true' },
    };
    const encoder = new TextEncoder();
    const prefix = encoder.encode(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
        metadata,
      )}\r\n--${boundary}\r\nContent-Type: ${options.mimeType}\r\n\r\n`,
    );
    const suffix = encoder.encode(`\r\n--${boundary}--`);
    const body = new Uint8Array(prefix.length + options.bytes.length + suffix.length);
    body.set(prefix, 0);
    body.set(options.bytes, prefix.length);
    body.set(suffix, prefix.length + options.bytes.length);
    const response = await this.request(
      `${UPLOAD_API}/files?${this.params({
        uploadType: 'multipart',
        fields: 'id,modifiedTime,version',
      })}`,
      {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: body as unknown as BodyInit,
      },
    );
    const data = (await response.json()) as DriveFileResource;
    return {
      id: data.id,
      modifiedTime: data.modifiedTime ?? nowIso(),
      version: Number(data.version ?? 0),
    };
  }

  async downloadBinary(fileId: string): Promise<Uint8Array> {
    const response = await this.request(
      `${API}/files/${encodeURIComponent(fileId)}?${this.params({ alt: 'media' })}`,
      {},
      { raw: true },
    );
    return new Uint8Array(await response.arrayBuffer());
  }
}

function escapeQuery(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}
