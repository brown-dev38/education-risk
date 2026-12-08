import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import MeetingView from "@/components/committee/meeting-view";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { getMeetingDetail, listPendingAgenda } from "@/lib/queries";

export const metadata: Metadata = { title: "การประชุมคณะกรรมการ" };

export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const user = await getCurrentUser();
  if (!hasRole(user, "SECRETARY", "ADMIN", "COMMITTEE")) redirect("/dashboard");

  const canManage = hasRole(user, "SECRETARY", "ADMIN");
  const [meeting, pending] = await Promise.all([getMeetingDetail(id), canManage ? listPendingAgenda() : []]);
  if (!meeting) notFound();

  const onAgenda = new Set(meeting.agenda.map((a) => a.reportId));
  const addable = pending.filter((p) => !onAgenda.has(p.id)).map((p) => ({ id: p.id, code: p.code, title: p.title }));

  return <MeetingView meeting={meeting} canManage={canManage} canDelete={hasRole(user, "ADMIN")} addable={addable} />;
}
