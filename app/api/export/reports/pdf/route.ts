import { canExport } from "@/lib/access";
import { audit } from "@/lib/audit";
import { getApiUser } from "@/lib/auth";
import { PdfUnavailableError, pdfResponse, renderOrigin, renderPdf } from "@/lib/pdf";

/** ดาวน์โหลด PDF รายงานรวมตามตัวกรอง (query string เดียวกับหน้าพิมพ์ /export/reports) */
export async function GET(req: Request) {
  const user = await getApiUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (!canExport(user)) return new Response("Forbidden", { status: 403 });

  const url = new URL(req.url);
  // ส่งต่อเฉพาะตัวกรองที่หน้าพิมพ์รู้จัก
  const q = new URLSearchParams();
  for (const k of ["status", "q", "urgent", "from", "to"]) {
    const v = url.searchParams.get(k);
    if (v) q.set(k, v);
  }
  const stamp = new Date().toISOString().slice(0, 10);
  try {
    const pdf = await renderPdf({
      origin: renderOrigin(req),
      path: `/export/reports${q.size ? `?${q}` : ""}`,
      cookie: req.headers.get("cookie") ?? "",
      footer: `Education Risk report · ${stamp}`,
    });
    await audit({ action: "export.reports_pdf", actor: user, target: { type: "reports", label: "รายงานรวม" }, summary: `ส่งออก PDF รายงานรวม${q.size ? ` (ตัวกรอง ${q})` : ""}` });
    return pdfResponse(pdf, `education-risk-${stamp}.pdf`);
  } catch (e) {
    console.error("PDF export failed", e);
    const msg = e instanceof PdfUnavailableError ? e.message : "สร้างไฟล์ PDF ไม่สำเร็จ";
    return new Response(msg, { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
