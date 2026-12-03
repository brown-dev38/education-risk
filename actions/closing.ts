"use server";

// ปิดเรื่องที่ส่งต่อภายนอก (SECRETARY)

import { revalidatePath } from "next/cache";
import { date, fail, type ActionResult } from "@/lib/action-result";
import { requireRole } from "@/lib/auth";
import { notify } from "@/lib/notify";
import { errorMessage, transition } from "@/lib/workflow-server";

export async function closeReferral(input: { reportId: number; respondedAt: string; outcome: string }): Promise<ActionResult> {
  const user = await requireRole("SECRETARY", "ADMIN");
  const respondedAt = date(input.respondedAt);
  const outcome = input.outcome?.trim().slice(0, 5000) ?? "";
  if (!respondedAt) return fail("กรุณาระบุวันที่ได้รับตอบกลับ");
  if (!outcome) return fail("กรุณาสรุปผลการแก้ไขจากหน่วยงานภายนอก");

  try {
    await transition(input.reportId, "closeReferral", user, async (tx, report) => {
      await tx.externalReferral.update({ where: { reportId: report.id }, data: { respondedAt, outcome } });
      await notify(tx, [report.reporterId], `ปิดเรื่อง ${report.code} แล้ว (หน่วยงานภายนอกดำเนินการ)`, report.id, user.id);
      return { note: outcome, data: { closingSummary: outcome, closedAt: new Date() } };
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
