import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ReportDetailView from "@/components/reports/report-detail-view";
import { seesAllReports } from "@/lib/access";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getFormOptions, getReportDetail, listRegister } from "@/lib/queries";
import { recurrenceFor } from "@/lib/recurrence";
import { getRiskSettings } from "@/lib/settings";
import { ACCEPT_ATTR, MAX_FILES } from "@/lib/storage";

export const metadata: Metadata = { title: "รายละเอียดเรื่อง" };

export default async function ReportPage({ params }: PageProps<"/reports/[id]">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();

  const user = await getCurrentUser();
  const report = await getReportDetail(user, id);
  if (!report) notFound();

  // ข้อมูลฟอร์มคัดกรอง โหลดเฉพาะเมื่อผู้คัดกรองต้องใช้
  const screener = hasRole(user, "SECRETARY", "ADMIN");
  const needsScreening = report.status === "SUBMITTED" && screener;
  const settings = await getRiskSettings();
  const [options, register, recurrenceNow] = await Promise.all([
    needsScreening || (screener && report.status === "IN_PROGRESS")
      ? getFormOptions()
      : { categories: [], departments: [] },
    needsScreening ? listRegister({ activeOnly: true }).then((r) => r.rows) : [],
    report.status === "IN_PROGRESS" && hasRole(user, "SECRETARY", "ADMIN")
      ? recurrenceFor(prisma, { riskId: report.riskId, report, asOf: new Date(), windowDays: settings.recurrenceWindowDays })
      : 0,
  ]);

  return (
    <ReportDetailView
      report={report}
      viewer={{ id: user.id, roles: user.roles, staff: seesAllReports(user) }}
      register={register}
      categories={options.categories}
      departments={options.departments}
      settings={settings}
      extras={{ recurrenceNow, accept: ACCEPT_ATTR, maxFiles: MAX_FILES }}
    />
  );
}
