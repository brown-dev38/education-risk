"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** ทำเครื่องหมายว่าอ่านแล้ว (ไม่ระบุ ids = ทั้งหมดของตน) */
export async function markNotificationsRead(ids?: number[]): Promise<ActionResult> {
  const user = await getCurrentUser();
  await prisma.notification.updateMany({
    where: { userId: user.id, readAt: null, ...(ids?.length ? { id: { in: ids.filter(Number.isInteger) } } : {}) },
    data: { readAt: new Date() },
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
