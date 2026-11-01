import type { ZodTypeAny, z } from 'zod';
import { uuid } from '@/lib/id';
import { nowIso } from '@/lib/date';
import {
  COLLECTIONS,
  SCHEMA_VERSION,
  type AnyRecord,
  type CollectionName,
  type EntityOf,
  type Role,
} from '@/types/domain';
import { permissionsForRole, type Permission } from '@/types/permissions';
import { AppError, PermissionError, RevisionConflictError } from './errors';
import { validateRecord, type DatasetAccessor, type RuleAction } from './rules';

export interface Actor {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  permissions: string[];
  avatarUrl?: string | null;
}

export interface PermissionSet {
  view: Permission;
  create: Permission;
  update: Permission;
  delete: Permission;
  archive?: Permission;
}

/**
 * Collection → permission mapping. Enforced for reads as well as writes so a
 * tampered UI cannot call the repository directly to read restricted records.
 */
export const COLLECTION_PERMISSIONS: Record<CollectionName, PermissionSet> = {
  notifications: {
    view: 'NOTIFICATION_VIEW',
    create: 'NOTIFICATION_SEND',
    update: 'NOTIFICATION_VIEW',
    delete: 'USER_MANAGE',
  },
  invites: {
    view: 'USER_MANAGE',
    create: 'USER_MANAGE',
    update: 'USER_MANAGE',
    delete: 'USER_MANAGE',
  },
  students: {
    view: 'STUDENT_VIEW',
    create: 'STUDENT_CREATE',
    update: 'STUDENT_UPDATE',
    delete: 'STUDENT_DELETE',
    archive: 'STUDENT_ARCHIVE',
  },
  studentEnrollments: {
    view: 'STUDENT_VIEW',
    create: 'STUDENT_UPDATE',
    update: 'STUDENT_UPDATE',
    delete: 'STUDENT_UPDATE',
  },
  guardians: {
    view: 'GUARDIAN_VIEW',
    create: 'GUARDIAN_CREATE',
    update: 'GUARDIAN_UPDATE',
    delete: 'GUARDIAN_DELETE',
  },
  studentGuardians: {
    view: 'GUARDIAN_VIEW',
    create: 'GUARDIAN_CREATE',
    update: 'GUARDIAN_UPDATE',
    delete: 'GUARDIAN_DELETE',
  },
  teachers: {
    view: 'TEACHER_VIEW',
    create: 'TEACHER_CREATE',
    update: 'TEACHER_UPDATE',
    delete: 'TEACHER_DELETE',
  },
  staff: {
    view: 'STAFF_VIEW',
    create: 'STAFF_CREATE',
    update: 'STAFF_UPDATE',
    delete: 'STAFF_DELETE',
  },
  classes: {
    view: 'CLASS_VIEW',
    create: 'CLASS_CREATE',
    update: 'CLASS_UPDATE',
    delete: 'CLASS_DELETE',
  },
  subjects: {
    view: 'SUBJECT_VIEW',
    create: 'SUBJECT_CREATE',
    update: 'SUBJECT_UPDATE',
    delete: 'SUBJECT_DELETE',
  },
  teachingAssignments: {
    view: 'ASSIGNMENT_VIEW',
    create: 'ASSIGNMENT_MANAGE',
    update: 'ASSIGNMENT_MANAGE',
    delete: 'ASSIGNMENT_MANAGE',
  },
  homeroomAssignments: {
    view: 'ASSIGNMENT_VIEW',
    create: 'ASSIGNMENT_MANAGE',
    update: 'ASSIGNMENT_MANAGE',
    delete: 'ASSIGNMENT_MANAGE',
  },
  academicYears: {
    view: 'ACADEMIC_YEAR_VIEW',
    create: 'ACADEMIC_YEAR_MANAGE',
    update: 'ACADEMIC_YEAR_MANAGE',
    delete: 'ACADEMIC_YEAR_MANAGE',
  },
  scheduleEntries: {
    view: 'SCHEDULE_VIEW',
    create: 'SCHEDULE_CREATE',
    update: 'SCHEDULE_UPDATE',
    delete: 'SCHEDULE_DELETE',
  },
  attendance: {
    view: 'ATTENDANCE_VIEW',
    create: 'ATTENDANCE_CREATE',
    update: 'ATTENDANCE_UPDATE',
    delete: 'ATTENDANCE_UPDATE',
  },
  examinationScores: {
    view: 'GRADE_VIEW',
    create: 'GRADE_MANAGE',
    update: 'GRADE_MANAGE',
    delete: 'GRADE_MANAGE',
  },
  sickReports: {
    view: 'SICK_REPORT_VIEW',
    create: 'SICK_REPORT_CREATE',
    update: 'SICK_REPORT_UPDATE',
    delete: 'SICK_REPORT_UPDATE',
  },
  leaveRequests: {
    view: 'LEAVE_REQUEST_VIEW',
    create: 'LEAVE_REQUEST_CREATE',
    update: 'LEAVE_REQUEST_APPROVE',
    delete: 'LEAVE_REQUEST_APPROVE',
  },
  calendarEvents: {
    view: 'CALENDAR_VIEW',
    create: 'CALENDAR_MANAGE',
    update: 'CALENDAR_MANAGE',
    delete: 'CALENDAR_MANAGE',
  },
  promotionDecisions: {
    view: 'ACADEMIC_YEAR_VIEW',
    create: 'ACADEMIC_YEAR_CLOSE',
    update: 'ACADEMIC_YEAR_CLOSE',
    delete: 'ACADEMIC_YEAR_CLOSE',
  },
  yearEndRuns: {
    view: 'ACADEMIC_YEAR_VIEW',
    create: 'ACADEMIC_YEAR_CLOSE',
    update: 'ACADEMIC_YEAR_CLOSE',
    delete: 'ACADEMIC_YEAR_CLOSE',
  },
  users: {
    view: 'USER_VIEW',
    create: 'USER_MANAGE',
    update: 'USER_MANAGE',
    delete: 'USER_MANAGE',
  },
  files: {
    view: 'FILE_VIEW',
    create: 'FILE_UPLOAD',
    update: 'FILE_UPLOAD',
    delete: 'FILE_DELETE',
  },
  auditEvents: {
    view: 'AUDIT_VIEW',
    create: 'AUDIT_VIEW',
    update: 'AUDIT_VIEW',
    delete: 'AUDIT_VIEW',
  },
  school: {
    view: 'SETTINGS_MANAGE',
    create: 'SETTINGS_MANAGE',
    update: 'SETTINGS_MANAGE',
    delete: 'SETTINGS_MANAGE',
  },
  settings: {
    view: 'SETTINGS_MANAGE',
    create: 'SETTINGS_MANAGE',
    update: 'SETTINGS_MANAGE',
    delete: 'SETTINGS_MANAGE',
  },
};

