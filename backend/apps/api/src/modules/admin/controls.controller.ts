import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { Errors } from '../../lib/errors';
import { actorFrom, writeAudit } from '../../lib/audit';
import { uuidParam } from '../../lib/http';

const extendSchema = z.object({
  sittingId: z.string().uuid(),
  minutes: z.coerce.number().int().min(1).max(180),
});

const retakeSchema = z.object({
  sittingId: z.string().uuid(),
  attemptId: z.string().uuid(),
});

const resetSchema = z.object({
  sittingId: z.string().uuid(),
});

function mapSittingStatus(status: string): 'SCHEDULED' | 'LIVE' | 'ENDED' | 'DRAFT' {
  if (status === 'OPEN') return 'LIVE';
  if (status === 'SCHEDULED') return 'SCHEDULED';
  if (status === 'CLOSED' || status === 'CANCELLED') return 'ENDED';
  return 'DRAFT';
}

/**
 * GET /api/v1/admin/controls
 * Lists quiz sittings with live status, counts, and retake metadata directly from Postgres.
 */
export const listQuizControls = async (_req: Request, res: Response) => {
  const sittings = await prisma.sitting.findMany({
    where: { status: { not: 'CANCELLED' } },
    include: {
      exam: {
        select: {
          id: true,
          title: true,
          kind: true,
          audience: true,
          settings: true,
        },
      },
      _count: {
        select: {
          students: true,
          attempts: true,
        },
      },
    },
    orderBy: [{ startsAt: 'desc' }],
  });

  const data = sittings.map((s) => {
    const settings = (s.exam.settings ?? {}) as Record<string, unknown>;
    return {
      id: s.id,
      title: s.exam.title,
      kind: s.exam.kind,
      status: mapSittingStatus(s.status),
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      venue: s.venue ?? 'Online',
      registered: s._count.students,
      attempts: s._count.attempts,
      openForRetakes: Boolean(settings.allowRetake),
      isPublic: s.isPublic || s.exam.audience === 'PUBLIC',
    };
  });

  res.json({ data });
};

/**
 * GET /api/v1/admin/controls/:id/attempts
 * Lists all attempts in a sitting so an admin can grant a retake to any participant.
 */
export const listControlAttempts = async (req: Request, res: Response) => {
  const sittingId = uuidParam(req);

  const sitting = await prisma.sitting.findUnique({
    where: { id: sittingId },
    select: { id: true },
  });
  if (!sitting) throw Errors.notFound('Quiz window');

  const attempts = await prisma.attempt.findMany({
    where: { sittingId },
    select: {
      id: true,
      status: true,
      attemptNo: true,
      student: { select: { id: true, names: true, email: true } },
      results: {
        where: { isCurrent: true },
        select: { percent: true },
        take: 1,
      },
    },
    orderBy: [{ createdAt: 'desc' }],
  });

  res.json({
    data: attempts.map((a) => ({
      id: a.id,
      status: a.status,
      attemptNo: a.attemptNo,
      user: { names: a.student.names || a.student.email || 'Member' },
      score: a.results[0] ? Number(a.results[0].percent) : null,
    })),
  });
};

/**
 * POST /api/v1/admin/controls/extend
 * Extends the sitting's closing time and adds extraMinutes/deadlineAt to active attempts.
 */
