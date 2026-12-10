import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import RegisterDetailView from "@/components/register/register-detail-view";
import { isDepartmentMember, seesAllReports } from "@/lib/access";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { getFormOptions, getRegisterDetail, listRegister } from "@/lib/queries";
import { isOutsideRecurrenceWindow } from "@/lib/risk";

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

  // ADMIN / SECRETARY / COMMITTEE เห็นทุกเรื่อง · คนอื่นเห็นเฉพาะเรื่องที่มอบหมายให้หน่วยงานตน (ข้อ 8)
  const seesAll = seesAllReports(user);
  const now = new Date();
  const reports = risk.reports.map((r) => {
    const visible = seesAll || isDepartmentMember(user, r);
    return {
      id: r.id,
      code: r.code,
      title: visible ? r.title : null,
      status: r.status,
      occurredAt: r.occurredAt.toISOString(),
      isUrgent: r.isUrgent,
      windowExpired: r.status !== "CANCELLED" && isOutsideRecurrenceWindow(r.occurredAt, now, settings.recurrenceWindowDays),
      department: r.department?.name ?? null,
      scores: r.assessments.map((a) => ({ stage: a.stage, round: a.round, score: a.score })),
      visible,
    };
  });

  const history = risk.history.map((h) => ({
    id: h.id,
    event: h.event,
    fromScore: h.fromScore,
    likelihood: h.likelihood,
    impact: h.impact,
    score: h.score,
    measures: h.measures,
    note: h.note,
    actor: h.actor.name,
    createdAt: h.createdAt.toISOString(),
    report: h.report ? { id: h.report.id, code: h.report.code, visible: seesAll || isDepartmentMember(user, h.report) } : null,
  }));

  return <RegisterDetailView row={row} reports={reports} history={history} settings={settings} canEdit={canEdit} canDelete={hasRole(user, "ADMIN")} {...options} />;
}
