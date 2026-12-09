import type { Metadata } from "next";
import { redirect } from "next/navigation";
import DepartmentFilters from "@/components/department/department-filters";
import DepartmentHistory from "@/components/department/department-history";
import PageHeader from "@/components/page-header";
import ReportTable from "@/components/reports/report-table";
import { getCurrentUser } from "@/lib/auth";
import { listDepartmentHistory, listDepartmentTasks } from "@/lib/queries";

export const metadata: Metadata = { title: "งานของหน่วยงาน" };

/** งานที่เลขานุการคัดกรองและมอบหมายให้หน่วยงานของผู้ใช้ — สมาชิกทุกคนเห็น บันทึกผลแก้ไขได้ในหน้าเรื่อง */
export default async function DepartmentPage({ searchParams }: PageProps<"/department">) {
  const user = await getCurrentUser();
  if (user.departmentId == null) redirect("/dashboard");

  const sp = await searchParams;
  const history = sp.view === "history";
  const mine = sp.mine === "1";
  const [rows, done, open] = await Promise.all([
    history ? [] : listDepartmentTasks(user, { open: true, mine }),
    history ? listDepartmentHistory(user, { mine }) : [],
    listDepartmentTasks(user, { open: true }),
  ]);

  return (
    <div className="mx-auto max-w-350">
      <PageHeader
        title={`งานของหน่วยงาน · ${user.departmentName ?? ""}`}
        description={`กำลังดำเนินการ ${open.length} เรื่อง · เปิดเรื่องเพื่อบันทึกผลการแก้ไขและมาตรการป้องกัน เลขานุการจะประเมินและปิดเรื่องต่อ`}
      />
      <div className="flex flex-col gap-3">
        <DepartmentFilters />
        {history ? <DepartmentHistory rows={done} /> : <ReportTable rows={rows} emptyText="ไม่มีงานค้าง 🎉" />}
      </div>
    </div>
  );
}
