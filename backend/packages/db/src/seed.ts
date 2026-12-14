/**
 * Seeds the Byte Craft CBT database.
 *
 * Two things live here:
 *
 *  1. The institution's real structure — 5 tracks, 38 modules, 39 programmes
 *     and 48 courses — transcribed from `bytecraft-cbt/lib/bytecraft-structure.ts`,
 *     which until now was the only copy of it. That fixture carries no unit values,
 *     so every course is seeded at 3 units; correct them through
 *     `PATCH /admin/courses/:id` when the real load is known.
 *  2. The three demo logins the rest of the system is developed against —
 *     one per portal: admin, student.
 *
 * Every write is an upsert, so this is safe to re-run against a populated
 * database — `prisma migrate reset` invokes it automatically after migrating.
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const BCRYPT_ROUNDS = 12; // must match apps/api/src/modules/auth/auth.service.ts

/** Academic year the structure below is current for. */
const CURRENT_SESSION = '2026/2027';
const PREVIOUS_SESSION = '2025/2026';

/**
 * Byte Craft has exactly two roles at every layer. Exam-office and
 * invigilation duties are capabilities of ADMIN, not separate identities —
 * see apps/api/src/modules/auth/tokens.ts.
 */
const ROLES = [
  { key: 'ADMIN', name: 'Administrator' },
  { key: 'STUDENT', name: 'Student' },
];

const USERS = [
  { role: 'ADMIN', names: 'Ada Okonkwo', email: 'admin@bytecraft.example', staffId: 'ADM-001' },
  { role: 'STUDENT', names: 'Casey Jansen', email: 'casey@bytecraft.example', candidateCode: 'CAND-0001' },
  { role: 'STUDENT', names: 'Robin Bakker', email: 'robin@bytecraft.example', candidateCode: 'CAND-0002' },
] as const;

/**
 * Demo accounts from earlier product phases (university CBT, lecturer role).
 * They are removed (or, when audit history makes deletion impossible,
 * deactivated) so a re-seed of an older database also ends with exactly two
 * roles.
 */
const LEGACY_DEMO_EMAILS = [
  'officer@bytecraft.example',
  'invigilator@bytecraft.example',
  'bello@bytecraft.example',
  'nifemi@cbt.bytecraft.example',
];

/**
 * The Nigerian 5-point scale. `Result.grade` is a `Grade` enum with no numbers
 * attached, so this table is the only place the cut-offs are written down.
 */
const GRADE_BANDS = [
  { grade: 'A', minPercent: 70, maxPercent: 100, point: 5, label: 'Excellent' },
  { grade: 'B', minPercent: 60, maxPercent: 69.99, point: 4, label: 'Very Good' },
  { grade: 'C', minPercent: 50, maxPercent: 59.99, point: 3, label: 'Good' },
  { grade: 'D', minPercent: 45, maxPercent: 49.99, point: 2, label: 'Fair' },
  { grade: 'E', minPercent: 40, maxPercent: 44.99, point: 1, label: 'Pass' },
  { grade: 'F', minPercent: 0, maxPercent: 39.99, point: 0, label: 'Fail' },
] as const;

type Sem = 'FIRST' | 'SECOND';

interface SeedCourse {
  code: string;
  title: string;
  level: number;
  sem: Sem;
  active: boolean;
}

interface SeedProgramme {
  code: string;
  name: string;
  award: string;
  durationYears: number;
}

interface SeedModule {
  code: string;
  name: string;
  head: string;
  programmes: SeedProgramme[];
  courses: SeedCourse[];
}

interface SeedTrack {
  code: string;
  name: string;
  lead: string;
  modules: SeedModule[];
}

const FIRST = 'FIRST' as const;
const SECOND = 'SECOND' as const;

