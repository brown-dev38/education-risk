import type { Metadata } from "next";
import ReportForm from "@/components/report-form";
import { getCurrentUser } from "@/lib/auth";
import { getFormOptions } from "@/lib/queries";
import { ACCEPT_ATTR, MAX_FILES } from "@/lib/storage";

export const metadata: Metadata = { title: "รายงานเหตุการณ์" };

export default async function NewReportPage() {
  await getCurrentUser();
  const { categories } = await getFormOptions();
  return <ReportForm categories={categories} accept={ACCEPT_ATTR} maxFiles={MAX_FILES} />;
}
