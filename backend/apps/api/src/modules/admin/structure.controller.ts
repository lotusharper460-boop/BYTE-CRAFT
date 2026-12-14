import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { Errors } from '../../lib/errors';
import { actorFrom, writeAudit, Tx } from '../../lib/audit';
import { blankToNull, orConflict, uuidParam } from '../../lib/http';

const code = z.string().trim().min(1).max(20).transform((s) => s.toUpperCase().replace(/\s+/g, ''));
const courseCode = z.string().trim().min(2).max(20).transform((s) => s.toUpperCase().replace(/\s+/g, ' '));
const name = z.string().trim().min(2).max(120);
const person = z.preprocess(blankToNull, z.string().trim().max(120).nullable().optional());
const levelsFor = (years: number) => Array.from({ length: years }, (_, i) => (i + 1) * 100);

// ---------- tree ----------
export const getStructure = async (_req: Request, res: Response) => {
  const tracks = await prisma.track.findMany({
    orderBy: { name: 'asc' },
    include: {
      modules: {
        orderBy: { name: 'asc' },
        include: {
          programmes: { orderBy: { name: 'asc' } },
          _count: { select: { courses: true, members: true } },
        },
      },
    },
  });

  res.json({
    data: tracks.map((f) => ({
      id: f.id,
      code: f.code,
      name: f.name,
      lead: f.lead,
      active: f.active,
      modules: f.modules.map((d) => ({
        id: d.id,
        code: d.code,
        name: d.name,
        leadName: d.leadName,
        trackId: d.trackId,
        active: d.active,
        courseCount: d._count.courses,
        userCount: d._count.members,
        programmes: d.programmes.map((p) => ({
          id: p.id,
          code: p.code,
          name: p.name,
          award: p.award,
          durationYears: p.durationYears,
          active: p.active,
          levels: levelsFor(p.durationYears),
        })),
      })),
    })),
  });
};

// ---------- track ----------
const trackCreate = z.object({ code, name, lead: person });
// `active` is only settable after creation: archiving is a deliberate action on
// an existing record, never a property of a brand-new one.
const trackUpdate = trackCreate.partial().extend({ active: z.boolean().optional() });

export const createTrack = async (req: Request, res: Response) => {
  const body = trackCreate.parse(req.body);
  const actor = actorFrom(req, res);

  const f = await orConflict('A track with that code already exists.', () =>
    prisma.$transaction(async (tx) => {
      const created = await tx.track.create({
        data: {
          code: body.code,
          name: body.name,
          lead: body.lead ?? null,
        },
      });
      await writeAudit(tx, actor, {
        action: 'track.create',
        targetType: 'Track',
        targetId: created.id,
        after: { code: created.code, name: created.name, lead: created.lead },
      });
      return created;
    }),
  );

  res.status(201).json({ data: f });
};

export const updateTrack = async (req: Request, res: Response) => {
  const id = uuidParam(req);
  const body = trackUpdate.parse(req.body);
  const before = await prisma.track.findUnique({ where: { id } });
  if (!before) throw Errors.notFound('Track');

  const actor = actorFrom(req, res);

  const f = await orConflict('A track with that code already exists.', () =>
    prisma.$transaction(async (tx) => {
      const u = await tx.track.update({ where: { id }, data: body });
      await writeAudit(tx, actor, {
        action: 'track.update',
        targetType: 'Track',
        targetId: id,
        before: { code: before.code, name: before.name, lead: before.lead, active: before.active },
        after: { code: u.code, name: u.name, lead: u.lead, active: u.active },
      });
      return u;
    }),
  );

  res.json({ data: f });
};

export const deleteTrack = async (req: Request, res: Response) => {
  const id = uuidParam(req);
  const f = await prisma.track.findUnique({
    where: { id },
    include: { _count: { select: { modules: true } } },
  });
  if (!f) throw Errors.notFound('Track');
  if (f._count.modules) {
    throw Errors.conflict('IN_USE', 'Remove or move this trackâ€™s modules first, or archive the track.');
  }

  const actor = actorFrom(req, res);

  await prisma.$transaction(async (tx) => {
    await tx.track.delete({ where: { id } });
    await writeAudit(tx, actor, {
      action: 'track.delete',
      targetType: 'Track',
      targetId: id,
      before: { code: f.code, name: f.name },
    });
  });

  res.status(204).end();
};

