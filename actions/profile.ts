"use server";

// ข้อมูลของฉัน: ผู้ใช้แก้ชื่อและเปลี่ยนรหัสผ่านของตนเอง
// (อีเมล หน่วยงาน และสิทธิ์ ADMIN แก้ที่หน้าผู้ใช้งาน)

import bcrypt from "bcrypt";
import { revalidatePath } from "next/cache";
import { fail, type ActionResult } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const MIN_PASSWORD = 8;

export async function updateProfile(input: { name: string }): Promise<ActionResult> {
  const user = await getCurrentUser();
  const name = String(input.name ?? "").trim().slice(0, 191);
  if (!name) return fail("กรุณาระบุชื่อ-สกุล");
  await prisma.user.update({ where: { id: user.id }, data: { name } });
  if (name !== user.name) {
    await audit({ action: "user.profile", actor: { id: user.id, name }, target: { type: "user", id: user.id, label: name }, summary: `เปลี่ยนชื่อจาก ${user.name} เป็น ${name}` });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function changePassword(input: { current: string; next: string }): Promise<ActionResult> {
  const user = await getCurrentUser();
  const current = String(input.current ?? "");
  const next = String(input.next ?? "");
  if (next.length < MIN_PASSWORD) return fail(`รหัสผ่านใหม่ต้องมีอย่างน้อย ${MIN_PASSWORD} ตัวอักษร`);
  if (next.length > 200) return fail("รหัสผ่านยาวเกินไป");
  if (next === current) return fail("รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสเดิม");

  const row = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
  if (!row || !(await bcrypt.compare(current, row.passwordHash))) return fail("รหัสผ่านปัจจุบันไม่ถูกต้อง");

  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 10) } });
  await audit({ action: "auth.password_change", actor: user, target: { type: "user", id: user.id, label: user.name }, summary: `${user.name} เปลี่ยนรหัสผ่านของตนเอง` });
  return { ok: true };
}
