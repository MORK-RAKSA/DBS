import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StepFormShell } from '@/components/forms/step-form';
import '@/i18n';
import i18n from '@/i18n';
afterEach(cleanup);
it('names the invalid step and lets the user navigate to it from the validation summary', async () => {
  await i18n.changeLanguage('en');
  const onStepChange = vi.fn();
  render(
    <StepFormShell
      steps={[
        { id: 'identity', title: 'Identity' },
        { id: 'enrollment', title: 'Enrollment' },
      ]}
      activeIndex={0}
      onStepChange={onStepChange}
      stepErrors={[[], ['Enrollment date is required']]}
      footer={<button>Save</button>}
    >
      <p>Identity fields</p>
    </StepFormShell>,
  );
  const summary = screen.getByRole('alert');
  expect(within(summary).getByText('Enrollment date is required')).toBeInTheDocument();
  fireEvent.click(within(summary).getByRole('button', { name: 'Step 2 · Enrollment' }));
  expect(onStepChange).toHaveBeenCalledWith(1);
});
