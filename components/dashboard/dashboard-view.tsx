"use client";

import { Alert, Button, Card, Col, Empty, Modal, Row, Segmented, Select, Tooltip } from "antd";
import { AlertTriangle, CheckCircle2, Clock, FolderOpen, Gavel, Repeat, Siren } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import PageHeader from "@/components/page-header";
import ReportTable from "@/components/reports/report-table";
import RiskBadge from "@/components/risk-badge";
import StatusBadge from "@/components/status-badge";
import { RISK_LEVEL_META, riskLevelOf, STATUS_META, type ReportStatus } from "@/lib/constants";
import type { DashboardData, MatrixView } from "@/lib/queries";
import { CategoryChart, TrendChart } from "./report-charts";
import RiskMatrix from "./risk-matrix";

// ลำดับขั้นตาม flowchart
const PIPELINE: { label: string; statuses: ReportStatus[] }[] = [
  { label: "รอคัดกรอง", statuses: ["SUBMITTED"] },
  { label: "หน่วยงานดำเนินการแก้ไข", statuses: ["IN_PROGRESS"] },
  { label: "รอคณะกรรมการ", statuses: ["COMMITTEE_REVIEW"] },
];

const VIEW_META: Record<MatrixView, { label: string; hint: string }> = {
  open: { label: "เหตุการณ์", hint: "คะแนนล่าสุดของเหตุการณ์ที่ยังไม่ปิด (หลังแก้ไขถ้ามี) — ปิดเรื่องแล้วจะหายออกจากตาราง" },
  closed: { label: "ปิดเรื่อง", hint: "คะแนนสุดท้ายของเหตุการณ์ที่ปิดเรื่องแล้ว (หลังแก้ไขถ้ามี) ไม่รวมเรื่องที่ยกเลิก / รวมเรื่องซ้ำ" },
  register: { label: "ทะเบียนความเสี่ยง", hint: "ระดับล่าสุดของรายการทะเบียนที่ใช้งาน: ระดับคงเหลือ ถ้าประเมินแล้ว ไม่เช่นนั้นใช้ระดับก่อนมาตรการ (ไม่กรองตามปี)" },
};