const STRUCTURE: SeedTrack[] = [
  {
    code: 'EMB',
    name: 'Embedded Systems Engineering',
    lead: 'Dr. Elena Marchetti',
    modules: [
      {
        code: 'FW',
        name: 'Embedded Firmware',
        head: 'Dr. Elena Marchetti',
        programmes: [
          { code: 'EFE', name: 'Diploma in Embedded Firmware Engineering', award: 'Dip. EFE', durationYears: 2 },
        ],
        courses: [
          { code: 'EMB 101', title: 'Introduction to Embedded Systems', level: 100, sem: FIRST, active: true },
          { code: 'EMB 102', title: 'C Programming for Microcontrollers', level: 100, sem: SECOND, active: true },
          { code: 'EMB 201', title: 'Real-Time Operating Systems Fundamentals', level: 200, sem: FIRST, active: true },
          { code: 'EMB 202', title: 'Device Drivers and Hardware Abstraction', level: 200, sem: SECOND, active: true },
          { code: 'EMB 301', title: 'Firmware Debugging and Tooling', level: 300, sem: FIRST, active: true },
        ],
      },
      {
        code: 'HD',
        name: 'Hardware and PCB Design',
        head: 'Ing. Tobias Ferreira',
        programmes: [
          { code: 'EHD', name: 'Diploma in Embedded Hardware Design', award: 'Dip. EHD', durationYears: 2 },
        ],
        courses: [
          { code: 'EMB 110', title: 'Digital Logic and Computer Architecture', level: 100, sem: FIRST, active: true },
          { code: 'EMB 111', title: 'Circuit Analysis for Embedded Engineers', level: 100, sem: SECOND, active: true },
          { code: 'EMB 210', title: 'Schematic Capture and PCB Layout', level: 200, sem: FIRST, active: true },
          { code: 'EMB 211', title: 'Power Electronics for Portable Devices', level: 200, sem: SECOND, active: true },
          { code: 'EMB 310', title: 'Sensor and Actuator Interfaces', level: 300, sem: FIRST, active: true },
        ],
      },
    ],
  },
  {
    code: 'IOT',
    name: 'Connected Systems and Edge AI',
    lead: 'Dr. Amara Osei',
    modules: [
      {
        code: 'CS',
        name: 'Connected Systems',
        head: 'Dr. Amara Osei',
        programmes: [
          { code: 'IOT', name: 'Advanced Certificate in IoT Systems', award: 'Adv. Cert. IoT', durationYears: 1 },
        ],
        courses: [
          { code: 'IOT 101', title: 'Networking Foundations for IoT', level: 100, sem: FIRST, active: true },
          { code: 'IOT 102', title: 'MQTT, CoAP and Edge Protocols', level: 100, sem: SECOND, active: true },
          { code: 'IOT 201', title: 'Edge AI with TensorFlow Lite', level: 200, sem: FIRST, active: true },
          { code: 'IOT 202', title: 'Security for Connected Devices', level: 200, sem: SECOND, active: true },
        ],
      },
      {
        code: 'EL',
        name: 'Embedded Linux',
        head: 'Pieter van Dijk',
        programmes: [
          { code: 'ELX', name: 'Professional Certificate in Embedded Linux', award: 'Prof. Cert. ELX', durationYears: 1 },
        ],
        courses: [
          { code: 'LIN 101', title: 'Linux System Basics for Embedded Engineers', level: 100, sem: FIRST, active: true },
          { code: 'LIN 201', title: 'Buildroot and Yocto Essentials', level: 200, sem: FIRST, active: true },
          { code: 'LIN 202', title: 'Device Tree and Kernel Porting', level: 200, sem: SECOND, active: true },
        ],
      },
    ],
  },
  {
    code: 'TST',
    name: 'Embedded Quality and Test',
    lead: 'Sofia Lindqvist',
    modules: [
      {
        code: 'QT',
        name: 'Verification and Test',
        head: 'Sofia Lindqvist',
        programmes: [
          { code: 'ETA', name: 'Certificate in Embedded Test Automation', award: 'Cert. ETA', durationYears: 1 },
        ],
        courses: [
          { code: 'QAT 101', title: 'Test Strategy for Firmware Products', level: 100, sem: FIRST, active: true },
          { code: 'QAT 201', title: 'Hardware-in-the-Loop Test Rigs and CI', level: 200, sem: FIRST, active: true },
          { code: 'QAT 202', title: 'Static Analysis and MISRA Compliance', level: 200, sem: SECOND, active: true },
        ],
      },
    ],
  },
];

