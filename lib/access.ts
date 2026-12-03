import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { CurrentUser } from "@/lib/auth";
import type { Role } from "@/lib/workflow";

const STAFF: Role[] = ["ADMIN", "SECRETARY", "COMMITTEE"];

/** เห็นรายละเอียดทุกเรื่อง: ADMIN, SECRETARY, COMMITTEE (USER เห็นแค่ภาพรวม + เรื่องของตน) */
export function seesAllReports(user: { roles: Role[] }) {
  return user.roles.some((r) => STAFF.includes(r));
}

/** export ได้: SECRETARY, COMMITTEE, ADMIN */
export const canExport = seesAllReports;

/** เงื่อนไขเรื่องที่ผู้ใช้เปิดดูได้ (docs/DESIGN.md ข้อ 8) */
export function reportScope(user: CurrentUser): Prisma.RiskReportWhereInput {
  return seesAllReports(user) ? {} : { reporterId: user.id };
}

/** แสดงชื่อผู้รายงานได้หรือไม่ (เรื่องไม่ระบุตัวตน เห็นเฉพาะเลขานุการ/ผู้ดูแล และตัวผู้รายงานเอง) */
export function canSeeReporter(user: CurrentUser, report: { isAnonymous: boolean; reporterId: number }) {
  return !report.isAnonymous || report.reporterId === user.id || user.roles.includes("SECRETARY") || user.roles.includes("ADMIN");
}