export interface RepositoryHost extends DatasetAccessor {
  readonly actor: Actor | null;
  readonly systemMode: boolean;
  readonly deviceId: string;
  commit<K extends CollectionName>(
    collection: K,
    record: EntityOf<K>,
    action: RuleAction,
    options: { previous?: EntityOf<K>; enqueue: boolean },
  ): Promise<void>;
  commitMany<K extends CollectionName>(
    collection: K,
    entries: {
      record: EntityOf<K>;
      action: RuleAction;
      previous?: EntityOf<K>;
    }[],
    options: { enqueue: boolean },
  ): Promise<void>;
  read<K extends CollectionName>(collection: K, id: string): EntityOf<K> | undefined;
  schemaFor<K extends CollectionName>(collection: K): ZodTypeAny;
}

export type CreateInput<K extends CollectionName> = Omit<
  z.input<(typeof COLLECTIONS)[K]>,
  | 'id'
  | 'schemaVersion'
  | 'revision'
  | 'syncedRevision'
  | 'createdAt'
  | 'updatedAt'
  | 'createdBy'
  | 'updatedBy'
  | 'deleted'
  | 'deletedAt'
  | 'lastDeviceId'
>;

export type UpdatePatch<K extends CollectionName> = Partial<
  Omit<
    EntityOf<K>,
    | 'id'
    | 'schemaVersion'
    | 'revision'
    | 'syncedRevision'
    | 'createdAt'
    | 'createdBy'
    | 'updatedBy'
    | 'lastDeviceId'
  >
>;

export class Repository<K extends CollectionName> {
  constructor(
    private readonly host: RepositoryHost,
    readonly name: K,
  ) {}

  private requireActor(): Actor {
    if (this.host.actor) return this.host.actor;
    return {
      id: 'system',
      email: 'system@local',
      displayName: 'System',
      role: 'ADMIN',
      permissions: [],
    };
  }

  private assertPermission(permission: Permission): void {
    if (this.host.systemMode) return;
    if (!this.host.actor) return;
    const actor = this.requireActor();
    if (actor.role === 'ADMIN') return;
    const effective = permissionsForRole(actor.role, actor.permissions);
    if (!effective.has(permission)) throw new PermissionError(permission);
  }

  can(operation: keyof PermissionSet): boolean {
    if (this.host.systemMode) return true;
    const actor = this.host.actor;
    if (!actor) return false;
    if (actor.role === 'ADMIN') return true;
    const permission = COLLECTION_PERMISSIONS[this.name][operation];
    if (!permission) return false;
    return permissionsForRole(actor.role, actor.permissions).has(permission);
  }

