"use server";

// จัดการผู้ใช้งาน (ADMIN) — ผู้ใช้หนึ่งคนมี 1 role

import bcrypt from "bcrypt";
import { revalidatePath } from "next/cache";
import { fail, int, type ActionResult } from "@/lib/action-result";
import { requireRole } from "@/lib/auth";
import { ALL_ROLES } from "@/lib/constants";
import { prisma } from "@/lib/prisma";
import type { Role } from "@/lib/workflow";

export type UserInput = {
  email: string;
  name: string;
  role: Role;
  departmentId?: number | null;
  active: boolean;
  /** บังคับตอนสร้าง; ตอนแก้ไข เว้นว่าง = ไม่เปลี่ยน */
  password?: string;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(input: UserInput, creating: boolean) {
  if (!input.name?.trim()) return "กรุณาระบุชื่อ";
  if (!EMAIL.test(input.email?.trim() ?? "")) return "อีเมลไม่ถูกต้อง";
  if (!ALL_ROLES.includes(input.role)) return "กรุณาเลือกบทบาท";
  if (creating && !input.password) return "กรุณาตั้งรหัสผ่าน";
  if (input.password && input.password.length < 8) return "รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร";
  return null;
}

export async function saveUser(id: number | null, input: UserInput): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const err = validate(input, id == null);
  if (err) return fail(err);

  const email = input.email.trim().toLowerCase();
  const departmentId = input.departmentId != null ? int(input.departmentId) : null;
  const data = { email, name: input.name.trim().slice(0, 191), departmentId, active: !!input.active };

  if (id === admin.id && (input.role !== "ADMIN" || !input.active)) {
    return fail("ไม่สามารถลดสิทธิ์หรือปิดการใช้งานบัญชีของตัวเองได้");
  }

  try {
    await prisma.$transaction(async (tx) => {
      const passwordHash = input.password ? await bcrypt.hash(input.password, 10) : undefined;
      const user =
        id == null
          ? await tx.user.create({ data: { ...data, passwordHash: passwordHash! } })
          : await tx.user.update({ where: { id }, data: { ...data, ...(passwordHash ? { passwordHash } : {}) } });
      await tx.userRole.deleteMany({ where: { userId: user.id } });
      await tx.userRole.create({ data: { userId: user.id, role: input.role } });
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return fail("อีเมลนี้มีผู้ใช้แล้ว");
    console.error(e);
    return fail("บันทึกไม่สำเร็จ");
  }
  revalidatePath("/admin/users");
  return { ok: true };
}

/**
 * ลบผู้ใช้ (ADMIN)
 * ลบได้เฉพาะบัญชีที่ยังไม่มีประวัติในระบบ — ถ้าเคยรายงานหรือดำเนินการเรื่องใดแล้ว ต้องเก็บไว้เพื่อ audit trail
 * กรณีนั้นให้ "ปิดใช้งาน" แทน (เข้าสู่ระบบไม่ได้ แต่ชื่อยังอยู่ในประวัติ)
 */
export async function deleteUser(id: number): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  if (id === admin.id) return fail("ไม่สามารถลบบัญชีของตัวเองได้");

  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          reports: true,
          actionReports: true,
          assessments: true,
          confirmations: true,
          recordedDecisions: true,
          meetingsCreated: true,
          attachments: true,
          statusChanges: true,
          comments: true,
          assignedReports: true,
          assignmentsMade: true,
          registerEvents: true,
        },
      },
    },
  });
  if (!user) return fail("ไม่พบผู้ใช้");

  const used = Object.values(user._count).reduce((a, b) => a + b, 0);
  if (used > 0) {
    return fail(
      `${user.name} มีประวัติในระบบ (${user._count.reports} เรื่องที่รายงาน, ${used - user._count.reports} รายการดำเนินการ) จึงลบไม่ได้ เพื่อรักษาประวัติการดำเนินการ — ให้ปิดใช้งานบัญชีแทน`,
    );
  }

  await prisma.$transaction([
    prisma.userRole.deleteMany({ where: { userId: id } }),
    prisma.notification.deleteMany({ where: { userId: id } }),
    prisma.user.delete({ where: { id } }),
  ]);
  revalidatePath("/admin/users");
  return { ok: true };
}
