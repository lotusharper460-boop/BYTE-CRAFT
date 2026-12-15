"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  Menu,
  X,
  ChevronDown,
  Check,
  Calendar,
  ArrowRight,
  Loader2,
  Info,
  CalendarClock,
  WifiOff,
  UserCheck,
  HeartPulse,
  ClipboardCheck,
  CheckCheck,
} from "lucide-react";
import { timeAgo } from "@/lib/format";
import {
  useNotifications,
  type NotificationItem,
  type NotificationType,
} from "@/lib/useNotifications";

/** Icon and tint per notification type; SYSTEM is the fallback. */
const NOTIFICATION_STYLE: Record<
  NotificationType,
  { icon: typeof Info; tint: string; ink: string }
> = {
  SYSTEM: { icon: Info, tint: "bg-slate-100", ink: "text-slate-600" },
  EXAM_REMINDER: { icon: CalendarClock, tint: "bg-blue-100", ink: "text-blue-700" },
  STUDENT_DISCONNECT: { icon: WifiOff, tint: "bg-amber-100", ink: "text-amber-700" },
  OFFICER_APPROVAL: { icon: UserCheck, tint: "bg-blue-100", ink: "text-blue-700" },
  HEALTH_ALERT: { icon: HeartPulse, tint: "bg-rose-100", ink: "text-rose-700" },
  RESULT_RELEASED: { icon: ClipboardCheck, tint: "bg-emerald-100", ink: "text-emerald-700" },
};

