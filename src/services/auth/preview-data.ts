import { uuid } from '@/lib/id';
import { cambodiaToday } from '@/lib/date';
import { sha256Hex } from '@/services/crypto/crypto';
import { emptyAddress } from '@/data/cambodia';
import { openJson, sealJson, sealBytes } from '@/services/crypto/vault';
import type { SchoolDatabase } from '@/services/db/database';
import type { Repository, RepositoryMap } from '@/services/db/repository';
import { COLLECTION_NAMES, type CollectionName } from '@/types/domain';
import { DEFAULT_STAFF_PERMISSIONS, DEFAULT_TEACHER_PERMISSIONS } from '@/types/permissions';
import { buildStarterSubjects } from './seed';
import { loadDemoData } from './demo-data';

const PATH = 'meta/preview-data-20261029.json';
const AAD = 'preview-data:20261029';
const NOTE = 'SYNTHETIC PREVIEW RECORD — not a real person.';
export interface PreviewManifest {
  version: 1;
  state: 'loading' | 'active' | 'removed' | 'error';
  records: { collection: CollectionName; id: string }[];
}
export async function readPreviewManifest(db: SchoolDatabase): Promise<PreviewManifest | null> {
  const raw = await db.getStore().readText(PATH);
  const manifest = await openJson<PreviewManifest | null>(AAD, raw, null);
  if (raw && !manifest)
    throw new Error(
      'The preview manifest cannot be read. Restore it from a backup before loading more preview data.',
    );
  return manifest?.state === 'loading' && !running ? { ...manifest, state: 'error' } : manifest;
}
async function saveManifest(db: SchoolDatabase, manifest: PreviewManifest) {
  await db.getStore().writeText(PATH, await sealJson(AAD, manifest));
}
let running: Promise<void> | null = null;
export async function waitForPreviewData(): Promise<void> {
  if (running) await running;
}

/** Tracks each reserved ID before creation, so even a partial seed can be removed
 * without guessing from names or touching pre-existing records. */
