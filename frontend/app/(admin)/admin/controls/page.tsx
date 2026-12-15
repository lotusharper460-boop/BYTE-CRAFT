"use client";

import * as React from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useApi } from "@/lib/useApi";
import { apiClient } from "@/lib/apiClient";
import { ErrorBanner, useToast } from "@/components/admin/ui";
import {
  SlidersHorizontal,
  Play,
  Pause,
  RotateCcw,
  Clock,
  UserCheck,
  ArrowLeft,
  Loader2,
} from "lucide-react";

/**
 * Quiz Controls — invigilation without the live stream.
 *
 * Grant a retake, extend a window, or open/close a quiz. Every action talks
 * to the backend control endpoints (mock-backed while the mock is on), so
 * nothing here is a dead end.
 */
type QuizWindow = {
  id: string;
  title: string;
  kind: string;
  status: "DRAFT" | "SCHEDULED" | "LIVE" | "ENDED" | string;
  startsAt: string | null;
  endsAt: string | null;
  venue: string | null;
  registered: number;
  attempts: number;
  openForRetakes: boolean;
  isPublic: boolean;
};

type Candidate = { id: string; candidateCode?: string; user?: { names?: string }; score?: number | null };

const STATUS_BADGE: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-600 border-gray-200",
  SCHEDULED: "bg-blue-50 text-blue-700 border-blue-200",
  LIVE: "bg-emerald-50 text-emerald-700 border-emerald-200",
  ENDED: "bg-gray-100 text-gray-600 border-gray-200",
};

function fmt(v: string | null) {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return d.toLocaleString(undefined, {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
  });
}

