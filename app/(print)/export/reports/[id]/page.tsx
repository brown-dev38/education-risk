import type { Metadata } from "next";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import PrintToolbar from "@/components/print-toolbar";
import { canExport } from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { getReportDetail } from "@/lib/queries";
import { reportSections } from "@/lib/report-export";
import { getRiskScales } from "@/lib/settings";

export const metadata: Metadata = { title: "รายงานเหตุการณ์" };

/** เรื่องเดียวสำหรับพิมพ์ / บันทึกเป็น PDF (ใช้ฟอนต์ไทยของเว็บ) */
export default async function PrintReportPage({ params }: PageProps<"/export/reports/[id]">) {
  const user = await getCurrentUser();
  if (!canExport(user)) redirect("/dashboard");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [report, scales] = await Promise.all([getReportDetail(user, id), getRiskScales()]);
  if (!report) notFound();
  const sections = reportSections(report, scales);
  const history = sections.find((s) => s.title === "ประวัติการดำเนินการ");

  return (
    <div className="print-page mx-auto max-w-[900px] p-8 text-[13px] text-ink">
      <PrintToolbar />
      <header className="mb-5 flex items-center gap-4 border-b-2 border-primary pb-4">
        <Image src="/logo.png" alt="" width={56} height={56} />
        <div className="flex-1">
          <h1 className="m-0 text-xl font-bold text-green-dark">
            {report.code} · {report.title}
          </h1>
          <div className="text-ink-muted">รายงานเหตุการณ์ความเสี่ยงด้านการศึกษา · คณะแพทยศาสตร์ มหาวิทยาลัยพะเยา</div>
        </div>
        <div className="text-right text-xs text-ink-muted">
          พิมพ์เมื่อ {fmtDateTime(new Date())}
          <br />
          โดย {user.name}
        </div>
      </header>

      {sections
        .filter((s) => s !== history)
        .map((s) => (
          <section key={s.title} className="mb-5 break-inside-avoid">
            <h2 className="mb-2 text-base font-semibold text-green-dark">{s.title}</h2>
            <table className="print-table w-full border-collapse">
              <tbody>
                {s.rows.map(([label, value]) => (
                  <tr key={label}>
                    <th className="w-56 text-left align-top">{label}</th>
                    <td className="whitespace-pre-wrap">{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}

      {history && (
        <section className="mb-5">
          <h2 className="mb-2 text-base font-semibold text-green-dark">{history.title}</h2>
          <table className="print-table w-full border-collapse">
            <thead>
              <tr>
                <th className="w-40">วันที่</th>
                <th>รายการ</th>
              </tr>
            </thead>
            <tbody>
              {history.rows.map(([when, what], i) => (
                <tr key={i}>
                  <td className="align-top whitespace-nowrap">{when}</td>
                  <td>{what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
