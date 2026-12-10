import type { Metadata } from "next";
import { redirect } from "next/navigation";
import RegisterView from "@/components/register/register-view";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { getFormOptions, listRegister } from "@/lib/queries";

export const metadata: Metadata = { title: "ทะเบียนความเสี่ยง" };

export default async function RiskRegisterPage() {
  const user = await getCurrentUser();
  if (!hasRole(user, "SECRETARY", "ADMIN", "COMMITTEE")) redirect("/dashboard");
  const canEdit = hasRole(user, "SECRETARY", "ADMIN");
  const [{ rows, settings }, options] = await Promise.all([
    listRegister(),
    canEdit ? getFormOptions() : { categories: [], departments: [] },
  ]);
  return <RegisterView rows={rows} settings={settings} canEdit={canEdit} canDelete={hasRole(user, "ADMIN")} {...options} />;
}
