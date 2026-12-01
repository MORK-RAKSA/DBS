import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { check, type DownloadEvent, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { DesktopUpdates } from '@/components/layout/desktop-updates';
import { setAppLanguage } from '@/i18n';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/plugin-updater', () => ({ check: vi.fn() }));
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: vi.fn() }));

let online = true;

beforeEach(async () => {
  await setAppLanguage('en');
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.mocked(invoke).mockResolvedValue(true);
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  await setAppLanguage('km');
});

it('finds a release when connectivity returns, downloads it and relaunches after installation', async () => {
  online = false;
  let notify: ((event: DownloadEvent) => void) | undefined;
  let finish: () => void = () => undefined;
  const downloadAndInstall = vi.fn((callback: typeof notify) => {
    notify = callback;
    return new Promise<void>((resolve) => { finish = resolve; });
  });
  vi.mocked(check).mockResolvedValue({
    version: '1.1.0',
    close: vi.fn().mockResolvedValue(undefined),
    downloadAndInstall,
  } as unknown as Update);

  render(<DesktopUpdates />);
  fireEvent.click(await screen.findByRole('button', { name: 'App updates' }));
  expect(screen.getByText('Connect to the internet to check for updates.')).toBeInTheDocument();
  expect(check).not.toHaveBeenCalled();

  online = true;
  fireEvent(window, new Event('online'));
  expect(await screen.findByText(/Version 1\.1\.0 is available/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Install update' }));
  act(() => {
    notify?.({ event: 'Started', data: { contentLength: 20 } });
    notify?.({ event: 'Progress', data: { chunkLength: 10 } });
  });
  expect(screen.getByRole('progressbar')).toHaveAttribute('value', '50');
  act(() => notify?.({ event: 'Finished' }));
  expect(screen.getByText('Installing the update…')).toBeInTheDocument();
  await act(async () => finish());
  expect(relaunch).toHaveBeenCalledOnce();
});

it('offers a retry after a failed check and reports when the app is current', async () => {
  vi.mocked(check)
    .mockRejectedValueOnce(new Error('Connection failed'))
    .mockResolvedValueOnce(null);
  render(<DesktopUpdates />);
  fireEvent.click(await screen.findByRole('button', { name: 'App updates' }));
  expect(await screen.findByText(/The update could not be checked or installed/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(await screen.findByText('You have the latest version.')).toBeInTheDocument();
});
