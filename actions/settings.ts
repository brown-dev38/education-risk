"use server";

// เกณฑ์เข้าคณะกรรมการ (ADMIN) — ใช้กับการประเมินครั้งถัดไป ไม่ย้อนเปลี่ยนผลประเมินที่บันทึกไว้แล้ว

import { revalidatePath } from "next/cache";
import { fail, int, type ActionResult } from "@/lib/action-result";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SETTING_KEYS, SETTING_LIMITS, type RiskSettings } from "@/lib/risk";

const LABEL: Record<keyof RiskSettings, string> = {
  committeeScore: "คะแนนความเสี่ยง",
  committeeImpact: "ระดับผลกระทบ",
  committeeLikelihood: "ระดับโอกาสเกิด",
  recurrenceThreshold: "จำนวนครั้งที่เกิดซ้ำ",
  recurrenceWindowDays: "ช่วงเวลานับการเกิดซ้ำ",
};

export async function saveRiskSettings(input: RiskSettings): Promise<ActionResult> {
  await requireRole("ADMIN");
  const fields = Object.keys(SETTING_KEYS) as (keyof RiskSettings)[];
  const values = {} as RiskSettings;
  for (const f of fields) {
    const v = int(input?.[f]);
    const { min, max } = SETTING_LIMITS[f];
    if (v == null || v < min || v > max) return fail(`${LABEL[f]} ต้องเป็นจำนวนเต็ม ${min}–${max}`);
    values[f] = v;
  }
  await prisma.$transaction(
    fields.map((f) =>
      prisma.setting.upsert({
        where: { key: SETTING_KEYS[f] },
        create: { key: SETTING_KEYS[f], value: String(values[f]) },
        update: { value: String(values[f]) },
      }),
    ),
  );
  revalidatePath("/", "layout");
  return { ok: true };
}
