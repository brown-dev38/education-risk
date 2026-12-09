// ตรรกะ Risk Matrix 5×5 และจุดตัดสินใจเข้าคณะกรรมการ (docs/DESIGN.md ข้อ 5)
// ไฟล์นี้ไม่มี import เพื่อใช้ได้ทั้งฝั่ง server, client และ unit test

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "EXTREME";
export type CommitteeTrigger = "SCORE" | "IMPACT" | "LIKELIHOOD" | "RECURRENCE" | "UNRESOLVED";

export type RiskSettings = {
  /** คะแนนขั้นต่ำที่ต้องเข้าคณะกรรมการ (ค่าตั้งต้น 10 = ระดับสูงขึ้นไป) */
  committeeScore: number;
  /** ระดับผลกระทบขั้นต่ำที่ต้องเข้าคณะกรรมการ (1–5) */
  committeeImpact: number;
  /** ระดับโอกาสเกิดขั้นต่ำที่ต้องเข้าคณะกรรมการ (1–5) */
  committeeLikelihood: number;
  /** ช่วงเวลาย้อนหลังที่นับการเกิดซ้ำ (วัน) */
  recurrenceWindowDays: number;
  /** จำนวนครั้งที่ถือว่า "ซ้ำบ่อย" */
  recurrenceThreshold: number;
};

export const DEFAULT_RISK_SETTINGS: RiskSettings = {
  committeeScore: 10,
  committeeImpact: 4,
  committeeLikelihood: 4,
  recurrenceWindowDays: 90,
  recurrenceThreshold: 3,
};

/** ขอบเขตค่าที่ ADMIN ตั้งได้ */
export const SETTING_LIMITS: Record<keyof RiskSettings, { min: number; max: number }> = {
  committeeScore: { min: 1, max: 25 },
  committeeImpact: { min: 1, max: 5 },
  committeeLikelihood: { min: 1, max: 5 },
  recurrenceWindowDays: { min: 7, max: 1095 },
  recurrenceThreshold: { min: 2, max: 50 },
};

/** key ในตาราง Setting */
export const SETTING_KEYS = {
  committeeScore: "risk.committeeScore",
  committeeImpact: "risk.committeeImpact",
  committeeLikelihood: "risk.committeeLikelihood",
  recurrenceWindowDays: "recurrence.windowDays",
  recurrenceThreshold: "recurrence.threshold",
} as const satisfies Record<keyof RiskSettings, string>;

export function isScale(n: unknown): n is 1 | 2 | 3 | 4 | 5 {
  return Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 5;
}

export function calcScore(likelihood: number, impact: number): number {
  if (!isScale(likelihood) || !isScale(impact)) {
    throw new RangeError(`likelihood และ impact ต้องเป็นจำนวนเต็ม 1–5 (ได้ ${likelihood}, ${impact})`);
  }
  return likelihood * impact;
}

