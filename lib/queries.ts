import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { canSeeReporter, departmentTasksWhere, involvedWhere, isDepartmentMember, isInvolved, reportScope, seesAllReports } from "@/lib/access";
import type { CurrentUser } from "@/lib/auth";
import { getLookupOptions } from "@/lib/lookups-server";
import { prisma } from "@/lib/prisma";
import { recurrenceCutoff } from "@/lib/risk";
import { getRiskSettings } from "@/lib/settings";
import { SIMILAR_WINDOW_DAYS, type SimilarReport } from "@/lib/similar";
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
  /** เกิดเหตุเกินช่วงนับเกิดซ้ำ (recurrence.windowDays) แล้ว คำนวณสดตอนโหลด · false ถ้าไม่ได้คำนวณ */
  windowExpired: boolean;
  /** เลขที่เรื่องหลัก เมื่อถูกรวมเป็นเรื่องซ้ำ */
  duplicateOfCode: string | null;
  /** ผู้รับผิดชอบรายบุคคล (ชื่อ) */
  assignees: string[];
};

/** in = ยังอยู่ในช่วงนับเกิดซ้ำ, out = เลยช่วงแล้ว (ไม่นับเรื่องที่ยกเลิก) */
export type WindowFilter = "in" | "out";

export type ReportFilters = { status?: ReportStatus; urgent?: boolean; q?: string; from?: Date; to?: Date; window?: WindowFilter };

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
  duplicateOf: { select: { code: true } },
  assignees: { orderBy: { createdAt: "asc" }, select: { user: { select: { name: true } } } },
} satisfies Prisma.RiskReportSelect;

type ListRow = Prisma.RiskReportGetPayload<{ select: typeof listSelect }>;

function toRow(r: ListRow, cutoff?: Date): ReportListRow {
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
    windowExpired: cutoff != null && r.status !== "CANCELLED" && r.occurredAt < cutoff,
    duplicateOfCode: r.duplicateOf?.code ?? null,
    assignees: r.assignees.map((a) => a.user.name),
  };
}

/** วันตัดช่วงนับเกิดซ้ำ ณ ตอนนี้ ตามค่าที่ตั้งไว้ */
export async function recurrenceWindow() {
  const settings = await getRiskSettings();
  return { windowDays: settings.recurrenceWindowDays, cutoff: recurrenceCutoff(new Date(), settings.recurrenceWindowDays) };
}

/** เหตุเร่งด่วนที่ยังไม่ปิดขึ้นก่อน แล้วเรียงจากใหม่ไปเก่า */
const listOrder: Prisma.RiskReportOrderByWithRelationInput[] = [{ isUrgent: "desc" }, { createdAt: "desc" }];

export async function listReports(user: CurrentUser, filters: ReportFilters & { mine?: boolean } = {}) {
  const { cutoff } = await recurrenceWindow();
  const where: Prisma.RiskReportWhereInput = {
    AND: [
      filters.mine ? { reporterId: user.id } : reportScope(user),
      filters.status ? { status: filters.status } : {},
      filters.from || filters.to ? { occurredAt: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } } : {},
      filters.urgent ? { isUrgent: true, status: { notIn: ["CLOSED", "CANCELLED"] } } : {},
      filters.q ? { OR: [{ code: { contains: filters.q } }, { title: { contains: filters.q } }] } : {},
      filters.window === "in" ? { occurredAt: { gte: cutoff } } : {},
      filters.window === "out" ? { occurredAt: { lt: cutoff }, status: { not: "CANCELLED" } } : {},
    ],
  };
  const rows = await prisma.riskReport.findMany({ where, select: listSelect, orderBy: listOrder, take: 500 });
  return rows.map((r) => toRow(r, cutoff));
}

