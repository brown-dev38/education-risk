import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { isAuditAction, isAuditGroup } from "@/lib/audit-actions";
import { prisma } from "@/lib/prisma";
import { PAGE_SIZE_OPTIONS } from "@/lib/table";

/** ตัวกรองของหน้า audit log (อ่านจาก query string) */
export type AuditFilters = {
  tab: "system" | "reports";
  group?: string;
  action?: string;
  actorId?: number;
  q?: string;
  /** YYYY-MM-DD (เวลาไทย) */
  from?: string;
  to?: string;
  page: number;
  size: number;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown) => (typeof v === "string" ? v : Array.isArray(v) ? String(v[0] ?? "") : "");

export function parseAuditFilters(sp: Record<string, string | string[] | undefined>): AuditFilters {
  const page = Number(str(sp.page));
  const size = Number(str(sp.size));
  const actorId = Number(str(sp.actor));
  const q = str(sp.q).trim().slice(0, 100);
  const from = str(sp.from);
  const to = str(sp.to);
  return {
    tab: str(sp.tab) === "reports" ? "reports" : "system",
    group: isAuditGroup(str(sp.group)) ? str(sp.group) : undefined,
    action: isAuditAction(str(sp.action)) ? str(sp.action) : undefined,
    actorId: Number.isInteger(actorId) && actorId > 0 ? actorId : undefined,
    q: q || undefined,
    from: DAY.test(from) ? from : undefined,
    to: DAY.test(to) ? to : undefined,
    page: Number.isInteger(page) && page > 0 ? Math.min(page, 10_000) : 1,
    size: PAGE_SIZE_OPTIONS.includes(size) ? size : 20,
  };
}

/** ช่วงวันที่ตามเวลาไทย: from 00:00 ถึงก่อน (to + 1 วัน) 00:00 */
export function dateRange(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  const at = (d: string) => new Date(`${d}T00:00:00+07:00`);
  return {
    ...(from ? { gte: at(from) } : {}),
    ...(to ? { lt: new Date(at(to).getTime() + 86_400_000) } : {}),
  };
}

export type AuditRow = {
  id: number;
  at: string;
  action: string;
  actorId: number | null;
  actor: string | null;
  target: string | null;
  href: string | null;
  summary: string;
  detail: unknown;
  ip: string | null;
};

export type StatusRow = {
  id: number;
  at: string;
  actor: string;
  reportId: number;
  code: string;
  title: string;
  from: string | null;
  to: string;
  note: string | null;
};

/** ลิงก์ไปยังสิ่งที่ถูกกระทำ (ถ้ายังมีหน้าให้เปิด) */
function hrefOf(type: string | null, id: number | null, action: string) {
  if (id == null || action.endsWith("delete")) return null;
  if (type === "report") return `/reports/${id}`;
  if (type === "risk") return `/risk-register/${id}`;
  if (type === "meeting") return `/committee/meetings/${id}`;
  return null;
}

export async function listAuditLogs(f: AuditFilters): Promise<{ rows: AuditRow[]; total: number }> {
  const where: Prisma.AuditLogWhereInput = {
    ...(f.action ? { action: f.action } : f.group ? { action: { startsWith: `${f.group}.` } } : {}),
    ...(f.actorId ? { actorId: f.actorId } : {}),
    ...(f.q ? { OR: [{ summary: { contains: f.q } }, { targetLabel: { contains: f.q } }, { actorName: { contains: f.q } }, { ip: { contains: f.q } }] } : {}),
    ...(dateRange(f.from, f.to) ? { createdAt: dateRange(f.from, f.to) } : {}),
  };
  const [total, logs] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (f.page - 1) * f.size,
      take: f.size,
      include: { actor: { select: { name: true } } },
    }),
  ]);
  return {
    total,
    rows: logs.map((l) => ({
      id: l.id,
      at: l.createdAt.toISOString(),
      action: l.action,
      actorId: l.actorId,
      // ชื่อปัจจุบันของบัญชี ถ้าบัญชีถูกลบใช้ชื่อตอนบันทึก
      actor: l.actor?.name ?? l.actorName,
      target: l.targetLabel,
      href: hrefOf(l.targetType, l.targetId, l.action),
      summary: l.summary,
      detail: l.detail,
      ip: l.ip,
    })),
  };
}

/** ประวัติสถานะ/การแก้ไขของทุกเรื่อง (StatusHistory) */
export async function listStatusHistory(f: AuditFilters): Promise<{ rows: StatusRow[]; total: number }> {
  const where: Prisma.StatusHistoryWhereInput = {
    ...(f.actorId ? { actorId: f.actorId } : {}),
    ...(f.q ? { OR: [{ note: { contains: f.q } }, { report: { code: { contains: f.q } } }, { report: { title: { contains: f.q } } }] } : {}),
    ...(dateRange(f.from, f.to) ? { createdAt: dateRange(f.from, f.to) } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.statusHistory.count({ where }),
    prisma.statusHistory.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (f.page - 1) * f.size,
      take: f.size,
      include: { actor: { select: { name: true } }, report: { select: { id: true, code: true, title: true } } },
    }),
  ]);
  return {
    total,
    rows: rows.map((h) => ({
      id: h.id,
      at: h.createdAt.toISOString(),
      actor: h.actor.name,
      reportId: h.report.id,
      code: h.report.code,
      title: h.report.title,
      from: h.from,
      to: h.to,
      note: h.note,
    })),
  };
}