// ---------- module ----------
const deptCreate = z.object({
  trackId: z.uuid(),
  code,
  name,
  leadName: person,
});
const deptUpdate = deptCreate.partial().extend({ active: z.boolean().optional() });

export const createModule = async (req: Request, res: Response) => {
  const body = deptCreate.parse(req.body);
  const track = await prisma.track.findUnique({
    where: { id: body.trackId },
    select: { id: true, active: true },
  });
  if (!track) throw Errors.notFound('Track');
  if (!track.active) {
    throw Errors.conflict('ARCHIVED', 'Restore this track before adding modules.');
  }

  const actor = actorFrom(req, res);

  const d = await orConflict('That module code already exists in this track.', () =>
    prisma.$transaction(async (tx) => {
      const created = await tx.module.create({
        data: {
          trackId: body.trackId,
          code: body.code,
          name: body.name,
          leadName: body.leadName ?? null,
        },
      });
      await writeAudit(tx, actor, {
        action: 'module.create',
        targetType: 'Module',
        targetId: created.id,
        after: { code: created.code, name: created.name, leadName: created.leadName },
      });
      return created;
    }),
  );

  res.status(201).json({ data: d });
};

export const updateModule = async (req: Request, res: Response) => {
  const id = uuidParam(req);
  const body = deptUpdate.parse(req.body);
  const before = await prisma.module.findUnique({ where: { id } });
  if (!before) throw Errors.notFound('Module');

  const actor = actorFrom(req, res);

  const d = await orConflict('That module code already exists in this track.', () =>
    prisma.$transaction(async (tx) => {
      const u = await tx.module.update({ where: { id }, data: body });
      await writeAudit(tx, actor, {
        action: 'module.update',
        targetType: 'Module',
        targetId: id,
        before: { code: before.code, name: before.name, leadName: before.leadName, active: before.active },
        after: { code: u.code, name: u.name, leadName: u.leadName, active: u.active },
      });
      return u;
    }),
  );

  res.json({ data: d });
};

export const deleteModule = async (req: Request, res: Response) => {
  const id = uuidParam(req);
  const d = await prisma.module.findUnique({
    where: { id },
    include: { _count: { select: { programmes: true, courses: true, members: true } } },
  });
  if (!d) throw Errors.notFound('Module');

  const c = d._count;
  if (c.programmes || c.courses || c.members) {
    throw Errors.conflict(
      'IN_USE',
      `This module still has ${c.programmes} programme(s), ${c.courses} course(s) and ${c.members} user(s). Archive it instead if it is no longer offered.`,
    );
  }

  const actor = actorFrom(req, res);

  await prisma.$transaction(async (tx) => {
    await tx.module.delete({ where: { id } });
    await writeAudit(tx, actor, {
      action: 'module.delete',
      targetType: 'Module',
      targetId: id,
      before: { code: d.code, name: d.name },
    });
  });

  res.status(204).end();
};

// ---------- programme ----------
const progCreate = z.object({
  moduleId: z.uuid(),
  code,
  name,
  award: z.string().trim().min(1).max(30),
  durationYears: z.coerce.number().int().min(1).max(7),
});
const progUpdate = progCreate.omit({ moduleId: true }).partial().extend({ active: z.boolean().optional() });

export const createProgramme = async (req: Request, res: Response) => {
  const body = progCreate.parse(req.body);
  const module = await prisma.module.findUnique({
    where: { id: body.moduleId },
    select: { id: true, active: true },
  });
  if (!module) throw Errors.notFound('Module');
  if (!module.active) {
    throw Errors.conflict('ARCHIVED', 'Restore this module before adding programmes.');
  }

  const actor = actorFrom(req, res);

  const p = await orConflict('That programme code already exists in this module.', () =>
    prisma.$transaction(async (tx) => {
      const created = await tx.programme.create({
        data: {
          code: body.code,
          name: body.name,
          award: body.award,
          durationYears: body.durationYears,
          module: {
            connect: { id: body.moduleId },
          },
        },
      });
      await writeAudit(tx, actor, {
        action: 'programme.create',
        targetType: 'Programme',
        targetId: created.id,
        after: {
          code: created.code,
          name: created.name,
          award: created.award,
          durationYears: created.durationYears,
        },
      });
      return created;
    }),
  );

  res.status(201).json({ data: p });
};

