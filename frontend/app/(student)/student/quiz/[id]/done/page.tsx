"use client";

import Link from "next/link";
import { CheckCircle2, AlertTriangle, Loader2, Info, ArrowLeft, ArrowRight, Megaphone, X } from "lucide-react";
import { useEffect, useState, Suspense } from "react";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import { useApi } from "@/lib/useApi";
import { useUser } from "@/components/auth/user-context";
import { exitFullscreen } from "@/lib/browser";
import { getRealtimeSocket } from "@/lib/realtime";

function ExamDoneContent() {
  const router = useRouter();
  const params = useParams();
  const sittingId = params?.id as string;
  const searchParams = useSearchParams();

  const causeParam = searchParams?.get("cause") as "manual" | "auto" | "host" | "cheat_logout" | null;

  const [time, setTime] = useState<string>("");
  const [countdown, setCountdown] = useState(60);
  const [broadcastMessage, setBroadcastMessage] = useState<string | null>(null);

  // Listen to invigilator broadcast announcements after the exam
  useEffect(() => {
    if (!sittingId) return;
    const socket = getRealtimeSocket();
    if (!socket) return;

    socket.emit("join_sitting", sittingId);

    const handleRealtimeBroadcast = (payload: any) => {
      if (payload?.type === "sitting.broadcast" || payload?.event === "sitting.broadcast") {
        const msg = payload?.data?.message || payload?.message;
        if (msg) setBroadcastMessage(String(msg));
      }
    };

    socket.on("event", handleRealtimeBroadcast);
    socket.on("sitting.broadcast", handleRealtimeBroadcast);

    return () => {
      socket.off("event", handleRealtimeBroadcast);
      socket.off("sitting.broadcast", handleRealtimeBroadcast);
    };
  }, [sittingId]);

  // Fetch live sitting & candidate profile
  const { data } = useApi<{
    sitting: {
      courseCode: string;
      courseTitle: string;
      questionCount: number;
    };
    candidate: {
      names: string;
      candidateCode: string;
    };
  }>(sittingId ? `/student/sittings/${sittingId}` : null);

  const user = useUser();
  const studentName = data?.candidate.names || user?.me?.names || "Candidate";
  const courseCode = data?.sitting.courseCode || "CBT Quiz";
  const courseTitle = data?.sitting.courseTitle || "Completed Quiz";

  // Fullscreen exit & Time initialization
  useEffect(() => {
    exitFullscreen();

    // Replace history to prevent back navigation
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", window.location.href);
    }

    // Format time in Africa/Lagos
    setTime(
      new Intl.DateTimeFormat("en-NG", {
        timeZone: "Africa/Lagos",
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      }).format(new Date())
    );
  }, []);

  // Sign out / return countdown
  useEffect(() => {
    const int = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(int);
          router.push("/student");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(int);
  }, [router]);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-950 flex flex-col select-none">
      {/* Top bar */}
      <header className="h-14 shrink-0 bg-white dark:bg-slate-900 border-b border-gray-200 dark:border-slate-800 flex items-center px-4 sm:px-6">
        <Link
          href="/student"
          className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
        >
          <ArrowLeft size={16} /> Back to My Quizzes
        </Link>
      </header>

      <main className="flex-1 w-full flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-8">
          {broadcastMessage && (
          <div className="bg-blue-600 text-white px-4 py-3.5 rounded-2xl shadow-lg border border-blue-500 flex items-start justify-between gap-3 text-xs sm:text-sm font-medium animate-fadeIn">
            <div className="flex items-start gap-2.5">
              <Megaphone size={18} className="shrink-0 mt-0.5 animate-pulse text-amber-300" />
              <div>
                <strong className="block text-amber-200 uppercase tracking-wider text-[11px] mb-0.5">Host Broadcast Announcement:</strong>
                <span className="leading-relaxed">{broadcastMessage}</span>
              </div>
            </div>
            <button
              onClick={() => setBroadcastMessage(null)}
              className="text-blue-200 hover:text-white p-1 rounded transition-colors"
              title="Dismiss announcement"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Cause Banner */}
        {causeParam === "auto" && (
          <div className="bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200 px-4 py-3 rounded-2xl border border-blue-200 dark:border-blue-800 flex items-start gap-3 text-sm font-medium">
            <Info size={18} className="shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
            <p>Time is up — your answers were submitted automatically.</p>
          </div>
        )}
        {causeParam === "host" && (
          <div className="bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 px-4 py-3 rounded-2xl border border-amber-200 dark:border-amber-800 flex items-start gap-3 text-sm font-medium">
            <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <p>The quiz host ended the session and your answers were submitted.</p>
          </div>
        )}
        {causeParam === "cheat_logout" && (
          <div className="bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200 px-4 py-3 rounded-2xl border border-rose-200 dark:border-rose-800 flex items-start gap-3 text-sm font-medium">
            <AlertTriangle size={18} className="shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            <p>Your quiz was submitted after multiple tab switches.</p>
          </div>
        )}

          {/* Status */}
          <div className="text-center space-y-3">
            <div className="inline-flex items-center justify-center mx-auto">
              <div className="w-16 h-16 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 size={36} className="stroke-[2.2]" />
              </div>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              Quiz Submitted
            </h1>
            <p className="text-slate-500 dark:text-slate-400 text-sm">
              Your answers have been recorded.
            </p>
          </div>

          {/* Flat detail rows */}
          <div className="text-sm divide-y divide-gray-200 dark:divide-slate-800 border-y border-gray-200 dark:border-slate-800 text-left">
            <div className="flex justify-between gap-4 py-3">
              <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Name</span>
              <span className="font-bold text-slate-900 dark:text-slate-100 text-right">{studentName}</span>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Quiz</span>
              <span className="font-bold text-slate-900 dark:text-slate-100 text-right">{courseCode} — {courseTitle}</span>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <span className="text-slate-500 dark:text-slate-400 font-medium shrink-0">Submitted</span>
              <span className="font-bold text-slate-900 dark:text-slate-100 text-right">{time || "--:--"}</span>
            </div>
          </div>

          {/* Actions */}
          <div className="space-y-3">
            <Link
              href="/student"
              className="flex items-center justify-center gap-2 w-full h-12 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-all shadow-md hover:shadow-lg cursor-pointer"
            >
              <ArrowLeft size={18} /> Back to My Quizzes
            </Link>

            <Link
              href="/student/results"
              className="flex items-center justify-center gap-2 w-full h-11 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 font-semibold rounded-xl text-xs border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
            >
              <ArrowRight size={14} /> View quiz results
            </Link>
          </div>

          <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center font-medium">
            Redirecting to My Quizzes in <strong className="text-slate-700 dark:text-slate-300 font-bold">{countdown}s</strong>
          </p>
        </div>
      </main>
    </div>
  );
}

export default function ExamDonePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
          <Loader2 className="animate-spin text-blue-600" size={32} />
        </div>
      }
    >
      <ExamDoneContent />
    </Suspense>
  );
}