const UNITS_DEFAULT = 3;

const date = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

async function seedRoles() {
  const ids: Record<string, string> = {};
  for (const r of ROLES) {
    const row = await prisma.role.upsert({ where: { key: r.key }, update: { name: r.name }, create: r });
    ids[r.key] = row.id;
  }
  return ids;
}

/**
 * Removes role rows and grants that are no longer part of the two-role model.
 * Safe on a fresh database (nothing matches) and on one seeded before the
 * reduction. Runs before seedUsers so no account is left pointing at a deleted
 * role.
 */
async function removeLegacyRoles() {
  const keep = ROLES.map((r) => r.key);
  const grants = await prisma.userRole.deleteMany({ where: { role: { key: { notIn: keep } } } });
  const perms = await prisma.rolePermission.deleteMany({ where: { role: { key: { notIn: keep } } } });
  const roles = await prisma.role.deleteMany({ where: { key: { notIn: keep } } });
  if (grants.count || perms.count || roles.count) {
    console.log(
      `  removed legacy roles: ${roles.count} role(s), ${grants.count} grant(s), ${perms.count} permission(s)`,
    );
  }
}

/** Deletes the old officer/invigilator demo accounts, keeping any audit history. */
async function removeLegacyDemoUsers() {
  for (const email of LEGACY_DEMO_EMAILS) {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, names: true } });
    if (!user) continue;

    try {
      await prisma.$transaction([
        prisma.authSession.deleteMany({ where: { userId: user.id } }),
        prisma.userRole.deleteMany({ where: { userId: user.id } }),
        prisma.userPermission.deleteMany({ where: { userId: user.id } }),
        prisma.passwordHistory.deleteMany({ where: { userId: user.id } }),
        prisma.user.delete({ where: { id: user.id } }),
      ]);
      console.log(`  removed legacy demo account ${email}`);
    } catch {
      // Audit rows (or other history) reference the account: keep the record,
      // but make it unusable and role-less.
      await prisma.$transaction([
        prisma.userRole.deleteMany({ where: { userId: user.id } }),
        prisma.authSession.updateMany({
          where: { userId: user.id, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'ROLE_REMOVED' },
        }),
        prisma.user.update({ where: { id: user.id }, data: { status: 'DEACTIVATED' } }),
      ]);
      console.log(`  deactivated legacy demo account ${email} (history retained)`);
    }
  }
}

async function seedUsers(roleIds: Record<string, string>, passwordHash: string) {
  const byName = new Map<string, string>();

  for (const u of USERS) {
    const candidateCode = 'candidateCode' in u ? u.candidateCode : undefined;
    const staffId = 'staffId' in u ? u.staffId : undefined;

    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {
        names: u.names,
        passwordHash,
        passwordSetAt: new Date(),
        status: 'ACTIVE',
        failedLoginCount: 0,
        lockedUntil: null,
      },
      create: {
        names: u.names,
        email: u.email,
        candidateCode,
        staffId,
        passwordHash,
        passwordSetAt: new Date(),
        status: 'ACTIVE',
      },
    });

    // user_roles has partial unique indexes that Prisma cannot see, so a plain
    // upsert is not available here — check first, exactly as the API does.
    const existing = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId: roleIds[u.role], scopeType: 'GLOBAL' },
    });
    if (!existing) {
      await prisma.userRole.create({
        data: { userId: user.id, roleId: roleIds[u.role], scopeType: 'GLOBAL' },
      });
    }

    // Gives security.passwordExpiryDays a row to age against.
    const history = await prisma.passwordHistory.findFirst({ where: { userId: user.id } });
    if (!history) {
      await prisma.passwordHistory.create({ data: { userId: user.id, passwordHash } });
    }

    byName.set(u.names, user.id);
    console.log(`  ${u.role.padEnd(13)} ${u.email}`);
  }

  return byName;
}