export const updateProgramme = async (req: Request, res: Response) => {
  const id = uuidParam(req);
  const body = progUpdate.parse(req.body);
  const before = await prisma.programme.findUnique({ where: { id } });
  if (!before) throw Errors.notFound('Programme');

  const actor = actorFrom(req, res);

  const p = await orConflict('That programme code already exists in this module.', () =>
    prisma.$transaction(async (tx) => {
      const u = await tx.programme.update({ where: { id }, data: body });
      await writeAudit(tx, actor, {
        action: 'programme.update',
        targetType: 'Programme',
        targetId: id,
        before: {
          code: before.code,
          name: before.name,
          award: before.award,
          durationYears: before.durationYears,
          active: before.active,
        },
        after: {
          code: u.code,
          name: u.name,
          award: u.award,
          durationYears: u.durationYears,
          active: u.active,
        },
      });
      return u;
    }),
  );

  res.json({ data: p });
};

export const deleteProgramme = async (req: Request, res: Response) => {
  const id = uuidParam(req);
  const p = await prisma.programme.findUnique({
    where: { id },
    include: { _count: { select: { studentProfiles: true } } },
  });
  if (!p) throw Errors.notFound('Programme');
  if (p._count.studentProfiles) {
    throw Errors.conflict(
      'IN_USE',
      `${p._count.studentProfiles} student(s) are enrolled in this programme. Archive it instead if it is no longer offered.`,
    );
  }

  const actor = actorFrom(req, res);

  await prisma.$transaction(async (tx) => {
    await tx.programmeCourse.deleteMany({ where: { programmeId: id } });
    await tx.programme.delete({ where: { id } });
    await writeAudit(tx, actor, {
      action: 'programme.delete',
      targetType: 'Programme',
      targetId: id,
      before: { code: p.code, name: p.name },
    });
  });

  res.status(204).end();
};

// ---------- courses ----------
const courseBody = z.object({
  moduleId: z.uuid(),
  code: courseCode,
  title: name,
  units: z.coerce.number().int().min(0).max(12).default(3),
  level: z.coerce.number().int().min(100).max(900).multipleOf(100),
  defaultSemester: z.enum(['FIRST', 'SECOND']),
  active: z.boolean().default(true),
  leadIds: z.array(z.uuid()).max(10).optional(),
});

async function setLeads(tx: Tx, courseId: string, userIds: string[]) {
  let session = await tx.academicSession.findFirst({
    where: { isCurrent: true },
    select: { id: true },
  });
  if (!session) {
    session = await tx.academicSession.findFirst({
      where: { closedAt: null },
      orderBy: { startsOn: 'desc' },
      select: { id: true },
    }) || await tx.academicSession.findFirst({
      orderBy: { startsOn: 'desc' },
      select: { id: true },
    });
  }
  const ids = [...new Set(userIds)];

  if (!session) {
    if (ids.length) {
      throw Errors.conflict('NO_SESSION', 'Please create an academic session before assigning course leads.');
    }
    return;
  }

  if (ids.length) {
    const validUsers = await tx.user.findMany({
      where: {
        id: { in: ids },
        status: 'ACTIVE',
      },
      include: {
        roles: { include: { role: true } },
      },
    });
    if (validUsers.length !== ids.length) {
      throw Errors.badRequest('INVALID_LEAD', 'One or more assigned course leads could not be found or are inactive.');
    }

    // Course leads must already hold ADMIN (Byte Craft's two-role model has
    // no separate lecturer role to grant).
    for (const u of validUsers) {
      if (!u.roles.some((r) => r.role.key === 'ADMIN')) {
        throw Errors.badRequest('INVALID_LEAD', 'Course leads must be administrator accounts.');
      }
    }
  }

  await tx.courseAssignment.deleteMany({
    where: { courseId, sessionId: session.id, role: 'AUTHOR' },
  });

  if (ids.length) {
    await tx.courseAssignment.createMany({
      data: ids.map((userId) => ({
        courseId,
        userId,
        sessionId: session.id,
        role: 'AUTHOR' as const,
      })),
      skipDuplicates: true,
    });
  }
}

