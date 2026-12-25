import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#070914] text-[#EEF2FF] flex items-center justify-center p-6">
          <div className="max-w-md w-full surface-card rounded-2xl p-8 text-center space-y-4">
            <h2 className="font-display text-xl font-semibold text-[#EEF2FF]">
              Unable to Display This View
            </h2>
            <p className="text-sm text-[#9AA6D1] leading-relaxed">
              A protective boundary caught an unexpected display issue. You can safely reload to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-[#22D3EE] text-[#070914] text-sm font-semibold hover:bg-[#38BDF8] transition-colors whitespace-nowrap"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
