// รหัสเหตุการณ์ของ audit log (ใช้ทั้งฝั่ง server และหน้าจอ ADMIN) — ไม่ import โค้ดฝั่ง server

export const AUDIT_GROUPS = {
  auth: "เข้าสู่ระบบ",
  user: "ผู้ใช้งาน",
  settings: "ตั้งค่าระบบ",
  register: "ทะเบียนความเสี่ยง",
  report: "เรื่องที่รายงาน",
  committee: "คณะกรรมการ",
  export: "ส่งออกข้อมูล",
} as const;

export type AuditGroup = keyof typeof AUDIT_GROUPS;

/** สีป้ายในหน้าจอ (ตรงกับ BadgeTone ใน lib/theme.ts) */
export type AuditTone = "neutral" | "success" | "warning" | "error" | "info";

export const AUDIT_ACTIONS = {
  "auth.login": { label: "เข้าสู่ระบบ", tone: "success" },
  "auth.login_failed": { label: "เข้าสู่ระบบไม่สำเร็จ", tone: "warning" },
  "auth.rate_limited": { label: "ถูกระงับการเข้าสู่ระบบชั่วคราว", tone: "error" },
  "auth.logout": { label: "ออกจากระบบ", tone: "neutral" },
  "auth.password_change": { label: "เปลี่ยนรหัสผ่านของตนเอง", tone: "info" },

  "user.create": { label: "เพิ่มผู้ใช้", tone: "success" },
  "user.update": { label: "แก้ไขผู้ใช้", tone: "info" },
  "user.delete": { label: "ลบผู้ใช้", tone: "error" },
  "user.profile": { label: "แก้ไขข้อมูลบัญชีของตนเอง", tone: "neutral" },

  "settings.criteria": { label: "แก้ไขเกณฑ์ความเสี่ยง", tone: "info" },
  "settings.scales": { label: "แก้ไขคำอธิบายระดับ 1–5", tone: "info" },
  "settings.option_create": { label: "เพิ่มข้อมูลพื้นฐาน", tone: "success" },
  "settings.option_update": { label: "แก้ไขข้อมูลพื้นฐาน", tone: "info" },
  "settings.option_delete": { label: "ลบข้อมูลพื้นฐาน", tone: "error" },

  "register.create": { label: "สร้างรายการทะเบียน", tone: "success" },
  "register.update": { label: "แก้ไขรายการทะเบียน", tone: "info" },
  "register.review": { label: "ทบทวน / ออกมาตรการ", tone: "info" },
  "register.delete": { label: "ลบรายการทะเบียน", tone: "error" },

  "report.delete": { label: "ลบเรื่อง", tone: "error" },

  "committee.meeting_update": { label: "แก้ไขการประชุม", tone: "info" },
  "committee.meeting_delete": { label: "ลบการประชุม", tone: "error" },

  "export.reports_excel": { label: "ส่งออก Excel รายงานรวม", tone: "neutral" },
  "export.reports_pdf": { label: "ส่งออก PDF รายงานรวม", tone: "neutral" },
  "export.report_csv": { label: "ส่งออก CSV รายเรื่อง", tone: "neutral" },
  "export.report_pdf": { label: "ส่งออก PDF รายเรื่อง", tone: "neutral" },
  "export.register_pdf": { label: "ส่งออก PDF ทะเบียน", tone: "neutral" },
  "export.risk_pdf": { label: "ส่งออก PDF รายการทะเบียน", tone: "neutral" },
} as const satisfies Record<string, { label: string; tone: AuditTone }>;

export type AuditAction = keyof typeof AUDIT_ACTIONS;

export const isAuditAction = (v: unknown): v is AuditAction => typeof v === "string" && v in AUDIT_ACTIONS;
export const isAuditGroup = (v: unknown): v is AuditGroup => typeof v === "string" && v in AUDIT_GROUPS;

export const groupOf = (action: string) => action.split(".")[0];

/** ชื่อเหตุการณ์สำหรับแสดงผล (รหัสที่ไม่รู้จัก เช่น เหตุการณ์จากเวอร์ชันเก่า แสดงรหัสเดิม) */
export function auditLabel(action: string) {
  return isAuditAction(action) ? AUDIT_ACTIONS[action].label : action;
}

export function auditTone(action: string): AuditTone {
  return isAuditAction(action) ? AUDIT_ACTIONS[action].tone : "neutral";
}

/** ค่าที่เปลี่ยน: { field: [ก่อน, หลัง] } เฉพาะ field ที่ค่าต่างกัน (เทียบแบบ JSON) */
export function diffFields(
  labels: Record<string, string>,
  before: Record<string, unknown> | null,
  after: Record<string, unknown>,
): Record<string, [unknown, unknown]> {
  const norm = (v: unknown) => (v instanceof Date ? v.toISOString() : (v ?? null));
  const out: Record<string, [unknown, unknown]> = {};
  for (const [key, label] of Object.entries(labels)) {
    if (!(key in after)) continue;
    const a = norm(before?.[key]);
    const b = norm(after[key]);
    if (JSON.stringify(a) !== JSON.stringify(b)) out[label] = [a, b];
  }
  return out;
}
