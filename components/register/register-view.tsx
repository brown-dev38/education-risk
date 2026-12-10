"use client";

import { Button, Card, Col, Input, Row, Segmented, Table, Tooltip } from "antd";
import type { TableColumnsType } from "antd";
import { FileDown, Plus, Repeat } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import MatrixCellModal from "@/components/dashboard/matrix-cell-modal";
import RiskMatrix from "@/components/dashboard/risk-matrix";
import PageHeader from "@/components/page-header";
import RiskBadge from "@/components/risk-badge";
import StatusBadge from "@/components/status-badge";
import { RISK_LEVEL_META } from "@/lib/constants";
import { fmtDate, isOverdue } from "@/lib/format";
import { emptyLookups, type LookupOptions } from "@/lib/lookups";
import type { RegisterRow } from "@/lib/queries";
import { levelOf, type RiskLevel, type RiskSettings } from "@/lib/risk";
import RegisterPdfButton from "./register-pdf-button";
import DeleteRiskButton from "./delete-risk-button";
import RiskFormModal, { REGISTER_STATUS } from "./risk-form-modal";
import { tablePagination } from "@/lib/table";

type Option = { id: number; name: string };

export default function RegisterView({
  rows,
  settings,
  canEdit,
  canDelete = false,
  categories,
  departments,
  lookups = emptyLookups(),
}: {
  rows: RegisterRow[];
  settings: RiskSettings;
  canEdit: boolean;
  /** ADMIN ลบรายการทะเบียนได้ */
  canDelete?: boolean;
  categories: Option[];
  departments: Option[];
  lookups?: LookupOptions;
}) {
  const [level, setLevel] = useState<RiskLevel | "ALL">("ALL");
  const [q, setQ] = useState("");
  const [modal, setModal] = useState<{ open: boolean; row?: RegisterRow }>({ open: false });
  const [cell, setCell] = useState<[number, number] | null>(null);

  const active = rows.filter((r) => r.status !== "RETIRED");
  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (level === "ALL" || levelOf(r.latestScore) === level) &&
          (!q || `${r.code} ${r.title} ${r.ownerDepartment} ${r.category} ${r.program ?? ""}`.toLowerCase().includes(q.toLowerCase())),
      ),
    [rows, level, q],
  );

  // heatmap: จำนวนรายการทะเบียนที่ใช้งานในแต่ละช่อง
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of active) {
      const k = `${r.latestLikelihood}-${r.latestImpact}`;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m].map(([k, n]) => [...k.split("-").map(Number), n] as [number, number, number]);
  }, [active]);

  const columns: TableColumnsType<RegisterRow> = [
    {
      title: "รหัส",
      dataIndex: "code",
      width: 130,
      render: (c: string, r) => (
        <Link href={`/risk-register/${r.id}`} className="font-medium whitespace-nowrap">
          {c}
        </Link>
      ),
    },
    {
      title: "ความเสี่ยง",
      dataIndex: "title",
      render: (t: string, r) => (
        <div className="min-w-0">
          <Link href={`/risk-register/${r.id}`} className="text-ink! hover:text-primary!">
            {t}
          </Link>
          <div className="truncate text-xs text-ink-muted">
            {r.category}
            {r.program && ` · ${r.program}`}
          </div>
        </div>
      ),
    },
    { title: "หน่วยงานผู้รับผิดชอบ", dataIndex: "ownerDepartment", width: 180, ellipsis: true },
    {
      title: "ระดับก่อนมาตรการ",
      dataIndex: "score",
      width: 140,
      sorter: (a, b) => a.score - b.score,
      render: (s: number, r) => (
        <Tooltip title={`โอกาสเกิด ${r.likelihood} × ผลกระทบ ${r.impact}`}>
          <span>
            <RiskBadge score={s} />
          </span>
        </Tooltip>
      ),
    },
    {
      title: "ระดับคงเหลือหลังประเมิน",
      dataIndex: "residualScore",
      width: 150,
      sorter: (a, b) => (a.residualScore ?? 0) - (b.residualScore ?? 0),
      render: (s: number | null, r) =>
        s == null ? (
          <span className="text-sm text-ink-muted">—</span>
        ) : (
          <Tooltip title={`โอกาสเกิด ${r.residualLikelihood} × ผลกระทบ ${r.residualImpact}`}>
            <span>
              <RiskBadge score={s} />
            </span>
          </Tooltip>
        ),
    },
    {
      title: "กำหนดทบทวน",
      dataIndex: "reviewDueAt",
      width: 130,
      sorter: (a, b) => (a.reviewDueAt ?? "9999").localeCompare(b.reviewDueAt ?? "9999"),
      render: (d: string | null, r) => (
        <span className={`whitespace-nowrap ${r.status !== "RETIRED" && isOverdue(d) ? "font-semibold text-error-text" : ""}`}>
          {fmtDate(d)}
        </span>
      ),
    },
    {
      title: `เกิดใน ${settings.recurrenceWindowDays} วัน`,
      dataIndex: "recentCount",
      width: 140,
      sorter: (a, b) => a.recentCount - b.recentCount,
      render: (n: number) => {
        const frequent = n >= settings.recurrenceThreshold;
        return (
          <span className={`inline-flex items-center gap-1 ${frequent ? "font-semibold text-error-text" : ""}`}>
            {frequent && <Repeat size={14} />}
            {n} ครั้ง
          </span>
        );
      },
    },
    { title: "ทั้งหมด", dataIndex: "totalReports", width: 90, render: (n: number) => `${n} เรื่อง` },
    {
      title: "สถานะ",
      dataIndex: "status",
      width: 110,
      render: (s: RegisterRow["status"]) => <StatusBadge tone={REGISTER_STATUS[s].tone}>{REGISTER_STATUS[s].label}</StatusBadge>,
    },
    {
      title: "",
      key: "actions",
      width: canEdit ? (canDelete ? 150 : 120) : 56,
      render: (_: unknown, r: RegisterRow) => (
        <span className="flex items-center gap-1.5">
          <Tooltip title="ดาวน์โหลด PDF รายการนี้">
            <Button
              size="small"
              icon={<FileDown size={14} />}
              href={`/api/export/register/${r.id}/pdf`}
              download={`${r.code}.pdf`}
              aria-label={`ดาวน์โหลด PDF ${r.code}`}
            />
          </Tooltip>
          {canEdit && (
            <Button size="small" onClick={() => setModal({ open: true, row: r })}>
              แก้ไข
            </Button>
          )}
          {canDelete && <DeleteRiskButton compact riskId={r.id} code={r.code} linkedReports={r.totalReports} />}
        </span>
      ),
    },
  ];

  const frequent = active.filter((r) => r.recentCount >= settings.recurrenceThreshold).length;
  const high = active.filter((r) => r.latestScore >= settings.committeeScore).length;

  return (
    <div className="mx-auto max-w-350">
      <PageHeader
        title="ทะเบียนความเสี่ยง"
        description={`ใช้งาน ${active.length} รายการ · ระดับสูงขึ้นไป ${high} · เกิดซ้ำบ่อย (≥ ${settings.recurrenceThreshold} ครั้ง) ${frequent}`}
        extra={
          <span className="flex flex-wrap gap-2">
            {/* PDF ตามตัวกรองระดับ / คำค้นที่เลือกอยู่ */}
            <RegisterPdfButton
              path="/register"
              query={new URLSearchParams({ ...(level !== "ALL" ? { level } : {}), ...(q.trim() ? { q: q.trim() } : {}) }).toString()}
            />
            {canEdit && (
              <Button type="primary" icon={<Plus size={16} />} onClick={() => setModal({ open: true })}>
                เพิ่มรายการ
              </Button>
            )}
          </span>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={17}>
          <Card styles={{ body: { padding: 0 } }}>
            <div className="flex flex-wrap items-center gap-3 p-4">
              <Input.Search allowClear placeholder="ค้นหา" onChange={(e) => setQ(e.target.value)} className="w-full! sm:w-64!" />
              <Segmented
                value={level}
                onChange={(v) => setLevel(v as RiskLevel | "ALL")}
                options={[
                  { value: "ALL", label: "ทุกระดับ" },
                  ...(["EXTREME", "HIGH", "MEDIUM", "LOW"] as RiskLevel[]).map((l) => ({ value: l, label: RISK_LEVEL_META[l].label })),
                ]}
              />
            </div>
            <Table<RegisterRow>
              rowKey="id"
              columns={columns}
              dataSource={filtered}
              pagination={tablePagination(filtered.length)}
              scroll={{ x: 1350 }}
              rowClassName={(r) => (r.status === "RETIRED" ? "opacity-60" : "")}
              locale={{ emptyText: "ยังไม่มีรายการในทะเบียน" }}
            />
          </Card>
        </Col>
        <Col xs={24} xl={7}>
          <Card title="ตำแหน่งบน Risk Matrix">
            <RiskMatrix counts={counts} unit="รายการ" onCellClick={(l, i) => setCell([l, i])} />
            <div className="mt-2 text-xs text-ink-muted">ใช้ระดับคงเหลือ ถ้าประเมินแล้ว ไม่เช่นนั้นใช้ระดับก่อนมาตรการ</div>
          </Card>
        </Col>
      </Row>

      <MatrixCellModal
        cell={cell}
        unit="รายการ"
        note="รายการที่ใช้งาน · ระดับล่าสุด"
        items={
          cell
            ? active
                .filter((r) => r.latestLikelihood === cell[0] && r.latestImpact === cell[1])
                .map((r) => ({ id: r.id, code: r.code, title: r.title, href: `/risk-register/${r.id}`, badge: REGISTER_STATUS[r.status] }))
            : []
        }
        onClose={() => setCell(null)}
      />

      {canEdit && (
        <RiskFormModal
          key={modal.row?.id ?? "new"}
          open={modal.open}
          initial={modal.row}
          onClose={() => setModal({ open: false })}
          categories={categories}
          departments={departments}
          programs={lookups.PROGRAM}
        />
      )}
    </div>
  );
}
