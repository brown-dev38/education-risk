import type { Metadata } from "next";
import { redirect } from "next/navigation";
import UsersView from "@/components/admin/users-view";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getFormOptions } from "@/lib/queries";
import type { Role } from "@/lib/workflow";

export const metadata: Metadata = { title: "ผู้ใช้งาน" };

export default async function UsersPage() {
  const me = await getCurrentUser();
  if (!hasRole(me, "ADMIN")) redirect("/dashboard");
  const [users, { departments }] = await Promise.all([
    prisma.user.findMany({ include: { roles: true, department: true }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
    getFormOptions(),
  ]);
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
