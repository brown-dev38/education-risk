// ตารางการเปลี่ยนสถานะ (docs/DESIGN.md ข้อ 4) — ใช้เป็น guard ทั้งฝั่ง server และซ่อน/แสดงปุ่มฝั่ง client
// ไฟล์นี้ไม่มี import ที่ไม่ใช่ type เพื่อให้ unit test รันด้วย node ได้ตรง ๆ

export type Role = "USER" | "SECRETARY" | "COMMITTEE" | "ADMIN";

export type ReportStatus = "SUBMITTED" | "IN_PROGRESS" | "COMMITTEE_REVIEW" | "EXTERNAL_REFERRAL" | "CLOSED" | "CANCELLED";

export type TransitionKey =
  | "assign"
  | "refer"
  | "cancel"
  | "resultClose"
  | "resultCommittee"
  | "closeCommittee"
  | "closeReferral";

export type Transition = {
  key: TransitionKey;
  from: ReportStatus;
  to: ReportStatus;
  roles: Role[];
  label: string;
};

/** หน่วยงานแก้ไขนอกระบบ เลขานุการ (SECRETARY) หรือ ADMIN บันทึกผลแทนและปิดเรื่อง */
export const TRANSITIONS: readonly Transition[] = [
  { key: "assign", from: "SUBMITTED", to: "IN_PROGRESS", roles: ["SECRETARY", "ADMIN"], label: "คัดกรองและมอบหมาย" },
  { key: "refer", from: "SUBMITTED", to: "EXTERNAL_REFERRAL", roles: ["SECRETARY", "ADMIN"], label: "ส่งต่อภายนอก" },
  { key: "cancel", from: "SUBMITTED", to: "CANCELLED", roles: ["SECRETARY", "ADMIN"], label: "ยกเลิก / รวมเรื่องซ้ำ" },
  { key: "resultClose", from: "IN_PROGRESS", to: "CLOSED", roles: ["SECRETARY", "ADMIN"], label: "บันทึกผลการแก้ไขและปิดเรื่อง" },
  {
    key: "resultCommittee",
    from: "IN_PROGRESS",
    to: "COMMITTEE_REVIEW",
    roles: ["SECRETARY", "ADMIN"],
    label: "บันทึกผลการแก้ไขและส่งเข้าคณะกรรมการ",
  },
  {
    key: "closeCommittee",
    from: "COMMITTEE_REVIEW",
    to: "CLOSED",
    roles: ["SECRETARY", "ADMIN"],
    label: "บันทึกมติคณะกรรมการและปิดเรื่อง",
  },
  { key: "closeReferral", from: "EXTERNAL_REFERRAL", to: "CLOSED", roles: ["SECRETARY", "ADMIN"], label: "ปิดเรื่อง (ส่งต่อภายนอก)" },
];

export type Actor = { roles: Role[] };
export type ReportRef = { status: ReportStatus };

export function findTransition(key: TransitionKey): Transition {
  const t = TRANSITIONS.find((x) => x.key === key);
  if (!t) throw new Error(`ไม่รู้จัก transition: ${key}`);
  return t;
}

/** ตรวจว่า actor ทำ transition นี้กับเรื่องนี้ได้หรือไม่ คืนเหตุผลถ้าไม่ได้ */
export function checkTransition(key: TransitionKey, report: ReportRef, actor: Actor): { ok: true } | { ok: false; reason: string } {
  const t = findTransition(key);
  if (report.status !== t.from) {
    return { ok: false, reason: "สถานะของเรื่องเปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่" };
  }
  if (!t.roles.some((r) => actor.roles.includes(r))) {
    return { ok: false, reason: "ไม่มีสิทธิ์ดำเนินการขั้นนี้" };
  }
  return { ok: true };
}

/** transition ที่ actor ทำได้ในสถานะปัจจุบัน (ใช้แสดงแผง "สิ่งที่ต้องทำ") */
export function availableTransitions(report: ReportRef, actor: Actor): Transition[] {
  return TRANSITIONS.filter((t) => checkTransition(t.key, report, actor).ok);
}
