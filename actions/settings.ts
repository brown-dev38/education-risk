"use server";

// เกณฑ์เข้าคณะกรรมการ (ADMIN) — ใช้กับการประเมินครั้งถัดไป ไม่ย้อนเปลี่ยนผลประเมินที่บันทึกไว้แล้ว

import { revalidatePath } from "next/cache";
import { fail, int, type ActionResult } from "@/lib/action-result";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseScale, SCALE_KEYS, SCALE_LIMITS, SETTING_KEYS, SETTING_LIMITS, type RiskScales, type RiskSettings, type ScaleKind } from "@/lib/risk";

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

/** คำอธิบายระดับ 1–5 ที่แสดงตอนชี้ที่ตัวเลขในฟอร์มประเมิน */
export async function saveRiskScales(input: RiskScales): Promise<ActionResult> {
  await requireRole("ADMIN");
  const kinds: ScaleKind[] = ["likelihood", "impact"];
  const parsed = {} as RiskScales;
  for (const k of kinds) {
    const scale = parseScale(input?.[k]);
    if (!scale) {
      return fail(
        `${k === "likelihood" ? "โอกาสเกิด" : "ผลกระทบ"}: ต้องมีชื่อระดับครบ 5 ระดับ (ไม่เกิน ${SCALE_LIMITS.label} ตัวอักษร) คำอธิบายไม่เกิน ${SCALE_LIMITS.hint} ตัวอักษร`,
      );
    }
    parsed[k] = scale;
  }
  await prisma.$transaction(
    kinds.map((k) => {
      const value = JSON.stringify(parsed[k].map(({ label, hint }) => ({ label, hint })));
      return prisma.setting.upsert({ where: { key: SCALE_KEYS[k] }, create: { key: SCALE_KEYS[k], value }, update: { value } });
    }),
  );
  revalidatePath("/", "layout");
  return { ok: true };
}