async function seedGradeBands() {
  for (const b of GRADE_BANDS) {
    const data = {
      minPercent: b.minPercent,
      maxPercent: b.maxPercent,
      point: b.point,
      label: b.label,
    };
    await prisma.gradeBand.upsert({
      where: { grade: b.grade },
      update: data,
      create: { grade: b.grade, ...data },
    });
  }
  console.log(`  ${GRADE_BANDS.length} grade bands (A–F, 5-point scale)`);
}

async function seedSessions() {
  // Only one row may carry is_current (partial unique index), so clear the flag
  // off any other session before claiming it.
  await prisma.academicSession.updateMany({
    where: { isCurrent: true, NOT: { name: CURRENT_SESSION } },
    data: { isCurrent: false },
  });

  const current = await prisma.academicSession.upsert({
    where: { name: CURRENT_SESSION },
    update: { isCurrent: true, closedAt: null },
    create: {
      name: CURRENT_SESSION,
      startsOn: date('2026-10-05'),
      endsOn: date('2027-08-14'),
      isCurrent: true,
    },
  });

  const previous = await prisma.academicSession.upsert({
    where: { name: PREVIOUS_SESSION },
    update: {},
    create: {
      name: PREVIOUS_SESSION,
      startsOn: date('2025-10-06'),
      endsOn: date('2026-08-15'),
      isCurrent: false,
      closedAt: date('2026-08-15'),
    },
  });

  const SEMESTERS = [
    { sessionId: current.id, name: FIRST, startsOn: date('2026-10-05'), endsOn: date('2027-02-05') },
    { sessionId: current.id, name: SECOND, startsOn: date('2027-02-22'), endsOn: date('2027-08-14') },
    { sessionId: previous.id, name: FIRST, startsOn: date('2025-10-06'), endsOn: date('2026-02-06') },
    { sessionId: previous.id, name: SECOND, startsOn: date('2026-02-23'), endsOn: date('2026-08-15') },
  ];
  for (const s of SEMESTERS) {
    await prisma.semester.upsert({
      where: { sessionId_name: { sessionId: s.sessionId, name: s.name } },
      update: { startsOn: s.startsOn, endsOn: s.endsOn },
      create: s,
    });
  }

  console.log(`  2 academic sessions (${CURRENT_SESSION} current), 4 semesters`);
  return current;
}

async function seedStructure() {
  const courseIds = new Map<string, string>();
  let tracks = 0;
  let modules = 0;
  let programmes = 0;
  let courses = 0;

  for (const c of STRUCTURE) {
    const track = await prisma.track.upsert({
      where: { code: c.code },
      update: { name: c.name, lead: c.lead },
      create: { code: c.code, name: c.name, lead: c.lead },
    });
    tracks++;

    for (const d of c.modules) {
      const module = await prisma.module.upsert({
        where: { trackId_code: { trackId: track.id, code: d.code } },
        update: { name: d.name, leadName: d.head },
        create: { trackId: track.id, code: d.code, name: d.name, leadName: d.head },
      });
      modules++;

      const programmeIds: string[] = [];
      for (const p of d.programmes) {
        const programme = await prisma.programme.upsert({
          where: { moduleId_code: { moduleId: module.id, code: p.code } },
          update: { name: p.name, award: p.award, durationYears: p.durationYears },
          create: {
            moduleId: module.id,
            code: p.code,
            name: p.name,
            award: p.award,
            durationYears: p.durationYears,
          },
        });
        programmeIds.push(programme.id);
        programmes++;
      }

      for (const k of d.courses) {
        const course = await prisma.course.upsert({
          where: { moduleId_code: { moduleId: module.id, code: k.code } },
          update: {
            title: k.title,
            units: UNITS_DEFAULT,
            level: k.level,
            defaultSemester: k.sem,
            active: k.active,
          },
          create: {
            moduleId: module.id,
            code: k.code,
            title: k.title,
            units: UNITS_DEFAULT,
            level: k.level,
            defaultSemester: k.sem,
            active: k.active,
          },
        });
        courses++;
        courseIds.set(`${d.code}|${k.code}`, course.id);

        // Every course this module teaches belongs to each of its programmes.
        for (const programmeId of programmeIds) {
          await prisma.programmeCourse.upsert({
            where: { programmeId_courseId: { programmeId, courseId: course.id } },
            update: { level: k.level, semester: k.sem },
            create: {
              programmeId,
              courseId: course.id,
              level: k.level,
              semester: k.sem,
              compulsory: true,
            },
          });
        }

      }
    }
  }

  console.log(`  ${tracks} tracks, ${modules} modules, ${programmes} programmes, ${courses} courses`);
  return { courseIds };
}