async function leadsByCourse(courseIds: string[]) {
  let session = await prisma.academicSession.findFirst({
    where: { isCurrent: true },
    select: { id: true },
  });
  if (!session) {
    session = await prisma.academicSession.findFirst({
      where: { closedAt: null },
      orderBy: { startsOn: 'desc' },
      select: { id: true },
    }) || await prisma.academicSession.findFirst({
      orderBy: { startsOn: 'desc' },
      select: { id: true },
    });
  }
  const map = new Map<string, { id: string; names: string }[]>();
  if (!session || !courseIds.length) return map;

  const rows = await prisma.courseAssignment.findMany({
    where: {
      courseId: { in: courseIds },
      sessionId: session.id,
      role: 'AUTHOR',
    },
    select: {
      courseId: true,
      user: { select: { id: true, names: true } },
    },
  });

  for (const r of rows) {
    map.set(r.courseId, [...(map.get(r.courseId) ?? []), r.user]);
  }
  return map;
}

/** Returns a map of courseId → number of ACTIVE enrolled students in the current/latest session. */
async function studentCountByCourse(courseIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (!courseIds.length) return map;

  // Resolve current or most-recent academic session
  let session = await prisma.academicSession.findFirst({
    where: { isCurrent: true },
    select: { id: true },
  });
  if (!session) {
    session = await prisma.academicSession.findFirst({
      where: { closedAt: null },
      orderBy: { startsOn: 'desc' },
      select: { id: true },
    }) || await prisma.academicSession.findFirst({
      orderBy: { startsOn: 'desc' },
      select: { id: true },
    });
  }
  if (!session) return map;

  const counts = await prisma.enrollment.groupBy({
    by: ['courseId'],
    where: {
      courseId: { in: courseIds },
      sessionId: session.id,
      status: 'ACTIVE',
    },
    _count: { studentId: true },
  });

  for (const row of counts) {
    map.set(row.courseId, row._count.studentId);
  }
  return map;
}

const presentCourse = (
  c: {
    id: string;
    code: string;
    title: string;
    units: number;
    level: number;
    defaultSemester: string;
    active: boolean;
    moduleId: string;
    module?: { id: string; code: string; name: string } | null;
  },
  leads: { id: string; names: string }[],
  studentCount = 0,
) => ({
  id: c.id,
  code: c.code,
  title: c.title,
  units: c.units,
  level: c.level,
  semester: c.defaultSemester,
  active: c.active,
  moduleId: c.moduleId,
  module: c.module ? { id: c.module.id, code: c.module.code, name: c.module.name } : null,
  leads,
  studentCount,
});

