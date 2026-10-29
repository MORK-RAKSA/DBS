import { useMemo } from 'react';
import { useAppStore } from '@/stores/app-store';
import { getDbOrNull } from '@/services/runtime';
import type { CollectionName, EntityOf } from '@/types/domain';

/** Re-renders the calling component whenever the local database changes. */
export function useDbVersion(): number {
  return useAppStore((state) => state.dbVersion);
}

export function useCollection<K extends CollectionName>(name: K): EntityOf<K>[] {
  const version = useDbVersion();
  // Deliberately depend on version so the memo recomputes after every write.
  return useMemo(() => {
    void version;
    const db = getDbOrNull();
    if (!db) return [];
    try {
      return db.repos[name].all();
    } catch {
      return [];
    }
  }, [name, version]);
}

export function useCollectionIncludingDeleted<K extends CollectionName>(name: K): EntityOf<K>[] {
  const version = useDbVersion();
  return useMemo(() => {
    void version;
    const db = getDbOrNull();
    if (!db) return [];
    try {
      return db.repos[name].all({ includeDeleted: true });
    } catch {
      return [];
    }
  }, [name, version]);
}

export function useSchool() {
  const version = useDbVersion();
  return useMemo(() => {
    void version;
    return getDbOrNull()?.school() ?? null;
  }, [version]);
}

export function useSettings() {
  const version = useDbVersion();
  return useMemo(() => {
    void version;
    return getDbOrNull()?.settings() ?? null;
  }, [version]);
}

export function useAcademicYears(): EntityOf<'academicYears'>[] {
  const years = useCollection('academicYears');
  return useMemo(() => [...years].sort((a, b) => b.startDate.localeCompare(a.startDate)), [years]);
}

export function useCurrentAcademicYear(): EntityOf<'academicYears'> | null {
  const years = useAcademicYears();
  const school = useSchool();
  return useMemo(
    () =>
      years.find((year) => year.id === school?.currentAcademicYearId) ??
      years.find((year) => year.status === 'ACTIVE') ??
      years[0] ??
      null,
    [years, school],
  );
}

export interface StudentRow {
  student: EntityOf<'students'>;
  enrollment: EntityOf<'studentEnrollments'> | null;
  schoolClass: EntityOf<'classes'> | null;
  primaryGuardian: EntityOf<'guardians'> | null;
  primaryGuardianLink: EntityOf<'studentGuardians'> | null;
}

export function useStudentRows(yearId?: string | null): StudentRow[] {
  const students = useCollection('students');
  const enrollments = useCollection('studentEnrollments');
  const classes = useCollection('classes');
  const guardians = useCollection('guardians');
  const links = useCollection('studentGuardians');

  return useMemo(() => {
    const classMap = new Map(classes.map((item) => [item.id, item]));
    const guardianMap = new Map(guardians.map((item) => [item.id, item]));
    return students.map((student) => {
      const enrollment =
        enrollments.find(
          (item) =>
            item.studentId === student.id &&
            item.status === 'ACTIVE' &&
            (!yearId || item.academicYearId === yearId),
        ) ?? null;
      const link =
        links
          .filter((item) => item.studentId === student.id)
          .sort(
            (a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.priority - b.priority,
          )[0] ?? null;
      return {
        student,
        enrollment,
        schoolClass: enrollment?.classId ? (classMap.get(enrollment.classId) ?? null) : null,
        primaryGuardian: link ? (guardianMap.get(link.guardianId) ?? null) : null,
        primaryGuardianLink: link,
      };
    });
  }, [students, enrollments, classes, guardians, links, yearId]);
}

export function useClassesForYear(yearId?: string | null): EntityOf<'classes'>[] {
  const classes = useCollection('classes');
  return useMemo(
    () =>
      classes
        .filter((item) => !yearId || item.academicYearId === yearId)
        .sort((a, b) => a.gradeNumber - b.gradeNumber || a.label.localeCompare(b.label)),
    [classes, yearId],
  );
}

export function useLookupMaps() {
  const teachers = useCollection('teachers');
  const classes = useCollection('classes');
  const subjects = useCollection('subjects');
  const students = useCollection('students');
  const guardians = useCollection('guardians');
  return useMemo(
    () => ({
      teacherMap: new Map(teachers.map((item) => [item.id, item])),
      classMap: new Map(classes.map((item) => [item.id, item])),
      subjectMap: new Map(subjects.map((item) => [item.id, item])),
      studentMap: new Map(students.map((item) => [item.id, item])),
      guardianMap: new Map(guardians.map((item) => [item.id, item])),
    }),
    [teachers, classes, subjects, students, guardians],
  );
}

export function useIsOffline(): boolean {
  return useAppStore((state) => !state.online);
}

/** Academic year chosen in the header, falling back to the school current year. */
export function useSelectedAcademicYear(): EntityOf<'academicYears'> | null {
  const years = useAcademicYears();
  const selectedId = useAppStore((state) => state.selectedYearId);
  const current = useCurrentAcademicYear();
  return useMemo(
    () => years.find((year) => year.id === selectedId) ?? current,
    [years, selectedId, current],
  );
}

export function useTeacherScope(onDate?: string) {
  const actor = useAppStore((state) => state.actor);
  const teachers = useCollection('teachers');
  const teachingAssignments = useCollection('teachingAssignments');
  const homeroomAssignments = useCollection('homeroomAssignments');
  const year = useSelectedAcademicYear();

  return useMemo(() => {
    if (!actor || actor.role !== 'TEACHER') {
      return {
        isTeacher: false,
        teacher: null,
        assignedClassIds: null as Set<string> | null,
        assignedSubjectIds: null as Set<string> | null,
      };
    }

    const currentTeacher =
      teachers.find((t) => t.id === (actor as { teacherId?: string }).teacherId) ||
      teachers.find((t) => t.email && t.email.toLowerCase() === actor.email.toLowerCase()) ||
      getDbOrNull()?.currentTeacherProfile() ||
      null;

    if (!currentTeacher) {
      return {
        isTeacher: true,
        teacher: null,
        assignedClassIds: new Set<string>(),
        assignedSubjectIds: new Set<string>(),
      };
    }

    const classIds = new Set<string>();
    const subjectIds = new Set<string>(currentTeacher.subjectIds);

    for (const h of homeroomAssignments) {
      if (
        h.teacherId === currentTeacher.id &&
        (!year || h.academicYearId === year.id) &&
        (!onDate || (h.startDate <= onDate && (!h.endDate || h.endDate >= onDate))) &&
        !h.deleted
      ) {
        classIds.add(h.classId);
      }
    }

    for (const a of teachingAssignments) {
      if (
        a.teacherId === currentTeacher.id &&
        (!year || a.academicYearId === year.id) &&
        (!onDate || (a.startDate <= onDate && (!a.endDate || a.endDate >= onDate))) &&
        !a.deleted
      ) {
        classIds.add(a.classId);
        subjectIds.add(a.subjectId);
      }
    }

    return {
      isTeacher: true,
      teacher: currentTeacher,
      assignedClassIds: classIds,
      assignedSubjectIds: subjectIds,
    };
  }, [actor, teachers, teachingAssignments, homeroomAssignments, year, onDate]);
}
