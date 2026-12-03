"use client";

import { Button, Card, Col, Input, Row, Segmented, Table, Tooltip } from "antd";
import type { TableColumnsType } from "antd";
import { Plus, Repeat } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import RiskMatrix from "@/components/dashboard/risk-matrix";
import PageHeader from "@/components/page-header";
import RiskBadge from "@/components/risk-badge";
import StatusBadge from "@/components/status-badge";
import { RISK_LEVEL_META } from "@/lib/constants";
import type { RegisterRow } from "@/lib/queries";
import { levelOf, type RiskLevel, type RiskSettings } from "@/lib/risk";
import RiskFormModal, { REGISTER_STATUS } from "./risk-form-modal";

type Option = { id: number; name: string };

export default function RegisterView({
  rows,
  settings,
  canEdit,
  categories,
  departments,
}: {
  rows: RegisterRow[];
  settings: RiskSettings;
  canEdit: boolean;
  categories: Option[];
  departments: Option[];
}) {
  const [level, setLevel] = useState<RiskLevel | "ALL">("ALL");
  const [q, setQ] = useState("");
  const [modal, setModal] = useState<{ open: boolean; row?: RegisterRow }>({ open: false });

  const active = rows.filter((r) => r.status !== "RETIRED");
  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (level === "ALL" || levelOf(r.score) === level) &&
          (!q || `${r.code} ${r.title} ${r.ownerDepartment} ${r.category}`.toLowerCase().includes(q.toLowerCase())),
      ),
    [rows, level, q],
  );

  // heatmap: จำนวนรายการทะเบียนที่ใช้งานในแต่ละช่อง
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of active) m.set(`${r.likelihood}-${r.impact}`, (m.get(`${r.likelihood}-${r.impact}`) ?? 0) + 1);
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
            {r.category} · {r.ownerDepartment}
          </div>
        </div>
      ),
    },
    {
      title: "ระดับปัจจุบัน",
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
    ...(canEdit
      ? [
          {
            title: "",
            key: "edit",
            width: 80,
            render: (_: unknown, r: RegisterRow) => (
              <Button size="small" onClick={() => setModal({ open: true, row: r })}>
                แก้ไข
              </Button>
            ),
          },
        ]
      : []),
  ];

  const frequent = active.filter((r) => r.recentCount >= settings.recurrenceThreshold).length;
  const high = active.filter((r) => r.score >= settings.committeeScore).length;

  return (
    <div className="mx-auto max-w-350">
      <PageHeader
        title="ทะเบียนความเสี่ยง"
        description={`ใช้งาน ${active.length} รายการ · ระดับสูงขึ้นไป ${high} · เกิดซ้ำบ่อย (≥ ${settings.recurrenceThreshold} ครั้ง) ${frequent}`}
        extra={
          canEdit && (
            <Button type="primary" icon={<Plus size={16} />} onClick={() => setModal({ open: true })}>
              เพิ่มรายการ
            </Button>
          )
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
              pagination={filtered.length > 20 ? { pageSize: 20 } : false}
              scroll={{ x: 900 }}
              rowClassName={(r) => (r.status === "RETIRED" ? "opacity-60" : "")}
              locale={{ emptyText: "ยังไม่มีรายการในทะเบียน" }}
            />
          </Card>
        </Col>
        <Col xs={24} xl={7}>
          <Card title="ตำแหน่งบน Risk Matrix">
            <RiskMatrix counts={counts} unit="รายการ" />
          </Card>
        </Col>
      </Row>

      {canEdit && (
        <RiskFormModal
          key={modal.row?.id ?? "new"}
          open={modal.open}
          initial={modal.row}
          onClose={() => setModal({ open: false })}
          categories={categories}
          departments={departments}
        />
      )}
    </div>
  );
}
