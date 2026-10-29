/** Reserve existing codes, including archived teachers, so codes are never reused. */
export function nextTeacherCode(teachers: { teacherCode: string }[]): string {
  const used = new Set(teachers.map((item) => item.teacherCode.toUpperCase()));
  let next = teachers.reduce((max, item) => Math.max(max, Number(/^T-(\d+)$/i.exec(item.teacherCode)?.[1] ?? 0)), 0) + 1;
  while (used.has(`T-${String(next).padStart(4, '0')}`)) next += 1;
  return `T-${String(next).padStart(4, '0')}`;
}
