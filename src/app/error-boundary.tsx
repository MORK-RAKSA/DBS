import { Component, type ErrorInfo, type ReactNode } from 'react';
import i18n from '@/i18n';
import { Button } from '@/components/ui/button';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Log only the message and component stack; never record school data or tokens.
    console.error('[ui-error]', error.message, info.componentStack?.slice(0, 1000));
  }

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background p-6">
          <div className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-card">
            <h1 className="text-lg font-semibold">{i18n.t('common.errorBoundaryTitle')}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{i18n.t('common.errorBoundaryBody')}</p>
            <pre className="mt-4 max-h-40 overflow-auto rounded-md bg-muted p-3 text-xs">
              {this.state.error.message}
            </pre>
            <div className="mt-4 flex gap-2">
              <Button onClick={() => window.location.reload()}>
                {i18n.t('common.reloadScreen')}
              </Button>
              <Button variant="outline" onClick={() => this.setState({ error: null })}>
                {i18n.t('common.retry')}
              </Button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
