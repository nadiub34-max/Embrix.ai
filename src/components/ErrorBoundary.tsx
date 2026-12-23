import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected display error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('PakMind AI UI boundary caught error:', error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleResetAndReload = (): void => {
    try {
      localStorage.removeItem('zyntriq_conversations_v2');
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-dvh w-full items-center justify-center bg-[#000000] px-5 py-10 text-[#F2F7F5]">
        <div className="w-full max-w-md rounded-3xl border border-[#00C878]/20 bg-[#0B110F] p-6 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#00C878]/35 bg-[#00C878]/15 text-lg font-bold text-[#00C878]">
            P.
          </div>
          <h1 className="text-lg font-semibold text-[#F2F7F5]">Something went wrong</h1>
          <p className="mt-2 text-sm text-[#A4C4B7]">
            PakMind AI hit an unexpected error while loading. Your chats are kept safe—try reloading the page.
          </p>
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={this.handleReload}
              className="min-h-[42px] rounded-xl bg-[#00C878] px-5 text-sm font-semibold text-[#021009] transition-colors hover:bg-[#14DA8A]"
            >
              Reload Page
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="min-h-[42px] rounded-xl border border-[#00C878]/25 bg-transparent px-4 text-sm font-medium text-[#C8DFD6] transition-colors hover:bg-[#00C878]/10"
            >
              Reset Local Chats
            </button>
          </div>
        </div>
      </div>
    );
  }
}