export const listCourses = async (req: Request, res: Response) => {
  const q = z
    .object({
      moduleId: z.preprocess(
        (val) => (val === '' || val === null || val === undefined ? undefined : val),
        z.string().uuid().optional(),
      ),
      level: z.coerce.number().int().optional(),
      search: z.string().trim().max(80).optional(),
      status: z.enum(['active', 'archived']).optional(),
    })
    .parse(req.query);

  const courses = await prisma.course.findMany({
    where: {
      moduleId: q.moduleId,
      level: q.level,
      active: q.status ? q.status === 'active' : undefined,
      ...(q.search
        ? {
            OR: [
              { code: { contains: q.search, mode: 'insensitive' } },
              { title: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: {
      module: { select: { id: true, code: true, name: true } },
    },
    orderBy: [{ level: 'asc' }, { code: 'asc' }],
    take: 500,
  });

  const courseIds = courses.map((c) => c.id);
  const [leads, studentCounts] = await Promise.all([
    leadsByCourse(courseIds),
    studentCountByCourse(courseIds),
  ]);
  res.json({
    data: courses.map((c) => presentCourse(c, leads.get(c.id) ?? [], studentCounts.get(c.id) ?? 0)),
  });
};

export const createCourse = async (req: Request, res: Response) => {
  const { leadIds, ...data } = courseBody.parse(req.body);
  const module = await prisma.module.findUnique({
    where: { id: data.moduleId },
    select: { id: true, active: true },
  });
  if (!module) throw Errors.notFound('Module');
  if (!module.active) {
    throw Errors.conflict('ARCHIVED', 'Restore this module before adding courses.');
  }

  const actor = actorFrom(req, res);

  const c = await orConflict('That course code already exists in this module.', () =>
    prisma.$transaction(async (tx) => {
      const created = await tx.course.create({
        data: {
          code: data.code,
          title: data.title,
          units: data.units,
          level: data.level,
          defaultSemester: data.defaultSemester,
          active: data.active,
          module: {
            connect: { id: data.moduleId },
          },
        },
      });
      if (leadIds?.length) await setLeads(tx, created.id, leadIds);
      await writeAudit(tx, actor, {
        action: 'course.create',
        targetType: 'Course',
        targetId: created.id,
        after: {
          code: created.code,
          title: created.title,
          level: created.level,
          leadIds,
        },
      });
      return created;
    }),
  );

  res.status(201).json({
    data: presentCourse(c, (await leadsByCourse([c.id])).get(c.id) ?? [], 0),
  });
};

export const updateCourse = async (req: Request, res: Response) => {
  const id = uuidParam(req);
  const { leadIds, ...data } = courseBody.partial().parse(req.body);
  const before = await prisma.course.findUnique({ where: { id } });
  if (!before) throw Errors.notFound('Course');

  // Only a move to a different module needs the archived-parent check, so
  // courses already sitting in an archived module can still be edited.
  if (data.moduleId && data.moduleId !== before.moduleId) {
    const module = await prisma.module.findUnique({
      where: { id: data.moduleId },
      select: { id: true, active: true },
    });
    if (!module) throw Errors.notFound('Module');
    if (!module.active) {
      throw Errors.conflict('ARCHIVED', 'Restore this module before moving courses into it.');
    }
  }

  const actor = actorFrom(req, res);

  const c = await orConflict('That course code already exists in this module.', () =>
    prisma.$transaction(async (tx) => {
      const u = await tx.course.update({ where: { id }, data });
      if (leadIds) await setLeads(tx, id, leadIds);
      await writeAudit(tx, actor, {
        action: 'course.update',
        targetType: 'Course',
        targetId: id,
        before: {
          code: before.code,
          title: before.title,
          level: before.level,
          active: before.active,
        },
        after: {
          code: u.code,
          title: u.title,
          level: u.level,
          active: u.active,
          leadIds,
        },
      });
      return u;
    }),
  );

  res.json({
    data: presentCourse(c, (await leadsByCourse([c.id])).get(c.id) ?? [], (await studentCountByCourse([c.id])).get(c.id) ?? 0),
  });
};

export const deleteCourse = async (req: Request, res: Response) => {
  const id = uuidParam(req);
  const c = await prisma.course.findUnique({ where: { id } });
  if (!c) throw Errors.notFound('Course');

  const actor = actorFrom(req, res);

  try {
    await prisma.$transaction(async (tx) => {
      await tx.enrollment.deleteMany({ where: { courseId: id } });
      await tx.courseAssignment.deleteMany({ where: { courseId: id } });
      await tx.programmeCourse.deleteMany({ where: { courseId: id } });
      await tx.topic.deleteMany({ where: { courseId: id } });
      await tx.course.delete({ where: { id } });
      await writeAudit(tx, actor, {
        action: 'course.delete',
        targetType: 'Course',
        targetId: id,
        before: { code: c.code, title: c.title },
      });
    });
  } catch (e) {
    if ((e as { code?: string })?.code === 'P2003') {
      throw Errors.conflict(
        'IN_USE',
        'This course has questions, exams or enrolments. Archive it instead of deleting.',
      );
    }
    throw e;
  }

  res.status(204).end();
};