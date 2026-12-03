import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { canSeeReporter, reportScope, seesAllReports } from "@/lib/access";
import type { CurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getRiskSettings } from "@/lib/settings";
import type { ReportStatus } from "@/lib/workflow";

export type ReportListRow = {
  id: number;
  code: string;
  title: string;
  category: string;
  department: string | null;
  status: ReportStatus;
  score: number | null;
  isUrgent: boolean;
  committeeWatch: boolean;
  occurredAt: string;
  createdAt: string;
  dueDate: string | null;
};

export type ReportFilters = { status?: ReportStatus; urgent?: boolean; q?: string; from?: Date; to?: Date };

const listSelect = {
  id: true,
  code: true,
  title: true,
  status: true,
  isUrgent: true,
  committeeWatch: true,
  occurredAt: true,
  createdAt: true,
  dueDate: true,
  category: { select: { name: true } },
  department: { select: { name: true } },
  assessments: { orderBy: { createdAt: "desc" }, take: 1, select: { score: true } },
} satisfies Prisma.RiskReportSelect;

type ListRow = Prisma.RiskReportGetPayload<{ select: typeof listSelect }>;

function toRow(r: ListRow): ReportListRow {
  return {
    id: r.id,
    code: r.code,
    title: r.title,
    category: r.category.name,
    department: r.department?.name ?? null,
    status: r.status,
    score: r.assessments[0]?.score ?? null,
    isUrgent: r.isUrgent,
    committeeWatch: r.committeeWatch,
    occurredAt: r.occurredAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
    dueDate: r.dueDate?.toISOString() ?? null,
  };
}

/** เหตุเร่งด่วนที่ยังไม่ปิดขึ้นก่อน แล้วเรียงจากใหม่ไปเก่า */
const listOrder: Prisma.RiskReportOrderByWithRelationInput[] = [{ isUrgent: "desc" }, { createdAt: "desc" }];

export async function listReports(user: CurrentUser, filters: ReportFilters & { mine?: boolean } = {}) {
  const where: Prisma.RiskReportWhereInput = {
    AND: [
      filters.mine ? { reporterId: user.id } : reportScope(user),
      filters.status ? { status: filters.status } : {},
      filters.from || filters.to ? { occurredAt: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } } : {},
      filters.urgent ? { isUrgent: true, status: { not: "CLOSED" } } : {},
      filters.q ? { OR: [{ code: { contains: filters.q } }, { title: { contains: filters.q } }] } : {},
    ],
  };
  const rows = await prisma.riskReport.findMany({ where, select: listSelect, orderBy: listOrder, take: 500 });
  return rows.map(toRow);
}

/** งานที่รอผู้ใช้ดำเนินการ ตามตาราง transition */
export async function listInbox(user: CurrentUser) {
  const or: Prisma.RiskReportWhereInput[] = [];
  if (user.roles.includes("SECRETARY") || user.roles.includes("ADMIN")) {
    or.push({ status: { in: ["SUBMITTED", "IN_PROGRESS", "COMMITTEE_REVIEW", "EXTERNAL_REFERRAL"] } });
  }
  if (or.length === 0) return [];
  const rows = await prisma.riskReport.findMany({ where: { OR: or }, select: listSelect, orderBy: listOrder, take: 500 });
  return rows.map(toRow);
}

export async function getReportDetail(user: CurrentUser, id: number) {
  const report = await prisma.riskReport.findFirst({
    where: { AND: [{ id }, reportScope(user)] },
    include: {
      category: true,
      department: true,
      reporter: { select: { id: true, name: true, email: true } },
      risk: { include: { ownerDepartment: true } },
      referral: true,
      actions: { orderBy: { round: "asc" }, include: { createdBy: { select: { name: true } } } },
      decisions: { orderBy: { id: "asc" }, include: { meeting: { select: { id: true, meetingNo: true, meetingDate: true } } } },
      agendaItems: { include: { meeting: { select: { id: true, meetingNo: true, meetingDate: true } } } },
      attachments: { orderBy: { createdAt: "asc" }, include: { uploadedBy: { select: { name: true } } } },
      assessments: { orderBy: { createdAt: "asc" }, include: { assessedBy: { select: { name: true } } } },
      history: { orderBy: { createdAt: "asc" }, include: { actor: { select: { name: true } } } },
    },
  });
  if (!report) return null;

  // USER (ผู้รายงาน) เห็นเฉพาะสถานะ รายละเอียดที่ตนเขียน ไฟล์ที่ตนแนบ และข้อความตอนปิดเรื่อง
  if (!seesAllReports(user)) {
    return {
      ...report,
      risk: null,
      actions: [],
      decisions: [],
      agendaItems: [],
      assessments: [],
      screeningNote: null,
      committeeWatch: false,
      attachments: report.attachments.filter((a) => a.uploadedById === user.id),
      history: report.history.map((h) => ({ ...h, note: h.to === "CLOSED" ? report.closingSummary : null, actorId: 0, actor: { name: "" } })),
    };
  }

  const showReporter = canSeeReporter(user, report);
  if (showReporter) return report;

  // เรื่องไม่ระบุตัวตน: ปิดชื่อและ id ผู้รายงานทุกจุดที่ส่งไป browser (ผู้แนบไฟล์, timeline, ผู้ประเมิน)
  const HIDDEN = "ผู้รายงาน (ไม่เปิดเผย)";
  const isReporter = (id: number) => id === report.reporterId;
  return {
    ...report,
    reporter: null,
    reporterId: 0,
    attachments: report.attachments.map((a) =>
      isReporter(a.uploadedById) ? { ...a, uploadedById: 0, uploadedBy: { name: HIDDEN } } : a,
    ),
    history: report.history.map((h) => (isReporter(h.actorId) ? { ...h, actorId: 0, actor: { name: HIDDEN } } : h)),
    assessments: report.assessments.map((a) =>
      isReporter(a.assessedById) ? { ...a, assessedById: 0, assessedBy: { name: HIDDEN } } : a,
    ),
  };
}

