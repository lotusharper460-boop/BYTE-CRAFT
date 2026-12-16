/**
 * TEMPORARY mock API layer — remove this folder and its hooks when the real
 * backend is connected.
 *
 * ON BY DEFAULT: any build without an explicit NEXT_PUBLIC_MOCK=0 serves the
 * mock (local preview AND deployments), so sign-in and every screen work with
 * no backend configured. Set NEXT_PUBLIC_MOCK=0 once the real API exists,
 * then delete this folder entirely.
 *
 * When enabled a global fetch interceptor answers every API call from
 * lib/mock/fixtures.ts, so the whole interface (admin + student + public)
 * renders without a backend. Unknown endpoints degrade gracefully:
 * GET → empty page, everything else → { ok: true }.
 */
import * as F from "./fixtures";

// Opt-in: set NEXT_PUBLIC_MOCK=1 to browse the UI without a backend.
// Default (unset or 0) = real API — the app is wired to the backend.
export const MOCK_ENABLED = process.env.NEXT_PUBLIC_MOCK === "1";

const EMPTY_PAGE = { page: 1, pageSize: 20, total: 0, totalPages: 0 };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function csv(text: string): Response {
  return new Response(text, { status: 200, headers: { "Content-Type": "text/csv" } });
}

type Rule = {
  m?: string[]; // methods; omit = any
  p: RegExp;
  h: (m: RegExpMatchArray, q: URLSearchParams, body: any) => unknown | { __csv: string };
};

