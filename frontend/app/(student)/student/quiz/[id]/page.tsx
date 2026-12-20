"use client";

import * as React from "react";
import Image from "next/image";
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import {
  Flag,
  Calculator,
  CheckCircle2,
  X,
  AlertCircle,
  Loader2,
  Send,
  HelpCircle,
  ShieldAlert,
  Lock,
  Clock,
  Megaphone,
  RotateCcw,
  Layers,
  ArrowLeft,
  ArrowRight,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useRouter, useParams } from "next/navigation";
import { apiClient, mediaSrc } from "@/lib/apiClient";
import { getRealtimeSocket } from "@/lib/realtime";
import {
  isFullscreen as getIsFullscreen,
  requestFullscreen,
  exitFullscreen,
  onFullscreenChange,
} from "@/lib/browser";

import { DiagramRenderer } from "@/components/question/diagram-renderer";
import { MathText } from "@/components/question/math-text";

type QuestionOption = {
  id: string; // "A", "B", "C", "D"
  position: number;
  text: string;
  mediaUrl: string | null;
};

type ExamSectionMeta = {
  id: string;
  title: string;
  position: number;
  timerMode?: string;
  minutes?: number | null;
  weight?: number;
  questionCount?: number;
};

type QuestionItem = {
  position: number;
  questionVersionId: string;
  sectionId: string;
  sectionTitle?: string | null;
  sectionPosition?: number | null;
  text: string;
  marks: number;
  hasMath: boolean;
  stemMediaUrl: string | null;
  answerFormat: "MCQ_SINGLE" | "MCQ_MULTI";
  options: QuestionOption[];
  selectedPositions: number[];
  isFlagged: boolean;
};

type PaperPayload = {
  attemptId: string;
  sittingId: string;
  studentId?: string | null;
  studentName?: string | null;
  status: string;
  startedAt: string;
  deadlineAt: string;
  endsAt: string | null;
  antiCheatEnabled?: boolean;
  tabSwitchLimit?: number;
  autosaveSeconds?: number;
  heartbeatSeconds?: number;
  courseCode?: string;
  courseTitle?: string;
  instructions?: Record<string, any> | null;
  remainingSec: number;
  totalQuestions: number;
  sections?: ExamSectionMeta[];
  questions: QuestionItem[];
};