export const extendQuizWindow = async (req: Request, res: Response) => {
  const body = extendSchema.parse(req.body);
  const actor = actorFrom(req, res);

  const sitting = await prisma.sitting.findUnique({
    where: { id: body.sittingId },
    select: { id: true, endsAt: true, status: true },
  });
  if (!sitting) throw Errors.notFound('Quiz window');
  if (sitting.status === 'CANCELLED') {
    throw Errors.conflict('SITTING_CANCELLED', 'Cannot extend a cancelled quiz window.');
  }

  const deltaMs = body.minutes * 60_000;
  const newEndsAt = new Date(Math.max(sitting.endsAt.getTime(), Date.now()) + deltaMs);

  const updated = await prisma.$transaction(async (tx) => {
    const nextSitting = await tx.sitting.update({
      where: { id: sitting.id },
      data: { endsAt: newEndsAt },
      select: { id: true, endsAt: true },
    });

    const activeAttempts = await tx.attempt.findMany({
      where: { sittingId: sitting.id, status: { in: ['IN_PROGRESS', 'PAUSED'] } },
      select: { id: true, extraMinutes: true, deadlineAt: true },
    });

    for (const attempt of activeAttempts) {
      await tx.attempt.update({
        where: { id: attempt.id },
        data: {
          extraMinutes: attempt.extraMinutes + body.minutes,
          ...(attempt.deadlineAt
            ? { deadlineAt: new Date(attempt.deadlineAt.getTime() + deltaMs) }
            : {}),
        },
      });
    }

    await writeAudit(tx, actor, {
      action: 'controls.extend',
      targetType: 'Sitting',
      targetId: sitting.id,
      before: { endsAt: sitting.endsAt },
      after: { endsAt: newEndsAt, minutes: body.minutes, activeAttemptsUpdated: activeAttempts.length },
    });

    return { nextSitting, updatedAttempts: activeAttempts.length };
  });

  res.json({
    data: {
      sittingId: updated.nextSitting.id,
      endsAt: updated.nextSitting.endsAt.toISOString(),
      updatedAttempts: updated.updatedAttempts,
    },
  });
};

/**
 * POST /api/v1/admin/controls/retake
 * Clears the selected attempt (and its dependent rows) in a transaction so the
 * member can take a fresh attempt cleanly on their next sign-in.
 */
export const grantQuizRetake = async (req: Request, res: Response) => {
  const body = retakeSchema.parse(req.body);
  const actor = actorFrom(req, res);

  const attempt = await prisma.attempt.findFirst({
    where: { id: body.attemptId, sittingId: body.sittingId },
    select: {
      id: true,
      studentId: true,
      status: true,
      student: { select: { names: true, email: true } },
    },
  });
  if (!attempt) throw Errors.notFound('Attempt');

  await prisma.$transaction(async (tx) => {
    await tx.result.deleteMany({ where: { attemptId: attempt.id } });
    await tx.answerEvent.deleteMany({ where: { attemptId: attempt.id } });
    await tx.answer.deleteMany({ where: { attemptId: attempt.id } });
    await tx.attemptQuestion.deleteMany({ where: { attemptId: attempt.id } });
    await tx.attemptEvent.deleteMany({ where: { attemptId: attempt.id } });
    await tx.flag.deleteMany({ where: { attemptId: attempt.id } });
    await tx.intervention.deleteMany({ where: { attemptId: attempt.id } });
    await tx.attempt.delete({ where: { id: attempt.id } });

    await writeAudit(tx, actor, {
      action: 'controls.retake',
      targetType: 'Attempt',
      targetId: attempt.id,
      before: { sittingId: body.sittingId, studentId: attempt.studentId, status: attempt.status },
      after: { retakeGranted: true },
    });
  });

  const who = attempt.student.names || attempt.student.email || 'The member';
  res.json({
    data: {
      message: `Retake granted — ${who} can start a fresh attempt now.`,
    },
  });
};

/**
 * POST /api/v1/admin/controls/reset
 * Unlocks device/session locks and unpauses active attempts for a quiz window.
 */
export const resetQuizWindow = async (req: Request, res: Response) => {
  const body = resetSchema.parse(req.body);
  const actor = actorFrom(req, res);

  const sitting = await prisma.sitting.findUnique({
    where: { id: body.sittingId },
    select: { id: true },
  });
  if (!sitting) throw Errors.notFound('Quiz window');

  const count = await prisma.$transaction(async (tx) => {
    const active = await tx.attempt.updateMany({
      where: { sittingId: sitting.id, status: { in: ['IN_PROGRESS', 'PAUSED'] } },
      data: {
        status: 'IN_PROGRESS',
        pausedAt: null,
        sessionId: null,
        deviceHash: null,
      },
    });

    await writeAudit(tx, actor, {
      action: 'controls.reset',
      targetType: 'Sitting',
      targetId: sitting.id,
      after: { resetAttempts: active.count },
    });

    return active.count;
  });

  res.json({
    data: {
      sittingId: sitting.id,
      resetAttempts: count,
    },
  });
};
