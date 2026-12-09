import "server-only";
import { departmentTasksWhere } from "@/lib/access";
import { after } from "next/server";
import type { Prisma } from "@/lib/generated/prisma/client";
import { flushEmails } from "@/lib/mail";
import type { Role } from "@/lib/workflow";

type Tx = Prisma.TransactionClient;

const STAFF_ROLES: Role[] = ["SECRETARY", "ADMIN", "COMMITTEE"];

export async function usersWithRole(tx: Tx, role: Role, departmentId?: number | null) {
  const rows = await tx.user.findMany({
    where: {
      active: true,
      roles: { some: { role } },
      ...(departmentId != null ? { departmentId } : {}),
    },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/**
 * แยกผู้ใช้ในหน่วยงานรับผิดชอบเป็น:
 * - staffIds: เห็นหน้าเรื่อง /reports/[id] ได้ (SECRETARY / ADMIN / COMMITTEE)
 * - memberIds: บทบาท USER — แนบ reportId เฉพาะเมื่อเรื่องมอบหมายให้หน่วยงานนี้แล้ว (เปิดได้ผ่านงานของหน่วยงาน) ไม่เช่นนั้นคลิกแล้วติด 404
 */
export async function departmentRecipients(tx: Tx, departmentId: number) {
  const rows = await tx.user.findMany({
    where: { active: true, departmentId },
    select: { id: true, roles: { select: { role: true } } },
  });
  const staffIds: number[] = [];
  const memberIds: number[] = [];
  for (const r of rows) {
    if (r.roles.some((x) => STAFF_ROLES.includes(x.role))) staffIds.push(r.id);
    else memberIds.push(r.id);
  }
  return { staffIds, memberIds };
}

/**
 * แจ้งเตือนในระบบ + อีเมล (ส่งหลังตอบผู้ใช้แล้ว ผ่าน after() เพื่อให้ transaction commit ก่อน)
 * ไม่แจ้งผู้กระทำเอง
 */
export async function notify(
  tx: Tx,
  userIds: number[],
  message: string,
  reportId: number | null,
  exceptUserId?: number,
  opts?: { dedupeKey?: string; skipEmailFlush?: boolean },
) {
  const ids = [...new Set(userIds)].filter((id) => id !== exceptUserId);
  if (ids.length === 0) return 0;
  const res = await tx.notification.createMany({
    data: ids.map((userId) => ({
      userId,
      reportId,
      message: message.slice(0, 191),
      ...(opts?.dedupeKey ? { dedupeKey: opts.dedupeKey } : {}),
    })),
    ...(opts?.dedupeKey ? { skipDuplicates: true } : {}),
  });
  if (!opts?.skipEmailFlush) {
    after(() => flushEmails().catch((e) => console.error("flushEmails", e)));
  }
  return res.count;
}

/** แจ้งเตือนสมาชิกในหน่วยงานรับผิดชอบ (แยกผู้มีสิทธิ์เปิดเรื่องกับ USER นอกระบบ) */
export async function notifyDepartment(
  tx: Tx,
  departmentId: number,
  staffMessage: string,
  memberMessage: string,
  reportId: number,
  exceptUserId?: number,
  opts?: { dedupeKey?: string; skipEmailFlush?: boolean },
) {
  const { staffIds, memberIds } = await departmentRecipients(tx, departmentId);
  let count = 0;
  if (staffIds.length) {
    count += await notify(tx, staffIds, staffMessage, reportId, exceptUserId, opts);
  }
  if (memberIds.length) {
    const visible = await tx.riskReport.count({ where: { id: reportId, ...departmentTasksWhere(departmentId) } });
    count += await notify(tx, memberIds, memberMessage, visible ? reportId : null, exceptUserId, opts);
  }
  return count;
}
