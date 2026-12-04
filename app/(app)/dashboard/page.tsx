import type { Metadata } from "next";
import DashboardView from "@/components/dashboard/dashboard-view";
import { getCurrentUser } from "@/lib/auth";
import { getDashboard, MATRIX_VIEWS, type MatrixView } from "@/lib/queries";

export const metadata: Metadata = { title: "แดชบอร์ด" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await getCurrentUser();
  const sp = await searchParams;
  const view = MATRIX_VIEWS.includes(sp.view as MatrixView) ? (sp.view as MatrixView) : undefined;
  const yearNum = typeof sp.year === "string" && /^\d{4}$/.test(sp.year) ? Number(sp.year) : null;
  const data = await getDashboard(user, { view, year: yearNum });
  return <DashboardView data={data} />;
}