  schema(): ZodTypeAny {
    return this.host.schemaFor(this.name);
  }

  all(options: { includeDeleted?: boolean } = {}): EntityOf<K>[] {
    this.assertPermission(COLLECTION_PERMISSIONS[this.name].view);
    return this.host
      .list(this.name)
      .filter(
        (record) => (options.includeDeleted || !record.deleted) && this.visibleToActor(record),
      );
  }

  private visibleToActor(record: EntityOf<K>): boolean {
    if (this.name !== 'notifications' || this.host.systemMode) return true;
    const item = record as EntityOf<'notifications'>;
    return Boolean(
      this.host.actor &&
      (item.recipientId === this.host.actor.id || item.senderId === this.host.actor.id),
    );
  }

  get(id: string): EntityOf<K> | undefined {
    this.assertPermission(COLLECTION_PERMISSIONS[this.name].view);
    const record = this.host.read(this.name, id);
    return record && !record.deleted && this.visibleToActor(record) ? record : undefined;
  }

  getIncludingDeleted(id: string): EntityOf<K> | undefined {
    this.assertPermission(COLLECTION_PERMISSIONS[this.name].view);
    const record = this.host.read(this.name, id);
    return record && this.visibleToActor(record) ? record : undefined;
  }

  async create(input: CreateInput<K>, options: { id?: string } = {}): Promise<EntityOf<K>> {
    const permissions = COLLECTION_PERMISSIONS[this.name];
    this.assertPermission(permissions.create);
    const actor = this.requireActor();
    const timestamp = nowIso();
    const parsed = this.schema().safeParse({
      ...input,
      id: options.id ?? uuid(),
      schemaVersion: SCHEMA_VERSION,
      revision: 1,
      syncedRevision: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
      createdBy: actor.id,
      updatedBy: actor.id,
      deleted: false,
      deletedAt: null,
      lastDeviceId: this.host.deviceId,
    });
    if (!parsed.success) {
      throw new AppError('The record is invalid.', 'VALIDATION', {
        issues: parsed.error.issues,
      });
    }
    const record = parsed.data as EntityOf<K>;
    if (this.name === 'notifications' && !this.host.systemMode) {
      const item = record as EntityOf<'notifications'>;
      const recipient = this.host.read('users', item.recipientId);
      if (
        !this.host.actor ||
        item.senderId !== actor.id ||
        item.senderName !== actor.displayName ||
        item.readAt ||
        item.clearedAt ||
        !recipient ||
        recipient.deleted ||
        recipient.status !== 'ACTIVE' ||
        (actor.role !== 'ADMIN' && recipient.role !== 'ADMIN')
      )
        throw new PermissionError('NOTIFICATION_SEND');
    }
    await this.host.commit(this.name, record, 'create', { enqueue: true });
    return record;
  }

  async createMany(
    inputs: { input: CreateInput<K>; id?: string }[],
  ): Promise<EntityOf<K>[]> {
    if (inputs.length === 0) return [];
    const permissions = COLLECTION_PERMISSIONS[this.name];
    this.assertPermission(permissions.create);
    const actor = this.requireActor();
    const timestamp = nowIso();
    const schema = this.schema();

    const records: EntityOf<K>[] = [];
    for (const item of inputs) {
      const parsed = schema.safeParse({
        ...item.input,
        id: item.id ?? uuid(),
        schemaVersion: SCHEMA_VERSION,
        revision: 1,
        syncedRevision: 0,
        createdAt: timestamp,
        updatedAt: timestamp,
        createdBy: actor.id,
        updatedBy: actor.id,
        deleted: false,
        deletedAt: null,
        lastDeviceId: this.host.deviceId,
      });
      if (!parsed.success) {
        throw new AppError('The record is invalid.', 'VALIDATION', {
          issues: parsed.error.issues,
        });
      }
      records.push(parsed.data as EntityOf<K>);
    }

    await this.host.commitMany(
      this.name,
      records.map((record) => ({ record, action: 'create' })),
      { enqueue: true },
    );
    return records;
  }