export default function DashboardView({ data }: { data: DashboardData }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const scopeLabel = data.year ? `ปี ${data.year} (ตามวันที่เกิดเหตุ)` : "ภาพรวมทั้งระบบ ทุกปี";
  const views = (Object.keys(VIEW_META) as MatrixView[]).filter((v) => v === "open" || data.staff);
  const count = (s: ReportStatus) => data.statusCounts[s] ?? 0;
  const total = Object.values(data.statusCounts).reduce((a, b) => a + (b ?? 0), 0);
  const closed = count("CLOSED");
  const cancelled = count("CANCELLED");
  const open = total - closed - cancelled;
  const committee = count("COMMITTEE_REVIEW");
  const pipeline = PIPELINE.map((p) => ({ ...p, count: p.statuses.reduce((s, st) => s + count(st), 0) }));
  const maxStage = Math.max(1, ...pipeline.map((p) => p.count));
  const unacked = data.urgent.filter((u) => !u.acknowledged);
  // ช่อง Risk Matrix ที่คลิกดูรายการ [likelihood, impact]
  const [cell, setCell] = useState<[number, number] | null>(null);
  const cellItems = cell ? (data.matrixItems[`${cell[0]}-${cell[1]}`] ?? []) : [];

  return (
    <div className="mx-auto flex max-w-350 flex-col gap-5">
      <PageHeader
        title="ภาพรวมความเสี่ยงด้านการศึกษา"
        description={`${scopeLabel} · หน่วยงานแก้ไขก่อน แล้วจึงพิจารณามาตรการป้องกันการเกิดซ้ำ`}
        extra={
          <Select
            aria-label="ช่วงเวลา"
            value={data.year ?? "all"}
            onChange={(v) => setParam("year", v === "all" ? null : String(v))}
            className="w-40"
            options={[{ value: "all", label: "ทุกปี" }, ...data.years.map((y) => ({ value: y, label: `ปี ${y}` }))]}
          />
        }
      />

      {data.urgent.length > 0 && (
        <Alert
          type="error"
          showIcon
          icon={<Siren size={18} />}
          title={`เหตุเร่งด่วนที่ยังไม่ปิด ${data.urgent.length} เรื่อง${unacked.length ? ` · ยังไม่มีผู้รับทราบ ${unacked.length}` : ""}`}
          description={
            <span className="flex flex-wrap gap-x-3 gap-y-1">
              {data.urgent.slice(0, 5).map((u) => (
                <Link key={u.id} href={`/reports/${u.id}`}>
                  {u.code} {u.title}
                  {!u.acknowledged && " (ยังไม่รับทราบ)"}
                </Link>
              ))}
            </span>
          }
          action={
            <Link href="/reports?urgent=1">
              <Button size="small" danger>
                ดูทั้งหมด
              </Button>
            </Link>
          }
        />
      )}

      <Row gutter={[16, 16]}>
        <StatTile label="เรื่องทั้งหมด" value={total} hint={scopeLabel} icon={<FolderOpen size={20} />} tone="brand" />
        <StatTile label="กำลังดำเนินการ" value={open} hint={data.staff ? `เกินกำหนด ${data.overdue.length} เรื่อง` : "ยังไม่ปิดเรื่อง"} icon={<AlertTriangle size={20} />} tone="amber" />
        <StatTile label="เข้าคณะกรรมการ" value={committee} hint="รอพิจารณาในที่ประชุม" icon={<Gavel size={20} />} tone="red" />
        <StatTile
          label="ปิดเรื่องแล้ว"
          value={closed}
          hint={
            total
              ? `${Math.round((closed / total) * 100)}% ของทั้งหมด${cancelled ? ` · ยกเลิก ${cancelled}` : ""}`
              : "—"
          }
          icon={<CheckCircle2 size={20} />}
          tone="green"
        />
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <Card
            title="แนวโน้มการรายงาน"
            extra={
              <span className="text-xs text-ink-muted">
                {data.year ? `ปี ${data.year}` : "12 เดือนล่าสุด"} · รวม {data.trend.reduce((s, d) => s + d.count, 0)} เหตุการณ์
              </span>
            }
            className="h-full"
          >
            <TrendChart data={data.trend} />
            <div className="mt-3 text-xs text-ink-muted">จำนวนเหตุการณ์ต่อเดือน ตามวันที่เกิดเหตุ ไม่รวมเรื่องที่ยกเลิก / รวมเรื่องซ้ำ</div>
          </Card>
        </Col>
        <Col xs={24} xl={10}>
          <Card
            title="Risk Matrix"
            extra={
              <Segmented
                size="small"
                value={data.view}
                onChange={(v) => setParam("view", v === "open" ? null : String(v))}
                options={views.map((v) => ({ value: v, label: VIEW_META[v].label }))}
              />
            }
            className="h-full"
          >
            <div className="-mt-1 mb-3 text-xs text-ink-muted">
              {VIEW_META[data.view].hint}
              {data.view !== "register" && data.year ? ` · ปี ${data.year}` : ""}
              {data.unassessed > 0 && ` · ยังไม่ประเมิน ${data.unassessed} เรื่อง`}
            </div>
            <RiskMatrix
              counts={data.matrix}
              unit={data.matrixUnit}
              onCellClick={data.staff ? (l, i) => setCell([l, i]) : undefined}
            />
            {data.staff && data.matrix.length > 0 && <div className="mt-2 text-xs text-ink-muted">คลิกช่องที่มีตัวเลขเพื่อดูรายการ</div>}
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <Card title="เรื่องที่ค้างในแต่ละขั้นตอน" className="h-full">
            <div className="flex flex-col gap-3">
              {pipeline.map((p, idx) => (
                <Tooltip key={p.label} placement="topLeft" title={p.statuses.map((s) => STATUS_META[s].label).join(", ")}>
                  <div className="grid grid-cols-[24px_minmax(0,1fr)_40px] items-center gap-3 sm:grid-cols-[24px_220px_minmax(0,1fr)_40px]">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-mint text-xs font-semibold text-green-dark">
                      {idx + 1}
                    </span>
                    <span className="truncate text-sm text-ink">{p.label}</span>
                    <div className="col-span-3 col-start-2 row-start-2 h-2.5 rounded bg-mint sm:col-span-1 sm:col-start-3 sm:row-start-1">
                      <div
                        className="h-full rounded bg-primary"
                        style={{ width: `${(p.count / maxStage) * 100}%`, minWidth: p.count ? 6 : 0 }}
                      />
                    </div>
                    <span className="text-right text-sm font-semibold text-ink tabular-nums sm:col-start-4 sm:row-start-1">{p.count}</span>
                  </div>
                </Tooltip>
              ))}
            </div>
          </Card>
        </Col>
        <Col xs={24} xl={10}>
          <Card
            title="รายงานตามหมวด"
            extra={<span className="text-xs text-ink-muted">{data.year ? `ปี ${data.year}` : "ทุกปี"}</span>}
            className="h-full"
          >
            <CategoryChart data={data.categoryCounts} />
          </Card>
        </Col>
      </Row>

      {data.staff && (
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={data.topRecurring ? 14 : 24}>
          <Card
            title={
              <span className="inline-flex items-center gap-2">
                <Clock size={16} className="text-error-text" /> เรื่องเกินกำหนด ({data.overdue.length})
              </span>
            }
            styles={{ body: { padding: 0 } }}
            className="h-full"
          >
            <ReportTable rows={data.overdue} emptyText="ไม่มีเรื่องเกินกำหนด" />
          </Card>
        </Col>
        {data.topRecurring && data.settings && (
          <Col xs={24} xl={10}>
            <Card
              title={
                <span className="inline-flex items-center gap-2">
                  <Repeat size={16} className="text-primary" /> รายการที่เกิดซ้ำมากที่สุด
                </span>
              }
              extra={<Link href="/risk-register">ทะเบียนทั้งหมด</Link>}
              className="h-full"
            >
              {data.topRecurring.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`ไม่มีเหตุการณ์ใน ${data.settings.recurrenceWindowDays} วัน`} />
              ) : (
                <ul className="m-0 flex list-none flex-col gap-3 p-0">
                  {data.topRecurring.map((r) => {
                    const frequent = r.recentCount >= data.settings!.recurrenceThreshold;
                    return (
                      <li key={r.id} className="flex items-center gap-3">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${
                            frequent ? "bg-[#fbe6e1] text-[#9c3820]" : "bg-mint text-green-dark"
                          }`}
                        >
                          {r.recentCount}
                        </span>
                        <div className="min-w-0 flex-1">
                          <Link href={`/risk-register/${r.id}`} className="block truncate text-ink! hover:text-primary!">
                            {r.title}
                          </Link>
                          <div className="truncate text-xs text-ink-muted">
                            {r.code} · {r.ownerDepartment}
                            {frequent && <span className="text-error-text"> · เกิดซ้ำบ่อย</span>}
                          </div>
                        </div>
                        <RiskBadge score={r.latestScore} />
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="mt-3 text-xs text-ink-muted">
                จำนวนครั้งใน {data.settings.recurrenceWindowDays} วันที่ผ่านมา · เกณฑ์ซ้ำบ่อย ≥ {data.settings.recurrenceThreshold} ครั้ง
              </div>
            </Card>
          </Col>
        )}
      </Row>
      )}

      <Card
        title={data.staff ? "เรื่องล่าสุด" : "เรื่องที่ฉันรายงานล่าสุด"}
        extra={<Link href={data.staff ? "/reports" : "/my-reports"}>ดูทั้งหมด</Link>}
        styles={{ body: { padding: 0 } }}
      >
        <ReportTable rows={data.recent} emptyText="ยังไม่มีเรื่อง" />
      </Card>

      {cell && (
        <Modal
          open
          footer={null}
          onCancel={() => setCell(null)}
          title={(() => {
            const score = cell[0] * cell[1];
            const meta = RISK_LEVEL_META[riskLevelOf(score)];
            return (
              <span className="flex flex-wrap items-center gap-2">
                โอกาสเกิด {cell[0]} × ผลกระทบ {cell[1]} = {score}
                <span className="rounded px-2 py-0.5 text-xs font-medium" style={{ background: meta.bg, color: meta.fg }}>
                  {meta.label}
                </span>
                <span className="text-sm font-normal text-ink-muted">
                  · {cellItems.length} {data.matrixUnit} · {VIEW_META[data.view].label}
                  {data.view !== "register" && data.year ? ` ปี ${data.year}` : ""}
                </span>
              </span>
            );
          })()}
        >
          <ul className="m-0 flex max-h-[60vh] list-none flex-col gap-1 overflow-y-auto p-0">
            {cellItems.map((it) => (
              <li key={it.id}>
                <Link
                  href={it.href}
                  className="flex items-start gap-3 rounded-lg px-3 py-2 text-ink! hover:bg-mint"
                  onClick={() => setCell(null)}
                >
                  <span className="shrink-0 font-medium whitespace-nowrap text-primary">{it.code}</span>
                  {/* แสดงชื่อเต็ม ขึ้นบรรทัดใหม่ได้ ไม่ตัดเป็น ... */}
                  <span className="min-w-0 flex-1 wrap-break-word whitespace-normal">{it.title}</span>
                  {it.status && (
                    <span className="shrink-0">
                      <StatusBadge tone={STATUS_META[it.status].tone}>{STATUS_META[it.status].label}</StatusBadge>
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </div>
  );
}

const TONES = {
  brand: "bg-mint text-green-dark",
  green: "bg-[#e3f2e6] text-[#2c6b3c]",
  amber: "bg-[#fdf0dc] text-[#8a5a12]",
  red: "bg-[#fbe6e1] text-[#9c3820]",
} as const;

function StatTile(props: { label: string; value: number; hint: string; icon: React.ReactNode; tone: keyof typeof TONES }) {
  return (
    <Col xs={12} lg={6}>
      <Card className="h-full" styles={{ body: { padding: 20 } }}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm text-ink-muted">{props.label}</div>
            <div className="mt-1 text-3xl font-bold text-ink tabular-nums">{props.value}</div>
            <div className="mt-1 truncate text-xs text-ink-muted">{props.hint}</div>
          </div>
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONES[props.tone]}`}>{props.icon}</span>
        </div>
      </Card>
    </Col>
  );
}
