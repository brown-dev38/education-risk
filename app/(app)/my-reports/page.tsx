import { Button } from "antd";
import type { Metadata } from "next";
import Link from "next/link";
import PageHeader from "@/components/page-header";
import ReportTable from "@/components/reports/report-table";
import { getCurrentUser } from "@/lib/auth";
import { listReports } from "@/lib/queries";

export const metadata: Metadata = { title: "เรื่องที่ฉันรายงาน" };

export default async function MyReportsPage() {
  const user = await getCurrentUser();
  const rows = await listReports(user, { mine: true });
  return (
    <div className="mx-auto max-w-350">
      <PageHeader
        title="เรื่องที่ฉันรายงาน"
        description="ติดตามสถานะเรื่องที่คุณรายงาน ระบบจะแจ้งเตือนเมื่อปิดเรื่อง"
        extra={
          <Link href="/reports/new">
            <Button type="primary">รายงานเหตุการณ์ใหม่</Button>
          </Link>
        }
      />
      <ReportTable rows={rows} emptyText="คุณยังไม่เคยรายงานเหตุการณ์" />
    </div>
  );
}