export async function seedPreviewData(db: SchoolDatabase): Promise<void> {
  if (running) return running;
  if (db.actor?.role !== 'ADMIN') throw new Error('Only an administrator can load preview data.');
  running = (async () => {
    const previous = await readPreviewManifest(db);
    if (
      previous &&
      previous.state !== 'removed' &&
      !(
        previous.state === 'error' &&
        previous.records.every((item) => !db.read(item.collection, item.id))
      )
    )
      return;
    const manifest: PreviewManifest = { version: 1, state: 'loading', records: [] };
    await saveManifest(db, manifest);
    const repos = Object.fromEntries(
      COLLECTION_NAMES.map((name) => {
        const repository = db.repos[name] as Repository<CollectionName>;
        return [
          name,
          new Proxy(repository, {
            get(target, property) {
              if (property === 'create')
                return async (
                  input: Parameters<typeof repository.create>[0],
                  options: { id?: string } = {},
                ) => {
                  const id = options.id ?? uuid();
                  manifest.records.push({ collection: name, id });
                  await saveManifest(db, manifest);
                  return target.create(
                    { ...input, previewBatchId: 'preview-20261029' },
                    { ...options, id },
                  );
                };
              const value = Reflect.get(target, property);
              return typeof value === 'function' ? value.bind(target) : value;
            },
          }),
        ];
      }),
    ) as RepositoryMap;
    const tracked = new Proxy(db, {
      get(target, property) {
        if (property === 'repos') return repos;
        const value = Reflect.get(target, property);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    try {
      // Reuse existing curriculum; track only missing preview subjects for cleanup.
      for (const subject of buildStarterSubjects()) {
        if (
          db
            .list('subjects')
            .some(
              (item) =>
                !item.deleted &&
                (item.code === subject.code ||
                  (item.nameKm === subject.nameKm && item.nameEn === subject.nameEn)),
            )
        )
          continue;
        await tracked.repos.subjects.create({
          ...subject,
          code: `DEMO-${subject.code}`,
          nameKm: `${subject.nameKm} (សាកល្បង)`,
          nameEn: `${subject.nameEn} (Preview)`,
          description: NOTE,
        });
      }
      await tracked.repos.subjects.create({
        code: 'DEMO-PLAY',
        nameKm: 'សិក្សាតាមការលេង',
        nameEn: 'Learning through play',
        gradeNumbers: [0],
        active: true,
        description: NOTE,
      });
      await loadDemoData(tracked, { allowExisting: true });
      const created = (name: CollectionName) =>
        new Set(manifest.records.filter((item) => item.collection === name).map((item) => item.id));
      const teachers = db.list('teachers').filter((item) => created('teachers').has(item.id));
      const school = db.school()!;
      const yearId = school.currentAcademicYearId!;
      const students = db.list('students').filter((item) => created('students').has(item.id));
      for (const teacher of teachers)
        await tracked.repos.users.create({
          email: teacher.email,
          displayName: teacher.khmerName,
          role: 'TEACHER',
          permissions: [...DEFAULT_TEACHER_PERMISSIONS],
          teacherId: teacher.id,
          status: 'PENDING',
          notes: NOTE,
          username: teacher.teacherCode.toLowerCase(),
        });
      const staff = await tracked.repos.staff.create({
        staffCode: `DEMO-STAFF-${db.list('staff').length + 1}`,
        khmerName: 'បុគ្គលិកសាកល្បង',
        englishName: 'Preview office staff',
        gender: 'FEMALE',
        joiningDate: cambodiaToday(),
        address: emptyAddress(),
        jobTitle: 'School office',
        notes: NOTE,
      });
      await tracked.repos.users.create({
        email: `${staff.staffCode.toLowerCase()}@example.invalid`,
        displayName: 'Preview staff',
        role: 'STAFF',
        permissions: [...DEFAULT_STAFF_PERMISSIONS],
        staffMemberId: staff.id,
        status: 'PENDING',
        notes: NOTE,
        username: staff.staffCode.toLowerCase(),
      });
      const month = new Intl.DateTimeFormat('en', {
        month: 'long',
        timeZone: 'Asia/Phnom_Penh',
      }).format(new Date());
      for (const [index, student] of students.entries()) {
        const enrollment = db
          .list('studentEnrollments')
          .find((item) => !item.deleted && item.studentId === student.id);
        if (!enrollment?.classId) continue;
        for (const subject of db
          .list('subjects')
          .filter((item) => !item.deleted && item.gradeNumbers.includes(enrollment.gradeNumber))
          .slice(0, 3))
          await tracked.repos.examinationScores.create({
            studentId: student.id,
            academicYearId: yearId,
            classId: enrollment.classId,
            subjectId: subject.id,
            examType: 'MONTHLY',
            termOrMonth: month,
            score: 48 + ((index * 7) % 52),
            maxScore: 100,
            grade: '',
            comments: NOTE,
            recordedByTeacherId: teachers[0]?.id ?? null,
          });
      }
      // Neutral illustrated portraits and visibly synthetic document images.
      for (const [index, teacher] of teachers.entries()) {
        const makeImage = async (documentImage: boolean) => {
          let bytes = Uint8Array.from(
            atob(
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS1EAAAAASUVORK5CYII=',
            ),
            (char) => char.charCodeAt(0),
          );
          if (typeof CanvasRenderingContext2D !== 'undefined') {
            const canvas = document.createElement('canvas');
            canvas.width = 300;
            canvas.height = 400;
            const context = canvas.getContext('2d');
            if (context) {
              context.fillStyle = documentImage
                ? '#f8fafc'
                : ['#dbeafe', '#dcfce7', '#fef3c7'][index % 3]!;
              context.fillRect(0, 0, 300, 400);
              if (documentImage) {
                context.fillStyle = '#1e293b';
                context.font = 'bold 20px sans-serif';
                context.fillText('DEMO DOCUMENT', 35, 90);
                context.font = '14px sans-serif';
                context.fillText('Synthetic qualification sample', 35, 140);
                context.fillText('Not a real certificate', 35, 170);
              } else {
                context.fillStyle = '#64748b';
                context.beginPath();
                context.arc(150, 135, 56, 0, Math.PI * 2);
                context.fill();
                context.beginPath();
                context.ellipse(150, 335, 112, 125, 0, 0, Math.PI * 2);
                context.fill();
                context.fillStyle = '#0f172a';
                context.font = '14px sans-serif';
                context.fillText('PREVIEW PORTRAIT', 80, 385);
              }
              const blob = await new Promise<Blob | null>((resolve) =>
                canvas.toBlob(resolve, 'image/png'),
              );
              if (blob) bytes = new Uint8Array(await blob.arrayBuffer());
            }
          }
          const fileId = uuid();
          const localCacheKey = `cache/preview/${fileId}.enc`;
          const file = await tracked.repos.files.create(
            {
              fileName: documentImage ? 'DEMO-qualification.png' : `DEMO-portrait-${index + 1}.png`,
              mimeType: 'image/png',
              size: bytes.length,
              sha256: await sha256Hex(bytes),
              driveFileId: null,
              driveFolderPath: '',
              localCacheKey,
              ownerType: documentImage ? 'teacher' : 'teacher-photo',
              ownerId: teacher.id,
              status: 'LOCAL',
              restricted: false,
            },
            { id: fileId },
          );
          await db
            .getStore()
            .writeText(localCacheKey, await sealBytes(`attachment-cache:${fileId}`, bytes));
          return file.id;
        };
        const photoId = await makeImage(false);
        const documentId = await makeImage(true);
        await tracked.repos.teachers.update(teacher.id, {
          photoFileId: photoId,
          photoAspectRatio: index % 2 ? '4:6' : '3:4',
          documentFileIds: [documentId],
        });
      }
      // A future examination event and a make-up day also exercise calendar views.
      await tracked.repos.calendarEvents.create({
        titleKm: 'ប្រឡងសាកល្បង',
        titleEn: 'Preview monthly examinations',
        startDate: cambodiaToday(),
        endDate: cambodiaToday(),
        type: 'EXAM_PERIOD',
        gradeNumbers: [],
        classIds: [],
        attendanceExpected: true,
        notes: NOTE,
      });
      manifest.state = 'active';
      await saveManifest(db, manifest);
    } catch (error) {
      manifest.state = 'error';
      await saveManifest(db, manifest);
      throw error;
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

export async function removePreviewData(db: SchoolDatabase): Promise<void> {
  if (db.actor?.role !== 'ADMIN') throw new Error('Only an administrator can remove preview data.');
  if (running) throw new Error('Please wait for preview data to finish loading.');
  const manifest = await readPreviewManifest(db);
  if (!manifest || manifest.state === 'removed') return;
  const ids = new Set(manifest.records.map((item) => item.id));
  // Refuse cleanup if a real record now depends on one of the samples.
  for (const collection of COLLECTION_NAMES.filter((name) => name !== 'auditEvents'))
    for (const record of db.list(collection)) {
      if (record.deleted || ids.has(record.id)) continue;
      for (const [key, value] of Object.entries(record))
        if (
          (key.endsWith('Id') && typeof value === 'string' && ids.has(value)) ||
          (key.endsWith('Ids') && Array.isArray(value) && value.some((id) => ids.has(String(id))))
        )
          throw new Error(
            'An existing record now references preview data. Remove that link before cleaning up the preview.',
          );
    }
  // Soft-delete in reverse creation order; tombstones keep cloud copies consistent.
  for (const { collection, id } of [...manifest.records].reverse()) {
    const record = db.read(collection, id);
    if (record && !record.deleted) {
      await db.repos[collection].remove(id);
      if (collection === 'files') {
        const file = db.read('files', id);
        if (file?.localCacheKey?.startsWith('cache/preview/'))
          await db.getStore().remove(file.localCacheKey);
      }
    }
  }
  manifest.state = 'removed';
  await saveManifest(db, manifest);
}
