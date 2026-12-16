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
    <div className="min-h-screen bg-linear-to-b from-slate-50 to-slate-100 dark:from-slate-950 dark:to-slate-900 flex flex-col items-center justify-center p-4 sm:p-6 select-none">
      <div className="max-w-lg w-full space-y-6">
        {/* Live Invigilator Announcement Banner (Real-time Broadcast During & After Quiz) */}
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

        {/* Card */}
        <div className="bg-white dark:bg-slate-900 p-6 sm:p-9 rounded-3xl shadow-xl border border-slate-200 dark:border-slate-800 text-center relative overflow-hidden">
          {/* Top Decorative accent */}
          <div className="absolute top-0 left-0 right-0 h-2 bg-linear-to-r from-blue-600 via-blue-600 to-emerald-500" />

          {/* Icon */}
          <div className="relative inline-flex items-center justify-center mx-auto mb-5">
            <div className="w-20 h-20 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-sm">
              <CheckCircle2 size={44} className="stroke-[2.2]" />
            </div>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            Quiz Submitted
          </h1>

          <p className="text-slate-500 dark:text-slate-400 mt-2 text-sm max-w-sm mx-auto leading-relaxed">
            Your answers have been recorded.
          </p>

          {/* Submission Details Box */}
          <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-5 text-sm text-slate-700 dark:text-slate-300 text-left space-y-3.5 my-7">
            <div className="pb-3 border-b border-slate-200 dark:border-slate-700">
              <p className="font-bold text-slate-900 dark:text-slate-100 text-base">{studentName}</p>
            </div>

            <div className="space-y-2.5 text-xs sm:text-sm">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400 font-medium">Quiz</span>
                <span className="font-bold text-slate-900 dark:text-slate-100">{courseCode} — {courseTitle}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400 font-medium">Submitted</span>
                <span className="font-bold text-slate-900 dark:text-slate-100">{time || "--:--"}</span>
              </div>
            </div>
          </div>

          {/* Action CTAs (No print slip) */}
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

          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-4 font-medium">
            Redirecting to My Quizzes in <strong className="text-slate-700 dark:text-slate-300 font-bold">{countdown}s</strong>
          </p>
        </div>

      </div>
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
