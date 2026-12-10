import { canExport } from "@/lib/access";
import { audit } from "@/lib/audit";
import { getApiUser } from "@/lib/auth";
import { PdfUnavailableError, pdfResponse, renderOrigin, renderPdf } from "@/lib/pdf";
import { prisma } from "@/lib/prisma";
import { getReportDetail } from "@/lib/queries";

/** ดาวน์โหลด PDF ของเรื่องเดียว (ไม่ต้องผ่านหน้าต่างพิมพ์): ADMIN / SECRETARY / COMMITTEE */
export async function GET(req: Request, ctx: RouteContext<"/api/export/reports/[id]/pdf">) {
  const user = await getApiUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (!canExport(user)) return new Response("Forbidden", { status: 403 });

  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });
  // ตรวจสิทธิ์เห็นเรื่องก่อนเปิดเบราว์เซอร์
  if (!(await getReportDetail(user, id))) return new Response("Not found", { status: 404 });
  const { code } = (await prisma.riskReport.findUnique({ where: { id }, select: { code: true } }))!;

  try {
    const pdf = await renderPdf({
      origin: renderOrigin(req),
      path: `/export/reports/${id}`,
      cookie: req.headers.get("cookie") ?? "",
      footer: `${code} · Education Risk`,
    });
    await audit({ action: "export.report_pdf", actor: user, target: { type: "report", id, label: code }, summary: `ส่งออก PDF เรื่อง ${code}` });
    return pdfResponse(pdf, `${code}.pdf`);
  } catch (e) {
    console.error("PDF export failed", e);
    const msg = e instanceof PdfUnavailableError ? e.message : "สร้างไฟล์ PDF ไม่สำเร็จ";
    return new Response(msg, { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
