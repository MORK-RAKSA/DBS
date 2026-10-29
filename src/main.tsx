import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import { RouterProvider } from 'react-router-dom';
import { router } from '@/app/router';
import { ErrorBoundary } from '@/app/error-boundary';
import '@/styles/globals.css';
import '@/i18n';

const container = document.getElementById('root');
if (!container) throw new Error('Root element is missing.');

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary><RouterProvider router={router} /></ErrorBoundary>
    <Toaster position="top-right" richColors closeButton />
  </StrictMode>,
);
