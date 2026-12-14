"use client";

import { installMockFetch } from "@/lib/mock";

// Side effect on module load + a render-time call (idempotent) so the fetch
// interceptor is active before any data hook fires. TEMPORARY: delete
// lib/mock and this component when the real API is connected.
installMockFetch();

export function MockFetchBoot() {
  installMockFetch();
  return null;
}