/* Shared by apiClient, publicExamClient and any raw fetch(). */
const RULES: Rule[] = [
  // --- system pre-check (login page maintenance probe) -----------------------
  { p: /^\/system\/status$/, h: () => ({ data: { status: "UP", maintenanceMode: false, version: "mock" } }) },

  // --- auth / identity -----------------------------------------------------
  { m: ["POST"], p: /^\/auth\/login$/, h: () => ({
    data: {
      accessToken: "mock-access-token",
      refreshToken: "mock-refresh-token",
      user: { id: "u-admin", names: "Ada Okonkwo", primaryRole: "ADMIN", roles: ["ADMIN", "STUDENT"] },
    },
  }) },
  { m: ["POST"], p: /^\/auth\/refresh$/, h: () => ({ data: { accessToken: "mock-access-token", refreshToken: "mock-refresh-token" } }) },
  { m: ["POST"], p: /^\/auth\/logout$/, h: () => ({ data: { ok: true } }) },
  { p: /^\/me$/, h: () => ({ data: F.MOCK_ME }) },

  // --- topbar / notifications ---------------------------------------------
  { p: /^\/sessions$/, h: () => ({ data: [
    { id: "sess-1", name: "2026/2027 Academic Session", status: "CURRENT", isCurrent: true, label: "2026/2027", today: "14 Dec 2026" },
  ] }) },
  { p: /^\/notifications$/, h: () => ({ data: F.MOCK_NOTIFICATIONS, meta: { unread: 2 } }) },
  { m: ["POST"], p: /^\/notifications\/read-all$/, h: () => ({ data: { ok: true } }) },
  { m: ["POST"], p: /^\/notifications\/[^/]+\/read$/, h: () => ({ data: { ok: true } }) },

  // --- admin dashboard -----------------------------------------------------
  { p: /^\/admin\/dashboard$/, h: () => ({ data: F.MOCK_ADMIN_DASHBOARD }) },

  // --- users ---------------------------------------------------------------
  { p: /^\/admin\/users\/export/, h: () => ({ __csv: F.MOCK_CSV([
    ["Names", "Identifier", "Email", "Role", "Status", "Module"],
    ...F.MOCK_USERS.map((u) => [u.names, u.candidateCode ?? u.staffId ?? "—", u.email ?? "", u.primaryRole ?? "", u.status, u.module?.name ?? "—"]),
  ]) }) },
  { p: /^\/admin\/users\/[^/]+\/courses$/, h: () => ({ data: { courseIds: ["c-bio103", "c-phy101"] } }) },
  { m: ["GET"], p: /^\/admin\/users$/, h: (m, q) => {
    let rows: any[] = F.MOCK_USERS;
    const role = q.get("role");
    if (role === "ADMIN") rows = rows.filter((u) => u.roles.includes("ADMIN"));
    if (role === "STUDENT") rows = rows.filter((u) => u.roles.includes("STUDENT"));
    const search = (q.get("search") ?? "").toLowerCase();
    if (search) rows = rows.filter((u) => `${u.names} ${u.email ?? ""} ${u.candidateCode ?? ""}`.toLowerCase().includes(search));
    return { data: rows, meta: { page: 1, pageSize: Number(q.get("pageSize") ?? 20), total: rows.length, totalPages: 1 } };
  } },

  // --- structure / courses --------------------------------------------------
  { m: ["GET"], p: /^\/admin\/structure$/, h: () => ({ data: F.MOCK_STRUCTURE }) },
  { m: ["GET"], p: /^\/admin\/courses/, h: () => ({ data: F.MOCK_ADMIN_COURSES }) },

  // --- schedule -------------------------------------------------------------
  { p: /^\/admin\/exams$/, h: () => ({ data: F.MOCK_EXAM_OPTIONS }) },
  { p: /^\/admin\/invigilators$/, h: () => ({ data: [
    { id: "inv-1", names: "Mr. Emeka Obi", staffId: "STF/INV/007", email: "emeka.obi@bytecraft.example" },
    { id: "inv-2", names: "Mrs. Grace Mensah", staffId: "STF/INV/011", email: "grace.mensah@bytecraft.example" },
  ] }) },
  { m: ["GET"], p: /^\/admin\/schedule$/, h: (m, q) => {
    const counts = { scheduled: 1, open: 2, closed: 1, cancelled: 0 };
    return { data: F.MOCK_SITTINGS, meta: { page: 1, pageSize: 20, total: F.MOCK_SITTINGS.length, totalPages: 1, counts } };
  } },
  { m: ["POST"], p: /^\/admin\/schedule$/, h: () => ({ data: { id: "sit-new", accessCode: "NEW-CODE-1" } }) },
  { p: /^\/admin\/schedule\/[^/]+\/access-code$/, h: () => ({ data: { accessCode: "H4XK-92" } }) },
  { p: /^\/admin\/schedule\/[^/]+\/attendance$/, h: () => ({ data: F.MOCK_ATTENDANCE }) },
  { m: ["POST"], p: /^\/admin\/schedule\/[^/]+\/[^/]+$/, h: () => ({ data: { accessCode: "H4XK-92", ok: true } }) },

  // --- quiz controls (invigilation minus the live stream) -------------------
  { m: ["GET"], p: /^\/admin\/controls$/, h: () => ({
    data: F.MOCK_SITTINGS.map((sit) => ({
      id: sit.id,
      title: sit.examTitle,
      kind: sit.examKind,
      status: sit.status,
      startsAt: sit.startsAt,
      endsAt: sit.endsAt,
      venue: sit.venue ?? "Online",
      registered: sit.registered,
      attempts: sit.attempts ?? 0,
      openForRetakes: true,
      isPublic: sit.isPublic,
    })),
  }) },
  { m: ["POST"], p: /^\/admin\/controls\/(retake|extend|reset)$/, h: (m) => ({
    data: {
      ok: true,
      action: m[1],
      message:
        m[1] === "retake"
          ? "Retake granted — the candidate can retake this quiz now."
          : m[1] === "extend"
            ? "Window extended."
            : "Attempt state reset.",
    },
  }) },

  // --- results --------------------------------------------------------------
  { p: /^\/admin\/results\/[^/]+\/export/, h: () => ({ __csv: F.MOCK_CSV([
    ["Course", "Exam", "Scripts", "Flags", "Status"],
    ...F.MOCK_RESULT_ROWS.map((r) => [r.courseCode, r.examTitle, String(r.scripts), String(r.flags), r.status]),
  ]) }) },
  { p: /^\/admin\/results\/[^/]+$/, h: () => ({ data: F.MOCK_SITTING_DETAILS }) },
  { m: ["POST"], p: /^\/admin\/results\/[^/]+\/(approve|release|resolve-flags|override)$/, h: () => ({ data: { ok: true } }) },
  { m: ["GET"], p: /^\/admin\/results$/, h: (m, q) => {
    const status = q.get("status") ?? "ALL";
    const rows = status === "ALL" ? F.MOCK_RESULT_ROWS : F.MOCK_RESULT_ROWS.filter((r) => r.status === status);
    const counts = {
      pending: F.MOCK_RESULT_ROWS.filter((r) => r.status === "PENDING").length,
      approved: F.MOCK_RESULT_ROWS.filter((r) => r.status === "APPROVED").length,
      released: F.MOCK_RESULT_ROWS.filter((r) => r.status === "RELEASED").length,
      flagged: 1,
    };
    return { data: rows, meta: { page: 1, pageSize: 20, total: rows.length, totalPages: 1, counts } };
  } },

  // --- sessions --------------------------------------------------------------
  { m: ["GET"], p: /^\/admin\/sessions$/, h: () => ({ data: F.MOCK_SESSIONS }) },
  { p: /^\/admin\/sessions\/[^/]+\/summary$/, h: () => ({ data: F.MOCK_SESSION_SUMMARY }) },
  { m: ["POST"], p: /^\/admin\/sessions$/, h: () => ({ data: { id: "sess-new" } }) },

  // --- audit ----------------------------------------------------------------
  { p: /^\/admin\/audit\/verify/, h: () => ({ data: { ok: true, checked: 1284, brokenAt: null, reason: null } }) },
  { p: /^\/admin\/audit\/export/, h: () => ({ __csv: F.MOCK_CSV([
    ["When", "Actor", "Action", "Target"],
    ...F.MOCK_AUDIT.map((a) => [a.at, a.actorName, a.action, a.targetLabel ?? a.targetId]),
  ]) }) },
  { p: /^\/admin\/audit$/, h: (m, q) => ({ data: F.MOCK_AUDIT, meta: { page: 1, pageSize: 10, total: F.MOCK_AUDIT.length, totalPages: 1 } }) },

  // --- incidents -------------------------------------------------------------
  { p: /^\/admin\/incidents\/export/, h: () => ({ __csv: F.MOCK_CSV([
    ["Reference", "Category", "Severity", "Status", "Candidate"],
    ...F.MOCK_INCIDENTS.map((i) => [i.referenceNo, i.category, i.severity, i.status, i.candidateName ?? "—"]),
  ]) }) },
  { m: ["PATCH", "PUT"], p: /^\/admin\/incidents\/[^/]+$/, h: () => ({ data: { ok: true } }) },
  { m: ["GET"], p: /^\/admin\/incidents$/, h: (m, q) => {
    const counts = {
      open: F.MOCK_INCIDENTS.filter((i) => i.status === "UNDER_REVIEW").length,
      escalated: F.MOCK_INCIDENTS.filter((i) => i.status === "ESCALATED").length,
      resolved: F.MOCK_INCIDENTS.filter((i) => i.status === "RESOLVED").length,
      critical: F.MOCK_INCIDENTS.filter((i) => i.severity === "CRITICAL").length,
    };
    return { data: F.MOCK_INCIDENTS, meta: { page: 1, pageSize: 20, total: F.MOCK_INCIDENTS.length, totalPages: 1, counts } };
  } },

  // --- live console ----------------------------------------------------------
  { p: /^\/admin\/live$/, h: () => ({ data: F.MOCK_LIVE_OPTIONS }) },
  { p: /^\/admin\/live\/[^/]+\/export/, h: () => ({ __csv: F.MOCK_CSV([
    ["Candidate", "Seat", "Status", "Progress"],
    ...F.MOCK_LIVE_DETAIL.students.map((s) => [s.name, s.seat ?? "—", s.state, `${s.progress}%`]),
  ]) }) },
  { p: /^\/admin\/live\/[^/]+$/, h: () => ({ data: F.MOCK_LIVE_DETAIL }) },
  { m: ["POST"], p: /^\/admin\/live\/[^/]+\/.*$/, h: () => ({ data: { ok: true } }) },

  // --- support / reports / settings ------------------------------------------
  { m: ["POST"], p: /^\/admin\/support\/[^/]+\/reply$/, h: () => ({ data: F.MOCK_TICKETS[0] }) },
  { m: ["GET"], p: /^\/admin\/support/, h: () => ({ data: F.MOCK_TICKETS, meta: { page: 1, pageSize: 20, total: F.MOCK_TICKETS.length, totalPages: 1 } }) },
  { p: /^\/admin\/reports\/incidents/, h: () => ({ data: F.MOCK_LOG }) },
  { m: ["POST"], p: /^\/admin\/settings\/flush-sessions$/, h: () => ({ data: { revoked: 3 } }) },
  { m: ["GET"], p: /^\/admin\/settings$/, h: () => ({ data: F.MOCK_SETTINGS }) },

  // --- content ---------------------------------------------------------------
  { m: ["POST"], p: /^\/content\/exams$/, h: () => ({ data: { exam: { id: "exam-phy101", title: "PHY 101 Mid-Semester Test" }, publicUrl: null } }) },
  { p: /^\/content\/exams\/[^/]+\/access-code$/, h: () => ({ data: { accessCode: "K7QM-22" } }) },
  { p: /^\/content\/exams\/[^/]+\/results\/export/, h: () => ({ __csv: F.MOCK_CSV([
    ["Candidate", "Name", "Score", "Grade"],
    ...F.MOCK_EXAM_RESULTS.students.map((s) => [s.candidate, s.name, `${s.rawScore}/${s.maxScore}`, s.grade]),
  ]) }) },
  { p: /^\/content\/exams\/[^/]+\/results$/, h: () => ({ data: F.MOCK_EXAM_RESULTS }) },
  { p: /^\/content\/exams\/[^/]+$/, h: () => ({ data: F.MOCK_EXAM_DETAIL }) },
  { m: ["GET"], p: /^\/content\/exams$/, h: () => ({ data: F.MOCK_EXAMS }) },

  { p: /^\/content\/questions\/bulk-approve$/, h: () => ({ data: { count: 3, message: "3 questions approved." } }) },
  { m: ["POST"], p: /^\/content\/questions\/import$/, h: () => ({ data: { jobId: "job-1" } }) },
  { p: /^\/content\/questions\/import\/[^/]+$/, h: () => ({ data: F.MOCK_IMPORT_JOB }) },
  { p: /^\/content\/questions\/available/, h: () => ({ data: F.MOCK_POOL }) },
  { p: /^\/content\/questions\/[^/]+$/, h: () => ({ data: F.MOCK_LOADED_QUESTION }) },
  { m: ["GET"], p: /^\/content\/questions/, h: (m, q) => ({ data: F.MOCK_QUESTION_ROWS, meta: { page: 1, pageSize: 20, total: F.MOCK_QUESTION_ROWS.length, totalPages: 1 } }) },

  { p: /^\/content\/moderation\/submissions\/[^/]+\/review$/, h: () => ({ data: { ok: true } }) },
  { p: /^\/content\/moderation\/submissions/, h: () => ({ data: F.MOCK_SUBMISSIONS, meta: { page: 1, pageSize: 20, total: F.MOCK_SUBMISSIONS.length, totalPages: 1 } }) },

  { m: ["POST"], p: /^\/content\/questions$/, h: () => ({ data: { id: "q-1" } }) },
  { m: ["GET"], p: /^\/content\/courses$/, h: () => ({ data: F.MOCK_COURSES }) },
  { m: ["POST"], p: /^\/content\/subjects$/, h: () => ({ data: { id: "sub-new", name: "New Subject", level: "ND", institution: "Byte Craft" } }) },
  { m: ["GET"], p: /^\/content\/subjects$/, h: () => ({ data: F.MOCK_SUBJECTS }) },
  { m: ["POST"], p: /^\/content\/topics$/, h: () => ({ data: { id: "top-new", name: "New Topic" } }) },
  { m: ["GET"], p: /^\/content\/topics$/, h: () => ({ data: F.MOCK_TOPICS }) },
  { m: ["POST"], p: /^\/content\/media$/, h: () => ({ data: { id: "media-1", url: "/api/v1/media/media-1", mime: "image/png", altText: "Uploaded figure" } }) },

  // --- student portal ---------------------------------------------------------
  { m: ["GET"], p: /^\/student\/dashboard$/, h: () => ({ data: F.MOCK_STUDENT_DASHBOARD }) },
  { m: ["GET"], p: /^\/student\/results$/, h: () => ({ data: F.MOCK_STUDENT_RESULTS }) },
  { p: /^\/student\/sittings\/[^/]+\/start$/, h: () => ({ data: F.MOCK_PAPER }) },
  { m: ["GET"], p: /^\/student\/sittings\/[^/]+$/, h: () => ({ data: F.MOCK_STUDENT_SITTING }) },
  { m: ["POST"], p: /^\/student\/attempts\/[^/]+\/heartbeat$/, h: () => ({
    data: { status: "RUNNING", deadlineAt: "2026-12-14T11:00:00.000Z", extraMinutes: 0, isPaused: false, message: null },
  }) },
  { m: ["POST"], p: /^\/student\/attempts\/[^/]+\/submit$/, h: () => ({
    data: { refCode: "BC-MOCK-7Q2K", score: { rawScore: 7, maxScore: 8, percent: 87.5 } },
  }) },
  { m: ["POST"], p: /^\/student\/attempts\/[^/]+\/(answer|events)$/, h: () => ({ data: { ok: true, savedAt: new Date().toISOString() } }) },

  // --- public exam flow --------------------------------------------------------
  { p: /^\/public\/exams\/[^/]+\/start$/, h: () => ({ data: F.MOCK_PUBLIC_ATTEMPT }) },
  { p: /^\/public\/exams\/[^/]+$/, h: () => ({ data: F.MOCK_PUBLIC_EXAM }) },
  { p: /^\/public\/attempts\/[^/]+\/result$/, h: () => ({ data: F.MOCK_PUBLIC_RESULT }) },
  { m: ["POST"], p: /^\/public\/attempts\/[^/]+\/heartbeat$/, h: () => ({
    data: { status: "RUNNING", remainingSec: 1200, isPaused: false, deadlineAt: "2026-12-14T10:20:00.000Z", message: null },
  }) },
  { m: ["POST"], p: /^\/public\/attempts\/[^/]+\/submit$/, h: () => ({
    data: { attemptId: "pub-att-1", submitted: true, autoSubmitted: false, showResults: true, rawScore: 8, maxScore: 10, percent: 80, grade: "A", gradeLabel: "Excellent" },
  }) },
  { m: ["POST"], p: /^\/public\/attempts\/[^/]+\/(answers|events|flag)$/, h: () => ({ data: { ok: true } }) },
  { p: /^\/public\/attempts\/[^/]+$/, h: () => ({ data: F.MOCK_PUBLIC_ATTEMPT }) },

];

