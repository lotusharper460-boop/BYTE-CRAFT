import type { Metadata, Viewport } from "next";
import "./globals.css";
import "katex/dist/katex.min.css";
// Self-hosted Inter (no runtime dependency on Google Fonts).
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import { SystemWarmup } from "@/components/system-warmup";
import { MockFetchBoot } from "@/components/mock-fetch-boot";
import { PwaClient } from "@/components/pwa/pwa-client";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
    { media: "(prefers-color-scheme: dark)", color: "#0B1220" },
  ],
};

export const metadata: Metadata = {
  title: "Byte Craft Quizzes",
  description: "Student CBT platform for embedded systems and electronics",
  icons: {
    icon: "/pwa-192x192.png",
    shortcut: "/pwa-192x192.png",
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: "Byte Craft Quizzes",
    description: "Student CBT platform for embedded systems and electronics",
    images: ["/bytecraft-logo.png"],
    siteName: "Byte Craft Quizzes",
  },
  twitter: {
    card: "summary",
    title: "Byte Craft Quizzes",
    description: "Student CBT platform for embedded systems and electronics",
    images: ["/bytecraft-logo.png"],
  },
  formatDetection: {
    telephone: false,
    date: false,
    email: false,
    address: false,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Byte Craft Quizzes",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // No root theme provider: each layout opens a theme *scope* via
  // <RoleThemeProvider> (components/role-theme.tsx), so the class lands on a
  // wrapper element instead of <html>. Admin and student share the `site` scope;
  // content authors share the admin scope. Public pages get neither and stay light.
  return (
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <body suppressHydrationWarning className="min-h-full flex flex-col transition-colors duration-300 font-sans">
        <SystemWarmup />
        <MockFetchBoot />
        <PwaClient />
        {children}
      </body>
    </html>
  );
}
