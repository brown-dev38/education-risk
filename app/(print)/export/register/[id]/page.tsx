import type { Metadata } from "next";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import PrintToolbar from "@/components/print-toolbar";
import { canExport, isDepartmentMember, seesAllReports } from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import { RISK_LEVEL_META, STATUS_META } from "@/lib/constants";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { getRegisterDetail, listRegister } from "@/lib/queries";
import { levelOf } from "@/lib/risk";

export const metadata: Metadata = { title: "รายการทะเบียนความเสี่ยง" };

const STATUS_LABEL = { ACTIVE: "ใช้งาน", MONITORING: "เฝ้าติดตาม", RETIRED: "เลิกใช้" } as const;
const EVENT_LABEL = {
  CREATE: "สร้างรายการ",
  ASSESSMENT: "ประเมินจากเหตุการณ์",
  REVIEW: "ทบทวน / ออกมาตรการ",
  COMMITTEE: "มติคณะกรรมการ",
  EDIT: "แก้ไขข้อมูล",
} as const;

function levelText(score: number | null, l?: number | null, i?: number | null) {
  if (score == null) return "—";
  return `${RISK_LEVEL_META[levelOf(score)].label}${l != null && i != null ? ` (${l}×${i}=${score})` : ` (${score})`}`;
}

