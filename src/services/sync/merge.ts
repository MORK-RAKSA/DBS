import { nowIso } from '@/lib/date';
import type { AnyRecord } from '@/types/domain';

/**
 * Field-level three-way merge.
 *
 * A naive last-write-wins policy is unacceptable for student records, so:
 *  - changes to different fields are preserved automatically
 *  - changes to the same field with different values become an explicit
 *    conflict that only an authorised user can resolve
 *  - deletions are treated as a field, so delete-vs-edit is a conflict rather
 *    than a silent loss
 *
 * Google Drive provides no distributed transactions; this merge runs on a
 * client and its result is uploaded, therefore clients can race. The revision
 * check before every upload narrows (but cannot eliminate) that window. See
 * docs/ARCHITECTURE.md.
 */

export const META_FIELDS = new Set([
  'id',
  'schemaVersion',
  'revision',
  'syncedRevision',
  'createdAt',
  'updatedAt',
  'createdBy',
  'updatedBy',
  'deleted',
  'deletedAt',
  'lastDeviceId',
]);

export interface FieldConflict {
  field: string;
  localValue: string;
  remoteValue: string;
}

export interface MergeResult {
  status: 'equal' | 'merged' | 'conflict';
  record: AnyRecord;
  conflicts: FieldConflict[];
  mergedFields: string[];
}

function stableStringify(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

export function valuesEqual(a: unknown, b: unknown): boolean {
  return stableStringify(a) === stableStringify(b);
}

function displayValue(value: unknown): string {
  if (value === undefined) return '—';
  if (value === null) return '—';
  if (typeof value === 'string') return value.length > 300 ? `${value.slice(0, 300)}…` : value;
  if (typeof value === 'object') {
    const text = stableStringify(value);
    return text.length > 300 ? `${text.slice(0, 300)}…` : text;
  }
  return String(value);
}

export function mergeRecords(
  local: AnyRecord,
  remote: AnyRecord,
  base: AnyRecord | null,
  actor: { id: string; displayName?: string },
): MergeResult {
  const keys = new Set<string>([...Object.keys(local), ...Object.keys(remote)]);
  const merged: Record<string, unknown> = { ...local };
  const conflicts: FieldConflict[] = [];
  const mergedFields: string[] = [];
  let changed = false;

  for (const key of keys) {
    if (META_FIELDS.has(key)) continue;
    const localValue = (local as Record<string, unknown>)[key];
    const remoteValue = (remote as Record<string, unknown>)[key];
    if (valuesEqual(localValue, remoteValue)) continue;

    const baseValue = base ? (base as Record<string, unknown>)[key] : undefined;
    const localChanged = base ? !valuesEqual(localValue, baseValue) : true;
    const remoteChanged = base ? !valuesEqual(remoteValue, baseValue) : true;

    if (localChanged && remoteChanged) {
      // For file records, an uploaded state with a Drive file ID automatically advances a queued state
      if (
        key === 'status' &&
        ((localValue === 'UPLOADED' && remoteValue === 'QUEUED') ||
          (remoteValue === 'UPLOADED' && localValue === 'QUEUED'))
      ) {
        merged[key] = localValue === 'UPLOADED' ? localValue : remoteValue;
        mergedFields.push(key);
        changed = true;
        continue;
      }
      if (
        (key === 'driveFileId' || key === 'uploadedAt') &&
        Boolean(localValue) !== Boolean(remoteValue)
      ) {
        merged[key] = localValue || remoteValue;
        mergedFields.push(key);
        changed = true;
        continue;
      }

      conflicts.push({
        field: key,
        localValue: displayValue(localValue),
        remoteValue: displayValue(remoteValue),
      });
      continue;
    }
    if (localChanged) {
      merged[key] = localValue;
      mergedFields.push(key);
      changed = true;
    } else if (remoteChanged) {
      merged[key] = remoteValue;
      mergedFields.push(key);
      changed = true;
    }
  }

  // Deletion is a first-class change and can conflict with an edit.
  if (local.deleted !== remote.deleted) {
    const baseDeleted = base?.deleted;
    const localChanged = baseDeleted === undefined || local.deleted !== baseDeleted;
    const remoteChanged = baseDeleted === undefined || remote.deleted !== baseDeleted;
    const remoteEditedOtherFields = Object.entries(remote).some(
      ([key, value]) => !META_FIELDS.has(key) && !valuesEqual(value, base?.[key]),
    );
    const localEditedOtherFields = Object.entries(local).some(
      ([key, value]) => !META_FIELDS.has(key) && !valuesEqual(value, base?.[key]),
    );
    // Deleting on one side while the other side edited the record is never
    // resolved automatically: someone must decide whether to keep the edit or
    // honour the deletion.
    const deleteVsEdit =
      (local.deleted && remoteEditedOtherFields) || (remote.deleted && localEditedOtherFields);
    if (deleteVsEdit) {
      conflicts.push({
        field: 'deleted',
        localValue: local.deleted ? 'deleted' : 'active',
        remoteValue: remote.deleted ? 'deleted' : 'active',
      });
    } else if (localChanged && remoteChanged) {
      conflicts.push({
        field: 'deleted',
        localValue: local.deleted ? 'deleted' : 'active',
        remoteValue: remote.deleted ? 'deleted' : 'active',
      });
    } else if (localChanged) {
      merged.deleted = local.deleted;
      merged.deletedAt = local.deletedAt;
      mergedFields.push('deleted');
      changed = true;
    } else {
      merged.deleted = remote.deleted;
      merged.deletedAt = remote.deletedAt;
      mergedFields.push('deleted');
      changed = true;
    }
  }

  const timestamp = nowIso();
  const nextRevision = Math.max(local.revision, remote.revision) + 1;
  const result: AnyRecord = {
    ...(merged as AnyRecord),
    id: local.id,
    schemaVersion: Math.max(local.schemaVersion, remote.schemaVersion),
    revision: conflicts.length > 0 ? local.revision : nextRevision,
    syncedRevision: local.syncedRevision,
    createdAt: local.createdAt,
    createdBy: local.createdBy,
    updatedAt: conflicts.length > 0 ? local.updatedAt : timestamp,
    updatedBy: conflicts.length > 0 ? local.updatedBy : actor.id,
    lastDeviceId: local.lastDeviceId,
  };

  return {
    status:
      conflicts.length > 0
        ? 'conflict'
        : changed
          ? 'merged'
          : 'equal',
    record: result,
    conflicts,
    mergedFields,
  };
}

/** Applies per-field choices for a manual conflict resolution. */
export function applyFieldChoices(
  local: AnyRecord,
  remote: AnyRecord,
  choices: Record<string, 'LOCAL' | 'REMOTE'>,
  actor: { id: string },
): AnyRecord {
  const result: Record<string, unknown> = { ...local };
  for (const [field, choice] of Object.entries(choices)) {
    result[field] = choice === 'LOCAL'
      ? (local as Record<string, unknown>)[field]
      : (remote as Record<string, unknown>)[field];
  }
  return {
    ...(result as AnyRecord),
    revision: Math.max(local.revision, remote.revision) + 1,
    updatedAt: nowIso(),
    updatedBy: actor.id,
    deleted: Boolean(result.deleted),
    deletedAt: result.deleted ? ((result.deletedAt as string | null) ?? nowIso()) : null,
  };
}
