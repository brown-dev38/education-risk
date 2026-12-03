import type { Metadata } from "next";
import DashboardView from "@/components/dashboard/dashboard-view";
import { getCurrentUser } from "@/lib/auth";
import { getDashboard } from "@/lib/queries";

export const metadata: Metadata = { title: "แดชบอร์ด" };

export default async function DashboardPage() {
  const user = await getCurrentUser();
  const data = await getDashboard(user);
  return <DashboardView data={data} />;
}
