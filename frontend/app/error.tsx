"use client";

import * as React from "react";
import Link from "next/link";
import { RefreshCw, AlertOctagon, Home } from "lucide-react";


export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("Application error boundary caught:", error);
  }, [error]);

  const handleReset = () => {
    try {
      reset();
    } catch {
      window.location.reload();
    }
  };

  return (
    <main
      className={`min-h-dvh relative flex items-center justify-center bg-[#050505] overflow-hidden px-4 py-12 text-center selection:bg-blue-600 selection:text-white`}
    >
      {/* Background glow */}
      <div
        aria-hidden="true"
        className="absolute inset-0 z-0 bg-[radial-gradient(circle_at_top,_rgba(46,91,196,0.28)_0%,_rgba(5,5,5,0.96)_75%)]"
      />

      <div className="relative z-10 w-full max-w-[520px]">
        {/* High-contrast card */}
        <div className="rounded-3xl border-2 border-blue-900/70 bg-[#0A1122]/95 p-8 sm:p-10 shadow-[0_20px_50px_rgba(0,0,0,0.7)] backdrop-blur-xl">
          <div className="mb-6 flex items-center justify-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
              Byte Craft
            </span>
          </div>

          {/* Icon Badge */}
          <div className="mx-auto mb-6 flex h-24 w-24 sm:h-28 sm:w-28 items-center justify-center rounded-3xl bg-blue-500/15 border-2 border-blue-500 shadow-[0_0_30px_rgba(46,91,196,0.4)]">
            <AlertOctagon className="h-12 w-12 sm:h-14 sm:w-14 text-blue-400 drop-shadow-[0_2px_8px_rgba(46,91,196,0.6)]" />
          </div>

          <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-blue-400/40 bg-blue-950/60 px-3.5 py-1 text-xs font-bold text-blue-300">
            <span className="h-2 w-2 rounded-full bg-blue-400" />
            System Notice (500)
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white mb-3 text-balance">
            Something went wrong
          </h1>

          <p className="text-base sm:text-lg font-medium text-slate-200 mb-4 leading-relaxed">
            An unexpected error occurred while processing this page. Your quiz records remain safe.
          </p>

          {error?.message && (
            <div className="text-left font-mono text-xs text-blue-200 mb-4 bg-blue-950/50 p-3.5 rounded-xl border border-blue-800/80 max-h-36 overflow-y-auto break-words">
              <span className="font-bold text-blue-100 block mb-1">Diagnostic Detail:</span>
              {error.message}
            </div>
          )}

          {error?.digest && (
            <p className="font-mono text-xs text-slate-400 mb-6 bg-slate-950/80 p-2 rounded-lg border border-slate-800">
              Error Digest: {error.digest}
            </p>
          )}

          <div className="flex flex-col sm:flex-row items-stretch justify-center gap-3 mt-6">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center justify-center gap-2 min-h-12 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold px-6 text-sm shadow-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <RefreshCw size={17} className="stroke-[2.5]" aria-hidden="true" />
              Try Again
            </button>

            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 min-h-12 rounded-xl bg-blue-950 hover:bg-blue-900 text-white font-semibold border-2 border-blue-700 px-6 text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <Home size={17} aria-hidden="true" />
              Back to Home
            </Link>
          </div>
        </div>

        <p className="mt-6 text-xs font-medium text-slate-500">
          Need immediate assistance?{" "}
          <Link href="/rules" className="text-blue-400 hover:text-blue-300 underline font-semibold">
            View help
          </Link>
        </p>
      </div>
    </main>
  );
}