/** งานของหน่วยงานตน (เรื่องที่ผ่านการคัดกรองและมอบหมายให้หน่วยงาน) */
export async function listDepartmentTasks(user: CurrentUser, opts: { open?: boolean; mine?: boolean } = {}) {
  if (user.departmentId == null) return [];
  const [rows, { cutoff }] = await Promise.all([
    prisma.riskReport.findMany({
      where: {
        AND: [
          departmentTasksWhere(user.departmentId),
          opts.open ? { status: "IN_PROGRESS" } : {},
          opts.mine ? { assignees: { some: { userId: user.id } } } : {},
        ],
      },
      select: listSelect,
      orderBy: [{ isUrgent: "desc" }, { dueDate: "asc" }, { createdAt: "desc" }],
      take: 500,
    }),
    recurrenceWindow(),
  ]);
  return rows.map((r) => toRow(r, cutoff));
}

export type DepartmentHistoryRow = {
  id: number;
  code: string;
  title: string;
  category: string;
  status: ReportStatus;
  isUrgent: boolean;
  assignees: string[];
  dueDate: string | null;
  closedAt: string | null;
  /** จำนวนรอบที่บันทึกผลการแก้ไข */
  rounds: number;
  /** ผลการแก้ไขรอบล่าสุด */
  lastAction: { outcome: "RESOLVED" | "UNRESOLVED"; by: string; at: string; measures: number } | null;
};

/** ประวัติงานของหน่วยงาน: เรื่องที่พ้นขั้นหน่วยงานดำเนินการแล้ว (ปิดเรื่อง / เข้ากรรมการ ฯลฯ) ใหม่สุดก่อน */
export async function listDepartmentHistory(user: CurrentUser, opts: { mine?: boolean } = {}): Promise<DepartmentHistoryRow[]> {
  if (user.departmentId == null) return [];
  const rows = await prisma.riskReport.findMany({
    where: {
      AND: [
        // เฉพาะของฉัน: งานที่ตนเคยรับผิดชอบ / บันทึกผล จากทุกหน่วยงาน (รวมหน่วยงานเดิมก่อนย้าย)
        opts.mine ? involvedWhere(user.id) : departmentTasksWhere(user.departmentId),
        { status: { notIn: ["IN_PROGRESS", "SUBMITTED"] } },
      ],
    },
    select: {
      id: true,
      code: true,
      title: true,
      status: true,
      isUrgent: true,
      dueDate: true,
      closedAt: true,
      updatedAt: true,
      category: { select: { name: true } },
      assignees: { orderBy: { createdAt: "asc" }, select: { user: { select: { name: true } } } },
      actions: {
        orderBy: { round: "desc" },
        select: { outcome: true, createdAt: true, measures: true, createdBy: { select: { name: true } } },
      },
    },
    orderBy: [{ closedAt: "desc" }, { updatedAt: "desc" }],
    take: 500,
  });
  return rows.map((r) => {
    const last = r.actions[0];
    return {
      id: r.id,
      code: r.code,
      title: r.title,
      category: r.category.name,
      status: r.status,
      isUrgent: r.isUrgent,
      assignees: r.assignees.map((a) => a.user.name),
      dueDate: r.dueDate?.toISOString() ?? null,
      closedAt: r.closedAt?.toISOString() ?? null,
      rounds: r.actions.length,
      lastAction: last
        ? {
            outcome: last.outcome,
            by: last.createdBy.name,
            at: last.createdAt.toISOString(),
            measures: Array.isArray(last.measures) ? last.measures.length : 0,
          }
        : null,
    };
  });
}

/** งานที่รอผู้ใช้ดำเนินการ ตามตาราง transition */
export async function listInbox(user: CurrentUser) {
  const or: Prisma.RiskReportWhereInput[] = [];
  if (user.roles.includes("SECRETARY") || user.roles.includes("ADMIN")) {
    or.push({ status: { in: ["SUBMITTED", "IN_PROGRESS", "COMMITTEE_REVIEW", "EXTERNAL_REFERRAL"] } });
  }
  if (or.length === 0) return [];
  const [rows, { cutoff }] = await Promise.all([
    prisma.riskReport.findMany({ where: { OR: or }, select: listSelect, orderBy: listOrder, take: 500 }),
    recurrenceWindow(),
  ]);
  return rows.map((r) => toRow(r, cutoff));
}

