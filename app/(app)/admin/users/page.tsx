import type { Metadata } from "next";
import { redirect } from "next/navigation";
import UsersView from "@/components/admin/users-view";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Role } from "@/lib/workflow";

export const metadata: Metadata = { title: "ผู้ใช้งาน" };

export default async function UsersPage() {
  const me = await getCurrentUser();
  if (!hasRole(me, "ADMIN")) redirect("/dashboard");
  const [users, allDepartments] = await Promise.all([
    prisma.user.findMany({ include: { roles: true, department: true }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
    prisma.department.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);
  // หน่วยงานที่ปิดใช้งาน แสดงเฉพาะที่ผู้ใช้บางคนยังสังกัดอยู่ (เลือกใหม่ไม่ได้ แต่ยังเห็นค่าเดิม)
  const inUse = new Set(users.map((u) => u.departmentId));
  const departments = allDepartments
    .filter((d) => d.active || inUse.has(d.id))
    .map((d) => ({ id: d.id, name: d.active ? d.name : `${d.name} (ปิดใช้งาน)` }));
  return (
    <UsersView
      meId={me.id}
      departments={departments}
      users={users.map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name,
        role: (u.roles[0]?.role ?? "USER") as Role,
        departmentId: u.departmentId,
        department: u.department?.name ?? null,
        active: u.active,
      }))}
    />
  );
}
