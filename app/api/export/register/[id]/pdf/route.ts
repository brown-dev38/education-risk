import { canExport } from "@/lib/access";
import { audit } from "@/lib/audit";
import { getApiUser } from "@/lib/auth";
import { PdfUnavailableError, pdfResponse, renderOrigin, renderPdf } from "@/lib/pdf";
import { prisma } from "@/lib/prisma";

/** ดาวน์โหลด PDF ของรายการทะเบียนเดียว (ข้อมูล มาตรการ ประวัติ และเหตุการณ์ที่ผูก) */
export async function GET(req: Request, ctx: RouteContext<"/api/export/register/[id]/pdf">) {
  const user = await getApiUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (!canExport(user)) return new Response("Forbidden", { status: 403 });

  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });
  const risk = await prisma.riskRegister.findUnique({ where: { id }, select: { code: true } });
  if (!risk) return new Response("Not found", { status: 404 });

  try {
    const pdf = await renderPdf({
      origin: renderOrigin(req),
      path: `/export/register/${id}`,
      cookie: req.headers.get("cookie") ?? "",
      footer: `${risk.code} · Education Risk`,
    });
    await audit({ action: "export.risk_pdf", actor: user, target: { type: "risk", id, label: risk.code }, summary: `ส่งออก PDF รายการทะเบียน ${risk.code}` });
    return pdfResponse(pdf, `${risk.code}.pdf`);
  } catch (e) {
    console.error("PDF export failed", e);
    const msg = e instanceof PdfUnavailableError ? e.message : "สร้างไฟล์ PDF ไม่สำเร็จ";
    return new Response(msg, { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
