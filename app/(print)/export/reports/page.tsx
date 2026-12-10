import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import PrintToolbar from "@/components/print-toolbar";
import { canExport } from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import { describeFilters, getExportData, parseExportFilters } from "@/lib/export";
import { fmtDate, fmtDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "รายงานความเสี่ยงด้านการศึกษา" };

/** รายงานสำหรับพิมพ์ / บันทึกเป็น PDF — ใช้ฟอนต์ไทยของเว็บ จึงแสดงสระ/วรรณยุกต์ถูกต้อง */
export default async function PrintReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  if (!canExport(user)) redirect("/dashboard");
  const sp = await searchParams;
  const filters = parseExportFilters(sp);
  const qs = new URLSearchParams(
    Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" && ["status", "q", "urgent", "from", "to"].includes(k) ? [[k, v]] : [])),
  ).toString();
  const { rows, registerRows } = await getExportData(user, filters);
  const byStatus = rows.reduce<Record<string, number>>((m, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {});

  return (
    <div className="print-page print-landscape mx-auto max-w-[1100px] p-8 text-[12.5px] text-ink">
      <PrintToolbar pdfHref={`/api/export/reports/pdf${qs ? `?${qs}` : ""}`} />
      <header className="mb-5 flex items-center gap-4 border-b-2 border-primary pb-4">
        <Image src="/logo.png" alt="" width={56} height={56} />
        <div className="flex-1">
          <h1 className="m-0 text-xl font-bold text-green-dark">รายงานความเสี่ยงด้านการศึกษา</h1>
          <div className="text-ink-muted">คณะแพทยศาสตร์ มหาวิทยาลัยพะเยา · Education Risk</div>
          <div className="text-ink-muted">{describeFilters(filters)}</div>
        </div>
        <div className="text-right text-xs text-ink-muted">
          พิมพ์เมื่อ {fmtDateTime(new Date())}
          <br />
          โดย {user.name}
        </div>
      </header>

      <section className="mb-5 flex flex-wrap gap-3">
        <Stat label="ทั้งหมด" value={rows.length} />
        {Object.entries(byStatus).map(([k, v]) => (
          <Stat key={k} label={k} value={v} />
        ))}
      </section>

      <h2 className="mb-2 text-base font-semibold text-green-dark">เรื่องที่รายงาน</h2>
      <table className="print-table mb-8 w-full border-collapse">
        <thead>
          <tr>
            <th>เลขที่</th>
            <th>หัวข้อ / หมวด</th>
            <th>วันที่เกิด</th>
            <th>หน่วยงาน</th>
            <th>สถานะ</th>
            <th>ระดับ (เบื้องต้น → หลังแก้ไข)</th>
            <th>ทะเบียน</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="text-center text-ink-muted">
                ไม่มีเรื่องตามเงื่อนไข
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.code}>
              <td className="whitespace-nowrap">
                {r.urgent && "🚨 "}
                {r.code}
              </td>
              <td>
                {r.title}
                <div className="text-[11px] text-ink-muted">{r.category}</div>
              </td>
              <td className="whitespace-nowrap">{fmtDate(r.occurredAt)}</td>
              <td>{r.department || "—"}</td>
              <td className="whitespace-nowrap">{r.status}</td>
              <td className="whitespace-nowrap">
                {r.initialScore != null ? `${r.initialLevel} (${r.initialScore})` : "—"}
                {r.residualScore != null && ` → ${r.residualLevel} (${r.residualScore})`}
              </td>
              <td className="text-[11px]">{r.register || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="mb-2 text-base font-semibold text-green-dark" style={{ breakBefore: "page" }}>
        ทะเบียนความเสี่ยง
      </h2>
      <table className="print-table w-full border-collapse">
        <thead>
          <tr>
            <th>รหัส</th>
            <th>ความเสี่ยง</th>
            <th>หน่วยงานรับผิดชอบ</th>
            <th>ก่อนมาตรการ</th>
            <th>คงเหลือหลังประเมิน</th>
            <th>กำหนดทบทวน</th>
            <th>สถานะ</th>
            <th>เหตุการณ์</th>
          </tr>
        </thead>
        <tbody>
          {registerRows.map((r) => (
            <tr key={r.code}>
              <td className="whitespace-nowrap">{r.code}</td>
              <td>
                {r.title}
                <div className="text-[11px] text-ink-muted">
                  {r.category}
                  {r.program && ` · ${r.program}`}
                </div>
              </td>
              <td>{r.owner}</td>
              <td className="whitespace-nowrap">
                {r.level} ({r.likelihood}×{r.impact}={r.score})
              </td>
              <td className="whitespace-nowrap">
                {r.residualScore != null ? `${r.residualLevel} (${r.residualLikelihood}×${r.residualImpact}=${r.residualScore})` : "—"}
              </td>
              <td className="whitespace-nowrap">{fmtDate(r.reviewDueAt)}</td>
              <td>{r.status}</td>
              <td className="text-right">{r.reports}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-line px-4 py-2">
      <div className="text-[11px] text-ink-muted">{label}</div>
      <div className="text-lg font-bold">{value}</div>
    </div>
  );
}
