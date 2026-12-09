import type { Metadata } from "next";
import { redirect } from "next/navigation";
import PageHeader from "@/components/page-header";
import ReportTable from "@/components/reports/report-table";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { listInbox, recurrenceWindow } from "@/lib/queries";

export const metadata: Metadata = { title: "งานรอดำเนินการ" };

export default async function InboxPage() {
  const user = await getCurrentUser();
  if (!hasRole(user, "SECRETARY", "ADMIN")) redirect("/dashboard");
  const [rows, { windowDays }] = await Promise.all([listInbox(user), recurrenceWindow()]);
  const desc = hasRole(user, "SECRETARY", "ADMIN")
    ? "คัดกรอง · บันทึกผลการแก้ไขและปิดเรื่อง · บันทึกมติคณะกรรมการ · ติดตามเรื่องส่งต่อภายนอก"
    : "เรื่องรอคัดกรอง";
  return (
    <div className="mx-auto max-w-350">
      <PageHeader title={`งานรอดำเนินการ (${rows.length})`} description={desc} />
      <ReportTable rows={rows} windowDays={windowDays} emptyText="ไม่มีงานค้าง 🎉" />
    </div>
  );
}