/** รายการทะเบียนเดียวสำหรับพิมพ์ / ดาวน์โหลด PDF (A4 แนวตั้ง) */
export default async function PrintRegisterItemPage({ params }: PageProps<"/export/register/[id]">) {
  const user = await getCurrentUser();
  if (!canExport(user)) redirect("/dashboard");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [risk, { rows, settings }] = await Promise.all([getRegisterDetail(id), listRegister()]);
  const row = rows.find((r) => r.id === id);
  if (!risk || !row) notFound();
  const seesAll = seesAllReports(user);
  const latest = RISK_LEVEL_META[levelOf(row.latestScore)];

  const summary: [string, React.ReactNode][] = [
    ["สถานะ", STATUS_LABEL[row.status]],
    ["หมวดความเสี่ยงหลัก", row.category],
    ["หน่วยงานรับผิดชอบ", row.ownerDepartment],
    ["ระดับก่อนมาตรการ", levelText(row.score, row.likelihood, row.impact)],
    [
      "ระดับคงเหลือหลังประเมิน",
      row.residualScore == null ? "ยังไม่ประเมิน" : (
        <span className="font-semibold" style={{ color: latest.fg }}>
          {levelText(row.residualScore, row.residualLikelihood, row.residualImpact)}
        </span>
      ),
    ],
    ["กำหนดทบทวน", fmtDate(row.reviewDueAt)],
  ];
  const details: [string, string | null][] = [
    ["รายละเอียด", row.description],
    ["ลักษณะความเสี่ยงและผลกระทบที่อาจเกิด", row.riskNature],
    ["มาตรการควบคุมที่มีอยู่", row.controls],
    ["มาตรการเพิ่มเติม", row.extraMeasures],
    ["ตัวชี้วัดหรือวิธีติดตาม", row.indicators],
  ];

  return (
    <div className="print-page print-portrait mx-auto max-w-[820px] p-8 text-[12.5px] leading-relaxed text-ink">
      <PrintToolbar pdfHref={`/api/export/register/${row.id}/pdf`} />
      <header className="mb-4 flex items-start gap-4 border-b-2 border-primary pb-3">
        <Image src="/logo.png" alt="" width={48} height={48} />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] text-ink-muted">ทะเบียนความเสี่ยงด้านการศึกษา · คณะแพทยศาสตร์ มหาวิทยาลัยพะเยา</div>
          <h1 className="m-0 mt-0.5 text-lg leading-snug font-bold text-green-dark">{row.title}</h1>
          <div className="mt-0.5 text-[12px] font-semibold">
            {row.code}
            {row.program && <span className="font-normal text-ink-muted"> · หลักสูตร {row.program}</span>}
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

      <section className="mb-4">
        <Title>ข้อมูลความเสี่ยงและมาตรการ</Title>
        {details.map(([label, value]) => (
          <div key={label} className="mt-2 rounded border border-line" style={{ breakInside: "avoid-page" }}>
            <div className="border-b border-line bg-mint px-2 py-1 text-[11.5px] font-semibold text-green-dark" style={{ breakAfter: "avoid" }}>
              {label}
            </div>
            <div className="px-2 py-1.5 whitespace-pre-wrap">{value || <span className="text-ink-muted">ยังไม่ระบุ</span>}</div>
          </div>
        ))}
        <div className="mt-2 text-[11px] text-ink-muted">
          เหตุการณ์ที่ผูก {row.totalReports} เรื่อง · เกิดใน {settings.recurrenceWindowDays} วันล่าสุด {row.recentCount} ครั้ง (เกณฑ์ซ้ำบ่อย ≥{" "}
          {settings.recurrenceThreshold}) · ทบทวนล่าสุด {fmtDate(row.reviewedAt)}
        </div>
      </section>

      {risk.history.length > 0 && (
        <section className="mb-4">
          <Title>ประวัติระดับความเสี่ยงและมาตรการ</Title>
          <table className="print-table w-full border-collapse text-[11.5px]">
            <thead>
              <tr>
                <th className="w-32">วันที่</th>
                <th className="w-36">รายการ</th>
                <th className="w-40">ระดับ</th>
                <th>มาตรการ / หมายเหตุ</th>
              </tr>
            </thead>
            <tbody>
              {risk.history.map((h) => (
                <tr key={h.id}>
                  <td className="whitespace-nowrap">{fmtDateTime(h.createdAt)}</td>
                  <td>
                    {EVENT_LABEL[h.event]}
                    {h.report && (seesAll || isDepartmentMember(user, h.report)) && <div className="text-[10.5px] text-ink-muted">{h.report.code}</div>}
                    <div className="text-[10.5px] text-ink-muted">{h.actor.name}</div>
                  </td>
                  <td>
                    {h.fromScore != null && h.score != null && h.fromScore !== h.score && `${levelText(h.fromScore)} → `}
                    {levelText(h.score, h.likelihood, h.impact)}
                  </td>
                  <td className="whitespace-pre-wrap">{[h.measures, h.note].filter(Boolean).join("\n") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="mb-4">
        <Title>เหตุการณ์ที่ผูกกับรายการนี้ ({risk.reports.length})</Title>
        <table className="print-table w-full border-collapse text-[11.5px]">
          <thead>
            <tr>
              <th className="w-28">เลขที่</th>
              <th>เรื่อง</th>
              <th className="w-24">วันที่เกิด</th>
              <th className="w-36">หน่วยงาน</th>
              <th className="w-32">สถานะ</th>
              <th className="w-28">ระดับล่าสุด</th>
            </tr>
          </thead>
          <tbody>
            {risk.reports.length === 0 && (
              <tr>
                <td colSpan={6} className="text-center text-ink-muted">
                  ยังไม่มีเหตุการณ์ที่ผูก
                </td>
              </tr>
            )}
            {risk.reports.map((r) => {
              // ADMIN / SECRETARY / COMMITTEE เห็นทุกเรื่อง · คนอื่นเห็นชื่อเรื่องเฉพาะของหน่วยงานตน (ข้อ 8)
              const visible = seesAll || isDepartmentMember(user, r);
              const last = r.assessments.at(-1);
              return (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{r.code}</td>
                  <td>{visible ? r.title : <span className="text-ink-muted">เรื่องของหน่วยงานอื่น</span>}</td>
                  <td className="whitespace-nowrap">{fmtDate(r.occurredAt)}</td>
                  <td>{r.department?.name ?? "—"}</td>
                  <td>{STATUS_META[r.status].label}</td>
                  <td>{last ? levelText(last.score) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-1.5 border-l-4 border-primary pl-2 text-[14px] font-semibold text-green-dark" style={{ breakAfter: "avoid" }}>
      {children}
    </h2>
  );
}
