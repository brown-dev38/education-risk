"use server";

import type { ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * ทำเครื่องหมายว่าอ่านแล้ว (ไม่ระบุ ids = ทั้งหมดของตน)
 * ไม่ revalidatePath: การ refresh ทั้ง layout ที่ตอบกลับมาระหว่างกำลังเปลี่ยนหน้า ทำให้ router.push ถูกยกเลิก (กดแจ้งเตือนแล้วไม่ไป)
 * ผู้เรียกดึงข้อมูลใหม่เอง (กระดิ่งเรียก /api/notifications, หน้ารายการเรียก router.refresh)
 */
export async function markNotificationsRead(ids?: number[]): Promise<ActionResult> {
  const user = await getCurrentUser();
  await prisma.notification.updateMany({
    where: { userId: user.id, readAt: null, ...(ids?.length ? { id: { in: ids.filter(Number.isInteger).slice(0, 500) } } : {}) },
    data: { readAt: new Date() },
  });
  return { ok: true };
}