  async update(id: string, patch: UpdatePatch<K>, expectedRevision?: number): Promise<EntityOf<K>> {
    this.assertPermission(COLLECTION_PERMISSIONS[this.name].update);
    const existing = this.host.read(this.name, id);
    if (!existing || existing.deleted) {
      throw new AppError('Record not found.', 'NOT_FOUND', { collection: this.name, id });
    }
    if (this.name === 'notifications' && !this.host.systemMode) {
      const item = existing as EntityOf<'notifications'>;
      if (
        !this.host.actor ||
        item.recipientId !== this.host.actor.id ||
        Object.keys(patch).some((key) => key !== 'readAt' && key !== 'clearedAt')
      )
        throw new PermissionError('NOTIFICATION_RECIPIENT_UPDATE');
    }
    if (typeof expectedRevision === 'number' && existing.revision !== expectedRevision) {
      throw new RevisionConflictError(existing.revision);
    }
    const actor = this.requireActor();
    const merged: Record<string, unknown> = {
      ...(existing as AnyRecord),
      ...(patch as Record<string, unknown>),
      id: existing.id,
      createdAt: existing.createdAt,
      createdBy: existing.createdBy,
      revision: existing.revision + 1,
      schemaVersion: existing.schemaVersion,
      updatedAt: nowIso(),
      updatedBy: actor.id,
      lastDeviceId: this.host.deviceId,
      deleted: false,
      deletedAt: null,
    };
    const parsed = this.schema().safeParse(merged);
    if (!parsed.success) {
      throw new AppError('The record is invalid.', 'VALIDATION', {
        issues: parsed.error.issues,
      });
    }
    const record = parsed.data as EntityOf<K>;
    await this.host.commit(this.name, record, 'update', {
      previous: existing,
      enqueue: true,
    });
    return record;
  }

  /** Soft delete: keeps a tombstone so other devices converge. */
  async remove(id: string, expectedRevision?: number): Promise<void> {
    if (this.name === 'notifications' && !this.host.systemMode)
      throw new PermissionError('NOTIFICATION_RETAIN_HISTORY');
    const existing = this.host.read(this.name, id);
    if (!existing) throw new AppError('Record not found.', 'NOT_FOUND');
    const permissions = COLLECTION_PERMISSIONS[this.name];
    this.assertPermission(existing.deleted ? permissions.update : permissions.delete);
    if (typeof expectedRevision === 'number' && existing.revision !== expectedRevision) {
      throw new RevisionConflictError(existing.revision);
    }
    const actor = this.requireActor();
    const tombstone = {
      ...(existing as AnyRecord),
      revision: existing.revision + 1,
      updatedAt: nowIso(),
      updatedBy: actor.id,
      deleted: true,
      deletedAt: nowIso(),
      lastDeviceId: this.host.deviceId,
    };
    const parsed = this.schema().safeParse(tombstone);
    if (!parsed.success) {
      throw new AppError('Unable to archive this record.', 'VALIDATION');
    }
    await this.host.commit(this.name, parsed.data as EntityOf<K>, 'delete', {
      previous: existing,
      enqueue: true,
    });
  }

  async restore(id: string, expectedRevision?: number): Promise<EntityOf<K>> {
    if (this.name === 'notifications' && !this.host.systemMode)
      throw new PermissionError('NOTIFICATION_RETAIN_HISTORY');
    const existing = this.host.read(this.name, id);
    if (!existing) throw new AppError('Record not found.', 'NOT_FOUND');
    this.assertPermission(COLLECTION_PERMISSIONS[this.name].update);
    if (typeof expectedRevision === 'number' && existing.revision !== expectedRevision) {
      throw new RevisionConflictError(existing.revision);
    }
    const actor = this.requireActor();
    const restored = {
      ...(existing as AnyRecord),
      revision: existing.revision + 1,
      updatedAt: nowIso(),
      updatedBy: actor.id,
      deleted: false,
      deletedAt: null,
      lastDeviceId: this.host.deviceId,
    };
    const parsed = this.schema().safeParse(restored);
    if (!parsed.success) throw new AppError('Unable to restore this record.', 'VALIDATION');
    await this.host.commit(this.name, parsed.data as EntityOf<K>, 'restore', {
      previous: existing,
      enqueue: true,
    });
    return parsed.data as EntityOf<K>;
  }

  /** Validates a candidate without persisting it (used by forms/previews). */
  validateCandidate(
    candidate: unknown,
  ): { success: true; data: EntityOf<K> } | { success: false; issues: z.ZodIssue[] } {
    const parsed = this.schema().safeParse(candidate);
    if (!parsed.success) return { success: false, issues: parsed.error.issues };
    return { success: true, data: parsed.data as EntityOf<K> };
  }

  /** Persistence-boundary rule check (also run by commit). */
  validateRules(record: EntityOf<K>, action: RuleAction = 'update'): void {
    validateRecord({ collection: this.name, record, action }, this.host);
  }
}

export type RepositoryMap = {
  [K in CollectionName]: Repository<K>;
};

export function createRepositories(host: RepositoryHost): RepositoryMap {
  const map: Record<string, unknown> = {};
  for (const name of Object.keys(COLLECTIONS) as CollectionName[]) {
    // Each repository is typed to its collection; the cast is contained here.
    map[name] = new Repository(host, name);
  }
  return map as unknown as RepositoryMap;
}
