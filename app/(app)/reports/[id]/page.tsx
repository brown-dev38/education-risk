import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ReportDetailView from "@/components/reports/report-detail-view";
import { isDepartmentMember, isInvolved, seesAllReports } from "@/lib/access";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getFormOptions, getReportDetail, listRegister, listSimilarReports } from "@/lib/queries";
import { recurrenceFor } from "@/lib/recurrence";
import { isOutsideRecurrenceWindow } from "@/lib/risk";
import { getRiskSettings } from "@/lib/settings";
import { ACCEPT_ATTR, MAX_FILES } from "@/lib/storage";

export const metadata: Metadata = { title: "รายละเอียดเรื่อง" };

export default async function ReportPage({ params }: PageProps<"/reports/[id]">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();

  const user = await getCurrentUser();
  const report = await getReportDetail(user, id);
  if (!report) notFound();

  // ข้อมูลฟอร์ม (คัดกรอง / แก้ไขย้อนหลัง) โหลดเฉพาะ SECRETARY / ADMIN
  const screener = hasRole(user, "SECRETARY", "ADMIN");
  const settings = await getRiskSettings();
  const [options, register, recurrenceNow, similar] = await Promise.all([
    screener ? getFormOptions() : { categories: [], departments: [], lookups: undefined },
    screener ? listRegister({ activeOnly: true }).then((r) => r.rows) : [],
    report.status === "IN_PROGRESS" && hasRole(user, "SECRETARY", "ADMIN")
      ? recurrenceFor(prisma, { riskId: report.riskId, report, asOf: new Date(), windowDays: settings.recurrenceWindowDays })
      : 0,
    // รายการเทียบเคียง ช่วยตัดสินใจรวมซ้ำ / รับเรื่องใหม่ (เฉพาะตอนรอคัดกรอง)
    report.status === "SUBMITTED" && screener ? listSimilarReports(report) : [],
  ]);

  // ป้าย "เลย N วัน" เฉพาะเจ้าหน้าที่ (ข้อมูลเกณฑ์ภายใน)
  const windowExpired =
    seesAllReports(user) &&
    report.status !== "CANCELLED" &&
    isOutsideRecurrenceWindow(report.occurredAt, new Date(), settings.recurrenceWindowDays);

  return (
    <ReportDetailView
      report={report}
      viewer={{
        id: user.id,
        roles: user.roles,
        staff: seesAllReports(user),
        department: !seesAllReports(user) && isDepartmentMember(user, report),
        // เคยรับผิดชอบ / บันทึกผล แต่ไม่ได้อยู่หน่วยงานนี้แล้ว: ดูงานของหน่วยงานได้อย่างเดียว
        involved: !seesAllReports(user) && !isDepartmentMember(user, report) && isInvolved(user, report),
      }}
      register={register}
      categories={options.categories}
      departments={options.departments}
      settings={settings}
      extras={{ recurrenceNow, windowExpired, similar, accept: ACCEPT_ATTR, maxFiles: MAX_FILES, lookups: options.lookups }}
    />
  );
}
