// มาตรการแก้ไขและป้องกัน (ใช้ทั้ง server และ client)

export type MeasureType = "CORRECTIVE" | "PREVENTIVE";
export type Measure = { type: MeasureType; detail: string };

export const MEASURE_LABEL: Record<MeasureType, string> = {
  CORRECTIVE: "แก้ไข",
  PREVENTIVE: "ป้องกัน",
};

export const MAX_MEASURES = 20;

/** อ่านมาตรการจาก JSON (ข้อมูลในฐานข้อมูลหรือที่ส่งมาจากฟอร์ม) ตัดรายการที่ว่างหรือไม่ถูกต้องทิ้ง */
export function parseMeasures(raw: unknown): Measure[] {
  let v = raw;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(v)) return [];
  const out: Measure[] = [];
  for (const m of v) {
    if (!m || typeof m !== "object") continue;
    const { type, detail } = m as Record<string, unknown>;
    if (type !== "CORRECTIVE" && type !== "PREVENTIVE") continue;
    const text = typeof detail === "string" ? detail.trim().slice(0, 2000) : "";
    if (text) out.push({ type, detail: text });
    if (out.length >= MAX_MEASURES) break;
  }
  return out;
}
