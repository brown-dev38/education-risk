import type { Metadata } from "next";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import PrintToolbar from "@/components/print-toolbar";
import { canExport } from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import { RISK_LEVEL_META, STATUS_META } from "@/lib/constants";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { getReportDetail } from "@/lib/queries";
import { reportSections, type ExportSection } from "@/lib/report-export";
import { levelOf } from "@/lib/risk";
import { getRiskScales } from "@/lib/settings";

export const metadata: Metadata = { title: "รายงานเหตุการณ์" };

/** ค่าที่ยาวหรือหลายบรรทัด แสดงเต็มความกว้าง ที่เหลือจัดเป็น 2 คอลัมน์ */
const isLong = (v: string) => v.length > 70 || v.includes("\n");
/** อยู่ในหัวรายงานแล้ว ไม่ต้องซ้ำในตาราง */
const IN_HEADER = new Set(["เลขที่", "หัวข้อ"]);

/** เรื่องเดียวสำหรับพิมพ์ / ดาวน์โหลด PDF (A4 แนวตั้ง ใช้ฟอนต์ไทยของเว็บ) */
export default async function PrintReportPage({ params }: PageProps<"/export/reports/[id]">) {
  const user = await getCurrentUser();
  if (!canExport(user)) redirect("/dashboard");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [report, scales] = await Promise.all([getReportDetail(user, id), getRiskScales()]);
  if (!report) notFound();
  const sections = reportSections(report, scales);
  const history = sections.find((s) => s.title === "ประวัติการดำเนินการ");
  const latest = report.assessments.at(-1);
  const level = latest ? RISK_LEVEL_META[levelOf(latest.score)] : null;

  const summary: [string, React.ReactNode][] = [
    ["สถานะ", STATUS_META[report.status].label],
    ["หมวดความเสี่ยงหลัก", report.category.name],
    ["วันที่เกิดเหตุ", fmtDate(report.occurredAt)],
    ["หน่วยงานรับผิดชอบ", report.department?.name ?? "ยังไม่มอบหมาย"],
    [
      "ระดับความเสี่ยงล่าสุด",
      level && latest ? (
        <span style={{ color: level.fg }} className="font-semibold">
          {level.label} ({latest.likelihood}×{latest.impact}={latest.score})
        </span>
      ) : (
        "ยังไม่ประเมิน"
      ),
    ],
    ["ทะเบียนความเสี่ยง", report.risk ? report.risk.code : "—"],
  ];

  return (
    <div className="print-page print-portrait mx-auto max-w-[820px] p-8 text-[12.5px] leading-relaxed text-ink">
      <PrintToolbar pdfHref={`/api/export/reports/${report.id}/pdf`} />

      <header className="mb-4 flex items-start gap-4 border-b-2 border-primary pb-3">
        <Image src="/logo.png" alt="" width={48} height={48} />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] text-ink-muted">รายงานเหตุการณ์ความเสี่ยงด้านการศึกษา · คณะแพทยศาสตร์ มหาวิทยาลัยพะเยา</div>
          <h1 className="m-0 mt-0.5 text-lg leading-snug font-bold text-green-dark">{report.title}</h1>
          <div className="mt-0.5 text-[12px] font-semibold text-ink">
            {report.code}
            {report.isUrgent && <span className="ml-2 text-error-text">● เหตุเร่งด่วน</span>}
          </div>
        </div>
        <div className="shrink-0 text-right text-[10.5px] leading-snug text-ink-muted">
          พิมพ์เมื่อ {fmtDateTime(new Date())}
          <br />
          โดย {user.name}
        </div>
      </header>

      <section className="mb-5 grid grid-cols-3 overflow-hidden rounded-lg border border-line" style={{ breakInside: "avoid" }}>
        {summary.map(([label, value], i) => (
          <div key={label} className={`bg-mint/50 px-3 py-2 ${i % 3 ? "border-l border-line" : ""} ${i >= 3 ? "border-t border-line" : ""}`}>
            <div className="text-[10.5px] text-ink-muted">{label}</div>
            <div className="font-medium">{value}</div>
          </div>
        ))}
      </section>

      {sections
        .filter((s) => s !== history)
        .map((s) => (
          <Section key={s.title} section={s} />
        ))}

      {history && history.rows.length > 0 && (
        <section className="mb-4">
          <SectionTitle>{history.title}</SectionTitle>
          <table className="print-table w-full border-collapse text-[11.5px]">
            <thead>
              <tr>
                <th className="w-36">วันที่</th>
                <th>รายการ</th>
              </tr>
            </thead>
            <tbody>
              {history.rows.map(([when, what], i) => (
                <tr key={i}>
                  <td className="align-top whitespace-nowrap">{when}</td>
                  <td className="whitespace-pre-wrap">{what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  // ไม่ให้หัวข้อค้างท้ายหน้าโดยไม่มีเนื้อหาตาม
  return (
    <h2 className="mb-1.5 border-l-4 border-primary pl-2 text-[14px] font-semibold text-green-dark" style={{ breakAfter: "avoid" }}>
      {children}
    </h2>
  );
}

/** ค่าสั้นจัดเป็นตาราง 2 คู่ต่อแถว ค่ายาวแสดงเต็มความกว้างด้านล่าง — ตัดหน้าได้ระหว่างแถว */
function Section({ section }: { section: ExportSection }) {
  const rows = section.rows.filter(([label]) => !IN_HEADER.has(label));
  const short = rows.filter(([, v]) => !isLong(v));
  const long = rows.filter(([, v]) => isLong(v));
  const pairs: [string, string][][] = [];
  for (let i = 0; i < short.length; i += 2) pairs.push(short.slice(i, i + 2));

  return (
    <section className="mb-4">
      <SectionTitle>{section.title}</SectionTitle>
      {pairs.length > 0 && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col className="w-[19%]" />
            <col className="w-[31%]" />
            <col className="w-[19%]" />
            <col className="w-[31%]" />
          </colgroup>
          <tbody>
            {pairs.map((pair) => (
              <tr key={pair[0][0]}>
                {pair.map(([label, value]) => (
                  <Cell key={label} label={label} value={value} />
                ))}
                {pair.length === 1 && <td colSpan={2} />}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {long.map(([label, value]) => (
        <div key={label} className="mt-2 rounded border border-line" style={{ breakInside: "avoid-page" }}>
          <div className="border-b border-line bg-mint px-2 py-1 text-[11.5px] font-semibold text-green-dark" style={{ breakAfter: "avoid" }}>
            {label}
          </div>
          <div className="px-2 py-1.5 whitespace-pre-wrap">{value}</div>
        </div>
      ))}
    </section>
  );
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <>
      <th className="text-[11.5px]">{label}</th>
      <td className="break-words">{value}</td>
    </>
  );
}