/** Build a mock Response for an API request, or null to pass through. */
export function mockResponse(input: RequestInfo | URL, init?: RequestInit): Response | null {
  if (!MOCK_ENABLED) return null;
  let raw = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
  // Only intercept API-originated calls (apiClient/publicApi pass paths or absolute API URLs).
  try {
    const u = new URL(raw, "http://mock.local");
    raw = u.pathname + u.search;
  } catch {
    return null;
  }
  const [urlPath, search = ""] = raw.split("?");
  if (!urlPath.startsWith("/")) return null;
  // apiClient/publicApi fetch the absolute API origin (…/api/v1/<endpoint>).
  // Normalize to the bare endpoint path so the rules below can match it —
  // without this, every real call carries the /api/v1 prefix and slips
  // through to the (nonexistent) backend.
  const versionedApi = /^\/api\/v\d+(\/|$)/.test(urlPath);
  const path = urlPath.replace(/^\/api\/v\d+/, "") || "/";
  // Anything that is not a known API prefix passes through untouched.
  if (!versionedApi && !/^\/(auth|me|sessions|notifications|admin|content|student|public|support|system)(\/|$)/.test(path)) return null;

  const method = (init?.method ?? (input instanceof Request ? input.method : "GET") ?? "GET").toUpperCase();
  const q = new URLSearchParams(search);
  let body: any = null;
  const rawBody = init?.body;
  if (typeof rawBody === "string") {
    try { body = JSON.parse(rawBody); } catch { body = rawBody; }
  } else if (rawBody && typeof rawBody === "object") {
    body = rawBody;
  }

  for (const rule of RULES) {
    if (rule.m && !rule.m.includes(method)) continue;
    const match = path.match(rule.p);
    if (!match) continue;
    const out = rule.h(match, q, body) as any;
    if (out && typeof out === "object" && "__csv" in out) return csv(out.__csv);
    return json(out);
  }

  // Graceful degradation for endpoints without a fixture.
  console.warn(`[mock] no fixture for ${method} ${path} — returning a neutral ${method === "GET" ? "empty page" : "ok"}`);
  if (path.includes("/export") || path.endsWith(".csv")) {
    return csv(F.MOCK_CSV([["Export"], ["No mock rows"]]));
  }
  return method === "GET" ? json({ data: [], meta: EMPTY_PAGE }) : json({ data: { ok: true } });
}

