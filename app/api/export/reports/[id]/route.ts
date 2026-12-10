import { canExport } from "@/lib/access";
import { audit } from "@/lib/audit";
import { getApiUser } from "@/lib/auth";
import { getReportDetail } from "@/lib/queries";
import { reportSections, sectionsToCsv } from "@/lib/report-export";
import { getRiskScales } from "@/lib/settings";

/** Export เรื่องเดียวเป็น CSV: ADMIN / SECRETARY / COMMITTEE */
export async function GET(_req: Request, ctx: RouteContext<"/api/export/reports/[id]">) {
  const user = await getApiUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (!canExport(user)) return new Response("Forbidden", { status: 403 });

  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });
  const [report, scales] = await Promise.all([getReportDetail(user, id), getRiskScales()]);
  if (!report) return new Response("Not found", { status: 404 });
  await audit({ action: "export.report_csv", actor: user, target: { type: "report", id, label: report.code }, summary: `ส่งออก CSV เรื่อง ${report.code}` });

  return new Response(sectionsToCsv(reportSections(report, scales)), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${report.code}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
