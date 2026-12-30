import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('App ErrorBoundary caught error:', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#f4efe4] px-6 text-center text-[#262018]">
          <div className="max-w-md space-y-4">
            <h1 className="font-display text-3xl font-semibold">Something went wrong</h1>
            <p className="text-sm leading-relaxed text-[#615648]">
              We ran into an unexpected error loading Global Banana. Reload the page to try again.
            </p>
            <p className="break-words rounded-lg border border-[#dfd6c5] bg-[#fbf8f2] px-3 py-2 font-mono text-xs text-[#736553]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[42px] rounded-full bg-[#262018] px-6 py-2 text-sm font-medium text-[#f7f3ea] transition-colors hover:bg-[#3d3428]"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