export async function getReportDetail(user: CurrentUser, id: number) {
  const report = await prisma.riskReport.findFirst({
    where: { AND: [{ id }, reportScope(user)] },
    include: {
      category: true,
      topic: { select: { id: true, name: true } },
      department: true,
      yearLevels: { select: { id: true, name: true, sortOrder: true }, orderBy: { sortOrder: "asc" } },
      reporter: { select: { id: true, name: true, email: true } },
      risk: { include: { ownerDepartment: true } },
      duplicateOf: { select: { id: true, code: true, title: true, status: true } },
      referral: true,
      actions: { orderBy: { round: "asc" }, include: { createdBy: { select: { name: true } } } },
      decisions: { orderBy: { id: "asc" }, include: { meeting: { select: { id: true, meetingNo: true, meetingDate: true } } } },
      agendaItems: { include: { meeting: { select: { id: true, meetingNo: true, meetingDate: true } } } },
      attachments: { orderBy: { createdAt: "asc" }, include: { uploadedBy: { select: { name: true } } } },
      assessments: { orderBy: { createdAt: "asc" }, include: { assessedBy: { select: { name: true } } } },
      history: { orderBy: { createdAt: "asc" }, include: { actor: { select: { name: true } } } },
      assignees: { orderBy: { createdAt: "asc" }, select: { user: { select: { id: true, name: true } } } },
    },
  });
  if (!report) return null;

  // สมาชิกหน่วยงานที่รับผิดชอบ หรือผู้ที่เคยรับผิดชอบ / บันทึกผล (ย้ายหน่วยงานแล้ว อ่านอย่างเดียว) — ไม่ใช่ staff:
  // เห็นรายละเอียดเหตุการณ์ คำสั่งคัดกรอง ผู้รับผิดชอบ ผลแก้ไขทุกรอบ
  // ไม่เห็นผลประเมิน มติ/วาระกรรมการ และทะเบียน · ผู้รายงานเรื่องไม่ระบุตัวตนถูกปิดตามด้านล่าง
  if (!seesAllReports(user) && (isDepartmentMember(user, report) || isInvolved(user, report))) {
    const HIDDEN = "ผู้รายงาน (ไม่เปิดเผย)";
    const hide = !canSeeReporter(user, report);
    const isReporter = (id: number) => hide && id === report.reporterId;
    return {
      ...report,
      ...(hide ? { reporter: null, reporterId: 0 } : {}),
      risk: null,
      decisions: [],
      agendaItems: [],
      assessments: [],
      committeeWatch: false,
      attachments: report.attachments.map((a) =>
        isReporter(a.uploadedById) ? { ...a, uploadedById: 0, uploadedBy: { name: HIDDEN } } : a,
      ),
      // เฉพาะการเปลี่ยนขั้นหลัก + การบันทึกผลแก้ไข (ไม่รวมบันทึกการประเมิน/แก้ไขข้อมูลภายใน)
      history: report.history
        .filter((h) => h.from !== h.to || h.note?.startsWith("บันทึกผลการแก้ไข"))
        .map((h) => ({
          ...h,
          note: h.to === "CLOSED" || h.to === "CANCELLED" ? report.closingSummary : h.from === h.to ? h.note : null,
          ...(isReporter(h.actorId) ? { actorId: 0, actor: { name: HIDDEN } } : {}),
        })),
    };
  }

  // USER (ผู้รายงาน) เห็นเฉพาะสถานะ รายละเอียดที่ตนเขียน ไฟล์ที่ตนแนบ ข้อความตอนปิดเรื่อง
  // และเมื่อปิดเรื่องแล้ว: การแก้ไขของหน่วยงาน (การแก้ไข มาตรการ ผล — ไม่รวมสาเหตุ ผลประเมิน มติ)
  if (!seesAllReports(user)) {
    return {
      ...report,
      risk: null,
      actions:
        report.status === "CLOSED"
          ? report.actions.map((a) => ({ ...a, rootCause: null, unresolvedReason: null, createdById: 0, createdBy: { name: "" } }))
          : [],
      decisions: [],
      agendaItems: [],
      assessments: [],
      screeningNote: null,
      committeeWatch: false,
      assignees: [],
      // ผู้รายงานเห็นเลขที่และสถานะของเรื่องหลัก ว่าเรื่องยังดำเนินการต่ออยู่ (ไม่เห็นหัวข้อ/รายละเอียด)
      duplicateOf: report.duplicateOf ? { id: 0, code: report.duplicateOf.code, title: "", status: report.duplicateOf.status } : null,
      attachments: report.attachments.filter((a) => a.uploadedById === user.id),
      // เฉพาะการเปลี่ยนขั้นหลัก (รอคัดกรอง → หน่วยงานดำเนินการ → ปิดเรื่อง) ไม่รวมประวัติการแก้ไขข้อมูลภายใน
      history: report.history
        .filter((h) => h.from !== h.to)
        .map((h) => ({
          ...h,
          note: h.to === "CLOSED" || h.to === "CANCELLED" ? report.closingSummary : null,
          actorId: 0,
          actor: { name: "" },
        })),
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

/**
 * รายการเทียบเคียงตอนคัดกรอง: เรื่องอื่นในหมวดเดียวกันหรือทะเบียนเดียวกัน
 * ที่ยังไม่ปิด หรือเกิดห่างจากเรื่องนี้ไม่เกิน SIMILAR_WINDOW_DAYS วัน
 * ช่วยแยก "ส่งซ้ำ (รวมซ้ำ)" กับ "เหตุการณ์ใหม่ที่เกิดซ้ำ (รับเรื่อง + ผูกทะเบียน)"
 */
export async function listSimilarReports(report: { id: number; categoryId: number; riskId: number | null; occurredAt: Date }) {
  const span = SIMILAR_WINDOW_DAYS * 86_400_000;
  const near = { gte: new Date(report.occurredAt.getTime() - span), lte: new Date(report.occurredAt.getTime() + span) };
  const rows = await prisma.riskReport.findMany({
    where: {
      id: { not: report.id },
      status: { not: "CANCELLED" },
      OR: [{ categoryId: report.categoryId }, ...(report.riskId != null ? [{ riskId: report.riskId }] : [])],
      AND: [{ OR: [{ status: { notIn: ["CLOSED", "CANCELLED"] } }, { occurredAt: near }] }],
    },
    select: {
      id: true,
      code: true,
      title: true,
      status: true,
      occurredAt: true,
      categoryId: true,
      riskId: true,
      department: { select: { name: true } },
      risk: { select: { code: true } },
    },
    take: 50,
  });
  return rows
    .map((r): SimilarReport => ({
      id: r.id,
      code: r.code,
      title: r.title,
      status: r.status,
      occurredAt: r.occurredAt.toISOString(),
      daysApart: Math.round(Math.abs(r.occurredAt.getTime() - report.occurredAt.getTime()) / 86_400_000),
      department: r.department?.name ?? null,
      riskCode: r.risk?.code ?? null,
      sameCategory: r.categoryId === report.categoryId,
      sameRisk: report.riskId != null && r.riskId === report.riskId,
    }))
    .sort((a, b) => Number(b.sameRisk) - Number(a.sameRisk) || a.daysApart - b.daysApart)
    .slice(0, 20);
}

export async function getFormOptions() {
  const [categories, departments, lookups] = await Promise.all([
    prisma.riskCategory.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        departmentId: true,
        // รวมที่ปิดใช้งาน เพื่อแสดงค่าเดิมของเรื่องเก่าในฟอร์มแก้ไขได้ (ฟอร์มกรองเฉพาะที่ใช้งาน)
        topics: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true, active: true } },
      },
    }),
    prisma.department.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      // users = ผู้ใช้ที่ใช้งานอยู่ในหน่วยงาน (ตัวเลือกผู้รับผิดชอบตอนคัดกรอง)
      select: { id: true, name: true, users: { where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } } },
    }),
    getLookupOptions(),
  ]);
  return { categories, departments, lookups };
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
  program: string | null;
  riskNature: string | null;
  /** ระดับก่อนมาตรการ */
  likelihood: number;
  impact: number;
  score: number;
  /** ระดับคงเหลือหลังประเมินหรือทบทวน */
  residualLikelihood: number | null;
  residualImpact: number | null;
  residualScore: number | null;
  /** ระดับล่าสุด = คงเหลือ ถ้าประเมินแล้ว ไม่เช่นนั้น = ก่อนมาตรการ (ใช้กับ Risk Matrix / ตัวกรองระดับ) */
  latestLikelihood: number;
  latestImpact: number;
  latestScore: number;
  status: "ACTIVE" | "MONITORING" | "RETIRED";
  controls: string | null;
  extraMeasures: string | null;
  indicators: string | null;
  reviewDueAt: string | null;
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
      include: { category: true, ownerDepartment: true, _count: { select: { reports: { where: { status: { not: "CANCELLED" } } } } } },
      orderBy: [{ currentScore: "desc" }, { code: "asc" }],
    }),
    prisma.riskReport.groupBy({
      by: ["riskId"],
      where: { riskId: { not: null }, status: { not: "CANCELLED" }, occurredAt: { gte: since } },
      _count: true,
    }),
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
    program: r.program,
    riskNature: r.riskNature,
    likelihood: r.currentLikelihood,
    impact: r.currentImpact,
    score: r.currentScore,
    residualLikelihood: r.residualLikelihood,
    residualImpact: r.residualImpact,
    residualScore: r.residualScore,
    ...(r.residualLikelihood != null && r.residualImpact != null && r.residualScore != null
      ? { latestLikelihood: r.residualLikelihood, latestImpact: r.residualImpact, latestScore: r.residualScore }
      : { latestLikelihood: r.currentLikelihood, latestImpact: r.currentImpact, latestScore: r.currentScore }),
    status: r.status,
    controls: r.controls,
    extraMeasures: r.extraMeasures,
    indicators: r.indicators,
    reviewDueAt: r.reviewDueAt?.toISOString() ?? null,
    totalReports: r._count.reports,
    recentCount: recentBy.get(r.id) ?? 0,
    reviewedAt: r.reviewedAt?.toISOString() ?? null,
  }));
  rows.sort((a, b) => b.latestScore - a.latestScore || a.code.localeCompare(b.code));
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
      history: {
        orderBy: { createdAt: "desc" },
        include: {
          actor: { select: { name: true } },
          report: { select: { id: true, code: true, status: true, departmentId: true } },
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
      where: { committeeWatch: true, status: { notIn: ["COMMITTEE_REVIEW", "CLOSED", "CANCELLED"] } },
      select: listSelect,
      orderBy: listOrder,
    }),
  ]);
  return { agenda: agenda.map((r) => toRow(r)), watch: watch.map((r) => toRow(r)) };
}

