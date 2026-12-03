import "server-only";
import { after } from "next/server";
import type { Prisma } from "@/lib/generated/prisma/client";
import { flushEmails } from "@/lib/mail";
import type { Role } from "@/lib/workflow";

type Tx = Prisma.TransactionClient;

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
 * แจ้งเตือนในระบบ + อีเมล (ส่งหลังตอบผู้ใช้แล้ว ผ่าน after() เพื่อให้ transaction commit ก่อน)
 * ไม่แจ้งผู้กระทำเอง
 */
export async function notify(tx: Tx, userIds: number[], message: string, reportId: number | null, exceptUserId?: number) {
  const ids = [...new Set(userIds)].filter((id) => id !== exceptUserId);
  if (ids.length === 0) return;
  await tx.notification.createMany({ data: ids.map((userId) => ({ userId, reportId, message })) });
  after(() => flushEmails().catch((e) => console.error("flushEmails", e)));
}
