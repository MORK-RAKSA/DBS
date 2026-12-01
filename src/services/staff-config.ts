import { z } from 'zod';
import type { FileStore } from '@/services/storage';
import { openJson, sealJson } from '@/services/crypto/vault';

/**
 * Configurable staff positions (job titles / roles).
 *
 * The school can add, edit, enable/disable positions. Each position is
 * available as a selectable option in the staff-create form instead of a
 * manual free-text job title. Positions are stored in the encrypted
 * settings store (encrypted at rest) so they survive app upgrades but are
 * stored in the local workspace.
 */

const PATH = 'meta/staff-positions.json';
const AAD = 'staff:positions';

const positionSchema = z.object({
  id: z.string().uuid(),
  nameKm: z.string().min(1).max(120),
  nameEn: z.string().min(1).max(120),
  department: z.string().max(120).default(''),
  enabled: z.boolean().default(true),
});

export type StaffPosition = z.infer<typeof positionSchema>;

const configSchema = z.object({
  positions: z.array(positionSchema).default([]),
});

export type StaffConfig = z.infer<typeof configSchema>;

/** Default positions for a small school. Each maps to common Cambodian
 *  school roles: admin, operations, lab, library, security, canteen,
 *  maintenance, transport. */
export const DEFAULT_POSITIONS: StaffPosition[] = [
  { id: 'admin', nameKm: 'អ្នកគ្រប់គ្រង', nameEn: 'Administrator', department: 'Administration', enabled: true },
  { id: 'operations', nameKm: 'អ្នកគ្រប់គ្រងវិនិច្ឆ័យ', nameEn: 'Operations Officer', department: 'Operations', enabled: true },
  { id: 'lab-assistant', nameKm: 'អ្នកជំនាញវិទ្យាល័យ', nameEn: 'Lab Assistant', department: 'Science', enabled: true },
  { id: 'library-helper', nameKm: 'អ្នកជំនាញភូមិសាស្ត្រ', nameEn: 'Library Helper', department: 'Library', enabled: true },
  { id: 'security', nameKm: 'អ្នកយក្សានភាព', nameEn: 'Security Officer', department: 'Security', enabled: true },
  { id: 'canteen', nameKm: 'អ្នកគ្រប់គ្រងភោជនីយដ្ឋាន', nameEn: 'Canteen Manager', department: 'Cafeteria', enabled: true },
  { id: 'maintenance', nameKm: 'អ្នកគ្រប់គ្រងការផ្ទុកឡើង', nameEn: 'Maintenance Technician', department: 'Facilities', enabled: true },
  { id: 'transport', nameKm: 'អ្នកគ្រប់គ្រងរថភ្លើង', nameEn: 'Transport Coordinator', department: 'Transport', enabled: true },
  { id: 'auditor', nameKm: 'អ្នកត្រួតពិនិត្ត', nameEn: 'Auditor', department: 'Administration', enabled: true },
];

let cachedConfig: StaffConfig | null = null;

export async function loadStaffConfig(store: FileStore): Promise<StaffConfig> {
  if (cachedConfig) return cachedConfig;
  const raw = await store.readText(PATH);
  const parsed = await openJson<StaffConfig>(AAD, raw, { positions: [] });
  const result = configSchema.safeParse(parsed);
  if (!result.success) {
    cachedConfig = { positions: [] };
    return cachedConfig;
  }
  cachedConfig = result.data;
  return cachedConfig;
}

export async function saveStaffConfig(store: FileStore, config: StaffConfig): Promise<void> {
  const sealed = await sealJson(AAD, config);
  await store.writeText(PATH, sealed);
  cachedConfig = config;
}

export async function getEnabledPositions(store: FileStore): Promise<StaffPosition[]> {
  const config = await loadStaffConfig(store);
  return config.positions.filter((p) => p.enabled);
}

export async function upsertPosition(
  store: FileStore,
  position: Partial<StaffPosition>,
): Promise<StaffPosition> {
  const config = await loadStaffConfig(store);
  const idx = config.positions.findIndex((p) => p.id === position.id);
  if (idx >= 0) {
    config.positions[idx] = { ...config.positions[idx], ...position } as StaffPosition;
  } else {
    config.positions.push(position as StaffPosition);
  }
  await saveStaffConfig(store, config);
  cachedConfig = null;
  return config.positions[idx] as StaffPosition;
}

export async function removePosition(store: FileStore, id: string): Promise<void> {
  const config = await loadStaffConfig(store);
  config.positions = config.positions.filter((p) => p.id !== id);
  await saveStaffConfig(store, config);
  cachedConfig = null;
}

export async function createDefaultPositions(store: FileStore): Promise<void> {
  const config = await loadStaffConfig(store);
  for (const position of DEFAULT_POSITIONS) {
    if (!config.positions.some((p) => p.id === position.id)) {
      config.positions.push(position);
    }
  }
  await saveStaffConfig(store, config);
  cachedConfig = null;
}
