import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { reportScope } from "@/lib/access";
import type { CurrentUser } from "@/lib/auth";
import { isStatus, RISK_LEVEL_META, STATUS_META } from "@/lib/constants";
import { prisma } from "@/lib/prisma";
import { levelOf } from "@/lib/risk";
import type { ReportStatus } from "@/lib/workflow";

export type ExportFilters = { status?: ReportStatus; urgent?: boolean; q?: string; from?: Date; to?: Date };

/** อ่านตัวกรองจาก query string เดียวกับหน้าเรื่องทั้งหมด + ช่วงวันที่เกิดเหตุ */
export function parseExportFilters(sp: URLSearchParams | Record<string, string | string[] | undefined>): ExportFilters {
  const get = (k: string) => {
    const v = sp instanceof URLSearchParams ? sp.get(k) : sp[k];
    return typeof v === "string" ? v : undefined;
  };
  const day = (v?: string, end = false) => {
    if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
    const d = new Date(`${v}T${end ? "23:59:59.999" : "00:00:00.000"}+07:00`);
    return Number.isNaN(d.getTime()) ? undefined : d;
  };
  const status = get("status");
  return {
    status: isStatus(status) ? status : undefined,
    urgent: get("urgent") === "1",
    q: get("q")?.trim().slice(0, 100) || undefined,
    from: day(get("from")),
    to: day(get("to"), true),
  };
}

export type ExportRow = {
  code: string;
  title: string;
  category: string;
  topic: string;
  occurredAt: Date;
  createdAt: Date;
  location: string;
  program: string;
  site: string;
  yearLevel: string;
  course: string;
  witness: string;
  reportedSeverity: number | null;
  immediateAction: string;
  department: string;
  status: string;
  urgent: boolean;
  initialScore: number | null;
  initialLevel: string;
  residualScore: number | null;
  residualLevel: string;
  register: string;
  reporter: string;
  closedAt: Date | null;
  closingSummary: string;
};

const levelLabel = (s: number | null) => (s == null ? "" : RISK_LEVEL_META[levelOf(s)].label);

export async function getExportData(user: CurrentUser, f: ExportFilters) {
  const where: Prisma.RiskReportWhereInput = {
    AND: [
      reportScope(user),
      f.status ? { status: f.status } : {},
      f.urgent ? { isUrgent: true, status: { notIn: ["CLOSED", "CANCELLED"] } } : {},
      f.q ? { OR: [{ code: { contains: f.q } }, { title: { contains: f.q } }] } : {},
      f.from || f.to ? { occurredAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {},
    ],
  };
  const [reports, register] = await Promise.all([
    prisma.riskReport.findMany({
      where,
      orderBy: { occurredAt: "asc" },
      take: 5000,
      include: {
        category: true,
        topic: { select: { name: true } },
        department: true,
        yearLevels: { select: { name: true }, orderBy: { sortOrder: "asc" } },
        risk: { select: { code: true, title: true } },
        reporter: { select: { name: true } },
        assessments: { orderBy: { createdAt: "asc" }, select: { stage: true, score: true } },
      },
    }),
    prisma.riskRegister.findMany({
      orderBy: [{ currentScore: "desc" }, { code: "asc" }],
      include: { category: true, ownerDepartment: true, _count: { select: { reports: { where: { status: { not: "CANCELLED" } } } } } },
    }),
  ]);

  const rows: ExportRow[] = reports.map((r) => {
    const initial = r.assessments.find((a) => a.stage === "INITIAL")?.score ?? null;
    const residual = r.assessments.filter((a) => a.stage === "RESIDUAL").at(-1)?.score ?? null;
    return {
      code: r.code,
      title: r.title,
      category: r.category.name,
      topic: r.topic?.name ?? "",
      occurredAt: r.occurredAt,
      createdAt: r.createdAt,
      location: r.location ?? "",
      program: r.program ?? "",
      site: r.site ?? "",
      yearLevel: r.yearLevels.map((y) => y.name).join(", "),
      course: r.course ?? "",
      witness: r.witness ?? "",
      reportedSeverity: r.reportedSeverity,
      immediateAction: r.immediateAction ?? "",
      department: r.department?.name ?? "",
      status: STATUS_META[r.status].label,
      urgent: r.isUrgent,
      initialScore: initial,
      initialLevel: levelLabel(initial),
      residualScore: residual,
      residualLevel: levelLabel(residual),
      register: r.risk ? `${r.risk.code} ${r.risk.title}` : "",
      // เรื่องไม่เปิดเผยตัวตน: ไม่ใส่ชื่อผู้รายงานในไฟล์ (ไฟล์ถูกส่งต่อได้)
      reporter: r.isAnonymous ? "(ไม่เปิดเผย)" : r.reporter.name,
      closedAt: r.closedAt,
      closingSummary: r.closingSummary ?? "",
    };
  });

  const registerRows = register.map((r) => ({
    code: r.code,
    title: r.title,
    category: r.category.name,
    program: r.program ?? "",
    owner: r.ownerDepartment.name,
    riskNature: r.riskNature ?? "",
    likelihood: r.currentLikelihood,
    impact: r.currentImpact,
    score: r.currentScore,
    level: RISK_LEVEL_META[r.currentLevel].label,
    residualLikelihood: r.residualLikelihood,
    residualImpact: r.residualImpact,
    residualScore: r.residualScore,
    residualLevel: r.residualLevel ? RISK_LEVEL_META[r.residualLevel].label : "",
    reviewDueAt: r.reviewDueAt,
    status: r.status === "ACTIVE" ? "ใช้งาน" : r.status === "MONITORING" ? "เฝ้าติดตาม" : "เลิกใช้",
    reports: r._count.reports,
    controls: r.controls ?? "",
    extraMeasures: r.extraMeasures ?? "",
    indicators: r.indicators ?? "",
  }));

  return { rows, registerRows };
}

/** คำอธิบายตัวกรองสำหรับหัวรายงาน */
export function describeFilters(f: ExportFilters) {
  const fmt = (d: Date) => d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
  const parts = [
    f.status ? `สถานะ: ${STATUS_META[f.status].label}` : "ทุกสถานะ",
    f.from || f.to ? `วันที่เกิดเหตุ ${f.from ? fmt(f.from) : "…"} – ${f.to ? fmt(f.to) : "…"}` : "ทุกช่วงเวลา",
    f.urgent ? "เฉพาะเหตุเร่งด่วนที่ยังไม่ปิด" : "",
    f.q ? `ค้นหา "${f.q}"` : "",
  ];
  return parts.filter(Boolean).join(" · ");
}