/* ---------------- การประชุมกรรมการ ---------------- */

export async function listMeetings() {
  const meetings = await prisma.committeeMeeting.findMany({
    orderBy: { meetingDate: "desc" },
    include: {
      _count: { select: { agenda: true, decisions: true } },
      agenda: {
        orderBy: { order: "asc" },
        select: { report: { select: { id: true, code: true, title: true, isUrgent: true } } },
      },
      decisions: { select: { reportId: true } },
    },
    take: 100,
  });
  return meetings.map((m) => {
    const decided = new Set(m.decisions.map((d) => d.reportId));
    return {
      id: m.id,
      meetingNo: m.meetingNo,
      meetingDate: m.meetingDate.toISOString(),
      agendaCount: m._count.agenda,
      decisionCount: m._count.decisions,
      reports: m.agenda.map((a) => ({ ...a.report, decided: decided.has(a.report.id) })),
    };
  });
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
              risk: {
                select: {
                  id: true,
                  code: true,
                  title: true,
                  status: true,
                  extraMeasures: true,
                  indicators: true,
                  reviewDueAt: true,
                  ownerDepartment: { select: { name: true } },
                },
              },
              actions: { orderBy: { round: "desc" }, take: 1, select: { round: true, outcome: true, unresolvedReason: true, actionTaken: true } },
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

export type MatrixView = "open" | "closed" | "register";
/** เรื่อง (หรือรายการทะเบียน) ในช่องของ Risk Matrix บนหน้าภาพรวม */
export type MatrixCellItem = { id: number; code: string; title: string; status?: ReportStatus; href: string };
export const MATRIX_VIEWS: MatrixView[] = ["open", "closed", "register"];

const TH_OFFSET = 7 * 3600_000;
const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** 12 เดือนของกราฟแนวโน้ม: ทั้งปีที่เลือก หรือ 12 เดือนล่าสุด (เวลาไทย) */
function trendMonths(beYear: number | null, now: Date) {
  let y: number, m: number; // เดือนแรก (ค.ศ., 0-11)
  if (beYear) {
    y = beYear - 543;
    m = 0;
  } else {
    const th = new Date(now.getTime() + TH_OFFSET);
    y = th.getUTCFullYear();
    m = th.getUTCMonth() - 11;
  }
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(y, m + i, 1));
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth();
    return { key: `${year}-${month}`, label: TH_MONTHS[month], year: year + 543, month };
  });
}