/**
 * Byte Craft's content bank is shared: the seeded administrator is recorded as
 * the author/lead of every course so the Course Leads UI is populated.
 */
async function seedCourseAssignments(
  sessionId: string,
  courseIds: Map<string, string>,
  leadUserId: string,
) {
  let assigned = 0;
  for (const courseId of courseIds.values()) {
    await prisma.courseAssignment.upsert({
      where: {
        courseId_userId_sessionId_role: {
          courseId,
          userId: leadUserId,
          sessionId,
          role: 'AUTHOR',
        },
      },
      update: {},
      create: { courseId, userId: leadUserId, sessionId, role: 'AUTHOR' },
    });
    assigned++;
  }

  console.log(`  ${assigned} course lead assignment(s) (administrator as author)`);
}

/** Gives the demo student a programme and a timetable so the portal is not empty. */
async function seedStudent(studentId: string, sessionId: string, courseIds: Map<string, string>) {
  const programme = await prisma.programme.findFirst({
    where: { code: 'EFE', module: { code: 'FW' } },
    select: { id: true },
  });
  if (!programme) return;

  await prisma.studentProfile.upsert({
    where: { userId: studentId },
    update: { programmeId: programme.id, level: 200 },
    // Candidate CAND-0001; 200 level is second-year standing for 2026/2027.
    create: { userId: studentId, programmeId: programme.id, level: 200, admissionYear: 2025 },
  });

  let enrolled = 0;
  for (const [key, courseId] of courseIds) {
    if (!key.startsWith('FW|')) continue;
    await prisma.enrollment.upsert({
      where: { studentId_courseId_sessionId: { studentId, courseId, sessionId } },
      update: { status: 'ACTIVE' },
      create: { studentId, courseId, sessionId, status: 'ACTIVE' },
    });
    enrolled++;
  }
  console.log(`  demo student on Diploma in Embedded Firmware Engineering, ${enrolled} enrolment(s)`);
}

async function main() {
  const password = process.env.SEED_PASSWORD ?? 'ChangeMe123!';
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  console.log('Roles and demo accounts');
  const roleIds = await seedRoles();
  await removeLegacyRoles();
  await removeLegacyDemoUsers();
  const usersByName = await seedUsers(roleIds, passwordHash);

  console.log('\nGrading scale');
  await seedGradeBands();

  console.log('\nAcademic calendar');
  const session = await seedSessions();

  console.log('\nStructure');
  const { courseIds } = await seedStructure();

  console.log('\nCourse leads and enrolment');
  const adminId = usersByName.get('Ada Okonkwo');
  if (adminId) await seedCourseAssignments(session.id, courseIds, adminId);
  const studentId = usersByName.get('Casey Jansen');
  if (studentId) await seedStudent(studentId, session.id, courseIds);

  console.log(`\nAll seeded accounts use password: ${password}`);
  console.log('Rotate it before this leaves your machine.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
