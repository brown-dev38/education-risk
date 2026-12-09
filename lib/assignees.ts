import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { WorkflowError } from "@/lib/workflow-server";

type Tx = Prisma.TransactionClient;

/** แปลง input จากฟอร์มเป็นรายการ id ผู้ใช้ (ไม่ซ้ำ, สูงสุด 20 คน) */
export function parseAssigneeIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const ids = raw.map(Number).filter((n) => Number.isInteger(n) && n > 0);
  return [...new Set(ids)].slice(0, 20);
}

/**
 * ตั้งผู้รับผิดชอบรายบุคคลของเรื่อง (แทนที่รายการเดิมทั้งหมด)
 * ทุกคนต้องใช้งานอยู่และสังกัดหน่วยงานที่รับผิดชอบเรื่อง · departmentId = null ล้างรายชื่อทั้งหมด
 * คืน { added, names } — added = id ที่เพิ่งถูกเพิ่ม (ใช้แจ้งเตือน), names = ชื่อทั้งหมดตามลำดับ
 */
export async function setAssignees(tx: Tx, reportId: number, departmentId: number | null, userIds: number[], assignedById: number) {
  if (departmentId == null && userIds.length) throw new WorkflowError("กรุณาเลือกหน่วยงานก่อนระบุผู้รับผิดชอบ");
  const users = userIds.length && departmentId != null
    ? await tx.user.findMany({ where: { id: { in: userIds }, active: true, departmentId }, select: { id: true, name: true } })
    : [];
  if (users.length !== userIds.length) throw new WorkflowError("ผู้รับผิดชอบต้องเป็นผู้ใช้ที่ใช้งานอยู่ในหน่วยงานที่มอบหมาย");

  const before = await tx.reportAssignee.findMany({ where: { reportId }, select: { userId: true } });
  const prev = new Set(before.map((b) => b.userId));
  const next = new Set(userIds);

  await tx.reportAssignee.deleteMany({ where: { reportId, userId: { notIn: userIds } } });
  const added = userIds.filter((id) => !prev.has(id));
  if (added.length) {
    await tx.reportAssignee.createMany({ data: added.map((userId) => ({ reportId, userId, assignedById })) });
  }
  const byId = new Map(users.map((u) => [u.id, u.name]));
  return {
    added,
    removed: [...prev].filter((id) => !next.has(id)),
    names: userIds.map((id) => byId.get(id)!),
  };
}
