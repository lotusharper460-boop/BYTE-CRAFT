"use client";

import * as React from "react";
import Link from "next/link";
import { RefreshCw, Home } from "lucide-react";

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
    <main className="min-h-screen w-full bg-[#050505] text-white flex items-center justify-center px-6 py-12 text-center selection:bg-blue-600 selection:text-white">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-7xl sm:text-8xl font-black text-white tracking-tight leading-none">
          500
        </div>

        <div className="space-y-3">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Something went wrong
          </h1>
          <p className="text-sm sm:text-base text-[#E2E2EC] leading-relaxed">
            An unexpected error occurred while loading this page. Your quiz records and progress are safe.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold px-6 py-3 text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <RefreshCw size={16} aria-hidden="true" />
            Try Again
          </button>

          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#141418] hover:bg-[#1E1E24] text-white font-semibold border border-slate-500 px-6 py-3 text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Home size={16} aria-hidden="true" />
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
