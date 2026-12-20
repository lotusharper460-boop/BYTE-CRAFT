"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export function PwaClient() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;

    void navigator.serviceWorker.register("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    }).catch((error: unknown) => {
      console.warn("PWA service worker registration failed:", error);
    });

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleInstalled = () => setInstallPrompt(null);

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  if (!installPrompt) return null;

  const install = async () => {
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  return (
    <aside
      aria-label="Install Byte Craft"
      aria-live="polite"
      className="fixed inset-x-4 bottom-4 z-[100] mx-auto flex max-w-lg items-center gap-3 rounded-2xl border border-gray-700 bg-gray-900 p-4 text-white shadow-2xl"
    >
      <Image
        src="/pwa-192x192.png"
        alt=""
        width={44}
        height={44}
        className="shrink-0 rounded-xl"
      />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Install Byte Craft</p>
        <p className="text-sm text-gray-300">Add the training app to your home screen.</p>
      </div>
      <button
        type="button"
        onClick={() => void install()}
        className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500"
      >
        Install
      </button>
      <button
        type="button"
        onClick={() => setInstallPrompt(null)}
        aria-label="Dismiss install prompt"
        className="rounded-lg px-2 py-1 text-gray-300 hover:bg-gray-700 hover:text-white"
      >
        ×
      </button>
    </aside>
  );
}
