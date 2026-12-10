import "server-only";
import type { AuditAction } from "@/lib/audit-actions";
import { prisma } from "@/lib/prisma";

export type AuditEntry = {
  action: AuditAction;
  /** ผู้กระทำ (null = ไม่ทราบตัว) */
  actor?: { id: number; name: string } | null;
  /** ใช้แทน actor.name เช่น อีเมลที่พยายามเข้าสู่ระบบ */
  actorName?: string | null;
  target?: { type: string; id?: number | null; label?: string | null };
  summary: string;
  detail?: Record<string, unknown> | null;
  /** ไม่ระบุ = อ่านจาก header ของคำขอปัจจุบัน (Server Action / Route Handler) */
  ip?: string | null;
};

/** IP ผู้ใช้จาก header ที่ IIS ส่งต่อมา (X-Forwarded-For ตัวแรก / X-Real-IP) */
export function ipFrom(get: (name: string) => string | null | undefined) {
  const xff = get("x-forwarded-for")?.split(",")[0]?.trim();
  return (xff || get("x-real-ip")?.trim() || null)?.slice(0, 64) ?? null;
}

async function requestIp() {
  try {
    const { headers } = await import("next/headers");
    const h = await headers();
    return ipFrom((n) => h.get(n));
  } catch {
    return null; // นอกคำขอ (สคริปต์ / ทดสอบ)
  }
}

/**
 * บันทึก audit log — เรียกหลังการเปลี่ยนแปลงสำเร็จแล้ว
 * ไม่โยน error: บันทึกไม่สำเร็จต้องไม่ทำให้งานหลักล้ม (เขียน console.error แทน)
 */
export async function audit(entry: AuditEntry): Promise<void> {
  try {
    const ip = entry.ip !== undefined ? entry.ip : await requestIp();
    await prisma.auditLog.create({
      data: {
        action: entry.action,
        actorId: entry.actor?.id ?? null,
        actorName: (entry.actorName ?? entry.actor?.name ?? null)?.slice(0, 191) ?? null,
        targetType: entry.target?.type.slice(0, 32) ?? null,
        targetId: entry.target?.id ?? null,
        targetLabel: entry.target?.label?.slice(0, 191) ?? null,
        summary: entry.summary.slice(0, 5000),
        detail: entry.detail && Object.keys(entry.detail).length ? (entry.detail as object) : undefined,
        ip: ip ?? null,
      },
    });
  } catch (e) {
    console.error(`[audit] บันทึก ${entry.action} ไม่สำเร็จ`, e);
  }
}