export default function QuizControlsPage() {
  const windows = useApi<QuizWindow[]>("/admin/controls");
  const toast = useToast();

  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [retake, setRetake] = React.useState<QuizWindow | null>(null);
  const [candidates, setCandidates] = React.useState<Candidate[]>([]);
  const [loadingCandidates, setLoadingCandidates] = React.useState(false);
  const [selected, setSelected] = React.useState<string>("");
  const [granting, setGranting] = React.useState(false);
  const [extensionMins, setExtensionMins] = React.useState<Record<string, string>>({});

  const runAction = async (win: QuizWindow, fn: () => Promise<unknown>, done: string) => {
    setBusyId(win.id);
    try {
      await fn();
      toast.show(done);
      void windows.reload();
    } catch (e: any) {
      toast.show(e?.message ?? "Action failed.", "err");
    } finally {
      setBusyId(null);
    }
  };

  const setOpen = (win: QuizWindow, open: boolean) =>
    runAction(
      win,
      () => apiClient(`/admin/schedule/${win.id}/${open ? "open" : "close"}`, { method: "POST" }),
      open ? `“${win.title}” opened for attempts.` : `“${win.title}” closed.`,
    );

  const extend = (win: QuizWindow) => {
    const mins = Math.max(1, Number(extensionMins[win.id] ?? 10) || 10);
    return runAction(
      win,
      () => apiClient("/admin/controls/extend", { method: "POST", body: JSON.stringify({ sittingId: win.id, minutes: mins }) }),
      `Window extended by ${mins} minutes.`,
    );
  };

  const openRetake = async (win: QuizWindow) => {
    setRetake(win);
    setSelected("");
    setLoadingCandidates(true);
    setCandidates([]);
    try {
      const res = await apiClient<{ data?: { rows?: Candidate[] } } | { rows?: Candidate[] }>(`/admin/results/${win.id}`);
      const rows =
        (res as any)?.rows ??
        (res as any)?.data?.rows ??
        [];
      setCandidates(Array.isArray(rows) ? rows : []);
    } catch {
      setCandidates([]);
    } finally {
      setLoadingCandidates(false);
    }
  };

  const grantRetake = async () => {
    if (!retake || !selected) return;
    setGranting(true);
    try {
      const res = await apiClient<{ data?: { message?: string } } | { message?: string }>(
        "/admin/controls/retake",
        { method: "POST", body: JSON.stringify({ sittingId: retake.id, attemptId: selected }) },
      );
      const msg = (res as any)?.data?.message ?? (res as any)?.message ?? "Retake granted — the candidate can retake this quiz now.";
      toast.show(msg);
      setRetake(null);
      void windows.reload();
    } catch (e: any) {
      toast.show(e?.message ?? "Failed to grant retake.", "err");
    } finally {
      setGranting(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-[24px] font-semibold text-gray-900 tracking-tight flex items-center gap-2">
            <SlidersHorizontal size={20} className="text-blue-600" /> Quiz Controls
          </h2>
          <p className="text-[14px] text-gray-500 mt-1">
            Grant retakes, extend windows, and open or close quizzes — invigilation without the live stream.
          </p>
        </div>
        <Link
          href="/admin"
          className="inline-flex h-10 items-center justify-center rounded-md border border-gray-200 bg-white px-4 text-[14px] font-medium text-gray-600 transition-colors hover:bg-gray-50"
        >
          <ArrowLeft size={15} className="mr-2" /> Dashboard
        </Link>
      </div>

      {windows.error && <ErrorBanner error={windows.error} onRetry={() => void windows.reload()} />}

      {windows.loading && !windows.data ? (
        <div className="flex items-center gap-2 text-gray-500 text-sm py-10 justify-center">
          <Loader2 size={16} className="animate-spin" /> Loading quiz windows…
        </div>
      ) : !windows.data?.length ? (
        <Card>
          <div className="py-10 text-center text-gray-500 text-sm">
            No quiz windows yet — schedule a quiz first.
            <div className="mt-4">
              <Link href="/admin/schedule" className="text-blue-600 hover:underline font-medium">
                Open quiz schedule →
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {windows.data.map((win) => {
            const busy = busyId === win.id;
            const isOpen = win.status === "LIVE" || win.status === "OPEN";
            return (
              <Card key={win.id}>
                <div className="flex flex-col lg:flex-row lg:items-center gap-4 justify-between">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[15px] font-semibold text-gray-900 truncate">{win.title}</span>
                      <Badge className={STATUS_BADGE[win.status] ?? STATUS_BADGE.DRAFT}>
                        {win.status === "LIVE" || win.status === "OPEN" ? "Open" : win.status}
                      </Badge>
                      {win.isPublic && <Badge className="bg-purple-50 text-purple-700 border-purple-200">Public</Badge>}
                    </div>
                    <div className="text-[12.5px] text-gray-500 mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                      <span>Quiz · {win.venue ?? "Online"}</span>
                      <span>Starts {fmt(win.startsAt)}</span>
                      <span>Ends {fmt(win.endsAt)}</span>
                      <span>{win.registered} registered</span>
                      <span>{win.attempts} attempts</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void setOpen(win, !isOpen)}
                      title={isOpen ? "Close this quiz" : "Open this quiz"}
                    >
                      {busy ? <Loader2 size={15} className="animate-spin mr-2" /> : isOpen ? <Pause size={15} className="mr-2" /> : <Play size={15} className="mr-2" />}
                      {isOpen ? "Close" : "Open"}
                    </Button>

                    <div className="flex items-center gap-1.5 rounded-md border border-gray-200 bg-white pl-2.5 pr-1 py-1">
                      <Clock size={14} className="text-gray-400" />
                      <input
                        type="number"
                        min={1}
                        max={180}
                        value={extensionMins[win.id] ?? "10"}
                        onChange={(e) => setExtensionMins((m) => ({ ...m, [win.id]: e.target.value }))}
                        className="w-12 text-[13px] text-gray-700 bg-transparent outline-none"
                        aria-label="Extension minutes"
                      />
                      <span className="text-[12px] text-gray-500 mr-1">min</span>
                      <Button variant="secondary" className="h-7 px-2 text-[12.5px]" disabled={busy} onClick={() => void extend(win)}>
                        Extend
                      </Button>
                    </div>

                    <Button disabled={busy} onClick={() => void openRetake(win)} title="Grant a candidate another attempt">
                      <UserCheck size={15} className="mr-2" /> Grant retake
                    </Button>

                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          win,
                          () => apiClient("/admin/controls/reset", { method: "POST", body: JSON.stringify({ sittingId: win.id }) }),
                          "Attempt state reset for this window.",
                        )
                      }
                      title="Reset attempt state"
                    >
                      <RotateCcw size={15} className="mr-2" /> Reset
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Grant-retake modal */}
      {retake && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/30" onClick={() => !granting && setRetake(null)}>
          <div
            className="h-full w-full max-w-md bg-white shadow-2xl flex flex-col animate-in slide-in-from-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-gray-100 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[16px] font-semibold text-gray-900">Grant a retake</h3>
                <p className="text-[13px] text-gray-500 mt-0.5">{retake.title}</p>
              </div>
              <button
                type="button"
                className="text-gray-400 hover:text-gray-700 cursor-pointer"
                onClick={() => !granting && setRetake(null)}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              <p className="text-[13px] text-gray-600">
                Pick the candidate that should take this quiz again. They get a fresh attempt on their next sign-in.
              </p>
              {loadingCandidates ? (
                <div className="flex items-center gap-2 text-gray-500 text-sm py-6 justify-center">
                  <Loader2 size={16} className="animate-spin" /> Loading attempts…
                </div>
              ) : candidates.length === 0 ? (
                <div className="text-[13px] text-gray-500 py-6 text-center">
                  No attempts recorded for this window yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {candidates.map((c) => (
                    <label
                      key={c.id}
                      className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                        selected === c.id ? "border-blue-500 bg-blue-50/50" : "border-gray-200 hover:border-gray-300 bg-white"
                      }`}
                    >
                      <input
                        type="radio"
                        name="retake-candidate"
                        checked={selected === c.id}
                        onChange={() => setSelected(c.id)}
                        className="accent-blue-600"
                      />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-medium text-gray-900 truncate">
                          {c.user?.names ?? c.candidateCode ?? "Candidate"}
                        </div>
                        <div className="text-[12px] text-gray-500">
                          {c.candidateCode ? `${c.candidateCode} · ` : ""}
                          {c.score != null ? `Score ${c.score}` : "No score yet"}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-gray-100 bg-gray-50/50 flex items-center justify-end gap-2">
              <Button variant="secondary" disabled={granting} onClick={() => setRetake(null)}>
                Cancel
              </Button>
              <Button disabled={!selected || granting} onClick={() => void grantRetake()}>
                {granting ? <Loader2 size={15} className="animate-spin mr-2" /> : <UserCheck size={15} className="mr-2" />}
                Grant retake
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
