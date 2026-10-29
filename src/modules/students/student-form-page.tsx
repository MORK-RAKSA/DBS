import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { RecordFormLayout } from '@/components/forms/record-form-layout';
import { useCollection } from '@/hooks/use-data';
import { StudentForm } from './student-form';

/** Full-page student create/edit form (`/students/new`, `/students/:id/edit`). */
export function StudentFormPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const students = useCollection('students');
  const student = id ? students.find((item) => item.id === id) ?? null : null;
  const editing = Boolean(id);

  return (
    <RecordFormLayout
      backTo={id ? `/students/${id}` : '/students'}
      backLabel={t('common.back')}
      title={editing ? t('students.edit') : t('students.add')}
      description={t('students.subtitle')}
    >
      <StudentForm
        student={student}
        onClose={() => navigate(id ? `/students/${id}` : '/students')}
        onSaved={(saved) => navigate(`/students/${saved.id}`)}
      />
    </RecordFormLayout>
  );
}
