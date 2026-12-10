"use server";

// จัดการผู้ใช้งาน (ADMIN) — ผู้ใช้หนึ่งคนมี 1 role

import bcrypt from "bcrypt";
import { revalidatePath } from "next/cache";
import { fail, int, type ActionResult } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import { diffFields } from "@/lib/audit-actions";
import { requireRole } from "@/lib/auth";
import { ALL_ROLES } from "@/lib/constants";
import { notify, usersWithRole } from "@/lib/notify";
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

export async function saveUser(id: number | null, input: UserInput): Promise<ActionResult<{ unassigned: number }>> {
  const admin = await requireRole("ADMIN");
  const err = validate(input, id == null);
  if (err) return fail(err);

  const email = input.email.trim().toLowerCase();
  const departmentId = input.departmentId != null ? int(input.departmentId) : null;
  const data = { email, name: input.name.trim().slice(0, 191), departmentId, active: !!input.active };

  if (id === admin.id && (input.role !== "ADMIN" || !input.active)) {
    return fail("ไม่สามารถลดสิทธิ์หรือปิดการใช้งานบัญชีของตัวเองได้");
  }

  let unassigned = 0;
  let saved: { id: number; name: string } | null = null;
  let snapshot: Record<string, unknown> | null = null;
  try {
    await prisma.$transaction(async (tx) => {
      const before =
        id == null
          ? null
          : await tx.user.findUnique({
              where: { id },
              select: { name: true, email: true, active: true, departmentId: true, department: { select: { name: true } }, roles: true },
            });
      if (before) {
        snapshot = { email: before.email, name: before.name, role: before.roles[0]?.role ?? "USER", department: before.department?.name ?? null, active: before.active };
      }
      const passwordHash = input.password ? await bcrypt.hash(input.password, 10) : undefined;
      const user =
        id == null
          ? await tx.user.create({ data: { ...data, passwordHash: passwordHash! } })
          : await tx.user.update({ where: { id }, data: { ...data, ...(passwordHash ? { passwordHash } : {}) } });
      await tx.userRole.deleteMany({ where: { userId: user.id } });
      await tx.userRole.create({ data: { userId: user.id, role: input.role } });
      saved = { id: user.id, name: user.name };

      // ย้ายหน่วยงาน: ถอดออกจากผู้รับผิดชอบของงานที่ยังไม่ปิดของหน่วยงานอื่น (เปิดเรื่องนั้นไม่ได้แล้ว)
      // เรื่องที่ปิด/ยกเลิกแล้วคงชื่อไว้เป็นประวัติ และผู้ใช้ยังเปิดดูได้แบบอ่านอย่างเดียว
      if (before && before.departmentId !== departmentId) {
        unassigned = await unassignOpenTasks(tx, user.id, user.name, departmentId, admin.id);
      }
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return fail("อีเมลนี้มีผู้ใช้แล้ว");
    console.error(e);
    return fail("บันทึกไม่สำเร็จ");
  }
  if (saved) {
    const target = saved as { id: number; name: string };
    const department = departmentId != null ? ((await prisma.department.findUnique({ where: { id: departmentId }, select: { name: true } }))?.name ?? null) : null;
    const changes = diffFields(
      { email: "อีเมล", name: "ชื่อ", role: "บทบาท", department: "หน่วยงาน", active: "เปิดใช้งาน" },
      snapshot,
      { email, name: data.name, role: input.role, department, active: data.active },
    );
    if (input.password) changes["รหัสผ่าน"] = ["(เดิม)", "(ตั้งใหม่)"];
    await audit({
      action: id == null ? "user.create" : "user.update",
      actor: admin,
      target: { type: "user", id: target.id, label: `${target.name} <${email}>` },
      summary:
        id == null
          ? `เพิ่มผู้ใช้ ${target.name} (${input.role})`
          : `แก้ไขผู้ใช้ ${target.name}: ${Object.keys(changes).join(", ") || "ไม่มีการเปลี่ยนแปลง"}${unassigned ? ` · ถอดจากงานค้าง ${unassigned} เรื่อง` : ""}`,
      detail: { changes, ...(unassigned ? { unassigned } : {}) },
    });
  }
  revalidatePath("/", "layout");
  return { ok: true, unassigned };
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function unassignOpenTasks(tx: Tx, userId: number, name: string, newDepartmentId: number | null, actorId: number) {
  const rows = await tx.reportAssignee.findMany({
    where: {
      userId,
      report: {
        status: { notIn: ["CLOSED", "CANCELLED"] },
        ...(newDepartmentId != null ? { OR: [{ departmentId: null }, { departmentId: { not: newDepartmentId } }] } : {}),
      },
    },
    select: { report: { select: { id: true, code: true, status: true } } },
  });
  if (rows.length === 0) return 0;

  const newDept = newDepartmentId != null ? await tx.department.findUnique({ where: { id: newDepartmentId }, select: { name: true } }) : null;
  await tx.reportAssignee.deleteMany({ where: { userId, reportId: { in: rows.map((r) => r.report.id) } } });
  await tx.statusHistory.createMany({
    data: rows.map((r) => ({
      reportId: r.report.id,
      from: r.report.status,
      to: r.report.status,
      actorId,
      note: `ถอด ${name} ออกจากผู้รับผิดชอบ (ย้ายไป${newDept ? `หน่วยงาน ${newDept.name}` : "ไม่มีหน่วยงาน"})`,
    })),
  });
  const staff = [...(await usersWithRole(tx, "SECRETARY")), ...(await usersWithRole(tx, "ADMIN"))];
  for (const r of rows) {
    await notify(tx, staff, `${name} ย้ายหน่วยงาน ถูกถอดจากผู้รับผิดชอบ ${r.report.code} — กรุณากำหนดผู้รับผิดชอบใหม่`, r.report.id, actorId);
  }
  return rows.length;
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
  await audit({ action: "user.delete", actor: admin, target: { type: "user", id, label: `${user.name} <${user.email}>` }, summary: `ลบผู้ใช้ ${user.name}` });
  revalidatePath("/admin/users");
  return { ok: true };
}
