import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import RegisterDetailView from "@/components/register/register-detail-view";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { getFormOptions, getRegisterDetail, listRegister } from "@/lib/queries";

export const metadata: Metadata = { title: "รายการทะเบียนความเสี่ยง" };

export default async function RiskDetailPage({ params }: PageProps<"/risk-register/[id]">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const user = await getCurrentUser();
  if (!hasRole(user, "SECRETARY", "ADMIN", "COMMITTEE")) redirect("/dashboard");

  const canEdit = hasRole(user, "SECRETARY", "ADMIN");
  const [risk, { rows, settings }, options] = await Promise.all([
    getRegisterDetail(id),
    listRegister(),
    canEdit ? getFormOptions() : { categories: [], departments: [] },
  ]);
  const row = rows.find((r) => r.id === id);
  if (!risk || !row) notFound();

  // หน่วยงานเห็นรายการทะเบียน แต่เห็นรายละเอียดเฉพาะเรื่องของหน่วยงานตน (ข้อ 8)
  const seesAll = hasRole(user, "SECRETARY", "COMMITTEE");
  const reports = risk.reports.map((r) => {
    const visible = seesAll || (r.departmentId != null && r.departmentId === user.departmentId);
    return {
      id: r.id,
      code: r.code,
      title: visible ? r.title : null,
      status: r.status,
      occurredAt: r.occurredAt.toISOString(),
      isUrgent: r.isUrgent,
      department: r.department?.name ?? null,
      scores: r.assessments.map((a) => ({ stage: a.stage, round: a.round, score: a.score })),
      visible,
    };
  });

  return <RegisterDetailView row={row} reports={reports} settings={settings} canEdit={canEdit} {...options} />;
}
