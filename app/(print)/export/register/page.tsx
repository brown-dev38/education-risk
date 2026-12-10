import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import PrintToolbar from "@/components/print-toolbar";
import { canExport } from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import { RISK_LEVEL_META } from "@/lib/constants";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { listRegister, type RegisterRow } from "@/lib/queries";
import { levelOf, type RiskLevel } from "@/lib/risk";

export const metadata: Metadata = { title: "ทะเบียนความเสี่ยง" };

const LEVELS: RiskLevel[] = ["EXTREME", "HIGH", "MEDIUM", "LOW"];
const STATUS_LABEL: Record<RegisterRow["status"], string> = { ACTIVE: "ใช้งาน", MONITORING: "เฝ้าติดตาม", RETIRED: "เลิกใช้" };

/** อ่านตัวกรองเดียวกับหน้าทะเบียน: level, q, all=1 (รวมรายการที่เลิกใช้) */
function registerFilters(sp: Record<string, string | string[] | undefined>) {
  const get = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const level = get("level");
  return {
    level: LEVELS.includes(level as RiskLevel) ? (level as RiskLevel) : undefined,
    q: get("q")?.trim().slice(0, 100) || undefined,
    all: get("all") === "1",
  };
}

function Level({ score, l, i }: { score: number | null; l: number | null; i: number | null }) {
  if (score == null) return <span className="text-ink-muted">—</span>;
  const m = RISK_LEVEL_META[levelOf(score)];
  return (
    <span className="whitespace-nowrap">
      <span className="font-semibold" style={{ color: m.fg }}>
        {m.label}
      </span>{" "}
      <span className="text-[10.5px] text-ink-muted">
        ({l}×{i}={score})
      </span>
    </span>
  );
}

/** ทะเบียนความเสี่ยงทั้งชุดสำหรับพิมพ์ / ดาวน์โหลด PDF (A4 แนวนอน) */
export default async function PrintRegisterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  if (!canExport(user)) redirect("/dashboard");
  const sp = await searchParams;
  const f = registerFilters(sp);
  const { rows: all, settings } = await listRegister();
  const rows = all.filter(
    (r) =>
      (f.all || r.status !== "RETIRED") &&
      (!f.level || levelOf(r.latestScore) === f.level) &&
      (!f.q || `${r.code} ${r.title} ${r.ownerDepartment} ${r.category} ${r.program ?? ""}`.toLowerCase().includes(f.q.toLowerCase())),
  );
  const qs = new URLSearchParams(Object.entries({ level: f.level, q: f.q, all: f.all ? "1" : undefined }).filter((e): e is [string, string] => !!e[1])).toString();
  const byLevel = LEVELS.map((l) => ({ l, n: rows.filter((r) => levelOf(r.latestScore) === l).length }));
  const describe = [
    f.all ? "รวมรายการที่เลิกใช้" : "เฉพาะรายการที่ใช้งาน / เฝ้าติดตาม",
    f.level ? `ระดับ${RISK_LEVEL_META[f.level].label}` : "ทุกระดับ",
    f.q ? `ค้นหา "${f.q}"` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const withMeasures = rows.filter((r) => r.controls || r.extraMeasures || r.indicators || r.riskNature);

  return (
    <div className="print-page print-landscape mx-auto max-w-[1100px] p-8 text-[12px] text-ink">
      <PrintToolbar pdfHref={`/api/export/register/pdf${qs ? `?${qs}` : ""}`} />
      <header className="mb-4 flex items-center gap-4 border-b-2 border-primary pb-3">
        <Image src="/logo.png" alt="" width={48} height={48} />
        <div className="flex-1">
          <h1 className="m-0 text-lg font-bold text-green-dark">ทะเบียนความเสี่ยงด้านการศึกษา</h1>
          <div className="text-ink-muted">คณะแพทยศาสตร์ มหาวิทยาลัยพะเยา · {describe}</div>
        </div>
        <div className="text-right text-[10.5px] text-ink-muted">
          พิมพ์เมื่อ {fmtDateTime(new Date())}
          <br />
          โดย {user.name}
        </div>
      </header>

      <section className="mb-4 flex flex-wrap gap-2" style={{ breakInside: "avoid" }}>
        <Stat label="รายการทั้งหมด" value={rows.length} />
        {byLevel.map(({ l, n }) => (
          <Stat key={l} label={`ระดับ${RISK_LEVEL_META[l].label}`} value={n} color={RISK_LEVEL_META[l].fg} />
        ))}
        <div className="self-center text-[10.5px] text-ink-muted">
          จัดลำดับตามระดับล่าสุด (คงเหลือหลังประเมิน ถ้ามี) · เกิดซ้ำนับย้อนหลัง {settings.recurrenceWindowDays} วัน
        </div>
      </section>

      <table className="print-table mb-6 w-full border-collapse">
        <thead>
          <tr>
            <th className="w-24">รหัส</th>
            <th>ความเสี่ยง</th>
            <th className="w-40">หน่วยงานรับผิดชอบ</th>
            <th className="w-36">ก่อนมาตรการ</th>
            <th className="w-36">คงเหลือหลังประเมิน</th>
            <th className="w-20">เกิดซ้ำ</th>
            <th className="w-24">กำหนดทบทวน</th>
            <th className="w-20">สถานะ</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={8} className="text-center text-ink-muted">
                ไม่มีรายการตามเงื่อนไข
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="whitespace-nowrap">{r.code}</td>
              <td>
                {r.title}
                <div className="text-[10.5px] text-ink-muted">
                  {r.category}
                  {r.program && ` · ${r.program}`}
                </div>
              </td>
              <td>{r.ownerDepartment}</td>
              <td>
                <Level score={r.score} l={r.likelihood} i={r.impact} />
              </td>
              <td>
                <Level score={r.residualScore} l={r.residualLikelihood} i={r.residualImpact} />
              </td>
              <td className="whitespace-nowrap">
                <span className={r.recentCount >= settings.recurrenceThreshold ? "font-semibold text-error-text" : ""}>{r.recentCount}</span>
                <span className="text-ink-muted"> / {r.totalReports}</span>
              </td>
              <td className="whitespace-nowrap">{fmtDate(r.reviewDueAt)}</td>
              <td>{STATUS_LABEL[r.status]}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {withMeasures.length > 0 && (
        <>
          <h2 className="mb-1.5 border-l-4 border-primary pl-2 text-[14px] font-semibold text-green-dark" style={{ breakAfter: "avoid" }}>
            ลักษณะความเสี่ยงและมาตรการ
          </h2>
          <table className="print-table w-full table-fixed border-collapse">
            <thead>
              <tr>
                <th className="w-24">รหัส</th>
                <th>ลักษณะความเสี่ยงและผลกระทบ</th>
                <th>มาตรการควบคุมที่มีอยู่</th>
                <th>มาตรการเพิ่มเติม</th>
                <th>ตัวชี้วัดหรือวิธีติดตาม</th>
              </tr>
            </thead>
            <tbody>
              {withMeasures.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{r.code}</td>
                  {[r.riskNature, r.controls, r.extraMeasures, r.indicators].map((v, i) => (
                    <td key={i} className="break-words whitespace-pre-wrap">
                      {v || <span className="text-ink-muted">—</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <div className="rounded-lg border border-line px-3 py-1.5">
      <div className="text-[10.5px] text-ink-muted">{label}</div>
      <div className="text-base font-bold" style={color ? { color } : undefined}>
        {value}
      </div>
    </div>
  );
}
