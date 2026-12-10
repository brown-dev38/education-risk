import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuditView from "@/components/admin/audit-view";
import { listAuditLogs, listStatusHistory, parseAuditFilters } from "@/lib/audit-queries";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "บันทึกการใช้งานระบบ" };

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const me = await getCurrentUser();
  if (!hasRole(me, "ADMIN")) redirect("/dashboard");

  const filters = parseAuditFilters(await searchParams);
  const users = await prisma.user.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });

  if (filters.tab === "reports") {
    const { rows, total } = await listStatusHistory(filters);
    return <AuditView tab="reports" rows={rows} total={total} filters={filters} users={users} />;
  }
  const { rows, total } = await listAuditLogs(filters);
  return <AuditView tab="system" rows={rows} total={total} filters={filters} users={users} />;
}
