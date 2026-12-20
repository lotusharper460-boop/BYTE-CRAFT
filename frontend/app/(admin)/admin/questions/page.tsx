"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Search, Plus, Upload, MoreHorizontal, Image as ImageIcon, CheckCircle2, Loader2, Sparkles, X, Trash2, Edit, Eye,
} from "lucide-react";
import { useApi, useDebounced, type PageMeta } from "@/lib/useApi";
import { mediaSrc, apiClient } from "@/lib/apiClient";
import { ConfirmModal, ErrorBanner, Pagination, selectCls, useToast } from "@/components/admin/ui";
import { MathText, cleanQuestionStem } from "@/components/question/math-text";
import { DiagramRenderer, extractSvgFromText } from "@/components/question/diagram-renderer";

interface Course {
  id: string;
  code: string;
  title: string;
}

interface Subject {
  id: string;
  name: string;
  level: string | null;
  institution: string | null;
}

interface MediaView {
  id: string;
  url: string;
  mime: string;
  altText: string;
}

interface QuestionVersion {
  id: string;
  stem: { text?: string } | null;
  stemMedia: MediaView | null;
  stemMediaUrl: string | null;
  difficulty: string;
  marks: string;
  status: string;
  answerSource: string;
  explanation: string | null;
  topic: { id: string; name: string } | null;
  options: {
    id: string;
    position: number;
    isCorrect: boolean;
    body?: { text?: string } | null;
    mediaUrl?: string | null;
  }[];
}

interface QuestionRow {
  id: string;
  courseId: string | null;
  subjectId: string | null;
  course: { id: string; code: string; title: string } | null;
  subject: { id: string; name: string; level: string | null } | null;
  ownerLabel: string;
  answerFormat: string;
  version: QuestionVersion | null;
}

const DIFFICULTY_VARIANT: Record<string, "danger" | "blue-tint" | "success" | "gray-tint"> = {
  HARD: "danger",
  MEDIUM: "blue-tint",
  EASY: "success",
};

const STATUS_VARIANT: Record<string, "success" | "warning" | "gray-tint" | "danger"> = {
  APPROVED: "success",
  LOCKED: "success",
  DRAFT: "gray-tint",
  PENDING: "warning",
  RETURNED: "warning",
  RETIRED: "danger",
};

const ANSWER_SOURCE: Record<string, string> = {
  SOURCE: "Source",
  AUTHOR: "Author",
  AI_SUGGESTED: "AI suggested",
  AI_GENERATED: "AI generated",
};

