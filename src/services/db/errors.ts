export type AppErrorCode =
  | 'VALIDATION'
  | 'FORBIDDEN'
  | 'REVISION_CONFLICT'
  | 'NOT_FOUND'
  | 'RULE_VIOLATION'
  | 'STORAGE'
  | 'LOCKED'
  | 'DRIVE'
  | 'AUTH'
  | 'OFFLINE';

export class AppError extends Error {
  constructor(
    message: string,
    readonly code: AppErrorCode,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class RevisionConflictError extends AppError {
  constructor(
    readonly currentRevision: number,
    message = 'This record changed since you opened it. Reload to see the latest version.',
  ) {
    super(message, 'REVISION_CONFLICT', { currentRevision });
    this.name = 'RevisionConflictError';
  }
}

export class PermissionError extends AppError {
  constructor(permission: string) {
    super(`Missing permission: ${permission}`, 'FORBIDDEN', { permission });
    this.name = 'PermissionError';
  }
}

export class RuleViolationError extends AppError {
  constructor(
    message: string,
    readonly rule: string,
  ) {
    super(message, 'RULE_VIOLATION', { rule });
    this.name = 'RuleViolationError';
  }
}

/** Flattens zod issues into a field → message record for forms. */
export function flattenZodIssues(
  issues: { path: (string | number)[]; message: string }[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.join('.') || '_';
    out[key] ??= issue.message;
  }
  return out;
}
