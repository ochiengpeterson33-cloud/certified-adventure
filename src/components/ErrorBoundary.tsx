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

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected display error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('UI ErrorBoundary caught error:', error, info);
  }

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
              We hit a temporary display issue while updating your selection. Please try again.
            </p>
            <button
              type="button"
              onClick={this.handleRecover}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#FF6A00] hover:bg-[#ff7e24] text-[#08121B] font-black text-xs uppercase tracking-wider cursor-pointer transition-colors"
            >
              {this.props.onReset ? 'Close & Retry' : 'Reload Page'}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
