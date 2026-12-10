// แทน lib/auth.ts ใน integration test (ดู setup.ts)
import { prisma } from "@/lib/prisma";
import type { Role } from "@/lib/workflow";

export type CurrentUser = {
  id: number;
  name: string;
  email: string;
  roles: Role[];
  departmentId: number | null;
  departmentName: string | null;
};

// เก็บใน globalThis: ไฟล์ test กับ setup อาจได้ instance ของโมดูลนี้คนละตัว (ESM/CJS)
const state = globalThis as unknown as { __itActor?: number | null };

/** ตั้งผู้ใช้ที่ "ล็อกอิน" อยู่ (null = ไม่ได้ล็อกอิน) */
export function setActor(id: number | null) {
  state.__itActor = id;
}

export const authOptions = {};

async function loadUser(id: number): Promise<CurrentUser | null> {
  const u = await prisma.user.findUnique({ where: { id }, include: { roles: true, department: true } });
  if (!u || !u.active) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    roles: u.roles.map((r) => r.role),
    departmentId: u.departmentId,
    departmentName: u.department?.name ?? null,
  };
}

export async function getCurrentUser(): Promise<CurrentUser> {
  const id = state.__itActor;
  if (id == null) throw new Error("REDIRECT /login");
  const u = await loadUser(id);
  if (!u) throw new Error("REDIRECT /login?disabled=1");
  return u;
}

export async function getApiUser(): Promise<CurrentUser | null> {
  const id = state.__itActor;
  return id == null ? null : loadUser(id);
}

export function hasRole(user: { roles: Role[] }, ...roles: Role[]) {
  return roles.some((r) => user.roles.includes(r));
}

export async function requireRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!hasRole(user, ...roles)) throw new Error("ไม่มีสิทธิ์ดำเนินการ");
  return user;
}