export function Topbar({
  title = "Dashboard",
  role = "student",
  onToggleMobileMenu
}: {
  title?: string;
  role?: string;
  onToggleMobileMenu?: () => void;
}) {
  const [notificationsOpen, setNotificationsOpen] = React.useState(false);
  const router = useRouter();

  const {
    items: notifications,
    unread,
    loading: notificationsLoading,
    error: notificationsError,
    reload: reloadNotifications,
    markRead,
    markAllRead,
  } = useNotifications();


  // Escape closes the notification panel.
  React.useEffect(() => {
    if (!notificationsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNotificationsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [notificationsOpen]);

  // Support opening notifications from external triggers (e.g. sidebar menu)
  React.useEffect(() => {
    const handleOpen = () => {
      setNotificationsOpen(true);
      void reloadNotifications(true);
    };
    window.addEventListener("open-notifications", handleOpen);
    return () => window.removeEventListener("open-notifications", handleOpen);
  }, [reloadNotifications]);

  const openNotifications = () => {
    setNotificationsOpen(true);
    void reloadNotifications(true);
  };

  const openNotification = (n: NotificationItem) => {
    void markRead(n.id);
    const href = typeof n.meta?.href === "string" ? n.meta.href : null;
    if (href) {
      setNotificationsOpen(false);
      router.push(href);
    }
  };


  return (
    <>
      <header className="h-[56px] bg-white border-b border-gray-200 flex items-center justify-between px-6 shrink-0 z-20 sticky top-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleMobileMenu}
            className="sm:hidden text-gray-500 hover:text-gray-900 p-1 rounded-md cursor-pointer"
            aria-label="Open navigation menu"
          >
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-md bg-white border border-gray-200/80 p-0.5 flex items-center justify-center shrink-0 sm:hidden">
              <Image
                src="/bytecraft-logo.png"
                alt="Byte Craft Logo"
                width={24}
                height={24}
                className="h-6 w-6 object-contain"
              />
            </div>
            <h1 className="text-[16px] sm:text-[17px] font-semibold text-gray-900">{title}</h1>
          </div>
        </div>

        <div className="flex items-center gap-4 text-[14px]">
          <div className="h-4 w-px bg-gray-300 dark:bg-gray-700 hidden sm:block"></div>

          <button
            className="relative text-gray-500 hover:text-gray-900 transition-colors ml-2 cursor-pointer"
            onClick={openNotifications}
            aria-label={
              unread > 0 ? `Notifications (${unread} unread)` : "Notifications"
            }
          >
            <Bell size={20} />
            {unread > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-danger text-white text-[10px] font-bold leading-4 flex items-center justify-center border-[1.5px] border-white">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Notifications Side Panel */}
      {notificationsOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden">
          <div 
            className="absolute inset-0 bg-slate-900/20 backdrop-blur-sm transition-opacity" 
            onClick={() => setNotificationsOpen(false)}
            aria-hidden="true"
          />
          <section className="absolute inset-y-0 right-0 flex max-w-full pl-10">
            <div className="w-screen max-w-sm transform bg-white shadow-xl ring-1 ring-slate-900/5 transition-all">
              <div className="flex h-full flex-col">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4 sm:px-6">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">Notifications</h2>
                    <p className="text-[12px] text-slate-500 mt-0.5">
                      {unread > 0
                        ? `${unread} unread`
                        : notifications.length
                          ? "You're all caught up"
                          : "Nothing here yet"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {unread > 0 && (
                      <button
                        type="button"
                        onClick={() => void markAllRead()}
                        className="flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-semibold text-blue-700 hover:bg-blue-50 hover:text-blue-900 cursor-pointer"
                      >
                        <CheckCheck size={14} /> Mark all read
                      </button>
                    )}
                    <button
                      type="button"
                      className="rounded-md text-slate-400 hover:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 cursor-pointer p-1"
                      onClick={() => setNotificationsOpen(false)}
                    >
                      <span className="sr-only">Close panel</span>
                      <X size={20} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="relative flex-1 overflow-y-auto p-4 sm:p-6">
                  {notificationsLoading && notifications.length === 0 ? (
                    <div className="flex items-center gap-2 text-[13px] text-slate-500">
                      <Loader2 size={15} className="animate-spin" /> Loading notifications…
                    </div>
                  ) : notificationsError ? (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                      <p className="text-[13px] text-red-700">
                        {notificationsError.message ?? "Could not load notifications."}
                      </p>
                      <button
                        type="button"
                        onClick={() => void reloadNotifications()}
                        className="mt-2 text-[12px] font-semibold text-red-700 hover:underline cursor-pointer"
                      >
                        Try again
                      </button>
                    </div>
                  ) : notifications.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center">
                      <Bell size={28} className="text-slate-300" />
                      <p className="mt-3 text-[14px] font-semibold text-slate-700">
                        You&apos;re all caught up
                      </p>
                      <p className="mt-1 text-[12.5px] text-slate-500">
                        Quiz updates and result releases will appear here.
                      </p>
                    </div>
                  ) : (
                    <ul className="space-y-3">
                      {notifications.map((n) => {
                        const style = NOTIFICATION_STYLE[n.type] ?? NOTIFICATION_STYLE.SYSTEM;
                        const Icon = style.icon;
                        const isUnread = !n.readAt;
                        return (
                          <li key={n.id}>
                            <button
                              type="button"
                              onClick={() => openNotification(n)}
                              className={`w-full text-left rounded-xl border p-3.5 flex items-start gap-3 transition-colors cursor-pointer ${
                                isUnread
                                  ? "border-blue-200 bg-blue-50 hover:bg-blue-100/70"
                                  : "border-slate-200 bg-white hover:bg-slate-50"
                              }`}
                            >
                              <span
                                className={`mt-0.5 shrink-0 rounded-full p-1.5 ${style.tint} ${style.ink}`}
                              >
                                <Icon size={14} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-2">
                                  <span
                                    className={`text-sm font-bold ${
                                      isUnread ? "text-blue-900" : "text-slate-800"
                                    }`}
                                  >
                                    {n.title}
                                  </span>
                                  {isUnread && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />
                                  )}
                                </span>
                                <span
                                  className={`block text-[13px] mt-0.5 ${
                                    isUnread ? "text-blue-800" : "text-slate-600"
                                  }`}
                                >
                                  {n.body}
                                </span>
                                {n.meta && typeof (n.meta as Record<string, unknown>).accessCode === "string" && (
                                  <span className="inline-flex items-center gap-1.5 mt-2 px-2 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 rounded font-mono font-bold text-xs tracking-wider">
                                    🔑 Unlock Code: {String((n.meta as Record<string, unknown>).accessCode)}
                                  </span>
                                )}
                                <span
                                  className={`block text-[11px] mt-1 ${
                                    isUnread ? "text-blue-600" : "text-slate-400"
                                  }`}
                                >
                                  {timeAgo(n.createdAt)}
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
