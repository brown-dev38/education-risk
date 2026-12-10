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

/** เรื่องที่มอบหมายให้หน่วยงานแล้ว (ผ่านการคัดกรอง) — สมาชิกหน่วยงานเห็นและบันทึกผลแก้ไขได้ */
export function departmentTasksWhere(departmentId: number): Prisma.RiskReportWhereInput {
  return { departmentId, status: { not: "SUBMITTED" } };
}

/** เรื่องที่ผู้ใช้เคยมีส่วนร่วม (เป็นผู้รับผิดชอบ หรือบันทึกผลแก้ไข) — ย้ายหน่วยงานแล้วยังเปิดดูได้แบบอ่านอย่างเดียว */
export function involvedWhere(userId: number): Prisma.RiskReportWhereInput {
  return { OR: [{ assignees: { some: { userId } } }, { actions: { some: { createdById: userId } } }] };
}

/** ตรวจจากข้อมูลเรื่องที่โหลดมาแล้ว (assignees + actions) */
export function isInvolved(
  user: { id: number },
  report: { assignees: { user: { id: number } }[]; actions: { createdById: number }[] },
) {
  return report.assignees.some((a) => a.user.id === user.id) || report.actions.some((a) => a.createdById === user.id);
}

/**
 * เงื่อนไขเรื่องที่ผู้ใช้เปิดดูได้ (docs/DESIGN.md ข้อ 8)
 * staff ทุกเรื่อง · คนอื่น เรื่องที่ตนรายงาน + งานของหน่วยงานตน + เรื่องที่ตนเคยมีส่วนร่วม
 */
export function reportScope(user: Pick<CurrentUser, "id" | "roles" | "departmentId">): Prisma.RiskReportWhereInput {
  if (seesAllReports(user)) return {};
  return {
    OR: [
      { reporterId: user.id },
      involvedWhere(user.id),
      ...(user.departmentId != null ? [departmentTasksWhere(user.departmentId)] : []),
    ],
  };
}

/** สมาชิกของหน่วยงานที่ได้รับมอบหมายเรื่องนี้ (ไม่จำกัด role) */
export function isDepartmentMember(
  user: { departmentId: number | null },
  report: { departmentId: number | null; status: string },
) {
  return user.departmentId != null && report.departmentId === user.departmentId && report.status !== "SUBMITTED";
}

/** แสดงชื่อผู้รายงานได้หรือไม่ (เรื่องไม่ระบุตัวตน เห็นเฉพาะเลขานุการ/ผู้ดูแล และตัวผู้รายงานเอง) */
export function canSeeReporter(user: CurrentUser, report: { isAnonymous: boolean; reporterId: number }) {
  return !report.isAnonymous || report.reporterId === user.id || user.roles.includes("SECRETARY") || user.roles.includes("ADMIN");
}
