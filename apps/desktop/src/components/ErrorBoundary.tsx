import { Component, type ErrorInfo, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";

interface ErrorBoundaryProps {
  readonly mode: "studio" | "overlay";
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly error: Error | null;
}

/**
 * Prevents unexpected React render errors from leaving a dead blank window.
 * Offers one-click in-place recovery or full view reload.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[Procab:${this.props.mode}] Unhandled render error:`, error, info.componentStack);
  }

  private readonly handleRetry = (): void => {
    this.setState({ error: null });
  };

  private readonly handleReload = (): void => {
    window.location.reload();
  };

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    if (this.props.mode === "overlay") {
      return (
        <div className="flex h-screen w-screen items-end justify-center p-4">
          <div className="app-no-drag flex items-center gap-2 rounded-full border-[2.5px] border-[var(--ink)] bg-white px-3.5 py-2 text-xs font-bold text-[var(--ink)] shadow-[3px_4px_0px_#0D0D0D]">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--red)]" />
            <span>Overlay recovered from an error</span>
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border-2 border-[var(--ink)] bg-[var(--ink)] px-2.5 py-0.5 font-mono text-[10px] font-black uppercase text-white hover:bg-[var(--red)]"
            >
              <RotateCcw className="h-3 w-3" />
              Retry
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="paper-canvas flex h-screen w-screen items-center justify-center p-6 text-[var(--ink)]">
        <div className="brutal-card-red flex w-full max-w-md flex-col gap-3 rounded-3xl bg-white p-6">
          <div className="inline-flex w-fit items-center gap-2 rounded-full border-2 border-[var(--ink)] bg-[var(--red)] px-3 py-0.5 font-mono text-[10px] font-black uppercase tracking-wider text-white">
            Procab Recovery
          </div>
          <h1 className="font-display text-lg font-black uppercase tracking-tight">
            Something interrupted this view
          </h1>
          <p className="rounded-xl border-2 border-[var(--ink)] bg-[var(--paper)] p-3 font-mono text-[11px] font-semibold text-[var(--ink-soft)]">
            {error.message || "Unexpected rendering error"}
          </p>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="cursor-pointer rounded-full border-2 border-[var(--ink)] bg-white px-4 py-1.5 text-xs font-black uppercase hover:bg-[var(--paper-dim)]"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border-2 border-[var(--ink)] bg-[var(--red)] px-4 py-1.5 text-xs font-black uppercase text-white shadow-[2px_2px_0px_#0D0D0D]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reload Studio
            </button>
          </div>
        </div>
      </div>
    );
  }
}
