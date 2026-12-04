import "server-only";
import { prisma } from "@/lib/prisma";
import { DEFAULT_RISK_SETTINGS, SETTING_KEYS, SETTING_LIMITS, type RiskSettings } from "@/lib/risk";

/** ค่าเกณฑ์จากตาราง Setting (ถ้าไม่มีหรือค่าเสีย ใช้ค่าตั้งต้น) */
export async function getRiskSettings(): Promise<RiskSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { in: Object.values(SETTING_KEYS) } } });
  const byKey = new Map(rows.map((r) => [r.key, Number(r.value)]));
  const pick = (field: keyof RiskSettings) => {
    const v = byKey.get(SETTING_KEYS[field]);
    const { min, max } = SETTING_LIMITS[field];
    return v != null && Number.isInteger(v) && v >= min && v <= max ? v : DEFAULT_RISK_SETTINGS[field];
  };
  return Object.fromEntries((Object.keys(SETTING_KEYS) as (keyof RiskSettings)[]).map((f) => [f, pick(f)])) as RiskSettings;
}