export default function ExamAttemptPage() {
  const router = useRouter();
  const params = useParams();
  const sittingId = params?.id as string;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [courseCode, setCourseCode] = useState<string>("");
  const [courseTitle, setCourseTitle] = useState<string>("CBT Quiz");
  const [sections, setSections] = useState<ExamSectionMeta[]>([]);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState(1);

  // answers: key = question position (1..N), value = array of selected option positions
  const [answers, setAnswers] = useState<Record<number, number[]>>({});
  const [flags, setFlags] = useState<Set<number>>(new Set());
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "error">("saved");
  const [deadline, setDeadline] = useState<Date | null>(null);
  const [endsAt, setEndsAt] = useState<Date | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(3600);
  const [antiCheatEnabled, setAntiCheatEnabled] = useState<boolean>(true);

  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showInstructionsModal, setShowInstructionsModal] = useState(false);
  const [showMobilePalette, setShowMobilePalette] = useState(false);
  const [paperInstructions, setPaperInstructions] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Multiple Sections Workflow State
  const [showMultipleSectionsIntro, setShowMultipleSectionsIntro] = useState<boolean>(false);
  const [completedSectionIds, setCompletedSectionIds] = useState<Set<string>>(new Set());
  const [sectionModalData, setSectionModalData] = useState<{
    completedSectionTitle: string;
    pendingSections: ExamSectionMeta[];
    nextSection?: ExamSectionMeta;
  } | null>(null);
  const [showPendingSectionsWarning, setShowPendingSectionsWarning] = useState<ExamSectionMeta[] | null>(null);
  const hasCheckedIntro = useRef(false);

  // Interactive Calculator State
  const [calcExpr, setCalcExpr] = useState<string>("");
  const [calcResult, setCalcResult] = useState<string>("0");

  const pendingSaveTimers = useRef<Map<number, NodeJS.Timeout>>(new Map());
  const [candidateName, setCandidateName] = useState<string>("");
  const [candidateStudentId, setCandidateStudentId] = useState<string>("");

  // Tab Switch Anti-Cheat State
  const [tabSwitches, setTabSwitches] = useState<number>(0);
  const [tabWarningModal, setTabWarningModal] = useState<number | null>(null);

  // Live Proctor Monitoring & Vanishing Broadcast State
  const [isPausedByProctor, setIsPausedByProctor] = useState<boolean>(false);
  const [proctorMessage, setProctorMessage] = useState<string | null>(null);
  const [broadcastNotice, setBroadcastNotice] = useState<{
    id: string;
    message: string;
    title?: string;
    durationSec: number;
  } | null>(null);
  const seenBroadcastsRef = useRef<Set<string>>(new Set());
  const dismissedBroadcastsRef = useRef<Set<string>>(new Set());
  const seenInterventionsRef = useRef<Set<string>>(new Set());
  const dismissedInterventionsRef = useRef<Set<string>>(new Set());
  const currentProctorMessageIdRef = useRef<string | null>(null);
  const [broadcastSecondsLeft, setBroadcastSecondsLeft] = useState<number>(8);
  const [tabSwitchLimit, setTabSwitchLimit] = useState<number>(3);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  useEffect(() => {
    setIsFullscreen(getIsFullscreen());
    return onFullscreenChange(setIsFullscreen);
  }, []);

  // 1. Initial Load: Start or resume attempt for this sitting
  useEffect(() => {
    if (!sittingId) return;

    let active = true;

    async function initSession() {
      try {
        setLoading(true);
        const res = await apiClient<{ data: PaperPayload }>(
          `/student/sittings/${sittingId}/start`,
          {
            method: "POST",
          }
        );

        if (!active) return;
        const paper = res.data;

        if (paper.status === "SUBMITTED" || paper.status === "AUTO_SUBMITTED") {
          router.replace(`/student/quiz/${sittingId}/done`);
          return;
        }

        setAttemptId(paper.attemptId);
        if (paper.studentId) setCandidateStudentId(paper.studentId);
        if (paper.studentName) setCandidateName(paper.studentName);
        if (paper.courseCode) setCourseCode(paper.courseCode);
        if (paper.courseTitle) setCourseTitle(paper.courseTitle);
        if (typeof paper.antiCheatEnabled === "boolean") {
          setAntiCheatEnabled(paper.antiCheatEnabled);
        }
        if (typeof paper.tabSwitchLimit === "number") {
          setTabSwitchLimit(paper.tabSwitchLimit);
        }
        if (paper.endsAt) {
          setEndsAt(new Date(paper.endsAt));
        }

        setQuestions(paper.questions);
        if (paper.sections && Array.isArray(paper.sections)) {
          setSections(paper.sections);
        }

        // Initialise answers and flags from server
        const initialAnswers: Record<number, number[]> = {};
        const initialFlags = new Set<number>();

        paper.questions.forEach((q) => {
          if (q.selectedPositions?.length) {
            initialAnswers[q.position] = q.selectedPositions;
          }
          if (q.isFlagged) {
            initialFlags.add(q.position);
          }
        });

        setAnswers(initialAnswers);
        setFlags(initialFlags);
        if (paper.instructions) {
          setPaperInstructions(paper.instructions);
        }

        if (paper.deadlineAt) {
          const dl = new Date(paper.deadlineAt);
          setDeadline(dl);
          setRemainingSec(Math.max(0, Math.floor((dl.getTime() - Date.now()) / 1000)));
        } else {
          setRemainingSec(paper.remainingSec || 3600);
        }
      } catch (err: any) {
        if (!active) return;
        // If an access code is needed to unlock or sitting has not been started, redirect to official start briefing
        if (
          err?.code === "ACCESS_CODE_REQUIRED" ||
          err?.code === "INVALID_ACCESS_CODE" ||
          err?.message?.toLowerCase().includes("access code")
        ) {
          router.replace(`/student/quiz/${sittingId}/start`);
          return;
        }
        setLoadError(err?.message || "Failed to load quiz paper.");
      } finally {
        if (active) setLoading(false);
      }
    }

    initSession();

    return () => {
      active = false;
    };
  }, [sittingId, router]);

  // 2. Countdown Timer
  useEffect(() => {
    if (!deadline) return;

    const interval = setInterval(() => {
      const secLeft = Math.max(0, Math.floor((deadline.getTime() - Date.now()) / 1000));
      setRemainingSec(secLeft);

      if (secLeft <= 0) {
        // Never auto-submit: hold at 00:00 so the quiz stays open for review.
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [deadline]);

  // 3. Tab-switch Monitor (enforces 3-strike limit with auto-submit)
  useEffect(() => {
    if (!antiCheatEnabled || isSubmitting || loading) return;

    const isDocHidden = () => {
      if (typeof document === "undefined") return false;
      const doc = document as any;
      return Boolean(doc.hidden || doc.webkitHidden || doc.mozHidden || doc.msHidden);
    };

    const handleVisibilityChange = () => {
      if (isDocHidden()) {
        setTabSwitches((prev) => {
          const nextCount = prev + 1;

          // Report event to backend so live proctor monitoring console flags it immediately
          if (attemptId) {
            void apiClient(`/student/attempts/${attemptId}/events`, {
              method: "POST",
              body: JSON.stringify({ type: "TAB_SWITCH", count: nextCount }),
            }).catch(() => {});
          }

          if (nextCount >= tabSwitchLimit) {
            setTabWarningModal(tabSwitchLimit);
            void handleAutoSubmit();
          } else {
            setTabWarningModal(nextCount);
          }
          return nextCount;
        });
      }
    };

    const handleContextMenu = (e: MouseEvent) => e.preventDefault();
    const handleCopyCutPaste = (e: ClipboardEvent) => e.preventDefault();

    document.addEventListener("visibilitychange", handleVisibilityChange);
    document.addEventListener("webkitvisibilitychange", handleVisibilityChange as any);
    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("copy", handleCopyCutPaste);
    document.addEventListener("cut", handleCopyCutPaste);
    document.addEventListener("paste", handleCopyCutPaste);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      document.removeEventListener("webkitvisibilitychange", handleVisibilityChange as any);
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("copy", handleCopyCutPaste);
      document.removeEventListener("cut", handleCopyCutPaste);
      document.removeEventListener("paste", handleCopyCutPaste);
    };
  }, [antiCheatEnabled, isSubmitting, loading, attemptId, tabSwitchLimit]);

  // 4. Real-time Proctor Heartbeat & Monitoring Sync (every 15 seconds)
  useEffect(() => {
    if (!attemptId || isSubmitting || loading) return;

    const sendHeartbeat = async () => {
      try {
        const res = await apiClient<{
          data: {
            status: string;
            deadlineAt: string | null;
            extraMinutes: number;
            isPaused: boolean;
            message: { id: string; text: string; sentAt: string } | null;
          };
        }>(`/student/attempts/${attemptId}/heartbeat`, { method: "POST" });

        if (res?.data) {
          if (res.data.status === "PAUSED") {
            setIsPausedByProctor(true);
          } else if (res.data.status === "SUBMITTED" || res.data.status === "AUTO_SUBMITTED") {
            router.replace(`/student/quiz/${sittingId}/done`);
          } else {
            setIsPausedByProctor(false);
          }

          if (res.data.deadlineAt) {
            const dl = new Date(res.data.deadlineAt);
            setDeadline(dl);
          }

          if (res.data.message?.text) {
            const msgText = String(res.data.message.text).trim();
            const msgId = String(res.data.message.id || `${res.data.message.sentAt || ""}-${msgText}`);
            if (!seenInterventionsRef.current.has(msgId) && !dismissedInterventionsRef.current.has(msgId)) {
              seenInterventionsRef.current.add(msgId);
              currentProctorMessageIdRef.current = msgId;
              setProctorMessage(msgText);
            }
          }
        }
      } catch {
        // Silent heartbeat error to avoid disturbing candidate
      }
    };

    void sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 15000);
    return () => clearInterval(interval);
  }, [attemptId, isSubmitting, loading, router, sittingId]);

  // Auto-vanish countdown timer for broadcast announcements
  useEffect(() => {
    if (!broadcastNotice) return;
    setBroadcastSecondsLeft(broadcastNotice.durationSec);

    const interval = setInterval(() => {
      setBroadcastSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setBroadcastNotice(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [broadcastNotice]);

  // Real-Time Socket Connection (interventions, broadcasts, heartbeat)
  useEffect(() => {
    if (!sittingId) return;

    const socket = getRealtimeSocket();
    if (!socket) return;

    socket.emit("join_sitting", sittingId);

    // Instant Interventions from Invigilator (De-duplicated to show strictly once)
    const handleIntervene = (data: any) => {
      if (data.attemptId && attemptId && data.attemptId !== attemptId) return;

      if (data.action === "MESSAGE") {
        const msg = String(data.message || data.extra?.message || data.reason || "Host message").trim();
        const id = String(data.id || `intervene-${Date.now()}-${msg}`);
        if (!seenInterventionsRef.current.has(id) && !dismissedInterventionsRef.current.has(id)) {
          seenInterventionsRef.current.add(id);
          currentProctorMessageIdRef.current = id;
          setProctorMessage(msg);
        }
      } else if (data.action === "EXTEND") {
        const minutes = Number(data.extraMinutes ?? data.minutes);
        if (Number.isFinite(minutes) && minutes > 0) {
          setRemainingSec((prev) => prev + minutes * 60);
          if (data.deadlineAt) setDeadline(new Date(data.deadlineAt));
          const id = `extend-${Date.now()}-${minutes}`;
          if (!seenInterventionsRef.current.has(id)) {
            seenInterventionsRef.current.add(id);
            setProctorMessage(`Extra time granted: +${minutes} minutes added to your examination timer.`);
          }
        }
      } else if (data.action === "PAUSE") {
        setIsPausedByProctor(true);
      } else if (data.action === "RESUME") {
        setIsPausedByProctor(false);
      } else if (data.action === "END" || data.action === "SUBMIT" || data.action === "TERMINATE") {
        setProctorMessage("Your quiz has been concluded by the host. Redirecting to summary...");
        setTimeout(() => {
          router.replace(`/student/quiz/${sittingId}/done?cause=invigilator_ended`);
        }, 1200);
      } else if (data.action === "RESET_SESSION") {
        setProctorMessage("Your session has been released by the host. Please log in on your replacement workstation.");
        setTimeout(() => {
          router.replace("/login");
        }, 1500);
      }
    };

    const handleBroadcast = (data: any) => {
      const msg = String(data?.message || data?.text || "").trim();
      if (!msg) return;
      const id = String(data?.id || `broadcast-${data?.sentAt || ""}-${msg}`);
      if (seenBroadcastsRef.current.has(id) || dismissedBroadcastsRef.current.has(id)) return;
      seenBroadcastsRef.current.add(id);

      setBroadcastSecondsLeft(8);
      setBroadcastNotice({
        id,
        message: msg,
        title: data?.title || "Quiz Broadcast Notice",
        durationSec: 8,
      });
    };

    const handleExtendAll = (data: any) => {
      const minutes = Number(data?.minutes);
      if (Number.isFinite(minutes) && minutes > 0) {
        setRemainingSec((prev) => prev + minutes * 60);
        const id = `extend-all-${Date.now()}-${minutes}`;
        if (!seenInterventionsRef.current.has(id)) {
          seenInterventionsRef.current.add(id);
          setProctorMessage(`Hall announcement: All candidates have been granted +${minutes} extra minutes.`);
        }
      }
    };

    socket.on("attempt.intervene", handleIntervene);
    socket.on("sitting.broadcast", handleBroadcast);
    socket.on("sitting.extend_all", handleExtendAll);

    return () => {
      socket.off("attempt.intervene", handleIntervene);
      socket.off("sitting.broadcast", handleBroadcast);
      socket.off("sitting.extend_all", handleExtendAll);
      socket.emit("leave_sitting", sittingId);
    };
  }, [sittingId, attemptId, router]);

  // Window badge: a quiz shows LIVE only while now <= sitting.endsAt and remainingSec > 0
  const isWindowLive = useMemo(() => {
    if (remainingSec <= 0) return false;
    if (!endsAt) return true;
    return Date.now() <= endsAt.getTime();
  }, [remainingSec, endsAt]);

  // Timer format (HH:MM:SS or MM:SS)
  const formatTimer = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const pad = (n: number) => String(n).padStart(2, "0");
    if (hours > 0) {
      return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    }
    return `${pad(minutes)}:${pad(seconds)}`;
  };

  // Calculator Logic
  const handleCalcEval = () => {
    if (!calcExpr) return;
    try {
      let s = calcExpr.trim();
      s = s.replace(/×/g, "*").replace(/÷/g, "/").replace(/\^/g, "**");
      s = s.replace(/π/g, `(${Math.PI})`).replace(/\be\b/g, `(${Math.E})`);

      // Balance unclosed parentheses so functions like "sin(30" evaluate gracefully
      const opens = (s.match(/\(/g) || []).length;
      const closes = (s.match(/\)/g) || []).length;
      if (opens > closes) {
        s += ")".repeat(opens - closes);
      }

      // Convert standard degree inputs for trigonometric functions
      s = s.replace(/sin\(([^)]+)\)/g, "Math.sin((($1) * Math.PI) / 180)");
      s = s.replace(/cos\(([^)]+)\)/g, "Math.cos((($1) * Math.PI) / 180)");
      s = s.replace(/tan\(([^)]+)\)/g, "Math.tan((($1) * Math.PI) / 180)");
      s = s.replace(/log\(([^)]+)\)/g, "Math.log10($1)");
      s = s.replace(/ln\(([^)]+)\)/g, "Math.log($1)");
      s = s.replace(/√\(([^)]+)\)/g, "Math.sqrt($1)");
      s = s.replace(/√([0-9.]+)/g, "Math.sqrt($1)");

      // Safe Function evaluation
      const computed = Function(`"use strict"; return (${s})`)();
      if (typeof computed === "number" && !isNaN(computed) && isFinite(computed)) {
        // Round cleanly to 5 decimal places
        const rounded = Math.round(computed * 100000) / 100000;
        setCalcResult(String(rounded));
      } else {
        setCalcResult("Error");
      }
    } catch {
      setCalcResult("Error");
    }
  };

  const handleCalcInput = (btn: string) => {
    if (btn === "AC") {
      setCalcExpr("");
      setCalcResult("0");
      return;
    }
    if (btn === "DEL") {
      setCalcExpr((prev) => prev.slice(0, -1));
      return;
    }
    if (btn === "=") {
      handleCalcEval();
      return;
    }
    if (btn === "π") {
      setCalcExpr((prev) => {
        const needsMult = prev && /[0-9\)]$/.test(prev);
        return `${prev}${needsMult ? "×" : ""}π`;
      });
      return;
    }
    if (btn === "e") {
      setCalcExpr((prev) => {
        const needsMult = prev && /[0-9\)]$/.test(prev);
        return `${prev}${needsMult ? "×" : ""}e`;
      });
      return;
    }
    if (btn === "Ans") {
      if (calcResult && calcResult !== "Error") {
        setCalcExpr((prev) => {
          const needsMult = prev && /[0-9\)]$/.test(prev);
          return `${prev}${needsMult ? "×" : ""}${calcResult}`;
        });
      }
      return;
    }
    if (btn === "±") {
      if (calcExpr.startsWith("-")) {
        setCalcExpr((prev) => prev.slice(1));
      } else {
        setCalcExpr((prev) => "-" + prev);
      }
      return;
    }
    if (btn === "%") {
      setCalcExpr((prev) => prev + "/100");
      return;
    }
    if (btn === "x²") {
      setCalcExpr((prev) => prev + "^2");
      return;
    }
    if (["sin", "cos", "tan", "log", "ln", "√"].includes(btn)) {
      // Auto-insert bracket immediately, e.g. "sin(", "cos(", "tan("
      // If previous token is a number or closing paren, insert implicit multiplication "×"
      setCalcExpr((prev) => {
        const needsMult = prev && /[0-9πe\)]$/.test(prev);
        return `${prev}${needsMult ? "×" : ""}${btn}(`;
      });
      return;
    }

    setCalcExpr((prev) => prev + btn);
  };

  // Global & Active Calculator Keyboard Handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Global shortcut Alt+C to toggle calculator
      if (e.altKey && (e.key === "c" || e.key === "C")) {
        e.preventDefault();
        setActiveTool((prev) => (prev === "calc" ? null : "calc"));
        return;
      }

      // If calculator is not active, do not intercept keystrokes
      if (activeTool !== "calc") return;

      // Do not intercept if user is typing in an input or textarea
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }

      const key = e.key;

      if (key >= "0" && key <= "9") {
        e.preventDefault();
        handleCalcInput(key);
      } else if (key === ".") {
        e.preventDefault();
        handleCalcInput(".");
      } else if (key === "+") {
        e.preventDefault();
        handleCalcInput("+");
      } else if (key === "-") {
        e.preventDefault();
        handleCalcInput("-");
      } else if (key === "*" || key === "x" || key === "X") {
        e.preventDefault();
        handleCalcInput("×");
      } else if (key === "/") {
        e.preventDefault();
        handleCalcInput("÷");
      } else if (key === "%") {
        e.preventDefault();
        handleCalcInput("%");
      } else if (key === "^") {
        e.preventDefault();
        handleCalcInput("^");
      } else if (key === "(" || key === ")") {
        e.preventDefault();
        handleCalcInput(key);
      } else if (key === "Enter" || key === "=") {
        e.preventDefault();
        handleCalcInput("=");
      } else if (key === "Backspace") {
        e.preventDefault();
        handleCalcInput("DEL");
      } else if (key === "Escape") {
        e.preventDefault();
        handleCalcInput("AC");
      } else if (key.toLowerCase() === "s") {
        e.preventDefault();
        handleCalcInput("sin");
      } else if (key.toLowerCase() === "c" && !e.altKey && !e.ctrlKey) {
        e.preventDefault();
        handleCalcInput("cos");
      } else if (key.toLowerCase() === "t") {
        e.preventDefault();
        handleCalcInput("tan");
      } else if (key.toLowerCase() === "l") {
        e.preventDefault();
        handleCalcInput("log");
      } else if (key.toLowerCase() === "n") {
        e.preventDefault();
        handleCalcInput("ln");
      } else if (key.toLowerCase() === "r" || key.toLowerCase() === "q") {
        e.preventDefault();
        handleCalcInput("√");
      } else if (key.toLowerCase() === "p") {
        e.preventDefault();
        handleCalcInput("π");
      } else if (key.toLowerCase() === "e" && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        handleCalcInput("e");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTool, calcExpr, calcResult]);

  // Save answer to server with debounced coalescing for high concurrency
  const saveAnswerToServer = useCallback(
    (qPos: number, newSelected: number[], isFlag: boolean) => {
      if (!attemptId) return;

      const targetQ = questions[qPos - 1];
      if (!targetQ) return;

      setSaveStatus("saving");

      // Clear any pending timer for this question to avoid sending rapid multi-clicks
      const existingTimer = pendingSaveTimers.current.get(qPos);
      if (existingTimer) clearTimeout(existingTimer);

      const timer = setTimeout(async () => {
        try {
          await apiClient(`/student/attempts/${attemptId}/answer`, {
            method: "POST",
            body: JSON.stringify({
              questionVersionId: targetQ.questionVersionId,
              selectedPositions: newSelected,
              flagged: isFlag,
            }),
          });
          setSaveStatus("saved");
        } catch {
          setSaveStatus("error");
        } finally {
          pendingSaveTimers.current.delete(qPos);
        }
      }, 200);

      pendingSaveTimers.current.set(qPos, timer);
    },
    [attemptId, questions]
  );

  const handleSelectOption = (pos: number) => {
    const qObj = questions[currentQuestion - 1];
    if (!qObj) return;

    let newSelected: number[];
    const current = answers[currentQuestion] || [];

    if (qObj.answerFormat === "MCQ_MULTI") {
      newSelected = current.includes(pos)
        ? current.filter((p) => p !== pos)
        : [...current, pos].sort((a, b) => a - b);
    } else {
      newSelected = [pos];
    }

    setAnswers((prev) => {
      const next = { ...prev, [currentQuestion]: newSelected };
      try {
        if (attemptId) {
          localStorage.setItem(`cbt_attempt_${attemptId}`, JSON.stringify(next));
        }
      } catch {}
      return next;
    });
    saveAnswerToServer(currentQuestion, newSelected, flags.has(currentQuestion));
  };

  const handleToggleFlag = () => {
    const isNowFlagged = !flags.has(currentQuestion);
    setFlags((prev) => {
      const next = new Set(prev);
      if (isNowFlagged) next.add(currentQuestion);
      else next.delete(currentQuestion);
      return next;
    });

    const currentSelected = answers[currentQuestion] || [];
    saveAnswerToServer(currentQuestion, currentSelected, isNowFlagged);
  };

  // Palette metrics
  const palette = useMemo(() => {
    return questions.map((q) => {
      const num = q.position;
      const isAnswered = (answers[num] || []).length > 0;
      const isCurrent = num === currentQuestion;
      const isFlagged = flags.has(num);

      let status = "unanswered";
      if (isAnswered) status = "answered";
      if (isCurrent) status = "current";
      if (isFlagged) {
        status = isAnswered ? "flagged-answered" : "flagged";
        if (isCurrent) status += "-current";
      }
      return { num, status, isAnswered, isFlagged };
    });
  }, [questions, currentQuestion, answers, flags]);

  const answeredCount = Object.values(answers).filter((a) => a.length > 0).length;
  const unansweredCount = questions.length - answeredCount;
  const flaggedCount = flags.size;

  // Derived effective sections (ensuring robust fallback if legacy payload)
  const effectiveSections = useMemo<ExamSectionMeta[]>(() => {
    if (sections && sections.length > 0) return sections;
    const map = new Map<string, { id: string; title: string; position: number; count: number }>();
    let fallbackPos = 1;
    for (const item of questions) {
      const sId = item.sectionId || "default";
      if (!map.has(sId)) {
        map.set(sId, {
          id: sId,
          title: item.sectionTitle || `Section ${String.fromCharCode(64 + fallbackPos)}`,
          position: item.sectionPosition ?? fallbackPos,
          count: 0,
        });
        fallbackPos++;
      }
      map.get(sId)!.count++;
    }
    const derived = Array.from(map.values()).sort((a, b) => a.position - b.position);
    return derived.length > 1 ? derived.map((s) => ({ ...s, questionCount: s.count })) : [];
  }, [sections, questions]);

  const hasMultipleSections = effectiveSections.length > 1;
  const currentQuestionItem = questions[currentQuestion - 1];
  const currentSectionId = currentQuestionItem?.sectionId;
  const currentSection = effectiveSections.find((s) => s.id === currentSectionId) || (effectiveSections[0] ?? null);
  const currentSectionQuestions = currentSection
    ? questions.filter((item) => item.sectionId === currentSection.id)
    : questions;
  const questionIndexInSection = currentSectionQuestions.findIndex((item) => item.position === currentQuestion) + 1;

  const isLastQuestionOfCurrentSection = useMemo(() => {
    if (!currentSection || currentSectionQuestions.length === 0) return false;
    const lastQ = currentSectionQuestions[currentSectionQuestions.length - 1];
    return currentQuestionItem?.position === lastQ.position;
  }, [currentSection, currentSectionQuestions, currentQuestionItem]);

  // Multiple Sections Intro trigger when paper is loaded
  useEffect(() => {
    if (!loading && !loadError && questions.length > 0 && hasMultipleSections && !hasCheckedIntro.current) {
      hasCheckedIntro.current = true;
      setShowMultipleSectionsIntro(true);
    }
  }, [loading, loadError, questions.length, hasMultipleSections]);

  const handleFinishCurrentSection = useCallback(() => {
    if (!currentSection) {
      setShowSubmitModal(true);
      return;
    }
    const newCompleted = new Set(completedSectionIds);
    newCompleted.add(currentSection.id);
    setCompletedSectionIds(newCompleted);

    const pending = effectiveSections.filter((s) => !newCompleted.has(s.id));
    const nextSec = pending[0] || undefined;

    setSectionModalData({
      completedSectionTitle: currentSection.title,
      pendingSections: pending,
      nextSection: nextSec,
    });
  }, [currentSection, completedSectionIds, effectiveSections]);

  const handleOpenSubmit = useCallback(() => {
    if (hasMultipleSections) {
      const pending = effectiveSections.filter((s) => !completedSectionIds.has(s.id));
      if (pending.length > 0) {
        setShowPendingSectionsWarning(pending);
        return;
      }
    }
    setShowSubmitModal(true);
  }, [hasMultipleSections, effectiveSections, completedSectionIds]);

  const handleNext = () => {
    if (hasMultipleSections && isLastQuestionOfCurrentSection) {
      handleFinishCurrentSection();
      return;
    }
    if (currentQuestion < questions.length) {
      setCurrentQuestion((prev) => prev + 1);
    } else {
      handleOpenSubmit();
    }
  };

  const handlePrevious = () => {
    if (currentQuestion > 1) {
      setCurrentQuestion((prev) => prev - 1);
    }
  };

  // Submission handlers
  const handleFinalSubmit = async () => {
    if (!attemptId || isSubmitting) return;

    try {
      setIsSubmitting(true);
      const res = await apiClient<{
        data: {
          refCode: string;
          score?: { rawScore?: number; maxScore?: number; percent?: number };
        };
      }>(
        `/student/attempts/${attemptId}/submit`,
        {
          method: "POST",
          body: JSON.stringify({ endedReason: "STUDENT_SUBMIT" }),
        }
      );

      const refCode = res.data?.refCode || "";
      router.push(`/student/quiz/${sittingId}/done?cause=manual&ref=${encodeURIComponent(refCode)}`);
    } catch (err: any) {
      setProctorMessage(err?.message || "Failed to submit quiz. Please try again or inform your host.");
      setIsSubmitting(false);
    }
  };

  const handleAutoSubmit = async () => {
    if (!attemptId || isSubmitting) return;

    try {
      setIsSubmitting(true);
      const res = await apiClient<{
        data: {
          refCode: string;
        };
      }>(
        `/student/attempts/${attemptId}/submit`,
        {
          method: "POST",
          body: JSON.stringify({ endedReason: "AUTO_SUBMIT" }),
        }
      );
      const refCode = res.data?.refCode || "";
      router.push(`/student/quiz/${sittingId}/done?cause=auto&ref=${encodeURIComponent(refCode)}`);
    } catch {
      router.push(`/student/quiz/${sittingId}/done?cause=auto`);
    }
  };

  const handleAutoSubmitAndLogout = async () => {
    if (!attemptId) return;
    try {
      setIsSubmitting(true);
      await apiClient(`/student/attempts/${attemptId}/submit`, {
        method: "POST",
        body: JSON.stringify({ endedReason: "AUTO_SUBMIT" }),
      }).catch(() => {});
      // Clear authentication session
      await apiClient(`/auth/logout`, { method: "POST" }).catch(() => {});
      if (typeof window !== "undefined") {
        localStorage.removeItem("bytecraft_auth_token");
        sessionStorage.clear();
      }
      router.push(`/login?reason=tab_switch_terminated`);
    } catch {
      router.push(`/login?reason=tab_switch_terminated`);
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-gray-50 dark:bg-slate-950 space-y-4">
        <Loader2 className="animate-spin text-blue-600" size={36} />
        <p className="text-sm font-semibold text-gray-600 dark:text-slate-300">Starting secure CBT quiz session...</p>
      </div>
    );
  }

  if (loadError || questions.length === 0) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-gray-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 p-6 shadow-sm space-y-4 text-center">
          <AlertCircle className="mx-auto text-rose-600" size={36} />
          <h2 className="text-lg font-bold text-gray-900 dark:text-slate-100">Unable to Load Quiz</h2>
          <p className="text-sm text-gray-600 dark:text-slate-400">
            {loadError || "This quiz has no active questions."}
          </p>
          <Link
            href="/student"
            className="inline-block px-5 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-semibold hover:bg-slate-800 transition-colors"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const q = questions[currentQuestion - 1];
  const selectedPositions = answers[currentQuestion] || [];
  const isFlagged = flags.has(currentQuestion);

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-gray-50 dark:bg-slate-950 select-none">
      {/* 1. Top bar */}
      <header className="h-[56px] bg-blue-900 dark:bg-slate-950 text-white px-4 sm:px-6 flex items-center justify-between shrink-0 shadow-sm z-30 relative border-b border-blue-950/40 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex h-8 w-8 rounded-lg bg-white p-0.5 items-center justify-center shrink-0 shadow-xs">
            <Image
              src="/bytecraft-logo.png"
              alt="Byte Craft Logo"
              width={28}
              height={28}
              className="h-7 w-7 object-contain"
            />
          </div>
          <div className="font-bold text-[15px] flex items-center gap-2 min-w-0">
            <span className="truncate">{courseTitle || courseCode || "CBT Quiz"}</span>
          </div>

          {/* LIVE status indicator - turns off when global sitting window ends unless invigilator adds time */}
          {isWindowLive ? (
            <div className="hidden lg:flex items-center gap-2 px-2.5 py-1 bg-red-500/20 rounded text-red-100 text-xs font-bold tracking-wider">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
              </span>
              LIVE
            </div>
          ) : (
            <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 bg-slate-800 border border-slate-700 rounded text-slate-300 text-xs font-semibold">
              <Lock size={12} className="text-amber-400" />
              WINDOW CLOSED
            </div>
          )}

        </div>

        {/* 2. Tools dock */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Question Palette toggle (mobile drawer) */}
          <button
            aria-label="Question palette"
            onClick={() => setShowMobilePalette((v) => !v)}
            className={cn(
              "lg:hidden h-9 px-3 rounded-md text-[14px] font-medium transition-colors flex items-center gap-2 shrink-0",
              showMobilePalette
                ? "bg-blue-600 shadow-inner ring-2 ring-white/20 text-white"
                : "bg-blue-800 hover:bg-blue-700 dark:bg-slate-800 dark:hover:bg-slate-700 text-blue-100"
            )}
          >
            <Layers size={18} />
          </button>

          {/* Full screen toggle (desktop users) */}
          <button
            type="button"
            onClick={() => (isFullscreen ? void exitFullscreen() : void requestFullscreen())}
            title={isFullscreen ? "Exit full screen" : "Enter full screen"}
            className="hidden lg:flex h-9 px-3 rounded-md text-[14px] font-medium transition-colors items-center gap-2 shrink-0 bg-blue-800 hover:bg-blue-700 dark:bg-slate-800 dark:hover:bg-slate-700 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            <span>{isFullscreen ? "Exit full screen" : "Full screen"}</span>
          </button>

          {/* Large Scientific Calculator Tool */}
          <div className="relative">
            <button
              className={cn(
                "h-9 px-3 sm:px-4 rounded-md text-[14px] font-medium transition-colors flex items-center gap-2 shrink-0",
                activeTool === "calc"
                  ? "bg-blue-600 shadow-inner ring-2 ring-white/20"
                  : "bg-blue-800 hover:bg-blue-700 dark:bg-slate-800 dark:hover:bg-slate-700"
              )}
              onClick={() => setActiveTool(activeTool === "calc" ? null : "calc")}
            >
              <Calculator size={18} />
              <span className="hidden sm:inline">Calculator</span>
            </button>
            {activeTool === "calc" && (
              <>
                {/* Mobile: calculator slides in as a side drawer */}
                <div
                  className="sm:hidden fixed inset-0 bg-black/50 z-40"
                  onClick={() => setActiveTool(null)}
                  aria-hidden="true"
                />
                <div className="sm:hidden fixed inset-y-0 right-0 w-[min(340px,88vw)] z-50 bg-white dark:bg-slate-900 border-l border-gray-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 overflow-y-auto shadow-2xl">

                <div className="bg-slate-100 dark:bg-slate-800 px-4 py-3 border-b border-gray-200 dark:border-slate-700 flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <Calculator size={16} className="text-blue-600 dark:text-blue-400" />
                    <span className="font-bold text-[14px] text-slate-800 dark:text-slate-100">Scientific Calculator</span>
                  </div>
                  <button onClick={() => setActiveTool(null)} className="text-gray-400 hover:text-gray-700 dark:hover:text-white p-1 rounded-lg">
                    <X size={18} />
                  </button>
                </div>
                <div className="p-4 space-y-3">
                  {/* Dual-line Display */}
                  <div className="bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl p-3 flex flex-col items-end justify-center font-mono min-h-[72px]">
                    <span className="text-xs text-gray-500 dark:text-slate-400 h-5 truncate max-w-full">{calcExpr || "0"}</span>
                    <span className="text-2xl font-bold text-gray-900 dark:text-white truncate max-w-full">{calcResult}</span>
                  </div>

                  {/* Scientific 5-Column Button Grid */}
                  <div className="grid grid-cols-5 gap-1.5">
                    {[
                      { label: "sin", shortcut: "s", type: "fn" },
                      { label: "cos", shortcut: "c", type: "fn" },
                      { label: "tan", shortcut: "t", type: "fn" },
                      { label: "log", shortcut: "l", type: "fn" },
                      { label: "ln", shortcut: "n", type: "fn" },
                      { label: "√", shortcut: "r", type: "fn" },
                      { label: "x²", type: "fn" },
                      { label: "^", type: "op" },
                      { label: "(", type: "op" },
                      { label: ")", type: "op" },
                      { label: "π", shortcut: "p", type: "const" },
                      { label: "e", shortcut: "e", type: "const" },
                      { label: "DEL", shortcut: "⌫", type: "del" },
                      { label: "AC", shortcut: "Esc", type: "clear" },
                      { label: "÷", shortcut: "/", type: "op" },
                      { label: "7", type: "num" },
                      { label: "8", type: "num" },
                      { label: "9", type: "num" },
                      { label: "×", shortcut: "*", type: "op" },
                      { label: "%", type: "op" },
                      { label: "4", type: "num" },
                      { label: "5", type: "num" },
                      { label: "6", type: "num" },
                      { label: "-", shortcut: "-", type: "op" },
                      { label: "±", type: "fn" },
                      { label: "1", type: "num" },
                      { label: "2", type: "num" },
                      { label: "3", type: "num" },
                      { label: "+", shortcut: "+", type: "op" },
                      { label: "Ans", type: "fn" },
                    ].map((item, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleCalcInput(item.label)}
                        className={cn(
                          "h-10 rounded-lg text-sm font-semibold transition-all border cursor-pointer active:scale-95 flex flex-col items-center justify-center relative",
                          item.type === "clear"
                            ? "bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-900 hover:bg-rose-100"
                            : item.type === "del"
                            ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900 hover:bg-amber-100"
                            : item.type === "op"
                            ? "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 hover:bg-slate-200 font-bold"
                            : item.type === "fn" || item.type === "const"
                            ? "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900 hover:bg-blue-100"
                            : "bg-white text-gray-800 border-gray-200 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700 hover:bg-gray-50 shadow-2xs font-bold"
                        )}
                        title={item.shortcut ? `Press ${item.shortcut} on keyboard` : undefined}
                      >
                        <span>{item.label}</span>
                        {item.shortcut && (
                          <span className="text-[9px] text-gray-400 dark:text-slate-500 font-mono leading-none -mt-0.5">
                            {item.shortcut}
                          </span>
                        )}
                      </button>
                    ))}
                    {/* Bottom Row */}
                    <button
                      type="button"
                      onClick={() => handleCalcInput("0")}
                      className="col-span-2 h-10 rounded-lg text-sm font-bold bg-white text-gray-800 border border-gray-200 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700 hover:bg-gray-50 shadow-2xs cursor-pointer active:scale-95"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCalcInput(".")}
                      className="h-10 rounded-lg text-sm font-bold bg-white text-gray-800 border border-gray-200 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700 hover:bg-gray-50 shadow-2xs cursor-pointer active:scale-95"
                    >
                      .
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCalcInput("=")}
                      className="col-span-2 h-10 rounded-lg text-sm font-bold bg-blue-600 text-white border border-blue-700 hover:bg-blue-700 shadow-md cursor-pointer active:scale-95"
                      title="Press Enter or = on keyboard"
                    >
                      = <span className="text-[10px] opacity-80 font-mono">(Enter)</span>
                    </button>
                  </div>

                  {/* Calculator Keyboard Helper */}
                  <div className="pt-2 border-t border-gray-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-gray-500 dark:text-slate-400 font-medium">
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      Keyboard input active
                    </span>
                    <span className="font-mono text-[10px] bg-gray-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                      Alt+C to toggle
                    </span>
                  </div>
                </div>
                              </div>
                {/* sm and up: anchored dropdown, unchanged */}
                <div className="hidden sm:block absolute top-[48px] left-1/2 -translate-x-1/2 w-[440px] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 overflow-y-auto max-h-[calc(100dvh-140px)] z-50">

                <div className="bg-slate-100 dark:bg-slate-800 px-4 py-3 border-b border-gray-200 dark:border-slate-700 flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <Calculator size={16} className="text-blue-600 dark:text-blue-400" />
                    <span className="font-bold text-[14px] text-slate-800 dark:text-slate-100">Scientific Calculator</span>
                  </div>
                  <button onClick={() => setActiveTool(null)} className="text-gray-400 hover:text-gray-700 dark:hover:text-white p-1 rounded-lg">
                    <X size={18} />
                  </button>
                </div>
                <div className="p-4 space-y-3">
                  {/* Dual-line Display */}
                  <div className="bg-gray-50 dark:bg-slate-950 border border-gray-200 dark:border-slate-800 rounded-xl p-3 flex flex-col items-end justify-center font-mono min-h-[72px]">
                    <span className="text-xs text-gray-500 dark:text-slate-400 h-5 truncate max-w-full">{calcExpr || "0"}</span>
                    <span className="text-2xl font-bold text-gray-900 dark:text-white truncate max-w-full">{calcResult}</span>
                  </div>

                  {/* Scientific 5-Column Button Grid */}
                  <div className="grid grid-cols-5 gap-1.5">
                    {[
                      { label: "sin", shortcut: "s", type: "fn" },
                      { label: "cos", shortcut: "c", type: "fn" },
                      { label: "tan", shortcut: "t", type: "fn" },
                      { label: "log", shortcut: "l", type: "fn" },
                      { label: "ln", shortcut: "n", type: "fn" },
                      { label: "√", shortcut: "r", type: "fn" },
                      { label: "x²", type: "fn" },
                      { label: "^", type: "op" },
                      { label: "(", type: "op" },
                      { label: ")", type: "op" },
                      { label: "π", shortcut: "p", type: "const" },
                      { label: "e", shortcut: "e", type: "const" },
                      { label: "DEL", shortcut: "⌫", type: "del" },
                      { label: "AC", shortcut: "Esc", type: "clear" },
                      { label: "÷", shortcut: "/", type: "op" },
                      { label: "7", type: "num" },
                      { label: "8", type: "num" },
                      { label: "9", type: "num" },
                      { label: "×", shortcut: "*", type: "op" },
                      { label: "%", type: "op" },
                      { label: "4", type: "num" },
                      { label: "5", type: "num" },
                      { label: "6", type: "num" },
                      { label: "-", shortcut: "-", type: "op" },
                      { label: "±", type: "fn" },
                      { label: "1", type: "num" },
                      { label: "2", type: "num" },
                      { label: "3", type: "num" },
                      { label: "+", shortcut: "+", type: "op" },
                      { label: "Ans", type: "fn" },
                    ].map((item, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleCalcInput(item.label)}
                        className={cn(
                          "h-10 rounded-lg text-sm font-semibold transition-all border cursor-pointer active:scale-95 flex flex-col items-center justify-center relative",
                          item.type === "clear"
                            ? "bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-900 hover:bg-rose-100"
                            : item.type === "del"
                            ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900 hover:bg-amber-100"
                            : item.type === "op"
                            ? "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 hover:bg-slate-200 font-bold"
                            : item.type === "fn" || item.type === "const"
                            ? "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900 hover:bg-blue-100"
                            : "bg-white text-gray-800 border-gray-200 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700 hover:bg-gray-50 shadow-2xs font-bold"
                        )}
                        title={item.shortcut ? `Press ${item.shortcut} on keyboard` : undefined}
                      >
                        <span>{item.label}</span>
                        {item.shortcut && (
                          <span className="text-[9px] text-gray-400 dark:text-slate-500 font-mono leading-none -mt-0.5">
                            {item.shortcut}
                          </span>
                        )}
                      </button>
                    ))}
                    {/* Bottom Row */}
                    <button
                      type="button"
                      onClick={() => handleCalcInput("0")}
                      className="col-span-2 h-10 rounded-lg text-sm font-bold bg-white text-gray-800 border border-gray-200 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700 hover:bg-gray-50 shadow-2xs cursor-pointer active:scale-95"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCalcInput(".")}
                      className="h-10 rounded-lg text-sm font-bold bg-white text-gray-800 border border-gray-200 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700 hover:bg-gray-50 shadow-2xs cursor-pointer active:scale-95"
                    >
                      .
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCalcInput("=")}
                      className="col-span-2 h-10 rounded-lg text-sm font-bold bg-blue-600 text-white border border-blue-700 hover:bg-blue-700 shadow-md cursor-pointer active:scale-95"
                      title="Press Enter or = on keyboard"
                    >
                      = <span className="text-[10px] opacity-80 font-mono">(Enter)</span>
                    </button>
                  </div>

                  {/* Calculator Keyboard Helper */}
                  <div className="pt-2 border-t border-gray-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-gray-500 dark:text-slate-400 font-medium">
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      Keyboard input active
                    </span>
                    <span className="font-mono text-[10px] bg-gray-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                      Alt+C to toggle
                    </span>
                  </div>
                </div>
                              </div>
              </>
            )}
          </div>
        </div>

        {/* 3 & 4. Save indicator & Timer */}
        <div className="flex items-center gap-4">
          <span className="text-[13px] font-medium text-blue-200 hidden md:inline">
            {saveStatus === "saving" && (
              <span className="flex items-center gap-1.5 text-blue-200">
                <Loader2 size={13} className="animate-spin" /> Saving...
              </span>
            )}
            {saveStatus === "saved" && (
              <span className="flex items-center gap-1 text-emerald-300">
                <CheckCircle2 size={13} /> Saved
              </span>
            )}
            {saveStatus === "error" && (
              <span className="flex items-center gap-1 text-rose-300">
                <AlertCircle size={13} /> Connection issue
              </span>
            )}
          </span>



          <div
            className={cn(
              "font-mono font-bold text-[18px] sm:text-[20px] px-3.5 py-1.5 rounded-md shadow-sm leading-none flex items-center transition-colors",
              remainingSec <= 300
                ? "bg-rose-600 text-white animate-pulse"
                : remainingSec <= 600
                ? "bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700"
                : "bg-white dark:bg-slate-900 text-blue-900 dark:text-blue-300 border border-slate-200 dark:border-slate-800"
            )}
          >
            {formatTimer(remainingSec)}
          </div>
        </div>
      </header>

      {/* Proctor Message Announcement Banner */}
      {proctorMessage && (
        <div className="bg-blue-600 text-white px-4 py-2.5 flex items-center justify-between text-xs sm:text-sm font-medium z-30 shadow-md">
          <div className="flex items-center gap-2 max-w-4xl mx-auto flex-1">
            <Megaphone size={16} className="shrink-0 animate-pulse text-amber-300" />
            <span><strong>Host Announcement:</strong> {proctorMessage}</span>
          </div>
          <button
            onClick={() => {
              if (currentProctorMessageIdRef.current) {
                dismissedInterventionsRef.current.add(currentProctorMessageIdRef.current);
              }
              setProctorMessage(null);
            }}
            className="text-blue-200 hover:text-white text-xs px-2.5 py-1 rounded border border-blue-400 hover:border-white transition-colors cursor-pointer ml-3"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden relative">
        {/* Left: Question Area */}
        <main className="flex-1 flex flex-col items-center p-4 sm:p-8 overflow-y-auto w-full relative bg-gray-50 dark:bg-slate-950">
          <div className="w-full max-w-[760px] flex flex-col h-full">
            {/* Section Navigation Tabs (When exam has multiple sections) */}
            {hasMultipleSections && (
              <div className="mb-6 flex items-center gap-2 p-1.5 bg-gray-100/90 dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-2xl overflow-x-auto shadow-2xs">
                {effectiveSections.map((sec, idx) => {
                  const isActive = sec.id === currentSectionId;
                  const secQuestions = questions.filter((item) => item.sectionId === sec.id);
                  const secAnswered = secQuestions.filter((item) => (answers[item.position] || []).length > 0).length;
                  const firstQ = secQuestions[0];

                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => {
                        if (firstQ) setCurrentQuestion(firstQ.position);
                      }}
                      className={cn(
                        "flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all shrink-0 cursor-pointer",
                        isActive
                          ? "bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 shadow-xs border border-gray-200/90 dark:border-slate-700"
                          : "text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-200 hover:bg-white/50 dark:hover:bg-slate-800/50"
                      )}
                    >
                      <span
                        className={cn(
                          "w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black",
                          completedSectionIds.has(sec.id)
                            ? "bg-emerald-600 text-white"
                            : isActive
                            ? "bg-blue-600 text-white"
                            : "bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300"
                        )}
                      >
                        {completedSectionIds.has(sec.id) ? "✓" : String.fromCharCode(65 + idx)}
                      </span>
                      <span>{sec.title}</span>
                      <span
                        className={cn(
                          "text-[11px] px-2 py-0.5 rounded-full font-medium",
                          isActive
                            ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                            : "bg-gray-200/70 dark:bg-slate-800 text-gray-600 dark:text-slate-400"
                        )}
                      >
                        {secAnswered}/{secQuestions.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Question header */}
            <div className="flex flex-col gap-2 mb-8 pb-4 border-b border-gray-200 dark:border-slate-800">
              {hasMultipleSections && currentSection && (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-900">
                    <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-400" />
                    {currentSection.title}
                    {questionIndexInSection > 0 && ` • Question ${questionIndexInSection} of ${currentSectionQuestions.length}`}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <h2 className="text-[20px] sm:text-[22px] font-bold text-gray-900 dark:text-slate-100 flex items-center gap-3">
                  Question {currentQuestion} of {questions.length}
                  {isFlagged && <Flag size={20} className="text-purple-400 fill-purple-400" />}
                </h2>
                <span className="text-[14px] sm:text-[15px] font-medium text-gray-500 dark:text-slate-400">
                  {q.marks} {q.marks === 1 ? "mark" : "marks"}
                </span>
              </div>
            </div>

            {/* Question Text & Diagram */}
            <DiagramRenderer
              text={q.text}
              mediaUrl={q.stemMediaUrl}
              className="text-[16px] md:text-[18px] text-gray-900 dark:text-slate-100 mb-6 font-medium"
            />

            {/* Options */}
            <div className="space-y-3.5 mb-12">
              {q.options.map((opt) => {
                const isSelected = selectedPositions.includes(opt.position);
                return (
                  <label
                    key={opt.id}
                    onClick={() => handleSelectOption(opt.position)}
                    className={cn(
                      "flex items-center p-4 rounded-xl border-2 cursor-pointer transition-all min-h-[64px]",
                      isSelected
                        ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40 ring-1 ring-blue-600/10 dark:border-blue-500"
                        : "border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-gray-300 dark:hover:border-slate-700"
                    )}
                  >
                    <input
                      type={q.answerFormat === "MCQ_MULTI" ? "checkbox" : "radio"}
                      name={`question_${q.position}`}
                      className="sr-only"
                      checked={isSelected}
                      onChange={() => {}}
                    />
                    <div
                      className={cn(
                        "w-5 h-5 flex items-center justify-center mr-4 shrink-0 transition-colors border-2",
                        q.answerFormat === "MCQ_MULTI" ? "rounded-md" : "rounded-full",
                        isSelected ? "border-blue-600 bg-blue-600" : "border-gray-400 dark:border-slate-600"
                      )}
                    >
                      {isSelected && (
                        <div
                          className={cn(
                            "bg-white",
                            q.answerFormat === "MCQ_MULTI" ? "w-2.5 h-2.5 rounded-xs" : "w-2 h-2 rounded-full"
                          )}
                        />
                      )}
                    </div>
                    <span className="font-semibold text-gray-700 dark:text-slate-300 w-8 shrink-0">
                      {opt.position <= 26 ? String.fromCharCode(64 + opt.position) : opt.position}.
                    </span>
                    <span className="text-[15px] sm:text-[16px] text-gray-900 dark:text-slate-100 flex-1">
                      <MathText text={opt.text} />
                    </span>
                  </label>
                );
              })}
            </div>

            {/* Navigation bar */}
            <div className="mt-auto pt-6 border-t border-gray-200 dark:border-slate-800 flex flex-wrap gap-4 items-center justify-between sticky bottom-0 bg-gray-50 dark:bg-slate-950 pb-4 z-10">
              <button
                aria-label="Previous question"
                className="px-4 sm:px-6 h-12 rounded-lg font-semibold text-gray-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                onClick={handlePrevious}
                disabled={currentQuestion === 1}
              >
                <ArrowLeft size={18} className="sm:hidden" />
                <span className="hidden sm:inline">Previous</span>
              </button>

              <div className="flex items-center gap-3 ml-auto sm:ml-0">
                <button
                  className={cn(
                    "px-5 sm:px-6 h-12 rounded-lg font-semibold border transition-colors flex items-center gap-2 cursor-pointer",
                    isFlagged
                      ? "text-purple-800 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 border-purple-200 dark:border-purple-800 hover:bg-purple-100"
                      : "text-gray-700 dark:text-slate-300 bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-800"
                  )}
                  onClick={handleToggleFlag}
                >
                  <Flag className={cn("shrink-0", isFlagged && "fill-purple-500")} size={18} />
                  <span className="hidden sm:inline">{isFlagged ? "Flagged" : "Flag for review"}</span>
                </button>
                <button
                  aria-label="Next question"
                  className="px-5 sm:px-8 h-12 rounded-lg font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer shadow-2xs flex items-center gap-1.5"
                  onClick={handleNext}
                >
                  <span className="hidden sm:inline">
                    {hasMultipleSections && isLastQuestionOfCurrentSection
                      ? `Finish ${currentSection?.title || "Section"} →`
                      : currentQuestion === questions.length
                      ? "Review and Submit"
                      : "Save and Next"}
                  </span>
                  <ArrowRight size={18} className="sm:hidden" />
                </button>
              </div>
            </div>
          </div>
        </main>

        {/* Right: Palette — static sidebar from lg, drawer on mobile */}
        {showMobilePalette && (
          <div
            className="lg:hidden fixed inset-0 bg-black/50 z-40"
            onClick={() => setShowMobilePalette(false)}
            aria-hidden="true"
          />
        )}
        <aside
          className={cn(
            "w-[320px] shrink-0 border-l border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex-col overflow-y-auto shadow-[-4px_0_15px_rgba(0,0,0,0.03)] z-10",
            "max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-50 max-lg:w-[300px] max-lg:shadow-2xl",
            showMobilePalette ? "max-lg:flex" : "max-lg:hidden",
            "lg:flex"
          )}
        >
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-[16px] text-gray-900 dark:text-slate-100">Question Palette</h3>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-full">
                {answeredCount}/{questions.length} answered
              </span>
              <button
                aria-label="Close palette"
                onClick={() => setShowMobilePalette(false)}
                className="lg:hidden p-1.5 rounded-md text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {hasMultipleSections ? (
            <div className="space-y-4 mb-8">
              {effectiveSections.map((sec) => {
                const secQuestions = questions.filter((item) => item.sectionId === sec.id);
                const secAnswered = secQuestions.filter((item) => (answers[item.position] || []).length > 0).length;
                const isCurrentSec = sec.id === currentSectionId;

                return (
                  <div
                    key={sec.id}
                    className={cn(
                      "rounded-xl border p-3 transition-colors",
                      isCurrentSec
                        ? "border-blue-300 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20"
                        : "border-gray-200 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-900/40"
                    )}
                  >
                    <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-gray-200/60 dark:border-slate-800">
                      <span
                        className={cn(
                          "text-xs font-bold tracking-tight",
                          isCurrentSec ? "text-blue-600 dark:text-blue-400" : "text-gray-700 dark:text-slate-300"
                        )}
                      >
                        {sec.title}
                      </span>
                      <span className="text-[11px] font-semibold text-gray-500 dark:text-slate-400">
                        {secAnswered}/{secQuestions.length}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {secQuestions.map((item) => {
                        const p = palette.find((x) => x.num === item.position);
                        if (!p) return null;
                        const isCurrent = p.num === currentQuestion;

                        let bg = "bg-gray-100 dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700";
                        if (isCurrent) {
                          bg = "bg-white dark:bg-slate-900 border-blue-900 dark:border-blue-500 text-blue-900 dark:text-blue-400 font-bold ring-2 ring-blue-900 dark:ring-blue-500 ring-inset";
                        } else if (p.isAnswered) {
                          bg = "bg-blue-600 border-blue-600 text-white hover:bg-blue-700";
                        }

                        return (
                          <button
                            key={p.num}
                            type="button"
                            onClick={() => setCurrentQuestion(p.num)}
                            className={cn(
                              "h-10 rounded-lg text-[13px] font-semibold transition-all relative flex items-center justify-center border cursor-pointer",
                              bg
                            )}
                          >
                            {p.num}
                            {p.isFlagged && (
                              <div className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-white dark:bg-slate-800 rounded-full flex items-center justify-center shadow-xs border border-gray-100 dark:border-slate-700">
                                <Flag size={9} className="text-purple-400 fill-purple-400" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-5 gap-2 mb-8">
              {palette.map((p) => {
                const isCurrent = p.num === currentQuestion;

                let bg = "bg-gray-100 dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700";
                if (isCurrent) {
                  bg = "bg-white dark:bg-slate-900 border-blue-900 dark:border-blue-500 text-blue-900 dark:text-blue-400 font-bold ring-2 ring-blue-900 dark:ring-blue-500 ring-inset";
                } else if (p.isAnswered) {
                  bg = "bg-blue-600 border-blue-600 text-white hover:bg-blue-700";
                }

                return (
                  <button
                    key={p.num}
                    type="button"
                    onClick={() => setCurrentQuestion(p.num)}
                    className={cn(
                      "h-11 rounded-lg text-[14px] font-semibold transition-all relative flex items-center justify-center border cursor-pointer",
                      bg
                    )}
                  >
                    {p.num}
                    {p.isFlagged && (
                      <div className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-white dark:bg-slate-800 rounded-full flex items-center justify-center shadow-xs border border-gray-100 dark:border-slate-700">
                        <Flag size={9} className="text-purple-400 fill-purple-400" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-auto pt-6 border-t border-gray-100 dark:border-slate-800">
            <div className="grid grid-cols-2 gap-y-4 gap-x-2 text-[13px] font-medium text-gray-600 dark:text-slate-400 mb-8">
              <div className="flex items-center gap-2.5">
                <div className="w-4 h-4 bg-blue-600 rounded"></div> Answered
              </div>
              <div className="flex items-center gap-2.5">
                <div className="w-4 h-4 bg-gray-100 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded"></div> Not answered
              </div>
              <div className="flex items-center gap-2.5">
                <div className="w-4 h-4 bg-gray-100 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded relative">
                  <Flag size={10} className="absolute -top-1 -right-1 text-purple-400 fill-purple-400" />
                </div>{" "}
                Flagged
              </div>
              <div className="flex items-center gap-2.5">
                <div className="w-4 h-4 bg-white dark:bg-slate-900 border-[2.5px] border-blue-900 dark:border-blue-400 rounded"></div> Current
              </div>
            </div>

            <button
              onClick={handleOpenSubmit}
              className="w-full h-12 rounded-lg font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer shadow-2xs"
            >
              Submit Quiz
            </button>
          </div>
        </aside>
      </div>

      {/* Instructions Modal (Dark mode optimized) */}
      {showInstructionsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-6 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <HelpCircle size={20} className="text-blue-600 dark:text-blue-400" />
                Quiz Instructions
              </h3>
              <button
                onClick={() => setShowInstructionsModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X size={20} />
              </button>
            </div>

            {paperInstructions && (
              <div className="p-4 rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 space-y-2">
                <h4 className="font-bold text-xs uppercase tracking-wider text-blue-900 dark:text-blue-200">
                  Examiner Special Instructions
                </h4>
                <div className="text-xs text-blue-950 dark:text-blue-100 whitespace-pre-wrap leading-relaxed">
                  {typeof paperInstructions === "string"
                    ? paperInstructions
                    : paperInstructions?.text || paperInstructions?.general || JSON.stringify(paperInstructions, null, 2)}
                </div>
              </div>
            )}

            <ul className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
              <li className="flex items-start gap-2.5">
                <div className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400 mt-2 shrink-0" />
                <span>
                  Answers are automatically synced and persisted on the CBT server.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <div className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400 mt-2 shrink-0" />
                <span>
                  Switching browser tabs or minimizing the test window triggers anti-cheat warnings. On the 3rd infraction, your quiz will automatically submit and log you out.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <div className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400 mt-2 shrink-0" />
                <span>
                  The timer runs continuously. When the countdown reaches 00:00, remaining answers will be submitted automatically.
                </span>
              </li>
            </ul>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setShowInstructionsModal(false)}
                className="px-6 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors"
              >
                Close Instructions
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab Switch Warning Modal (Infractions 1, 2, and 3) */}
      {tabWarningModal !== null && (
        <div className="fixed inset-0 z-50 bg-rose-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border-2 border-rose-600 text-slate-900 dark:text-slate-100 space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center mx-auto">
              <ShieldAlert size={32} />
            </div>

            <div className="text-center space-y-2">
              <h3 className="text-xl font-black text-rose-600">
                {tabWarningModal === 3
                  ? "Tab Switch Limit Reached (3 of 3)"
                  : `Tab Switch Warning (${tabWarningModal} of 3)`}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {tabWarningModal === 1 && (
                  <>
                    Leaving the quiz window or switching tabs is strictly prohibited. Your action has been logged by the host system.
                  </>
                )}
                {tabWarningModal === 2 && (
                  <>
                    <strong className="text-rose-600 font-bold">Final Warning:</strong> You have navigated away from the quiz twice. Further switching is logged and reported to your host.
                  </>
                )}
                {tabWarningModal >= tabSwitchLimit && (
                  <>
                    You have reached the {tabSwitchLimit}-time tab-switch limit. Your quiz is being submitted automatically.
                  </>
                )}
              </p>
            </div>

            {tabWarningModal < tabSwitchLimit && (
              <button
                type="button"
                onClick={() => setTabWarningModal(null)}
                className="w-full py-3 bg-rose-600 text-white rounded-xl font-bold text-sm hover:bg-rose-700 transition-colors shadow-md cursor-pointer"
              >
                I Understand — Return to Quiz
              </button>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Submit Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-6">
            <div className="flex items-start justify-between">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900 text-blue-600 flex items-center justify-center">
                <Send size={22} />
              </div>
              <button
                onClick={() => setShowSubmitModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X size={20} />
              </button>
            </div>

            <div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">Confirm Quiz Submission</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Are you sure you want to finish and submit your quiz? Once submitted, you cannot alter your answers.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 text-center">
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block font-medium">Answered</span>
                <span className="text-lg font-extrabold text-blue-600 dark:text-blue-400">{answeredCount}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block font-medium">Unanswered</span>
                <span className="text-lg font-extrabold text-rose-600 dark:text-rose-400">{unansweredCount}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block font-medium">Flagged</span>
                <span className="text-lg font-extrabold text-purple-500 dark:text-purple-400">{flaggedCount}</span>
              </div>
            </div>

            {unansweredCount > 0 && (
              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-amber-800 dark:text-amber-300">
                <AlertCircle size={16} className="shrink-0 text-amber-600" />
                <span>You have {unansweredCount} unanswered questions remaining.</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                disabled={isSubmitting}
                className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Return to Paper
              </button>
              <button
                type="button"
                onClick={handleFinalSubmit}
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Submitting...
                  </>
                ) : (
                  "Yes, Submit Now"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Broadcast Announcement Banner (Shows once & automatically vanishes) */}
      {broadcastNotice && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[100] w-[94%] max-w-xl animate-in slide-in-from-top-4 fade-in duration-300">
          <div className="relative overflow-hidden rounded-2xl bg-slate-900/95 dark:bg-slate-950/95 text-white border-2 border-amber-400 shadow-2xl p-4 sm:p-5 backdrop-blur-md">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-400 border border-amber-400/30 flex items-center justify-center shrink-0">
                  <Megaphone size={18} className="animate-pulse" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
                    Quiz Broadcast &bull; Official Announcement
                  </span>
                  <h4 className="text-[14px] font-bold text-white">
                    {broadcastNotice.title ?? "Announcement from Quiz Administrator"}
                  </h4>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-amber-300 bg-amber-950/60 border border-amber-800/80 px-2 py-0.5 rounded-full">
                  Vanishing in {broadcastSecondsLeft}s
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (broadcastNotice?.id) {
                      dismissedBroadcastsRef.current.add(broadcastNotice.id);
                    }
                    setBroadcastNotice(null);
                  }}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  title="Dismiss announcement"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="mt-3 p-3.5 rounded-xl bg-slate-800/80 border border-slate-700/80 text-[13px] text-amber-100 font-medium leading-relaxed whitespace-pre-wrap">
              {broadcastNotice.message}
            </div>

            {/* Vanishing Progress Bar */}
            <div className="absolute bottom-0 inset-x-0 h-1 bg-slate-800">
              <div
                className="h-full bg-amber-400 transition-all duration-1000 ease-linear"
                style={{
                  width: `${(broadcastSecondsLeft / broadcastNotice.durationSec) * 100}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Proctor Paused Overlay */}
      {isPausedByProctor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 max-w-md w-full shadow-2xl border border-amber-300 dark:border-amber-700 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
              <Clock size={32} />
            </div>
            <h3 className="text-xl font-bold text-gray-900 dark:text-white">
              Quiz Paused
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              Your quiz session has been temporarily paused by the host. Please stay at your workstation.
              Your answers are securely saved and your time will resume once the host unpauses your session.
            </p>
          </div>
        </div>
      )}

      {/* Multiple Sections Welcome / Instruction Modal */}
      {showMultipleSectionsIntro && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-6 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Layers size={24} />
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 block">
                  Quiz Structure
                </span>
                <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                  Multiple Sections ({effectiveSections.length})
                </h3>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              This quiz is organized into <strong>{effectiveSections.length} sections</strong>. Questions within each section are randomized. You can progress section-by-section and will be informed of remaining sections upon completing each one.
            </p>

            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {effectiveSections.map((sec, idx) => {
                const count = questions.filter((q) => q.sectionId === sec.id).length;
                return (
                  <div
                    key={sec.id}
                    className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {sec.title}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {count} {count === 1 ? "question" : "questions"}
                    </span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setShowMultipleSectionsIntro(false);
                if (effectiveSections.length > 0) {
                  const firstQ = questions.find((q) => q.sectionId === effectiveSections[0].id);
                  if (firstQ) setCurrentQuestion(firstQ.position);
                }
              }}
              className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-sm transition-all shadow-md cursor-pointer flex items-center justify-center gap-2"
            >
              Start Quiz ({effectiveSections[0]?.title || "Section 1"}) →
            </button>
          </div>
        </div>
      )}

      {/* Section Finished / Pending Sections Modal */}
      {sectionModalData && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-6 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <CheckCircle2 size={24} />
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block">
                  {sectionModalData.pendingSections.length === 0 ? "All Sections Completed" : "Section Completed"}
                </span>
                <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                  {sectionModalData.completedSectionTitle}
                </h3>
              </div>
            </div>

            {sectionModalData.pendingSections.length > 0 ? (
              <>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  You have finished <strong>{sectionModalData.completedSectionTitle}</strong>. You still have <strong>{sectionModalData.pendingSections.length} pending {sectionModalData.pendingSections.length === 1 ? "section" : "sections"}</strong> left to complete:
                </p>

                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {sectionModalData.pendingSections.map((sec) => {
                    const secQs = questions.filter((q) => q.sectionId === sec.id);
                    const ansCount = secQs.filter((q) => (answers[q.position] || []).length > 0).length;
                    return (
                      <div
                        key={sec.id}
                        className="flex items-center justify-between p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/40 text-xs"
                      >
                        <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                          {sec.title}
                        </div>
                        <span className="text-amber-800 dark:text-amber-300 font-medium">
                          {ansCount}/{secQs.length} answered
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSectionModalData(null)}
                    className="flex-1 py-3 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Stay in Current Section
                  </button>
                  {sectionModalData.nextSection && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetSec = sectionModalData.nextSection!;
                        const firstQ = questions.find((q) => q.sectionId === targetSec.id);
                        if (firstQ) setCurrentQuestion(firstQ.position);
                        setSectionModalData(null);
                      }}
                      className="flex-1 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition-colors shadow-2xs cursor-pointer"
                    >
                      Proceed to {sectionModalData.nextSection.title} →
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-800 dark:text-emerald-300 leading-relaxed">
                  Congratulations! You have completed all sections. There are no pending sections left. You can now review your answers or proceed to submit your quiz.
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSectionModalData(null)}
                    className="flex-1 py-3 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Review Answers
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSectionModalData(null);
                      setShowSubmitModal(true);
                    }}
                    className="flex-1 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition-colors shadow-2xs cursor-pointer"
                  >
                    Submit Quiz Now
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Pending Sections Incomplete Warning Modal */}
      {showPendingSectionsWarning && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border-2 border-amber-500 text-slate-900 dark:text-slate-100 space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center mx-auto">
              <AlertCircle size={28} />
            </div>

            <div className="text-center space-y-2">
              <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                Pending Sections Incomplete
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                You have not completed all sections in this examination. The following {showPendingSectionsWarning.length === 1 ? "section is" : "sections are"} still pending:
              </p>
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {showPendingSectionsWarning.map((sec) => {
                const secQs = questions.filter((q) => q.sectionId === sec.id);
                const ansCount = secQs.filter((q) => (answers[q.position] || []).length > 0).length;
                return (
                  <div
                    key={sec.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-amber-900 dark:text-amber-200"
                  >
                    <span>{sec.title}</span>
                    <span className="font-mono text-[11px]">{ansCount}/{secQs.length} answered</span>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  const firstPending = showPendingSectionsWarning[0];
                  if (firstPending) {
                    const firstQ = questions.find((q) => q.sectionId === firstPending.id);
                    if (firstQ) setCurrentQuestion(firstQ.position);
                  }
                  setShowPendingSectionsWarning(null);
                }}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-sm transition-colors cursor-pointer"
              >
                Go to {showPendingSectionsWarning[0]?.title || "Pending Section"} →
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPendingSectionsWarning(null);
                  setShowSubmitModal(true);
                }}
                className="w-full py-2.5 text-xs font-semibold text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
              >
                Submit anyway despite incomplete sections
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
