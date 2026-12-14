"use client";

import { useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { MOCK_ENABLED, createMockSocket } from "./mock";

const REALTIME_URL =
  process.env.NEXT_PUBLIC_REALTIME_URL || "http://localhost:3002";

let socketInstance: Socket | null = null;
let mockSocket: Socket | null = null;

/**
 * The realtime gateway fails closed: it rejects any connection without a
 * valid HS256 JWT. Signed-in admins/students carry `accessToken` in
 * localStorage; public-exam candidates carry a `PUBLIC_ATTEMPT` token in
 * sessionStorage under a `public-exam:*` key (see lib/publicExamClient).
 */
function resolveSocketToken(): string | null {
  const session = localStorage.getItem("accessToken");
  if (session) return session;
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (!key || !key.startsWith("public-exam:")) continue;
      const raw = sessionStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { token?: unknown };
      if (typeof parsed?.token === "string" && parsed.token) return parsed.token;
    }
  } catch {
    // Malformed entries are ignored; connection fails closed as before.
  }
  return null;
}

export function getRealtimeSocket(): Socket {
  if (typeof window === "undefined") {
    return null as unknown as Socket;
  }

  // TEMPORARY mock mode (NEXT_PUBLIC_MOCK=1): pretend the gateway is up so
  // live screens render without a backend. Remove with lib/mock.
  if (MOCK_ENABLED) {
    if (!mockSocket) mockSocket = createMockSocket();
    return mockSocket as unknown as Socket;
  }

  if (!socketInstance) {
    const token = resolveSocketToken();

    socketInstance = io(REALTIME_URL, {
      auth: { token },
      transports: ["websocket", "polling"],
      extraHeaders: { "ngrok-skip-browser-warning": "true" },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
    });

    socketInstance.on("connect", () => {
      console.log(`[Realtime Socket] Connected to ${REALTIME_URL} (${socketInstance?.id})`);
    });

    socketInstance.on("connect_error", (err) => {
      console.warn("[Realtime Socket] Connection warning:", err.message);
    });

    socketInstance.on("disconnect", (reason) => {
      console.log("[Realtime Socket] Disconnected:", reason);
    });
  }

  // Update auth token if it changed (session login or attempt token minted)
  const currentToken = resolveSocketToken();
  if (socketInstance.auth && typeof socketInstance.auth === "object") {
    (socketInstance.auth as any).token = currentToken;
  }

  return socketInstance;
}

/**
 * React hook to subscribe to a real-time event.
 */
export function useRealtimeEvent<T = any>(
  event: string,
  callback: (data: T) => void,
) {
  const cbRef = useRef(callback);
  cbRef.current = callback;

  useEffect(() => {
    if (typeof window === "undefined") return;

    const socket = getRealtimeSocket();
    if (!socket) return;

    const handler = (data: T) => {
      cbRef.current(data);
    };

    socket.on(event, handler);

    // If socket is disconnected, ensure it connects
    if (!socket.connected) {
      socket.connect();
    }

    return () => {
      socket.off(event, handler);
    };
  }, [event]);
}

/**
 * Join an exam/sitting room for live invigilation or sitting updates.
 */
export function useSittingRoom(sittingId: string | null | undefined) {
  useEffect(() => {
    if (!sittingId || typeof window === "undefined") return;

    const socket = getRealtimeSocket();
    if (!socket) return;

    socket.emit("join_sitting", sittingId);

    return () => {
      socket.emit("leave_sitting", sittingId);
    };
  }, [sittingId]);
}
