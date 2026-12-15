"use client";

import Image from "next/image";
import * as React from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  Shield,
  GraduationCap,
  Lock,
  Mail,
  ShieldAlert,
} from "lucide-react";
import { apiClient, type ApiError } from "@/lib/apiClient";
import { MOCK_ENABLED } from "@/lib/mock";
import { BRAND_NAME } from "@/lib/brand";
import { homeForRole, isPortal, type Portal } from "@/lib/roles";

const PORTAL_LABEL: Record<Portal, string> = {
  admin: "Administrator account",
  student: "Student account",
};

export default function LoginPage({ portal: fixedPortal }: { portal?: Portal }) {
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  // Mock mode (NEXT_PUBLIC_MOCK=1): sign-in is not connected to any backend —
  // prefill the identifier and accept ANY password (even blank).
  const [identifier, setIdentifier] = useState(MOCK_ENABLED ? "admin@bytecraft.example" : "");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState<{ message: string; isLocked?: boolean } | null>(null);
  const [portal, setPortal] = useState<Portal | undefined>(fixedPortal);

  useEffect(() => {
    if (fixedPortal) return;
    const q = new URLSearchParams(window.location.search).get("portal");
    if (isPortal(q)) {
      setPortal(q);
      return;
    }

    // Check if platform is in maintenance mode
    const checkMaintenance = async () => {
      try {
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api/v1";
        const res = await fetch(`${baseUrl}/system/status`);
        if (res.ok) {
          const body = await res.json();
          if (body.data?.maintenanceMode) {
            window.location.replace("/maintenance");
          }
        }
      } catch {}
    };
    checkMaintenance();
  }, [fixedPortal]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setError(null);

    const cleanIdentifier = identifier.trim() || (MOCK_ENABLED ? "admin@bytecraft.example" : "");
    if (!MOCK_ENABLED && (!cleanIdentifier || !password)) {
      setError({ message: "Please enter both your candidate code/email and password." });
      return;
    }

    setIsLoading(true);

    try {
      const res = await apiClient<{
        data: {
          accessToken: string;
          refreshToken?: string;
          user: { id: string; names: string; primaryRole: string; roles: string[] };
        };
      }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier: cleanIdentifier, password }),
      });

      localStorage.setItem("accessToken", res.data.accessToken);
      if (res.data.refreshToken) {
        localStorage.setItem("refreshToken", res.data.refreshToken);
      }

      // One account, one role: go straight to that role's home — no portal picker.
      window.location.assign(homeForRole(res.data.user.primaryRole));
    } catch (err: any) {
      const apiError = err as ApiError;
      if (apiError?.code === "MAINTENANCE_MODE" || apiError?.message?.toLowerCase().includes("maintenance")) {
        window.location.replace("/maintenance");
        return;
      }

      const msg = apiError?.message || "";
      const isLocked =
        apiError?.code === "AUTH_LOCKED" ||
        msg.toLowerCase().includes("locked") ||
        apiError?.code === "LOCKED";

      if (isLocked) {
        setError({
          message:
            "Your account is temporarily locked due to consecutive unsuccessful sign-in attempts. Please wait 15 minutes before retrying, or reset your password.",
          isLocked: true,
        });
      } else if (
        apiError?.code === "AUTH_INVALID_CREDENTIALS" ||
        msg.toLowerCase().includes("identifier") ||
        msg.toLowerCase().includes("credentials") ||
        msg.toLowerCase().includes("wrong")
      ) {
        setError({
          message: "Incorrect candidate code/email or password. Please verify your credentials and try again.",
          isLocked: false,
        });
      } else if (msg.toLowerCase().includes("inactive") || msg.toLowerCase().includes("invited")) {
        setError({
          message: "Account not activated. Please contact your Byte Craft group host.",
          isLocked: false,
        });
      } else if (err.name === "TypeError" || msg.toLowerCase().includes("network") || msg.toLowerCase().includes("fetch")) {
        setError({
          message: "Cannot communicate with the quiz server. Please check your network connection.",
          isLocked: false,
        });
      } else {
        setError({
          message: msg || "Sign-in failed. Please check your credentials and try again.",
          isLocked: false,
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  /** One-click demo sign-in: one account per role, straight into its portal. */
  const mockSignIn = (role: "ADMIN" | "STUDENT") => {
    localStorage.setItem("accessToken", "mock-access-token");
    localStorage.setItem("refreshToken", "mock-refresh-token");
    window.location.assign(homeForRole(role));
  };

  // Demo accounts: the entrance you came through decides which account fits.
  const demoRoles: ("ADMIN" | "STUDENT")[] =
    portal === "admin" ? ["ADMIN"] : portal === "student" ? ["STUDENT"] : ["ADMIN", "STUDENT"];

  return (
    <main className="min-h-screen w-full bg-[#050505] text-white selection:bg-blue-600 selection:text-white">
      <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
        {/* BRAND PANEL — transparent logo on true black with an orange spill */}
        <section className="relative hidden lg:flex flex-col justify-between p-12 xl:p-16 overflow-hidden border-r border-[#1A1A1A]">
          {/* Project photo as the section background */}
          <Image
            src="/learning-project.jpg"
            alt=""
            aria-hidden
            fill
            priority
            sizes="55vw"
            className="object-cover brand-bg"
          />
          {/* Scrims keep every line of copy readable over the photo */}
          <div className="absolute inset-0 bg-[linear-gradient(100deg,#050505_0%,#050505_42%,rgba(5,5,5,0.88)_64%,rgba(5,5,5,0.55)_100%)]" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#050505] via-transparent to-[#050505]/65" />
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                "radial-gradient(900px 520px at 18% 12%, rgba(255,122,26,0.16), transparent 62%), radial-gradient(700px 420px at 90% 85%, rgba(255,163,77,0.10), transparent 58%)",
            }}
          />
          <div className="relative">
            <Image
              src="/bytecraft-logo.png"
              alt={`${BRAND_NAME} logo`}
              width={120}
              height={74}
              priority
              className="w-28 h-auto object-contain"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          </div>

          <div className="relative space-y-5">
            <h1 className="font-extrabold tracking-tight text-5xl xl:text-6xl leading-[1.05]">
              {BRAND_NAME}
            </h1>
            <p className="text-[#FF9A3D] text-lg font-semibold tracking-wide">
              Learning platform for study groups
            </p>

            <ul className="space-y-3.5 text-[15px] leading-relaxed text-[#C7C7D6] pt-3">
              <li className="flex items-center gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF7A1A]" />
                One account, one role — no portal switching
              </li>
              <li className="flex items-center gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF7A1A]" />
                Schedule quizzes, take them, get results
              </li>
              <li className="flex items-center gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF7A1A]" />
                Access codes, retakes and appeals in one place
              </li>
            </ul>
          </div>

          <p className="relative text-xs text-[#8A8A9E]">
            &copy; {new Date().getFullYear()} {BRAND_NAME} &bull; Official quiz platform
          </p>
        </section>

        {/* FORM PANEL — no card, the form sits directly on the app surface */}
        <section className="flex flex-col justify-center px-6 sm:px-10 lg:px-14 xl:px-20 py-12">
          <div className="w-full max-w-[440px] mx-auto">
            {/* Compact brand for mobile / small screens */}
            <div className="lg:hidden flex flex-col items-center text-center mb-8">
              <Image
                src="/bytecraft-logo.png"
                alt={`${BRAND_NAME} logo`}
                width={72}
                height={45}
                priority
                className="w-16 h-auto object-contain mb-3"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
              <p className="text-[#FF9A3D] text-xs font-semibold tracking-wide uppercase">
                Learning platform for study groups
              </p>
            </div>

            <div className="mb-7">
              {portal ? (
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-[#1A0E04] text-[#FFB366] border border-[#FF7A1A]/40 mb-4">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF7A1A] animate-pulse" />
                  {PORTAL_LABEL[portal]}
                </div>
              ) : null}
              <h2 className="text-2xl font-extrabold tracking-tight text-white">Welcome back</h2>
              <p className="text-sm text-[#A8A8B8] mt-1.5">
                Sign in with your account — each account belongs to a single role.
              </p>
            </div>

            <form onSubmit={handleLogin} className="w-full text-left space-y-4.5">
              {/* Identifier */}
              <div className="space-y-1.5">
                <label htmlFor="identifier" className="text-xs font-bold text-white block uppercase tracking-wider">
                  Candidate Code or Email <span className="text-red-400 font-bold" aria-hidden="true">*</span>
                </label>
                <div className="relative">
                  <input
                    id="identifier"
                    name="username"
                    type="text"
                    placeholder={MOCK_ENABLED ? "Prefilled — any identifier works" : "e.g. CAND-0421 or email"}
                    required={!MOCK_ENABLED}
                    inputMode="text"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      if (error) setError(null);
                    }}
                    autoComplete="username"
                    aria-invalid={!!error}
                    className={`w-full h-11 px-3.5 pl-10 rounded-xl bg-[#0D0D0D] border text-white placeholder:text-slate-400 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition-all ${
                      error ? "border-rose-500 focus:border-rose-400" : "border-slate-500 focus:border-blue-400"
                    }`}
                  />
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300 pointer-events-none" />
                </div>
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="password" className="text-xs font-bold text-white block uppercase tracking-wider">
                    Password <span className="text-red-400 font-bold" aria-hidden="true">*</span>
                  </label>
                  {capsLock && (
                    <span id="caps-warning" className="text-[11px] text-amber-300 font-semibold flex items-center gap-1">
                      <AlertCircle size={12} className="shrink-0" /> Caps Lock is ON
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    placeholder={MOCK_ENABLED ? "Any password — even blank" : "Enter your quiz password"}
                    required={!MOCK_ENABLED}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    onKeyUp={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                    onBlur={() => setCapsLock(false)}
                    autoComplete="current-password"
                    aria-invalid={!!error}
                    className={`w-full h-11 px-3.5 pl-10 pr-10 rounded-xl bg-[#0D0D0D] border text-white placeholder:text-slate-400 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition-all ${
                      error ? "border-rose-500 focus:border-rose-400" : "border-slate-500 focus:border-blue-400"
                    }`}
                  />
                  <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300 pointer-events-none" />
                  <button
                    type="button"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-300 hover:text-white transition-colors rounded-lg cursor-pointer"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {/* Error banner */}
              {error && (
                <div
                  id="login-error"
                  role="alert"
                  className={`flex items-start gap-2.5 rounded-xl p-3.5 text-xs leading-relaxed shadow-md border animate-in fade-in duration-150 ${
                    error.isLocked
                      ? "border-amber-500/50 bg-amber-950/80 text-amber-100"
                      : "border-rose-500/50 bg-rose-950/80 text-rose-100"
                  }`}
                >
                  {error.isLocked ? (
                    <ShieldAlert size={17} className="shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
                  ) : (
                    <AlertCircle size={17} className="shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
                  )}
                  <span className="font-semibold text-white">{error.message}</span>
                </div>
              )}

              {/* Remember Me + Forgot Password */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <label
                  htmlFor="keep-signed-in"
                  className="flex items-center gap-2 cursor-pointer select-none group"
                >
                  <input
                    id="keep-signed-in"
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-400 bg-[#0D0D0D] text-blue-600 focus:ring-1 focus:ring-blue-500 cursor-pointer"
                  />
                  <span className="text-xs font-semibold text-slate-100 group-hover:text-white transition-colors">
                    Keep me signed in
                  </span>
                </label>

                <Link
                  href="/reset"
                  className="text-xs font-bold text-blue-300 hover:text-white hover:underline underline-offset-4 transition-colors"
                >
                  Forgot password?
                </Link>
              </div>

              {/* Demo accounts (mock mode): one button per role-account */}
              <div className="pt-2 space-y-2.5">
                {MOCK_ENABLED && (
                  <div className="space-y-2.5 rounded-xl border border-[#FF7A1A]/30 bg-[#1A0E04] p-3" data-testid="mock-login-hint">
                    <p className="text-[11px] font-semibold leading-relaxed text-[#FFB366]">
                      ⚡ Demo accounts — the backend isn&apos;t connected yet. Each account has a
                      single role; pick yours, or use any password below.
                    </p>
                    <div className={`grid gap-2 ${demoRoles.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
                      {demoRoles.includes("ADMIN") && (
                        <button
                          type="button"
                          onClick={() => mockSignIn("ADMIN")}
                          className="flex items-center justify-center gap-1.5 h-10 rounded-lg bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white text-xs font-bold tracking-wide shadow-lg shadow-blue-600/30 transition-all cursor-pointer"
                        >
                          <Shield size={15} aria-hidden="true" />
                          Administrator
                        </button>
                      )}
                      {demoRoles.includes("STUDENT") && (
                        <button
                          type="button"
                          onClick={() => mockSignIn("STUDENT")}
                          className="flex items-center justify-center gap-1.5 h-10 rounded-lg bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white text-xs font-bold tracking-wide shadow-lg shadow-blue-600/30 transition-all cursor-pointer"
                        >
                          <GraduationCap size={15} aria-hidden="true" />
                          Student
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isLoading}
                  aria-busy={isLoading}
                  className="w-full h-11.5 text-sm font-bold tracking-wide rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white shadow-lg shadow-blue-600/30 hover:shadow-blue-600/50 transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? (
                    <span className="flex items-center gap-2" role="status">
                      <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                      Signing in…
                    </span>
                  ) : (
                    "Sign in"
                  )}
                </button>
              </div>
            </form>

            <footer className="mt-8 text-center text-xs text-[#A8A8B8]">
              <Link
                href="/rules"
                className="text-[#FFB366] hover:text-white font-bold underline underline-offset-4 transition-colors"
              >
                Quiz rules &amp; help
              </Link>
              <span className="mx-2">&bull;</span>
              <Link
                href="/reset"
                className="text-[#FFB366] hover:text-white font-bold underline underline-offset-4 transition-colors"
              >
                Reset password
              </Link>
            </footer>
          </div>
        </section>
      </div>
    </main>
  );
}
