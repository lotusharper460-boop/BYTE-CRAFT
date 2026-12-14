import { Request, Response } from 'express';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { ownedQuestionWhere } from './questions.controller';

export const getContentCourses = async (_req: Request, res: Response) => {
  // Byte Craft's content router is ADMIN-only and the bank is shared: every
  // active course is available to every administrator.
  const courses = await prisma.course.findMany({
    where: {
      active: true,
    },
    select: {
      id: true,
      code: true,
      title: true,
      units: true,
      level: true,
      defaultSemester: true,
    },
    orderBy: { code: 'asc' },
  });

  res.json({ data: courses });
};

export const getDashboardSummary = async (req: Request, res: Response) => {
  const userId = req.auth!.userId;

  const [courses, subjects, questions, exams] = await Promise.all([
    prisma.course.count({ where: { active: true } }),
    prisma.subject.count({ where: { active: true } }),
    prisma.question.count({ where: ownedQuestionWhere(userId) }),
    prisma.exam.count(),
  ]);

  res.json({
    data: {
      courses,
      subjects,
      questions,
      exams,
    },
  });
};

export const getContentTopics = async (req: Request, res: Response) => {
  const userId = req.auth!.userId;
  const courseId = typeof req.query.courseId === 'string' ? req.query.courseId : undefined;
  const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;

  const topics = await prisma.topic.findMany({
    where: {
      ...(courseId ? { courseId } : subjectId ? { subjectId } : {}),
    },
    include: {
      course: { select: { id: true, code: true, title: true } },
      subject: { select: { id: true, name: true, level: true } },
    },
    orderBy: { name: 'asc' },
  });

  res.json({
    data: topics.map((topic) => ({
      ...topic,
      ownerLabel: topic.course
        ? `${topic.course.code} — ${topic.course.title}`
        : `${topic.subject?.name ?? 'Subject'}${topic.subject?.level ? ` (${topic.subject.level})` : ''}`,
    })),
  });
};

export const listExams = async (req: Request, res: Response) => {
  const audience = req.query.audience;
  const status = req.query.status;

  const exams = await prisma.exam.findMany({
    where: {
      ...(audience === 'PUBLIC' || audience === 'INSTITUTIONAL' ? { audience } : {}),
      ...(typeof status === 'string' && status !== 'ALL'
        ? { status: status as 'DRAFT' | 'IN_MODERATION' | 'APPROVED' | 'LOCKED' | 'ARCHIVED' }
        : {}),
    },
    include: {
      course: { select: { id: true, code: true, title: true, level: true } },
      subject: { select: { id: true, name: true, code: true, level: true, institution: true } },
      sections: { select: { _count: { select: { questions: true } } } },
      sittings: {
        select: {
          id: true,
          startsAt: true,
          endsAt: true,
          status: true,
          venue: true,
          isPublic: true,
          _count: { select: { attempts: true } },
        },
        orderBy: { startsAt: 'desc' },
      },
      _count: { select: { sections: true, sittings: true } },
    },
    orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
  });

  res.json({
    data: exams.map((exam) => {
      const examSettings = ((exam.settings ?? {}) as Record<string, any>);
      const accessCode = (examSettings.accessCode as string | undefined) ?? null;
      const slug = exam.publicSlug || exam.id;
      const isPublic = exam.audience === 'PUBLIC' || exam.sittings.some((s) => s.isPublic);
      const publicLink = isPublic ? `/exam/${slug}` : null;
      const origin = (env.WEB_ORIGIN || '').replace(/\/$/, '');
      const publicUrl = publicLink ? (origin ? `${origin}${publicLink}` : publicLink) : null;
      const latestSitting = exam.sittings[0] ?? null;

      return {
        id: exam.id,
        title: exam.title,
        kind: exam.kind,
        kindLabel: exam.kindLabel,
        audience: exam.audience,
        status: exam.status,
        courseId: exam.courseId,
        subjectId: exam.subjectId,
        course: exam.course,
        subject: exam.subject,
        ownerLabel: exam.course
          ? `${exam.course.code} — ${exam.course.title}`
          : `${exam.subject?.name ?? 'Custom exam'}${exam.subject?.level ? ` (${exam.subject.level})` : ''}`,
        institutionName: exam.institutionName,
        levelLabel: exam.levelLabel,
        examBoard: exam.examBoard,
        durationMin: exam.durationMin,
        passMark: exam.passMark,
        publicSlug: exam.publicSlug,
        publicLink,
        publicUrl,
        accessCode,
        publicOpensAt: exam.publicOpensAt,
        publicClosesAt: exam.publicClosesAt,
        publishedAt: exam.publishedAt,
        settings: exam.settings,
        sitting: latestSitting
          ? {
              id: latestSitting.id,
              startsAt: latestSitting.startsAt,
              endsAt: latestSitting.endsAt,
              status: latestSitting.status,
              venue: latestSitting.venue,
            }
          : null,
        sectionCount: exam._count.sections,
        questionCount: exam.sections.reduce((sum, section) => sum + section._count.questions, 0),
        sittingCount: exam._count.sittings,
        attemptCount: exam.sittings.reduce((sum, sitting) => sum + sitting._count.attempts, 0),
        createdAt: exam.createdAt,
      };
    }),
  });
};
