"use client";

import * as React from "react";
import Link from "next/link";

export interface ErrorPageLayoutProps {
  code?: string;
  title: string;
  description: string;
  badge?: React.ReactNode;
  primaryAction: {
    label: string;
    href?: string;
    onClick?: () => void;
    icon?: React.ReactNode;
  };
  secondaryAction?: {
    label: string;
    href?: string;
    onClick?: () => void;
    icon?: React.ReactNode;
  };
  illustrationSrc?: string;
  illustrationAlt?: string;
}

export function ErrorPageLayout({
  code,
  title,
  description,
  badge,
  primaryAction,
  secondaryAction,
}: ErrorPageLayoutProps) {
  return (
    <main className="min-h-screen w-full bg-[#050505] text-white flex items-center justify-center px-6 py-12 selection:bg-blue-600 selection:text-white">
      <div className="w-full max-w-lg text-center space-y-6">
        {code && (
          <div className="text-7xl sm:text-8xl font-black text-white tracking-tight leading-none">
            {code}
          </div>
        )}

        <div className="space-y-3">
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {title}
          </h1>
          <p className="text-[#E2E2EC] text-sm sm:text-base leading-relaxed">
            {description}
          </p>
        </div>

        {badge && <div className="flex justify-center">{badge}</div>}

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {primaryAction.href ? (
            <Link
              href={primaryAction.href}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {primaryAction.icon}
              <span>{primaryAction.label}</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={primaryAction.onClick}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {primaryAction.icon}
              <span>{primaryAction.label}</span>
            </button>
          )}

          {secondaryAction && (
            secondaryAction.href ? (
              <Link
                href={secondaryAction.href}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#141418] hover:bg-[#1E1E24] text-white border border-slate-500 font-semibold text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {secondaryAction.icon}
                <span>{secondaryAction.label}</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={secondaryAction.onClick}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#141418] hover:bg-[#1E1E24] text-white border border-slate-500 font-semibold text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {secondaryAction.icon}
                <span>{secondaryAction.label}</span>
              </button>
            )
          )}
        </div>
      </div>
    </main>
  );
}
