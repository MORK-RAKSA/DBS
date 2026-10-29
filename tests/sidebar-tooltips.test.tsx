import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppSidebar } from '@/components/layout/app-sidebar';
import { useAppStore } from '@/stores/app-store';
import i18n from '@/i18n';

afterEach(cleanup);
it('preserves concrete link styles when the collapsed rail uses tooltip slots', async () => {
  await i18n.changeLanguage('en');
  useAppStore
    .getState()
    .patch({
      actor: {
        id: 'preview',
        email: 'preview@example.invalid',
        displayName: 'Admin',
        role: 'ADMIN',
        permissions: [],
      },
    });
  render(
    <MemoryRouter initialEntries={['/schedules']}>
      <AppSidebar
        collapsed
        mobileOpen={false}
        onCloseMobile={() => {}}
        onToggleCollapsed={() => {}}
        schoolName="School"
      />
    </MemoryRouter>,
  );
  const railLinks = screen.getAllByRole('link').filter((link) => link.hasAttribute('aria-label'));
  expect(railLinks.length).toBeGreaterThan(0);
  for (const link of railLinks) {
    // Radix Slot stringifies render-function classNames instead of invoking them.
    expect(link.getAttribute('class')).not.toMatch(/=>|isActive/);
    expect(link).toHaveClass('flex', 'h-11', 'justify-center');
  }
  expect(railLinks.find((link) => link.getAttribute('aria-label') === 'Schedules')).toHaveAttribute('aria-current', 'page');
  expect(railLinks.find((link) => link.getAttribute('aria-label') === 'Schedules')).toHaveClass('bg-white');
  expect(railLinks.find((link) => link.getAttribute('aria-label') === 'Students')).not.toHaveClass('bg-white');
});
