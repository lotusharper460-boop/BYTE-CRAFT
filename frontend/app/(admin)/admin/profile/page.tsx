"use client";

import { useState } from "react";
import Image from "next/image";
import { initialsOf } from "@/components/auth/user-context";
import { Card } from "@/components/ui/card";
import { useApi } from "@/lib/useApi";
import { Settings, User } from "lucide-react";

type Me = {
  names?: string;
  email?: string | null;
  staffId?: string | null;
  primaryRole?: string | null;
  roles?: string[];
  image?: string | null;
};

const TABS = [
  { id: "profile", label: "My Profile", icon: User },
] as const;

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <p className="text-[12px] font-medium uppercase tracking-wide text-gray-500">{label}</p>
      <p className="text-[15px] text-gray-900">{value}</p>
    </div>
  );
}

export default function AdminProfile() {
  const [activeTab, setActiveTab] = useState<"profile">("profile");
  const me = useApi<Me>("/me");

  return (
    <div className="space-y-6 pb-12 flex flex-col h-full max-w-5xl mx-auto relative">
      <div>
        <h2 className="text-[24px] font-semibold text-gray-900 tracking-tight">Profile</h2>
        <p className="text-[14px] text-gray-500 mt-1">
          Review your account details.
        </p>
      </div>

      <div className="flex flex-col md:flex-row gap-6 items-start">
        {/* Tabs Sidebar */}
        <Card className="w-full md:w-[240px] shrink-0 p-2 border-gray-200" noPadding>
          <nav className="flex flex-col space-y-1">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-[14px] font-medium transition-colors text-left ${
                    isActive ? "bg-blue-100 text-blue-900" : "text-gray-700 hover:bg-gray-100"
                  }`}
                >
                  <Icon size={18} className={isActive ? "text-blue-600" : "text-gray-400"} />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </Card>

        {/* Tab Content */}
        <div className="flex-1 w-full space-y-6">
          {activeTab === "profile" && (
            <Card title="My Profile">
              {me.loading ? (
                <p className="text-sm text-gray-500">Loading your account…</p>
              ) : me.error ? (
                <p className="text-sm text-red-600">{me.error.message}</p>
              ) : (
                <div className="space-y-6 mt-2">
                  <div className="flex items-center gap-4 pb-2">
                    {me.data?.image ? (
                      <Image
                        src={me.data.image}
                        alt={me.data.names ?? "Avatar"}
                        width={64}
                        height={64}
                        className="w-16 h-16 rounded-full object-cover border border-gray-200 shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xl shrink-0">
                        {initialsOf(me.data?.names ?? "?")}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-[16px] font-semibold text-gray-900 truncate">{me.data?.names ?? "—"}</p>
                      <p className="text-[13px] text-gray-500">{me.data?.primaryRole ?? ""}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <Field label="Full name" value={me.data?.names ?? "—"} />
                    <Field label="Email" value={me.data?.email ?? "—"} />
                    <Field label="Staff ID" value={me.data?.staffId ?? "Not set"} />
                    <Field label="Primary role" value={me.data?.primaryRole ?? "—"} />
                  </div>

                  <div className="space-y-1">
                    <p className="text-[12px] font-medium uppercase tracking-wide text-gray-500">
                      Roles
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {(me.data?.roles ?? []).length === 0 ? (
                        <span className="text-[15px] text-gray-900">—</span>
                      ) : (
                        (me.data?.roles ?? []).map((role) => (
                          <span
                            key={role}
                            className="inline-flex items-center rounded-full bg-blue-100 px-3 py-1 text-[12px] font-medium text-blue-900"
                          >
                            {role}
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  <p className="pt-4 border-t border-gray-100 text-[13px] text-gray-500">
                    Your name, email and staff ID are managed by an administrator. Ask them to update
                    these if something is wrong.
                  </p>
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
