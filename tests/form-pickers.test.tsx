import { useState } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Combobox } from '@/components/ui/combobox';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { DatePicker } from '@/components/ui/date-picker';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Field } from '@/components/forms/field';
import i18n from '@/i18n';

beforeAll(() => {
  // jsdom lacks the pointer-capture/scroll APIs used by Radix Select.
  HTMLElement.prototype.hasPointerCapture ??= () => false;
  HTMLElement.prototype.setPointerCapture ??= () => {};
  HTMLElement.prototype.releasePointerCapture ??= () => {};
  HTMLElement.prototype.scrollIntoView ??= () => {};
});
afterEach(cleanup);
const options = [
  { value: '', label: 'None' },
  { value: 'art', label: 'Art', hint: 'ART' },
  { value: 'locked', label: 'Archived', disabled: true },
  { value: 'english', label: 'English', hint: 'ENG' },
];
function Editor({ onSave, onStep }: { onSave: (value: string) => void; onStep?: () => void }) {
  const [subject, setSubject] = useState('');
  const [room, setRoom] = useState('Room A');
  const [session, setSession] = useState('morning');
  const [date, setDate] = useState('2026-10-29');
  return (
    <Dialog defaultOpen>
      <DialogContent>
        <DialogTitle>Lesson editor</DialogTitle>
        <DialogDescription>Edit lesson details</DialogDescription>
        <form
          onKeyDown={(event) => {
            if (event.key === 'Enter') onStep?.();
          }}
          onSubmit={(event) => {
            event.preventDefault();
            onSave(`${subject}/${room}/${session}/${date}`);
          }}
        >
          <Field label="Subject">
            <Combobox options={options} value={subject} onChange={setSubject} />
          </Field>
          <Field label="Room">
            <input value={room} onChange={(event) => setRoom(event.target.value)} />
          </Field>
          <label>
            Session
            <Select value={session} onValueChange={setSession}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="morning">Morning</SelectItem>
                <SelectItem value="evening">Evening</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label>
            Date
            <DatePicker value={date} onChange={setDate} />
          </label>
          <button type="submit">Save lesson</button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

describe('shared form pickers in dialogs', () => {
  it('selects a subject, keeps the dialog open and saves edited fields', async () => {
    const user = userEvent.setup();
    const save = vi.fn();
    render(<Editor onSave={save} />);
    await user.click(screen.getByRole('combobox', { name: 'Subject' }));
    await user.type(screen.getByPlaceholderText('Search…'), 'ART');
    await user.click(screen.getByRole('option', { name: 'Art ART' }));
    expect(screen.getByRole('combobox', { name: 'Subject' })).toHaveTextContent('Art');
    expect(screen.getByRole('dialog', { name: 'Lesson editor' })).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Room'));
    await user.type(screen.getByLabelText('Room'), 'Room B');
    await user.click(screen.getByRole('button', { name: 'Save lesson' }));
    expect(save).toHaveBeenCalledWith('art/Room B/morning/2026-10-29');
  });
  it('supports keyboard selection without submitting or advancing a parent step', async () => {
    const user = userEvent.setup();
    const save = vi.fn();
    const step = vi.fn();
    render(<Editor onSave={save} onStep={step} />);
    await user.click(screen.getByRole('combobox', { name: 'Subject' }));
    await user.type(screen.getByPlaceholderText('Search…'), 'ENG{ArrowDown}{Enter}');
    expect(screen.getByRole('combobox', { name: 'Subject' })).toHaveTextContent('English');
    expect(save).not.toHaveBeenCalled();
    expect(step).not.toHaveBeenCalled();
    await user.click(screen.getByRole('combobox', { name: 'Subject' }));
    expect(screen.getByPlaceholderText('Search…')).toHaveValue('');
    expect(screen.getByRole('option', { name: 'Archived' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Lesson editor' })).toBeInTheDocument();
  });
  it('keeps ordinary selects and calendar selection editable inside the same dialog', async () => {
    await i18n.changeLanguage('en');
    const user = userEvent.setup();
    const save = vi.fn();
    render(<Editor onSave={save} />);
    await user.click(screen.getByRole('combobox', { name: 'Session' }));
    await user.click(screen.getByRole('option', { name: 'Evening' }));
    await user.click(screen.getByRole('button', { name: /Date/ }));
    await user.click(screen.getByRole('button', { name: '30' }));
    await user.click(screen.getByRole('button', { name: 'Save lesson' }));
    expect(save).toHaveBeenCalledWith('/Room A/evening/2026-10-30');
  });
});
