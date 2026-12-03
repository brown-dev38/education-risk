import "server-only";
import { prisma } from "@/lib/prisma";
import { DEFAULT_RISK_SETTINGS, SETTING_KEYS, type RiskSettings } from "@/lib/risk";

/** ค่าเกณฑ์จากตาราง Setting (ถ้าไม่มีหรือค่าเสีย ใช้ค่าตั้งต้น) */
export async function getRiskSettings(): Promise<RiskSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { in: Object.values(SETTING_KEYS) } } });
  const byKey = new Map(rows.map((r) => [r.key, Number(r.value)]));
  const pick = (field: keyof RiskSettings) => {
    const v = byKey.get(SETTING_KEYS[field]);
    return v != null && Number.isFinite(v) && v > 0 ? v : DEFAULT_RISK_SETTINGS[field];
  };
  return {
    committeeScore: pick("committeeScore"),
    recurrenceWindowDays: pick("recurrenceWindowDays"),
    recurrenceThreshold: pick("recurrenceThreshold"),
  };
}
