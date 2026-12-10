import ExcelJS from "exceljs";
import { canExport } from "@/lib/access";
import { audit } from "@/lib/audit";
import { getApiUser } from "@/lib/auth";
import { describeFilters, getExportData, parseExportFilters } from "@/lib/export";

/** Export รายงานเป็น Excel: ADMIN / SECRETARY / COMMITTEE */
export async function GET(req: Request) {
  const user = await getApiUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (!canExport(user)) return new Response("Forbidden", { status: 403 });

  const filters = parseExportFilters(new URL(req.url).searchParams);
  const { rows, registerRows } = await getExportData(user, filters);

  const wb = new ExcelJS.Workbook();
  wb.creator = "Education Risk";
  wb.created = new Date();

  const header = (ws: ExcelJS.Worksheet, title: string) => {
    ws.spliceRows(1, 0, [title], [describeFilters(filters)], []);
    ws.getRow(1).font = { bold: true, size: 14, color: { argb: "FF204D3C" } };
    ws.getRow(2).font = { italic: true, color: { argb: "FF6E7D73" } };
    const head = ws.getRow(4);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF32745B" } };
    head.alignment = { vertical: "middle", wrapText: true };
    ws.views = [{ state: "frozen", ySplit: 4 }];
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: ws.columnCount } };
  };

  const ws = wb.addWorksheet("เรื่องที่รายงาน");
  ws.columns = [
    { header: "เลขที่", key: "code", width: 15 },
    { header: "หัวข้อ", key: "title", width: 45 },
    { header: "หมวดความเสี่ยงหลัก", key: "category", width: 28 },
    { header: "ประเด็นย่อย", key: "topic", width: 28 },
    { header: "วันที่เกิดเหตุ", key: "occurredAt", width: 16, style: { numFmt: "dd/mm/yyyy hh:mm" } },
    { header: "หลักสูตร", key: "program", width: 22 },
    { header: "หน่วยงานหรือแหล่งฝึก", key: "site", width: 26 },
    { header: "ชั้นปี", key: "yearLevel", width: 18 },
    { header: "รายวิชาหรือกิจกรรม", key: "course", width: 26 },
    { header: "ผู้พบเห็นเหตุการณ์", key: "witness", width: 18 },
    { header: "สถานที่เพิ่มเติม", key: "location", width: 24 },
    { header: "ความรุนแรงที่ผู้รายงานประเมิน", key: "reportedSeverity", width: 14 },
    { header: "การช่วยเหลือที่ทำแล้ว", key: "immediateAction", width: 40 },
    { header: "หน่วยงาน", key: "department", width: 26 },
    { header: "สถานะ", key: "status", width: 18 },
    { header: "เร่งด่วน", key: "urgent", width: 10 },
    { header: "คะแนนเบื้องต้น", key: "initialScore", width: 12 },
    { header: "ระดับเบื้องต้น", key: "initialLevel", width: 12 },
    { header: "คะแนนหลังแก้ไข", key: "residualScore", width: 12 },
    { header: "ระดับหลังแก้ไข", key: "residualLevel", width: 12 },
    { header: "ทะเบียนความเสี่ยง", key: "register", width: 40 },
    { header: "ผู้รายงาน", key: "reporter", width: 22 },
    { header: "วันที่รายงาน", key: "createdAt", width: 16, style: { numFmt: "dd/mm/yyyy" } },
    { header: "ปิดเรื่องเมื่อ", key: "closedAt", width: 16, style: { numFmt: "dd/mm/yyyy" } },
    { header: "สรุปผล", key: "closingSummary", width: 50 },
  ];
  // Excel ไม่มี timezone: เลื่อนเป็นเวลาไทย (UTC+7) ให้วันที่/เวลาตรงกับที่เห็นในระบบ
  const th = (d: Date | null) => (d ? new Date(d.getTime() + 7 * 3600_000) : null);
  ws.addRows(
    rows.map((r) => ({ ...r, urgent: r.urgent ? "ใช่" : "", occurredAt: th(r.occurredAt), createdAt: th(r.createdAt), closedAt: th(r.closedAt) })),
  );
  header(ws, `รายงานความเสี่ยงด้านการศึกษา (${rows.length} เรื่อง)`);

  const wr = wb.addWorksheet("ทะเบียนความเสี่ยง");
  wr.columns = [
    { header: "รหัส", key: "code", width: 14 },
    { header: "ความเสี่ยง", key: "title", width: 45 },
    { header: "หมวดความเสี่ยงหลัก", key: "category", width: 28 },
    { header: "หลักสูตร", key: "program", width: 22 },
    { header: "หน่วยงานรับผิดชอบ", key: "owner", width: 26 },
    { header: "ลักษณะความเสี่ยงและผลกระทบที่อาจเกิด", key: "riskNature", width: 50 },
    { header: "โอกาสเกิด (ก่อนมาตรการ)", key: "likelihood", width: 12 },
    { header: "ผลกระทบ (ก่อนมาตรการ)", key: "impact", width: 12 },
    { header: "คะแนน (ก่อนมาตรการ)", key: "score", width: 12 },
    { header: "ระดับก่อนมาตรการ", key: "level", width: 14 },
    { header: "มาตรการควบคุมที่มีอยู่", key: "controls", width: 50 },
    { header: "มาตรการเพิ่มเติม", key: "extraMeasures", width: 50 },
    { header: "ตัวชี้วัดหรือวิธีติดตาม", key: "indicators", width: 40 },
    { header: "โอกาสเกิดคงเหลือ", key: "residualLikelihood", width: 12 },
    { header: "ผลกระทบคงเหลือ", key: "residualImpact", width: 12 },
    { header: "คะแนนคงเหลือ", key: "residualScore", width: 12 },
    { header: "ระดับคงเหลือหลังประเมิน", key: "residualLevel", width: 16 },
    { header: "กำหนดทบทวน", key: "reviewDueAt", width: 16, style: { numFmt: "dd/mm/yyyy" } },
    { header: "สถานะ", key: "status", width: 12 },
    { header: "เหตุการณ์ทั้งหมด", key: "reports", width: 14 },
  ];
  wr.addRows(registerRows.map((r) => ({ ...r, reviewDueAt: th(r.reviewDueAt) })));
  header(wr, `ทะเบียนความเสี่ยง (${registerRows.length} รายการ)`);

  const buf = await wb.xlsx.writeBuffer();
  await audit({
    action: "export.reports_excel",
    actor: user,
    target: { type: "reports", label: "รายงานรวม" },
    summary: `ส่งออก Excel ${rows.length} เรื่อง / ทะเบียน ${registerRows.length} รายการ · ${describeFilters(filters)}`,
  });
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="education-risk-${stamp}.xlsx"; filename*=UTF-8''${encodeURIComponent(`รายงานความเสี่ยงด้านการศึกษา-${stamp}.xlsx`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
