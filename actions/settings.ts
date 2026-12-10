"use server";

// เกณฑ์เข้าคณะกรรมการ (ADMIN) — ใช้กับการประเมินครั้งถัดไป ไม่ย้อนเปลี่ยนผลประเมินที่บันทึกไว้แล้ว

import { revalidatePath } from "next/cache";
import { fail, int, type ActionResult } from "@/lib/action-result";
import { audit } from "@/lib/audit";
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
  const user = await requireRole("ADMIN");
  const fields = Object.keys(SETTING_KEYS) as (keyof RiskSettings)[];
  const values = {} as RiskSettings;
  for (const f of fields) {
    const v = int(input?.[f]);
    const { min, max } = SETTING_LIMITS[f];
    if (v == null || v < min || v > max) return fail(`${LABEL[f]} ต้องเป็นจำนวนเต็ม ${min}–${max}`);
    values[f] = v;
  }
  const stored = await prisma.setting.findMany({ where: { key: { in: fields.map((f) => SETTING_KEYS[f]) } } });
  const old = new Map(stored.map((s) => [s.key, s.value]));
  const changes: Record<string, [unknown, unknown]> = {};
  for (const f of fields) {
    const prev = old.get(SETTING_KEYS[f]) ?? null;
    if (prev !== String(values[f])) changes[LABEL[f]] = [prev, values[f]];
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
  if (Object.keys(changes).length) {
    await audit({ action: "settings.criteria", actor: user, target: { type: "setting", label: "เกณฑ์ความเสี่ยง" }, summary: `แก้ไขเกณฑ์: ${Object.keys(changes).join(", ")}`, detail: { changes } });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** คำอธิบายระดับ 1–5 ที่แสดงตอนชี้ที่ตัวเลขในฟอร์มประเมิน */
export async function saveRiskScales(input: RiskScales): Promise<ActionResult> {
  const user = await requireRole("ADMIN");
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
  await audit({ action: "settings.scales", actor: user, target: { type: "setting", label: "คำอธิบายระดับ 1–5" }, summary: "แก้ไขคำอธิบายระดับโอกาสเกิดและผลกระทบ" });
  revalidatePath("/", "layout");
  return { ok: true };
}
