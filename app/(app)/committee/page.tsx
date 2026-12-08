import type { Metadata } from "next";
import { redirect } from "next/navigation";
import CommitteeView from "@/components/committee/committee-view";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { listCommitteeBoard, listMeetings, listPendingAgenda } from "@/lib/queries";

export const metadata: Metadata = { title: "วาระคณะกรรมการ" };

export default async function CommitteePage() {
  const user = await getCurrentUser();
  if (!hasRole(user, "SECRETARY", "ADMIN", "COMMITTEE")) redirect("/dashboard");
  const [meetings, pending, { watch }] = await Promise.all([listMeetings(), listPendingAgenda(), listCommitteeBoard()]);
  return (
    <CommitteeView
      meetings={meetings}
      pending={pending}
      watch={watch}
      canManage={hasRole(user, "SECRETARY", "ADMIN")}
      canDelete={hasRole(user, "ADMIN")}
    />
  );
}
