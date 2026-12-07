// ค่าคงที่สำหรับแสดงผล ตาม docs/DESIGN.md ข้อ 3–5
import type { BadgeTone } from "./theme";
import { levelOf, type RiskLevel } from "./risk";
import type { ReportStatus, Role } from "./workflow";

export type { ReportStatus, Role, RiskLevel };

/** label ภาษาไทย + โทนของ badge (สถานะเหลือ 5 ตามที่ผู้ใช้ขอ) */
export const STATUS_META: Record<ReportStatus, { label: string; tone: BadgeTone }> = {
  SUBMITTED: { label: "รอคัดกรอง", tone: "warning" },
  IN_PROGRESS: { label: "หน่วยงานดำเนินการ", tone: "info" },
  COMMITTEE_REVIEW: { label: "รอคณะกรรมการ", tone: "error" },
  EXTERNAL_REFERRAL: { label: "ส่งต่อภายนอก", tone: "neutral" },
  CLOSED: { label: "ปิดเรื่อง", tone: "success" },
  CANCELLED: { label: "ยกเลิก / ซ้ำ", tone: "neutral" },
};

export const STATUS_KEYS = Object.keys(STATUS_META) as ReportStatus[];

export function isStatus(v: unknown): v is ReportStatus {
  return typeof v === "string" && v in STATUS_META;
}

export const ROLE_META: Record<Role, { label: string; tone: BadgeTone; description: string }> = {
  ADMIN: { label: "ผู้ดูแลระบบ", tone: "info", description: "เห็นทั้งหมด คัดกรอง ปิดเรื่อง แก้ทะเบียน และจัดการผู้ใช้งาน" },
  SECRETARY: { label: "เลขานุการ", tone: "success", description: "คัดกรอง บันทึกผล ปิดเรื่อง จัดการประชุม export" },
  COMMITTEE: { label: "คณะกรรมการ", tone: "warning", description: "ดูภาพรวม ดูเรื่องทั้งหมด export" },
  USER: { label: "ผู้ใช้งาน", tone: "neutral", description: "ดูภาพรวมและรายงานเหตุการณ์" },
};

export const ALL_ROLES = Object.keys(ROLE_META) as Role[];

/** สีช่อง Risk Matrix */
export const RISK_LEVEL_META: Record<RiskLevel, { label: string; range: string; bg: string; fg: string; tone: BadgeTone }> = {
  LOW: { label: "ต่ำ", range: "1–4", bg: "#e3f2e6", fg: "#2c6b3c", tone: "success" },
  MEDIUM: { label: "ปานกลาง", range: "5–9", bg: "#fdf0dc", fg: "#8a5a12", tone: "warning" },
  HIGH: { label: "สูง", range: "10–16", bg: "#fbd9c4", fg: "#8a3f12", tone: "error" },
  EXTREME: { label: "สูงมาก", range: "17–25", bg: "#f2b8aa", fg: "#7a2614", tone: "error" },
};

export const riskLevelOf = levelOf;

/** cookie จำสถานะย่อ/ขยาย sidebar */
export const SIDER_COOKIE = "edrisk_sider";