/** ช่วงวันที่เกิดเหตุของปี พ.ศ. (เวลาไทย) */
function yearRange(beYear: number) {
  const ce = beYear - 543;
  return { gte: new Date(`${ce}-01-01T00:00:00+07:00`), lt: new Date(`${ce + 1}-01-01T00:00:00+07:00`) };
}

export async function getDashboard(user: CurrentUser, opts: { view?: MatrixView; year?: number | null } = {}) {
  // ตัวเลขภาพรวมทุกคนเห็นทั้งระบบ; รายชื่อเรื่อง (เร่งด่วน เกินกำหนด ทะเบียน) เฉพาะ ADMIN/SECRETARY/COMMITTEE
  const staff = seesAllReports(user);
  // มุมมองปิดแล้ว / ทะเบียน เฉพาะ ADMIN / SECRETARY / COMMITTEE
  const view: MatrixView = opts.view && opts.view !== "open" && !staff ? "open" : (opts.view ?? "open");
  const year = opts.year ?? null;
  // ปีที่เลือกกรองเฉพาะตัวเลขสรุปและ matrix; รายการงาน (เร่งด่วน เกินกำหนด ล่าสุด) ไม่กรอง
  const period: Prisma.RiskReportWhereInput = year ? { occurredAt: yearRange(year) } : {};
  const open: Prisma.RiskReportWhereInput = { status: { notIn: ["CLOSED", "CANCELLED"] } };
  // open = เหตุการณ์ที่ยังไม่ปิด (ปิดแล้วหายออก) · closed = เหตุการณ์ที่ปิดแล้ว · ใช้คะแนนล่าสุดของแต่ละเรื่อง
  const matrixWhere: Prisma.RiskReportWhereInput = { AND: [period, view === "closed" ? { status: "CLOSED" } : open] };
  const now = new Date();
  // แนวโน้มและรายหมวด นับเหตุการณ์ที่รายงาน ไม่รวมเรื่องที่ยกเลิก / รวมเรื่องซ้ำ (กันนับซ้ำ)
  const months = trendMonths(year, now);
  const first = months[0];
  const trendFrom = new Date(`${first.year - 543}-${String(first.month + 1).padStart(2, "0")}-01T00:00:00+07:00`);
  const trendTo = new Date(Date.UTC(first.year - 543, first.month + 12, 1) - TH_OFFSET);
  const counted: Prisma.RiskReportWhereInput = { status: { not: "CANCELLED" } };
  const none = Promise.resolve([] as never[]);

  const [byStatus, assessed, urgent, overdue, recent, register, range, registerMatrix, trendRows, byCategory, categories] = await Promise.all([
    prisma.riskReport.groupBy({ by: ["status"], where: period, _count: true }),
    prisma.riskReport.findMany({
      where: matrixWhere,
      select: {
        id: true,
        code: true,
        title: true,
        status: true,
        assessments: { orderBy: { createdAt: "desc" }, take: 1, select: { likelihood: true, impact: true } },
      },
      orderBy: { occurredAt: "desc" },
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
    prisma.riskReport.aggregate({ _min: { occurredAt: true }, _max: { occurredAt: true } }),
    view === "register"
      ? prisma.riskRegister.findMany({
          where: { status: { not: "RETIRED" } },
          select: {
            id: true,
            code: true,
            title: true,
            currentLikelihood: true,
            currentImpact: true,
            residualLikelihood: true,
            residualImpact: true,
          },
          orderBy: { code: "asc" },
        })
      : Promise.resolve([]),
    prisma.riskReport.findMany({
      where: { AND: [counted, { occurredAt: { gte: trendFrom, lt: trendTo } }] },
      select: { occurredAt: true },
    }),
    prisma.riskReport.groupBy({ by: ["categoryId"], where: { AND: [counted, period] }, _count: true }),
    prisma.riskCategory.findMany({ select: { id: true, name: true } }),
  ]);

  const perMonth = new Map<string, number>();
  for (const r of trendRows) {
    const th = new Date(r.occurredAt.getTime() + TH_OFFSET);
    const k = `${th.getUTCFullYear()}-${th.getUTCMonth()}`;
    perMonth.set(k, (perMonth.get(k) ?? 0) + 1);
  }
  const trend = months.map((m) => ({ label: m.label, year: m.year, count: perMonth.get(m.key) ?? 0 }));
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const categoryCounts = byCategory
    .map((c) => ({ id: c.categoryId, name: categoryName.get(c.categoryId) ?? "—", count: c._count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "th"));

  const statusCounts = Object.fromEntries(byStatus.map((s) => [s.status, s._count])) as Partial<Record<ReportStatus, number>>;

  // จำนวนต่อช่อง + รายการในแต่ละช่อง (คลิกดูได้เฉพาะ ADMIN / SECRETARY / COMMITTEE)
  const cell = new Map<string, MatrixCellItem[]>();
  const put = (k: string, item: MatrixCellItem) => cell.set(k, [...(cell.get(k) ?? []), item]);
  let unassessed = 0;
  if (view === "register") {
    for (const r of registerMatrix) {
      // ใช้ระดับคงเหลือ ถ้าประเมินแล้ว
      const k =
        r.residualLikelihood != null && r.residualImpact != null
          ? `${r.residualLikelihood}-${r.residualImpact}`
          : `${r.currentLikelihood}-${r.currentImpact}`;
      put(k, { id: r.id, code: r.code, title: r.title, href: `/risk-register/${r.id}` });
    }
  } else {
    for (const r of assessed) {
      const a = r.assessments[0];
      if (!a) {
        unassessed++;
        continue;
      }
      put(`${a.likelihood}-${a.impact}`, { id: r.id, code: r.code, title: r.title, status: r.status, href: `/reports/${r.id}` });
    }
  }
  const matrix = [...cell].map(([k, items]) => [...k.split("-").map(Number), items.length] as [number, number, number]);
  const matrixItems: Record<string, MatrixCellItem[]> = staff ? Object.fromEntries(cell) : {};

  // ปี พ.ศ. ที่มีข้อมูล (ใหม่ → เก่า) ตามเวลาไทย
  const beYear = (d: Date) => new Date(d.getTime() + 7 * 3600_000).getUTCFullYear() + 543;
  const years: number[] = [];
  if (range._min.occurredAt && range._max.occurredAt) {
    for (let y = beYear(range._max.occurredAt); y >= beYear(range._min.occurredAt); y--) years.push(y);
  }

  const topRecurring = register
    ? register.rows
        .filter((r) => r.recentCount > 0)
        .sort((a, b) => b.recentCount - a.recentCount || b.latestScore - a.latestScore)
        .slice(0, 5)
    : null;

  return {
    staff,
    view,
    year,
    years,
    matrixUnit: view === "register" ? "รายการ" : "เรื่อง",
    matrixItems,
    trend,
    categoryCounts,
    statusCounts,
    matrix,
    unassessed,
    urgent: urgent.map((u) => ({ id: u.id, code: u.code, title: u.title, acknowledged: u.urgentAckAt != null })),
    overdue: overdue.map((r) => toRow(r)),
    recent: recent.map((r) => toRow(r)),
    topRecurring,
    settings: register?.settings ?? null,
  };
}

export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;