export type ReportDetail = NonNullable<Awaited<ReturnType<typeof getReportDetail>>>;

export async function getFormOptions() {
  const [categories, departments] = await Promise.all([
    prisma.riskCategory.findMany({ where: { active: true }, orderBy: { id: "asc" }, select: { id: true, name: true } }),
    prisma.department.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  return { categories, departments };
}

export type RegisterRow = {
  id: number;
  code: string;
  title: string;
  description: string;
  category: string;
  categoryId: number;
  ownerDepartment: string;
  ownerDepartmentId: number;
  likelihood: number;
  impact: number;
  score: number;
  status: "ACTIVE" | "MONITORING" | "RETIRED";
  controls: string | null;
  totalReports: number;
  recentCount: number;
  reviewedAt: string | null;
};

/** ทะเบียนความเสี่ยง + จำนวนเกิดซ้ำในช่วงเวลาที่ตั้งไว้ */
export async function listRegister(opts: { activeOnly?: boolean } = {}) {
  const settings = await getRiskSettings();
  const since = new Date(Date.now() - settings.recurrenceWindowDays * 86_400_000);
  const [risks, recent] = await Promise.all([
    prisma.riskRegister.findMany({
      where: opts.activeOnly ? { status: { not: "RETIRED" } } : {},
      include: { category: true, ownerDepartment: true, _count: { select: { reports: true } } },
      orderBy: [{ currentScore: "desc" }, { code: "asc" }],
    }),
    prisma.riskReport.groupBy({ by: ["riskId"], where: { riskId: { not: null }, occurredAt: { gte: since } }, _count: true }),
  ]);
  const recentBy = new Map(recent.map((r) => [r.riskId, r._count]));
  const rows: RegisterRow[] = risks.map((r) => ({
    id: r.id,
    code: r.code,
    title: r.title,
    description: r.description,
    category: r.category.name,
    categoryId: r.categoryId,
    ownerDepartment: r.ownerDepartment.name,
    ownerDepartmentId: r.ownerDepartmentId,
    likelihood: r.currentLikelihood,
    impact: r.currentImpact,
    score: r.currentScore,
    status: r.status,
    controls: r.controls,
    totalReports: r._count.reports,
    recentCount: recentBy.get(r.id) ?? 0,
    reviewedAt: r.reviewedAt?.toISOString() ?? null,
  }));
  return { rows, settings };
}

export async function getRegisterDetail(id: number) {
  return prisma.riskRegister.findUnique({
    where: { id },
    include: {
      category: true,
      ownerDepartment: true,
      reports: {
        orderBy: { occurredAt: "desc" },
        select: {
          id: true,
          code: true,
          title: true,
          status: true,
          occurredAt: true,
          isUrgent: true,
          departmentId: true,
          department: { select: { name: true } },
          assessments: { orderBy: { createdAt: "asc" }, select: { stage: true, round: true, score: true, createdAt: true } },
        },
      },
    },
  });
}

/** วาระกรรมการ: เรื่องที่รอเข้าประชุม + เรื่องที่ติดธงเฝ้าระวังตั้งแต่คัดกรอง */
export async function listCommitteeBoard() {
  const [agenda, watch] = await Promise.all([
    prisma.riskReport.findMany({ where: { status: "COMMITTEE_REVIEW" }, select: listSelect, orderBy: listOrder }),
    prisma.riskReport.findMany({
      where: { committeeWatch: true, status: { notIn: ["COMMITTEE_REVIEW", "CLOSED"] } },
      select: listSelect,
      orderBy: listOrder,
    }),
  ]);
  return { agenda: agenda.map(toRow), watch: watch.map(toRow) };
}

/* ---------------- การประชุมกรรมการ ---------------- */

export async function listMeetings() {
  const meetings = await prisma.committeeMeeting.findMany({
    orderBy: { meetingDate: "desc" },
    include: { _count: { select: { agenda: true, decisions: true } } },
    take: 100,
  });
  return meetings.map((m) => ({
    id: m.id,
    meetingNo: m.meetingNo,
    meetingDate: m.meetingDate.toISOString(),
    agendaCount: m._count.agenda,
    decisionCount: m._count.decisions,
  }));
}

export type MeetingRow = Awaited<ReturnType<typeof listMeetings>>[number];

/** เรื่องรอเข้าที่ประชุม พร้อมระบุว่าอยู่ในวาระของการประชุมที่ยังไม่บันทึกมติแล้วหรือยัง */
export async function listPendingAgenda() {
  const rows = await prisma.riskReport.findMany({
    where: { status: "COMMITTEE_REVIEW" },
    select: { ...listSelect, agendaItems: { select: { meeting: { select: { id: true, meetingNo: true } } } } },
    orderBy: listOrder,
  });
  return rows.map((r) => ({ ...toRow(r), meetings: r.agendaItems.map((a) => a.meeting) }));
}

export async function getMeetingDetail(id: number) {
  const meeting = await prisma.committeeMeeting.findUnique({
    where: { id },
    include: {
      createdBy: { select: { name: true } },
      agenda: {
        orderBy: { order: "asc" },
        include: {
          report: {
            select: {
              id: true,
              code: true,
              title: true,
              description: true,
              status: true,
              isUrgent: true,
              department: { select: { id: true, name: true } },
              risk: { select: { id: true, code: true, title: true } },
              actions: { orderBy: { round: "desc" }, take: 1, select: { round: true, outcome: true, actionTaken: true } },
              assessments: {
                where: { stage: "RESIDUAL" },
                orderBy: { createdAt: "desc" },
                take: 1,
                select: { likelihood: true, impact: true, score: true, recurrenceCount: true, triggers: true, decisionReason: true },
              },
            },
          },
        },
      },
      decisions: {
      },
    },
  });
  return meeting;
}

export type MeetingDetail = NonNullable<Awaited<ReturnType<typeof getMeetingDetail>>>;

/* ---------------- แดชบอร์ด ---------------- */

export async function getDashboard(user: CurrentUser) {
  // ตัวเลขภาพรวมทุกคนเห็นทั้งระบบ; รายชื่อเรื่อง (เร่งด่วน เกินกำหนด ทะเบียน) เฉพาะ ADMIN/SECRETARY/COMMITTEE
  const staff = seesAllReports(user);
  const open: Prisma.RiskReportWhereInput = { status: { not: "CLOSED" } };
  const now = new Date();
  const none = Promise.resolve([] as never[]);

  const [byStatus, openAssessed, urgent, overdue, recent, register] = await Promise.all([
    prisma.riskReport.groupBy({ by: ["status"], _count: true }),
    prisma.riskReport.findMany({
      where: open,
      select: { assessments: { orderBy: { createdAt: "desc" }, take: 1, select: { likelihood: true, impact: true } } },
    }),
    staff
      ? prisma.riskReport.findMany({
          where: { AND: [open, { isUrgent: true }] },
          select: { id: true, code: true, title: true, urgentAckAt: true },
          orderBy: { createdAt: "desc" },
        })
      : none,
    staff
      ? prisma.riskReport.findMany({ where: { AND: [open, { dueDate: { lt: now } }] }, select: listSelect, orderBy: { dueDate: "asc" }, take: 10 })
      : none,
    prisma.riskReport.findMany({ where: reportScope(user), select: listSelect, orderBy: listOrder, take: 8 }),
    staff ? listRegister({ activeOnly: true }) : null,
  ]);

  const statusCounts = Object.fromEntries(byStatus.map((s) => [s.status, s._count])) as Partial<Record<ReportStatus, number>>;

  const cell = new Map<string, number>();
  let unassessed = 0;
  for (const r of openAssessed) {
    const a = r.assessments[0];
    if (!a) {
      unassessed++;
      continue;
    }
    const k = `${a.likelihood}-${a.impact}`;
    cell.set(k, (cell.get(k) ?? 0) + 1);
  }
  const matrix = [...cell].map(([k, n]) => [...k.split("-").map(Number), n] as [number, number, number]);

  const topRecurring = register
    ? register.rows
        .filter((r) => r.recentCount > 0)
        .sort((a, b) => b.recentCount - a.recentCount || b.score - a.score)
        .slice(0, 5)
    : null;

  return {
    staff,
    statusCounts,
    matrix,
    unassessed,
    urgent: urgent.map((u) => ({ id: u.id, code: u.code, title: u.title, acknowledged: u.urgentAckAt != null })),
    overdue: overdue.map(toRow),
    recent: recent.map(toRow),
    topRecurring,
    settings: register?.settings ?? null,
  };
}

export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;