export default function QuestionBank() {
  const router = useRouter();
  const toast = useToast();
  const [search, setSearch] = React.useState("");
  const [scope, setScope] = React.useState("");
  const [difficulty, setDifficulty] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [approvingAll, setApprovingAll] = React.useState(false);
  const [togglingId, setTogglingId] = React.useState<string | null>(null);
  const [deletingQuestion, setDeletingQuestion] = React.useState<QuestionRow | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);
  const [bulkDeleting, setBulkDeleting] = React.useState(false);
  const [previewingRow, setPreviewingRow] = React.useState<QuestionRow | null>(null);
  const debounced = useDebounced(search, 300);

  const courses = useApi<Course[]>("/content/courses");
  const subjects = useApi<Subject[]>("/content/subjects");

  const scopeType = scope.startsWith("course:")
    ? "course"
    : scope.startsWith("subject:")
      ? "subject"
      : null;
  const scopeId = scope.split(":")[1] ?? "";

  const query = new URLSearchParams({ page: String(page), pageSize: "15" });
  if (debounced.trim()) query.set("search", debounced.trim());
  if (scopeType && scopeId) query.set(scopeType === "course" ? "courseId" : "subjectId", scopeId);
  if (difficulty) query.set("difficulty", difficulty);
  if (status) query.set("status", status);

  const { data, meta, error, loading, reload } = useApi<QuestionRow[], PageMeta>(
    `/content/questions?${query.toString()}`,
  );
  const rows = data ?? [];

  const hasFilters = !!(search || scope || difficulty || status);

  const handleToggleStatus = async (row: QuestionRow) => {
    if (togglingId) return;
    const currentStatus = row.version?.status;
    const nextStatus = currentStatus === "APPROVED" ? "DRAFT" : "APPROVED";
    setTogglingId(row.id);
    try {
      await apiClient(`/content/questions/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      toast.show(nextStatus === "APPROVED" ? "Question approved." : "Question saved as draft.");
      await reload();
    } catch (e: any) {
      toast.show(e?.message ?? "Failed to update question status.", "err");
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteQuestion = async () => {
    if (!deletingQuestion) return;
    setIsDeleting(true);
    try {
      await apiClient(`/content/questions/${deletingQuestion.id}`, { method: "DELETE" });
      toast.show("Question deleted successfully.");
      setDeletingQuestion(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deletingQuestion.id);
        return next;
      });
      await reload();
    } catch (e: any) {
      toast.show(e?.message ?? "Failed to delete question.", "err");
    } finally {
      setIsDeleting(false);
    }
  };

  const allOnPageSelected = rows.length > 0 && rows.every((r) => selectedIds.has(r.id));
  const someOnPageSelected = rows.some((r) => selectedIds.has(r.id));

  const toggleSelectAllOnPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        for (const r of rows) next.delete(r.id);
      } else {
        for (const r of rows) next.add(r.id);
      }
      return next;
    });
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkDelete = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0 || bulkDeleting) return;
    setBulkDeleting(true);
    try {
      const res = await apiClient<{ data: { deleted: number; skippedInUse: number } }>(
        "/content/questions/bulk-delete",
        {
          method: "POST",
          body: JSON.stringify({ questionIds: ids }),
        },
      );
      const { deleted, skippedInUse } = res.data;
      if (skippedInUse > 0) {
        toast.show(
          `Deleted ${deleted} question(s). ${skippedInUse} skipped because they are used in candidate attempts.`,
        );
      } else {
        toast.show(`Deleted ${deleted} question${deleted === 1 ? "" : "s"}.`);
      }
      setSelectedIds(new Set());
      setBulkDeleteOpen(false);
      await reload();
    } catch (e: any) {
      toast.show(e?.message ?? "Failed to delete selected questions.", "err");
    } finally {
      setBulkDeleting(false);
    }
  };

  return (
    <>
      {toast.node}
      <div className="space-y-6 pb-12 flex flex-col h-full">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-[24px] font-semibold text-gray-900 tracking-tight">Question bank</h2>
            <p className="text-[14px] text-gray-500 mt-1">
              Questions and photos you have added. Everything you save is available to quizzes immediately.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Button variant="secondary" onClick={() => router.push("/admin/import")}>
              <Upload className="mr-2" size={17} /> Upload
            </Button>
            <Button onClick={() => router.push("/admin/questions/new")}>
              <Plus className="mr-2" size={18} /> Add question
            </Button>
          </div>
        </div>

      {(error || courses.error || subjects.error) && (
        <ErrorBanner
          error={(error ?? courses.error ?? subjects.error)!}
          onRetry={() => {
            void reload();
            void courses.reload();
            void subjects.reload();
          }}
        />
      )}

      <Card className="flex flex-col">
        <div className="p-4 border-b border-gray-100 flex flex-wrap gap-3 bg-gray-50/50">
          <select
            className={`${selectCls} !w-auto min-w-[220px] h-9 text-[13px]`}
            value={scope}
            onChange={(e) => {
              setScope(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All quiz titles</option>
            {(subjects.data ?? []).map((subject) => (
              <option key={subject.id} value={`subject:${subject.id}`}>
                {subject.name}
                {subject.level ? ` (${subject.level})` : ""}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <Input
              placeholder="Search question text..."
              className="pl-10 h-9"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <select
            className={`${selectCls} !w-auto h-9 text-[13px]`}
            value={difficulty}
            onChange={(e) => {
              setDifficulty(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All difficulties</option>
            <option value="EASY">Easy</option>
            <option value="MEDIUM">Medium</option>
            <option value="HARD">Hard</option>
          </select>

          <select
            className={`${selectCls} !w-auto h-9 text-[13px]`}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="APPROVED">Approved</option>
            <option value="DRAFT">Draft</option>
            <option value="RETIRED">Retired</option>
          </select>

          {hasFilters && (
            <button
              onClick={() => {
                setSearch("");
                setScope("");
                setDifficulty("");
                setStatus("");
                setPage(1);
              }}
              className="text-[13px] flex items-center text-blue-600 hover:text-blue-800 font-medium px-2 py-2"
            >
              Clear filters <X size={14} className="ml-1" />
            </button>
          )}
        </div>

          {selectedIds.size > 0 && (
            <div className="px-4 py-2.5 border-b border-blue-200 bg-blue-50/70 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-[13px] font-medium text-blue-950">
                <span>{selectedIds.size} selected</span>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-blue-700 hover:text-blue-900 underline text-[12px] cursor-pointer"
                >
                  Clear selection
                </button>
              </div>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setBulkDeleteOpen(true)}
                className="gap-1.5"
              >
                <Trash2 size={14} /> Delete selected ({selectedIds.size})
              </Button>
            </div>
          )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white border-b border-gray-200">
                <th className="px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all questions on this page"
                    checked={allOnPageSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = !allOnPageSelected && someOnPageSelected;
                    }}
                    onChange={toggleSelectAllOnPage}
                    disabled={rows.length === 0}
                    className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                </th>
                <th className="px-4 py-3 text-[12px] font-semibold text-gray-500 uppercase w-14"></th>
                <th className="px-4 py-3 text-[12px] font-semibold text-gray-500 uppercase">Question</th>
                <th className="px-4 py-3 text-[12px] font-semibold text-gray-500 uppercase">Quiz title</th>
                <th className="px-4 py-3 text-[12px] font-semibold text-gray-500 uppercase">Topic</th>
                <th className="px-4 py-3 text-[12px] font-semibold text-gray-500 uppercase">Difficulty</th>
                <th className="px-4 py-3 text-[12px] font-semibold text-gray-500 uppercase">Marks</th>
                <th className="px-4 py-3 text-[12px] font-semibold text-gray-500 uppercase">Status</th>
                <th className="px-4 py-3 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && !rows.length ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-[14px] text-gray-500">
                    <Loader2 size={18} className="animate-spin inline mr-2" /> Loading questions...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center">
                    <p className="text-[14px] text-gray-500">
                      {hasFilters ? "No questions match these filters." : "No questions yet."}
                    </p>
                    {!hasFilters && (
                      <div className="mt-4 flex justify-center gap-2">
                        <Button variant="secondary" onClick={() => router.push("/admin/import")}>
                          <Upload size={16} className="mr-2" /> Upload
                        </Button>
                        <Button onClick={() => router.push("/admin/questions/new")}>
                          <Plus size={16} className="mr-2" /> Add question
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const version = row.version;
                  const rawStem = version?.stem?.text ?? "";
                  const { cleanText: stem, svgMarkup } = extractSvgFromText(rawStem);
                  const thumb = version?.stemMediaUrl ?? null;
                  const hasOptions = (version?.options.length ?? 0) >= 2;
                  return (
                    <tr
                      key={row.id}
                      className={`hover:bg-blue-50/50 transition-colors group ${
                        selectedIds.has(row.id) ? "bg-blue-50/40" : ""
                      }`}
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select question ${cleanQuestionStem(stem).slice(0, 40)}`}
                          checked={selectedIds.has(row.id)}
                          onChange={() => toggleSelectOne(row.id)}
                          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3">
                        {thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={mediaSrc(thumb) ?? ""}
                            alt={version?.stemMedia?.altText ?? "Question figure"}
                            className="h-10 w-10 rounded border border-gray-200 bg-gray-50 object-cover cursor-pointer hover:ring-2 hover:ring-blue-400"
                            onClick={() => setPreviewingRow(row)}
                            title="Click to preview figure"
                          />
                        ) : svgMarkup ? (
                          <div
                            className="h-10 w-10 rounded border border-blue-200 bg-white p-0.5 overflow-hidden flex items-center justify-center [&_svg]:max-h-full [&_svg]:max-w-full [&_svg]:w-auto [&_svg]:h-auto shadow-2xs cursor-pointer hover:ring-2 hover:ring-blue-400 group-hover:border-blue-400"
                            title="Click to preview vector diagram"
                            onClick={() => setPreviewingRow(row)}
                            dangerouslySetInnerHTML={{ __html: svgMarkup }}
                          />
                        ) : (
                          <div className="h-10 w-10 rounded border border-gray-200 bg-gray-50 flex items-center justify-center text-gray-400">
                            <ImageIcon size={15} />
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[14px] text-gray-900 max-w-md">
                        <Link href={`/admin/questions/${row.id}`} className="group-hover:text-blue-700">
                          <span className="line-clamp-2">
                            <MathText text={cleanQuestionStem(stem) || "Untitled question"} />
                          </span>
                        </Link>
                        <div className="flex items-center gap-2 mt-1">
                          {svgMarkup && (
                            <span className="text-[11px] font-medium text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                              Diagram
                            </span>
                          )}
                          {version?.answerSource && version.answerSource !== "AUTHOR" && (
                            <span className="text-[11px] text-gray-500 inline-flex items-center gap-1">
                              <Sparkles size={11} />
                              {ANSWER_SOURCE[version.answerSource] ?? version.answerSource}
                            </span>
                          )}
                          {version && !hasOptions && (
                            <span className="text-[11px] text-amber-700">needs options</span>
                          )}
                          {version?.status === "DRAFT" && (
                            <span className="text-[11px] text-gray-500">not in exams yet</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[13px] text-gray-600 max-w-[180px] truncate">
                        {row.ownerLabel}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex px-2 py-0.5 rounded bg-gray-100 text-gray-700 text-[12px] font-medium truncate max-w-[120px]">
                          {version?.topic?.name ?? "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={DIFFICULTY_VARIANT[version?.difficulty ?? ""] ?? "gray-tint"}>
                          {(version?.difficulty ?? "—").toLowerCase()}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-[13px] text-gray-700 font-mono">{version?.marks ?? "—"}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Badge variant={STATUS_VARIANT[version?.status ?? ""] ?? "gray-tint"}>
                            {(version?.status ?? "—").toLowerCase()}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => setPreviewingRow(row)}
                            className="text-gray-400 hover:text-blue-700 rounded p-1 cursor-pointer transition-colors"
                            title="Quick preview question"
                          >
                            <Eye size={16} />
                          </button>
                          <button
                            onClick={() => router.push(`/admin/questions/${row.id}`)}
                            className="text-gray-400 hover:text-blue-700 rounded p-1 cursor-pointer transition-colors"
                            title="Edit question"
                          >
                            <Edit size={16} />
                          </button>
                          <button
                            onClick={() => setDeletingQuestion(row)}
                            className="text-gray-400 hover:text-rose-600 rounded p-1 cursor-pointer transition-colors"
                            title="Delete question"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {meta && meta.total > 0 && (
          <Pagination
            page={meta.page}
            totalPages={meta.totalPages}
            total={meta.total}
            pageSize={meta.pageSize}
            onPage={setPage}
          />
        )}
      </Card>

      <div className="flex items-center gap-2 text-[12px] text-gray-500">
        <CheckCircle2 size={14} />
        <span>A question must have at least two options and one correct answer before it can be used in a quiz.</span>
      </div>

      {deletingQuestion && (
        <ConfirmModal
          title="Delete question"
          body="Are you sure you want to delete this question? This will remove it from the question bank. If it is already bound to active candidate quiz attempts, deletion will be blocked."
          confirmLabel="Delete question"
          danger
          onConfirm={handleDeleteQuestion}
          onClose={() => setDeletingQuestion(null)}
        />
      )}

      {bulkDeleteOpen && (
        <ConfirmModal
          title={`Delete ${selectedIds.size} question${selectedIds.size === 1 ? "" : "s"}`}
          body={`Are you sure you want to delete ${selectedIds.size} selected question${selectedIds.size === 1 ? "" : "s"}? Questions already used in candidate quiz attempts will be skipped.`}
          confirmLabel={bulkDeleting ? "Deleting..." : `Delete ${selectedIds.size} selected`}
          danger
          onConfirm={handleBulkDelete}
          onClose={() => {
            if (!bulkDeleting) setBulkDeleteOpen(false);
          }}
        />
      )}

      {previewingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-6 py-4 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between gap-3 bg-transparent">
              <div className="flex items-center gap-2">
                <Badge variant={DIFFICULTY_VARIANT[previewingRow.version?.difficulty ?? ""] ?? "gray-tint"}>
                  {(previewingRow.version?.difficulty ?? "medium").toLowerCase()}
                </Badge>
                <Badge variant={STATUS_VARIANT[previewingRow.version?.status ?? ""] ?? "gray-tint"}>
                  {(previewingRow.version?.status ?? "draft").toLowerCase()}
                </Badge>
                <span className="text-[12px] text-gray-500 font-mono">
                  {previewingRow.version?.marks ?? 1} mark(s)
                </span>
              </div>
              <button
                onClick={() => setPreviewingRow(null)}
                className="text-gray-400 hover:text-gray-700 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg p-1.5 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              <div className="text-[15px] text-gray-900 leading-relaxed font-medium">
                <DiagramRenderer
                  text={previewingRow.version?.stem?.text ?? ""}
                  mediaUrl={previewingRow.version?.stemMediaUrl}
                />
              </div>

              {previewingRow.version?.options && previewingRow.version.options.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[12px] font-semibold text-gray-500 uppercase tracking-wider">
                    Answer Options
                  </p>
                  {previewingRow.version.options.map((opt, idx) => (
                    <div
                      key={opt.id}
                      className={`p-3 rounded-xl border flex items-start gap-3 text-[14px] ${
                        opt.isCorrect
                          ? "border-emerald-200 bg-emerald-50/70 text-emerald-950 font-medium"
                          : "border-gray-200 bg-white text-gray-800"
                      }`}
                    >
                      <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[12px] font-bold ${
                        opt.isCorrect
                          ? "bg-emerald-600 text-white"
                          : "bg-gray-100 text-gray-600"
                      }`}>
                        {String.fromCharCode(65 + idx)}
                      </span>
                      <div className="flex-1">
                        <MathText text={opt.body?.text || (opt as any).text || "Option"} />
                      </div>
                      {opt.isCorrect && (
                        <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full shrink-0">
                          Correct
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {previewingRow.version?.explanation && (
                <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-4">
                  <p className="text-[11px] font-bold text-blue-900 uppercase tracking-wider mb-1">
                    Verified Explanation
                  </p>
                  <p className="text-[13px] text-blue-950 leading-relaxed">
                    {previewingRow.version.explanation}
                  </p>
                </div>
              )}
            </div>

            <div data-modal-footer className="px-6 py-4 border-t border-gray-100 dark:border-slate-800 bg-transparent flex items-center justify-between gap-3">
              <span className="text-[12px] text-gray-500 truncate max-w-xs">
                {previewingRow.ownerLabel} · {previewingRow.version?.topic?.name ?? "General"}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => router.push(`/admin/questions/${previewingRow.id}`)}
                >
                  <Edit size={14} className="mr-1.5" /> Edit in editor
                </Button>
                <Button size="sm" onClick={() => setPreviewingRow(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
    </>
  );
}
