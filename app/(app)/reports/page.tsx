import type { Metadata } from "next";
import { redirect } from "next/navigation";
import PageHeader from "@/components/page-header";
import ExportButton from "@/components/reports/export-button";
import ReportTable from "@/components/reports/report-table";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { isStatus } from "@/lib/constants";
import { canExport } from "@/lib/access";
import { listReports, recurrenceWindow } from "@/lib/queries";

export const metadata: Metadata = { title: "เรื่องทั้งหมด" };

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const user = await getCurrentUser();
  if (!hasRole(user, "SECRETARY", "ADMIN", "COMMITTEE")) redirect("/my-reports");

  const sp = await searchParams;
  const status = isStatus(sp.status) ? sp.status : undefined;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : undefined;
  const windowFilter = sp.window === "in" || sp.window === "out" ? sp.window : undefined;
  const [rows, { windowDays }] = await Promise.all([
    listReports(user, { status, urgent: sp.urgent === "1", q, window: windowFilter }),
    recurrenceWindow(),
  ]);

  const scope = "ทุกเรื่องในระบบ";
  return (
    <div className="mx-auto max-w-350">
      <PageHeader title="เรื่องทั้งหมด" description={`${scope} · ${rows.length} เรื่อง`} extra={canExport(user) && <ExportButton />} />
      <ReportTable
        rows={rows}
        showFilters
        windowDays={windowDays}
        emptyText="ไม่พบเรื่องตามเงื่อนไข"
        rowActions={{ canExport: canExport(user), canDelete: hasRole(user, "ADMIN") }}
      />
    </div>
  );
}
