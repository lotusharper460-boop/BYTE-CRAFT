import { redirect } from "next/navigation";

/**
 * Redirect /dashboard to the unified Byte Craft CBT Admin portal at /admin.
 */
export default function AdminDashboardRedirect() {
  redirect("/admin");
}