let patched = false;

/**
 * Install the global fetch interceptor (idempotent). Call once on the client.
 * Covers apiClient, publicExamClient AND raw fetch() calls in pages.
 */
export function installMockFetch() {
  if (!MOCK_ENABLED || patched || typeof window === "undefined") return;
  patched = true;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const mocked = mockResponse(input, init);
    return mocked ? Promise.resolve(mocked) : original(input, init);
  };
  console.info("[mock] NEXT_PUBLIC_MOCK=1 — API responses served from lib/mock/fixtures.ts");
}

/**
 * A fake socket.io client so realtime-dependent screens render quietly
 * instead of retrying a gateway that does not exist.
 */
export function createMockSocket(): any {
  const listeners = new Map<string, Set<(d: unknown) => void>>();
  const socket = {
    id: "mock-socket",
    connected: true,
    auth: {} as Record<string, unknown>,
    on(event: string, cb: (d: unknown) => void) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
      return socket;
    },
    off(event: string, cb: (d: unknown) => void) {
      listeners.get(event)?.delete(cb);
      return socket;
    },
    emit() { return socket; },
    connect() { return socket; },
    disconnect() { return socket; },
    // Used by components that introspect the manager: pretend everything is healthy.
    io: { engine: { on() {} } },
  };
  return socket;
}
