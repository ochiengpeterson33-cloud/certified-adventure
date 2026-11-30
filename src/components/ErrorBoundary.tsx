import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  declare props: Readonly<ErrorBoundaryProps>;
  declare setState: (state: Partial<ErrorBoundaryState>) => void;
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const rawMsg =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
        ? error
        : (error && typeof error === 'object' && 'message' in error && typeof (error as any).message === 'string')
        ? (error as any).message
        : 'An unexpected display error occurred.';
    return {
      hasError: true,
      message: rawMsg,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error('[UI ErrorBoundary] Caught runtime exception:', {
      name: error instanceof Error ? error.name : typeof error,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      componentStack: info?.componentStack,
    });
  }

  handleRetryInPlace = () => {
    this.setState({ hasError: false, message: '' });
  };

  handleRecover = () => {
    this.setState({ hasError: false, message: '' });
    if (this.props.onReset) {
      this.props.onReset();
    } else {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="fixed inset-0 z-[120] flex items-center justify-center bg-[#F7F6F3] dark:bg-[#070B10] text-slate-900 dark:text-white p-6"
        >
          <div className="max-w-md w-full text-center space-y-4">
            <h2 className="font-['Poppins'] font-black text-xl sm:text-2xl">
              {this.props.fallbackTitle || 'Something went wrong'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-white/75">
              We ran into an unexpected display issue. Your session has been safely paused — please retry or close and reopen.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={this.handleRetryInPlace}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#FF6A00] hover:bg-[#ff7e24] text-[#08121B] font-black text-xs uppercase tracking-wider cursor-pointer transition-colors"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={this.handleRecover}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-black/[0.08] dark:bg-white/[0.1] hover:bg-black/[0.14] dark:hover:bg-white/[0.18] text-slate-900 dark:text-white font-bold text-xs uppercase tracking-wider cursor-pointer transition-colors"
              >
                {this.props.onReset ? 'Close' : 'Reload Page'}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
