"use client";

import * as React from "react";
import Link from "next/link";
import { RefreshCw, ArrowLeft } from "lucide-react";

export function AreaError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("Section error boundary caught:", error);
  }, [error]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="w-full max-w-md text-center space-y-5">
        <div className="text-6xl font-black tracking-tight text-gray-900">500</div>
        <div className="space-y-2">
          <h2 className="text-[20px] font-semibold text-gray-900">Something went wrong</h2>
          <p className="text-[14px] text-gray-600 leading-relaxed">
            We couldn&apos;t load this section right now. Your saved data is safe — try refreshing or return home.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 justify-center pt-1">
          <button
            type="button"
            onClick={() => {
              try {
                reset();
              } catch {
                window.location.reload();
              }
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
          >
            <RefreshCw size={15} /> Try again
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-5 py-2.5 text-[14px] font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
          >
            <ArrowLeft size={15} /> Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}
