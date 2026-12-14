import { Request, Response } from 'express';
import { prisma } from '../../lib/prisma';
import { Errors } from '../../lib/errors';
import { actorFrom, writeAudit } from '../../lib/audit';
import { uuidParam, sendCsv, toCsv } from '../../lib/http';
import { buildAttemptScriptPayload } from '../admin/results.controller';

async function verifyExamAccess(examId: string, _userId: string) {
  // Every route here sits behind requireRole('ADMIN'); the exam bank is
  // shared, so existence is the only check.
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      course: { select: { code: true, title: true } },
      subject: { select: { name: true, code: true, createdBy: true } },
    },
  });

  if (!exam) throw Errors.notFound('Exam');
  return exam;
}

const formatDuration = (start?: Date | null, end?: Date | null) => {
  if (!start || !end) return 'N/A';
  const diffMs = Math.max(0, end.getTime() - start.getTime());
  const mins = Math.floor(diffMs / 60000);
  const secs = Math.floor((diffMs % 60000) / 1000);
  return `${mins}m ${secs}s`;
};

const resultInclude = {
  attempt: {
    select: {
      startedAt: true,
      submittedAt: true,
      student: { select: { names: true, candidateCode: true } },
    },
  },
} as const;

// --- 1. Results dashboard ---
export const getExamResults = async (req: Request, res: Response) => {
  const examId = uuidParam(req);
  const actor = actorFrom(req, res);
  const exam = await verifyExamAccess(examId, actor.actorId);
  // The author sets a pass mark per exam; fall back to 40% when they have not.
  const passMark = exam.passMark != null ? Number(exam.passMark) : 40;

  // One query; every figure below is derived from the same rows
  const rows = await prisma.result.findMany({
    where: { isCurrent: true, attempt: { sitting: { examId } } },
    include: resultInclude,
    orderBy: { percent: 'desc' },
  });

  const distribution = [
    { range: '0-39', count: 0, label: 'F' },
    { range: '40-44', count: 0, label: 'E' },
    { range: '45-49', count: 0, label: 'D' },
    { range: '50-59', count: 0, label: 'C' },
    { range: '60-69', count: 0, label: 'B' },
    { range: '70-100', count: 0, label: 'A' },
  ];

  let sum = 0;
  let passCount = 0;

  const students = rows.map((r) => {
    const percent = Math.max(0, Math.min(100, Number(r.percent) || 0));
    sum += percent;
    if (percent >= passMark) passCount++;

    if (percent >= 70) distribution[5].count++;
    else if (percent >= 60) distribution[4].count++;
    else if (percent >= 50) distribution[3].count++;
    else if (percent >= 45) distribution[2].count++;
    else if (percent >= 40) distribution[1].count++;
    else distribution[0].count++;

    const rawScore = Number(r.rawScore);
    const maxScore = Number(r.maxScore);

    return {
      id: r.id,
      attemptId: r.attemptId,
      candidate: r.attempt.student?.candidateCode || 'Unknown',
      name: r.attempt.student?.names || 'Candidate',
      rawScore,
      maxScore,
      score: percent,
      percent,
      grade: r.grade,
      time: formatDuration(r.attempt.startedAt, r.attempt.submittedAt),
    };
  });

  const total = rows.length;

  res.json({
    data: {
      summary: {
        totalStudents: total,
        averageScore: (total ? sum / total : 0).toFixed(1),
        passRate: (total ? (passCount / total) * 100 : 0).toFixed(1),
      },
      distribution,
      students,
    },
  });
};

// --- 2. CSV export ---
export const exportExamResultsCsv = async (req: Request, res: Response) => {
  const examId = uuidParam(req);
  const actor = actorFrom(req, res);
  const exam = await verifyExamAccess(examId, actor.actorId);

  const rawResults = await prisma.result.findMany({
    where: { isCurrent: true, attempt: { sitting: { examId } } },
    include: resultInclude,
    orderBy: { attempt: { student: { candidateCode: 'asc' } } },
  });

  const rows = rawResults.map((r) => [
    r.attempt.student?.candidateCode || 'Unknown',
    r.attempt.student?.names || 'Candidate',
    Number(r.rawScore).toString(),
    Number(r.maxScore).toString(),
    Number(r.percent).toFixed(1) + '%',
    r.grade,
    formatDuration(r.attempt.startedAt, r.attempt.submittedAt),
  ]);

  await prisma.$transaction((tx) =>
    writeAudit(tx, actor, {
      action: 'exam.export_results',
      targetType: 'Exam',
      targetId: examId,
      after: { count: rows.length },
    }),
  );

  const label = exam.course?.code ?? exam.subject?.code ?? exam.subject?.name ?? exam.title;
  const filename = `${label.replace(/\s+/g, '_')}_Results_${new Date().toISOString().slice(0, 10)}.csv`;
  sendCsv(
    res,
    filename,
    toCsv(['Candidate Code', 'Candidate Name', 'Raw Score', 'Total Mark', 'Percentage', 'Grade', 'Time Taken'], rows),
  );
};

// --- 3. Script inspection (Read-Only) ---
export const getContentAttemptScript = async (req: Request, res: Response) => {
  const attemptId = req.params.attemptId ? uuidParam(req, 'attemptId') : uuidParam(req);
  const actor = actorFrom(req, res);

  const attempt = await prisma.attempt.findUnique({
    where: { id: attemptId },
    select: {
      sitting: {
        select: { examId: true },
      },
    },
  });

  if (!attempt) throw Errors.notFound('Attempt');

  // Administrators can only inspect scripts for exams in the shared bank.
  await verifyExamAccess(attempt.sitting.examId, actor.actorId);

  // Return the student's question-by-question breakdown. Reviewers CANNOT alter results.
  const script = await buildAttemptScriptPayload(attemptId);
  res.json({ data: script });
};
