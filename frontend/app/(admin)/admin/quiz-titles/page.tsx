"use client";

import * as React from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { BookOpen, Plus, Pencil, Trash2, Upload, Check, X, Loader2 } from "lucide-react";
import { apiClient } from "@/lib/apiClient";
import { useApi } from "@/lib/useApi";
import { ErrorBanner, errMessage, useToast } from "@/components/admin/ui";

interface QuizTitle {
  id: string;
  name: string;
  code: string | null;
  level: string | null;
  questionCount: number;
  examCount: number;
  createdAt: string;
}

export default function QuizTitlesPage() {
  const toast = useToast();
  const subjects = useApi<QuizTitle[]>("/content/subjects");

  const [name, setName] = React.useState("");
  const [code, setCode] = React.useState("");
  const [level, setLevel] = React.useState("");
  const [creating, setCreating] = React.useState(false);

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editCode, setEditCode] = React.useState("");
  const [editLevel, setEditLevel] = React.useState("");
  const [savingId, setSavingId] = React.useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      toast.show("Enter a quiz title first.", "err");
      return;
    }

    setCreating(true);
    try {
      await apiClient("/content/subjects", {
        method: "POST",
        body: JSON.stringify({
          name: trimmed,
          code: code.trim() || undefined,
          level: level.trim() || undefined,
          institution: "Byte Craft",
          category: "OTHER",
        }),
      });
      toast.show(`Created "${trimmed}".`);
      setName("");
      setCode("");
      setLevel("");
      await subjects.reload();
    } catch (err) {
      toast.show(errMessage(err), "err");
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (item: QuizTitle) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditCode(item.code ?? "");
    setEditLevel(item.level ?? "");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName("");
    setEditCode("");
    setEditLevel("");
  };

  const saveEdit = async (id: string) => {
    const trimmed = editName.trim();
    if (!trimmed) {
      toast.show("Quiz title cannot be empty.", "err");
      return;
    }
    setSavingId(id);
    try {
      await apiClient(`/content/subjects/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: trimmed,
          code: editCode.trim() || undefined,
          level: editLevel.trim() || undefined,
        }),
      });
      toast.show("Quiz title updated.");
      cancelEdit();
      await subjects.reload();
    } catch (err) {
      toast.show(errMessage(err), "err");
    } finally {
      setSavingId(null);
    }
  };

  const handleArchive = async (item: QuizTitle) => {
    setSavingId(item.id);
    try {
      await apiClient(`/content/subjects/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: false }),
      });
      toast.show(`Removed "${item.name}".`);
      await subjects.reload();
    } catch (err) {
      toast.show(errMessage(err), "err");
    } finally {
      setSavingId(null);
    }
  };

  const list = subjects.data ?? [];

  return (
    <div className="space-y-6 pb-12 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-[24px] font-semibold text-gray-900 tracking-tight">Quiz titles</h2>
          <p className="text-[14px] text-gray-500 mt-1">
            Create and manage quiz titles. Titles created here appear in the Upload page so you can import questions
            directly into them.
          </p>
        </div>
        <Link href="/admin/import">
          <Button variant="secondary" className="gap-2">
            <Upload size={15} /> Go to Upload
          </Button>
        </Link>
      </div>

      {subjects.error && <ErrorBanner error={subjects.error} onRetry={() => void subjects.reload()} />}

      <Card>
        <form onSubmit={(e) => void handleCreate(e)} className="p-5 space-y-4">
          <div className="flex items-center gap-2 text-[15px] font-semibold text-gray-900">
            <Plus size={16} className="text-blue-600" />
            Add quiz title
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div className="md:col-span-2">
              <label htmlFor="qt-name" className="block text-[13px] font-medium text-gray-700 mb-1.5">
                Quiz title <span className="text-red-500">*</span>
              </label>
              <Input
                id="qt-name"
                placeholder="e.g. Web Development Fundamentals"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div>
              <label htmlFor="qt-code" className="block text-[13px] font-medium text-gray-700 mb-1.5">
                Code (optional)
              </label>
              <Input
                id="qt-code"
                placeholder="e.g. TRN-101"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="qt-level" className="block text-[13px] font-medium text-gray-700 mb-1.5">
                Track / Group (optional)
              </label>
              <Input
                id="qt-level"
                placeholder="e.g. Cohort 1"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" isLoading={creating} disabled={!name.trim()} className="w-full md:w-auto gap-2">
              <Plus size={15} /> Create quiz title
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <div className="p-5 border-b border-gray-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen size={17} className="text-blue-600" />
            <h3 className="text-[15px] font-semibold text-gray-900">Your quiz titles</h3>
            <Badge variant="gray-tint">{list.length}</Badge>
          </div>
        </div>

        {subjects.loading && !subjects.data ? (
          <div className="p-8 flex items-center justify-center gap-2 text-[14px] text-gray-500">
            <Loader2 size={16} className="animate-spin" /> Loading quiz titles...
          </div>
        ) : list.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-[14px] font-medium text-gray-900">No quiz titles yet</p>
            <p className="text-[13px] text-gray-500">
              Add your first quiz title above, then upload questions for it on the Upload page.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-200">
            {list.map((item) => {
              const isEditing = editingId === item.id;
              const isSaving = savingId === item.id;
              return (
                <div
                  key={item.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-gray-50/60"
                >
                  {isEditing ? (
                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <Input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Quiz title"
                      />
                      <Input
                        value={editCode}
                        onChange={(e) => setEditCode(e.target.value)}
                        placeholder="Code (optional)"
                      />
                      <Input
                        value={editLevel}
                        onChange={(e) => setEditLevel(e.target.value)}
                        placeholder="Level (optional)"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-semibold text-gray-900">{item.name}</span>
                        {item.code && <Badge variant="blue-tint">{item.code}</Badge>}
                        {item.level && <Badge variant="gray-tint">{item.level}</Badge>}
                      </div>
                      <p className="text-[12px] text-gray-500">
                        {item.questionCount} question{item.questionCount === 1 ? "" : "s"} · {item.examCount} quiz
                        {item.examCount === 1 ? "" : "zes"}
                      </p>
                    </div>
                  )}

                  <div className="flex items-center gap-2 shrink-0">
                    {isEditing ? (
                      <>
                        <Button
                          size="sm"
                          onClick={() => void saveEdit(item.id)}
                          isLoading={isSaving}
                          className="gap-1"
                        >
                          <Check size={14} /> Save
                        </Button>
                        <Button size="sm" variant="secondary" onClick={cancelEdit} disabled={isSaving}>
                          <X size={14} />
                        </Button>
                      </>
                    ) : (
                      <>
                        <Link href={`/admin/import?subjectId=${item.id}`}>
                          <Button size="sm" variant="secondary" className="gap-1.5">
                            <Upload size={14} /> Upload
                          </Button>
                        </Link>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => startEdit(item)}
                          disabled={isSaving}
                          aria-label={`Edit ${item.name}`}
                        >
                          <Pencil size={14} />
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleArchive(item)}
                          disabled={isSaving}
                          aria-label={`Remove ${item.name}`}
                          className="text-red-600 hover:text-red-700"
                        >
                          <Trash2 size={14} />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
