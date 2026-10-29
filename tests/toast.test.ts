import { describe, expect, it, vi } from 'vitest';
import { toast as sonnerToast } from 'sonner';
import { toast } from '@/lib/toast';
import i18n from '@/i18n';

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));
describe('toast feedback', () => {
  it('provides a localized title and the action result as a description', async () => {
    await i18n.changeLanguage('en');
    toast.success('Attendance saved.');
    expect(sonnerToast.success).toHaveBeenCalledWith('Completed', {
      description: 'Attendance saved.',
    });
    await i18n.changeLanguage('km');
    toast.error('Please check the date.');
    expect(sonnerToast.error).toHaveBeenCalledWith('មិនអាចបញ្ចប់បាន', {
      description: 'Please check the date.',
    });
  });
  it('preserves an explicitly supplied title and description', () => {
    toast.info('New school notice', { description: 'Please check your inbox.' });
    expect(sonnerToast.info).toHaveBeenCalledWith('New school notice', {
      description: 'Please check your inbox.',
    });
  });
});
