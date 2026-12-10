import { canExport } from "@/lib/access";
import { audit } from "@/lib/audit";
import { getApiUser } from "@/lib/auth";
import { PdfUnavailableError, pdfResponse, renderOrigin, renderPdf } from "@/lib/pdf";

/** ดาวน์โหลด PDF ทะเบียนความเสี่ยงทั้งชุด (ตัวกรอง level, q, all เหมือนหน้าพิมพ์ /export/register) */
export async function GET(req: Request) {
  const user = await getApiUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (!canExport(user)) return new Response("Forbidden", { status: 403 });

  const url = new URL(req.url);
  const q = new URLSearchParams();
  for (const k of ["level", "q", "all"]) {
    const v = url.searchParams.get(k);
    if (v) q.set(k, v);
  }
  const stamp = new Date().toISOString().slice(0, 10);
  try {
    const pdf = await renderPdf({
      origin: renderOrigin(req),
      path: `/export/register${q.size ? `?${q}` : ""}`,
      cookie: req.headers.get("cookie") ?? "",
      footer: `Risk register · ${stamp}`,
    });
    await audit({ action: "export.register_pdf", actor: user, target: { type: "register", label: "ทะเบียนความเสี่ยง" }, summary: `ส่งออก PDF ทะเบียนความเสี่ยง${q.size ? ` (ตัวกรอง ${q})` : ""}` });
    return pdfResponse(pdf, `risk-register-${stamp}.pdf`);
  } catch (e) {
    console.error("PDF export failed", e);
    const msg = e instanceof PdfUnavailableError ? e.message : "สร้างไฟล์ PDF ไม่สำเร็จ";
    return new Response(msg, { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