/** 1–4 ต่ำ, 5–9 ปานกลาง, 10–16 สูง, 17–25 สูงมาก */
export function levelOf(score: number): RiskLevel {
  if (score >= 17) return "EXTREME";
  if (score >= 10) return "HIGH";
  if (score >= 5) return "MEDIUM";
  return "LOW";
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * นับจำนวนเหตุการณ์ของรายการทะเบียนเดียวกันที่เกิดในช่วง windowDays ย้อนหลังจาก asOf (รวม asOf)
 * occurrences ควรรวมเรื่องปัจจุบันด้วย
 */
export function countRecurrence(occurrences: Date[], asOf: Date, windowDays: number): number {
  const from = asOf.getTime() - windowDays * DAY_MS;
  const to = asOf.getTime();
  return occurrences.filter((d) => d.getTime() >= from && d.getTime() <= to).length;
}

/**
 * เรื่องที่เกิดเหตุก่อนช่วง windowDays ย้อนหลังจาก asOf จึงไม่ถูกนับในเกณฑ์เกิดซ้ำแล้ว
 * ใช้ขอบเดียวกับ countRecurrence (เกิดตรงวันแรกของช่วงยังนับ)
 */
export function isOutsideRecurrenceWindow(occurredAt: Date, asOf: Date, windowDays: number): boolean {
  return occurredAt.getTime() < asOf.getTime() - windowDays * DAY_MS;
}

/** วันตัดของช่วงนับเกิดซ้ำ: เรื่องที่ occurredAt < ค่านี้ ถือว่าเลยช่วงแล้ว */
export function recurrenceCutoff(asOf: Date, windowDays: number): Date {
  return new Date(asOf.getTime() - windowDays * DAY_MS);
}

/**
 * เสนอระดับโอกาสเกิดจากความถี่จริง (ข้อ 5.1) แปลงเป็นอัตราต่อปีก่อนเทียบเกณฑ์
 * 1: ≤1/ปี · 2: ~1/ภาค (≤2/ปี) · 3: 2–3/ภาค (≤6/ปี) · 4: ≥1/เดือน (<52/ปี) · 5: ≥1/สัปดาห์
 */
export function suggestLikelihood(count: number, windowDays: number): 1 | 2 | 3 | 4 | 5 {
  if (windowDays <= 0) throw new RangeError("windowDays ต้องมากกว่า 0");
  const perYear = (count * 365) / windowDays;
  if (perYear >= 52) return 5;
  if (perYear >= 12) return 4;
  if (perYear > 2) return 3;
  if (perYear > 1) return 2;
  return 1;
}

/** เกณฑ์ข้อ 5.5 (OR) — คืนรายการเกณฑ์ที่เข้า ถ้าว่างแปลว่าไม่ต้องเข้าคณะกรรมการ */
export function committeeTriggers(
  input: {
    score: number;
    likelihood?: number | null;
    impact?: number | null;
    recurrenceCount: number;
    outcome?: "RESOLVED" | "UNRESOLVED" | null;
  },
  settings: RiskSettings = DEFAULT_RISK_SETTINGS,
): CommitteeTrigger[] {
  const triggers: CommitteeTrigger[] = [];
  if (input.score >= settings.committeeScore) triggers.push("SCORE");
  if (input.impact != null && input.impact >= settings.committeeImpact) triggers.push("IMPACT");
  if (input.likelihood != null && input.likelihood >= settings.committeeLikelihood) triggers.push("LIKELIHOOD");
  if (input.recurrenceCount >= settings.recurrenceThreshold) triggers.push("RECURRENCE");
  if (input.outcome === "UNRESOLVED") triggers.push("UNRESOLVED");
  return triggers;
}

export const TRIGGER_LABEL: Record<CommitteeTrigger, string> = {
  SCORE: "คะแนนความเสี่ยงสูง",
  IMPACT: "ผลกระทบสูง",
  LIKELIHOOD: "โอกาสเกิดสูง",
  RECURRENCE: "เกิดซ้ำบ่อย",
  UNRESOLVED: "ยุติปัญหาไม่ได้",
};

/* ---------------- คำอธิบายระดับ 1–5 (ข้อ 5.1–5.2) ---------------- */

export type ScaleKind = "likelihood" | "impact";
export type ScaleLevel = { value: number; label: string; hint: string };
export type RiskScales = Record<ScaleKind, ScaleLevel[]>;

/** key ในตาราง Setting (เก็บเป็น JSON [{label, hint}] 5 ระดับ) */
export const SCALE_KEYS = { likelihood: "scale.likelihood", impact: "scale.impact" } as const satisfies Record<ScaleKind, string>;

export const SCALE_LIMITS = { label: 40, hint: 300 } as const;

/**
 * ตรวจและแปลงค่าจาก Setting / ฟอร์ม เป็น 5 ระดับ
 * คืน null ถ้าไม่ครบหรือผิดรูปแบบ (ผู้เรียกใช้ค่าตั้งต้นแทน)
 */
export function parseScale(raw: unknown): ScaleLevel[] | null {
  if (!Array.isArray(raw) || raw.length !== 5) return null;
  const out: ScaleLevel[] = [];
  for (const [i, r] of raw.entries()) {
    const label = typeof r?.label === "string" ? r.label.trim() : "";
    const hint = typeof r?.hint === "string" ? r.hint.trim() : "";
    if (!label || label.length > SCALE_LIMITS.label || hint.length > SCALE_LIMITS.hint) return null;
    out.push({ value: i + 1, label, hint });
  }
  return out;
}

/** ค่าตั้งต้น — ADMIN แก้ข้อความได้ที่หน้าตั้งค่า (ไม่เปลี่ยนเกณฑ์ตัวเลขที่ระบบเสนอโอกาสเกิด) */
export const LIKELIHOOD_SCALE = [
  { value: 1, label: "น้อยมาก", hint: "ไม่เคยเกิด หรือ ≤ 1 ครั้ง/ปีการศึกษา" },
  { value: 2, label: "น้อย", hint: "ประมาณ 1 ครั้ง/ภาคการศึกษา" },
  { value: 3, label: "ปานกลาง", hint: "2–3 ครั้ง/ภาคการศึกษา" },
  { value: 4, label: "สูง", hint: "≥ 1 ครั้ง/เดือน" },
  { value: 5, label: "สูงมาก", hint: "≥ 1 ครั้ง/สัปดาห์ หรือเกิดแทบทุกรุ่น" },
] as const;

export const IMPACT_SCALE = [
  { value: 1, label: "เล็กน้อย", hint: "ไม่กระทบผลการเรียน แก้ได้ทันที, ผู้เรียน < 5 คน" },
  { value: 2, label: "น้อย", hint: "กระทบการเรียนเล็กน้อย ชดเชยได้ในรายวิชา" },
  { value: 3, label: "ปานกลาง", hint: "ต้องสอบ/ฝึกซ้ำ, บาดเจ็บเล็กน้อย, ไม่บรรลุ CLO บางข้อ" },
  { value: 4, label: "สูง", hint: "เลื่อนจบ, บาดเจ็บต้องรักษา, ไม่บรรลุ PLO, ร้องเรียนระดับมหาวิทยาลัย" },
  { value: 5, label: "รุนแรงมาก", hint: "อันตรายร้ายแรง, กระทบการรับรองหลักสูตร, ข่าวระดับประเทศ" },
] as const;

export const DEFAULT_SCALES: RiskScales = {
  likelihood: LIKELIHOOD_SCALE.map((l) => ({ ...l })),
  impact: IMPACT_SCALE.map((l) => ({ ...l })),
};
