"use client";

import { Button, Card, DatePicker, Input, Select, Table, Tabs } from "antd";
import type { TableColumnsType } from "antd";
import dayjs from "dayjs";
import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import PageHeader from "@/components/page-header";
import StatusBadge from "@/components/status-badge";
import { AUDIT_ACTIONS, AUDIT_GROUPS, auditLabel, auditTone, groupOf, type AuditAction } from "@/lib/audit-actions";
import type { AuditFilters, AuditRow, StatusRow } from "@/lib/audit-queries";
import { STATUS_META, isStatus } from "@/lib/constants";
import { fmtDateTime } from "@/lib/format";
import { PAGE_SIZE_OPTIONS } from "@/lib/table";

type Props = {
  filters: AuditFilters;
  users: { id: number; name: string }[];
  total: number;
} & ({ tab: "system"; rows: AuditRow[] } | { tab: "reports"; rows: StatusRow[] });

const show = (v: unknown) => (v == null || v === "" ? "—" : typeof v === "boolean" ? (v ? "ใช่" : "ไม่") : String(v));

/** ค่าก่อน/หลังที่เปลี่ยน (detail.changes) + ข้อมูลอื่นใน detail */
function Detail({ row }: { row: AuditRow }) {
  const detail = (row.detail ?? {}) as { changes?: Record<string, [unknown, unknown]> } & Record<string, unknown>;
  const changes = Object.entries(detail.changes ?? {});
  const rest = Object.entries(detail).filter(([k]) => k !== "changes");
  return (
    <div className="space-y-2 text-sm">
      {changes.length > 0 && (
        <table className="w-full max-w-3xl border-collapse">
          <thead>
            <tr className="text-left text-xs text-ink-muted">
              <th className="py-1 pr-3 font-medium">ข้อมูล</th>
              <th className="py-1 pr-3 font-medium">ก่อน</th>
              <th className="py-1 font-medium">หลัง</th>
            </tr>
          </thead>
          <tbody>
            {changes.map(([field, [a, b]]) => (
              <tr key={field} className="border-t border-line align-top">
                <td className="py-1 pr-3 font-medium whitespace-nowrap">{field}</td>
                <td className="py-1 pr-3 break-all text-ink-muted">{show(a)}</td>
                <td className="py-1 break-all">{show(b)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rest.map(([k, v]) => (
        <div key={k} className="text-ink-muted">
          {k}: <span className="text-ink">{show(typeof v === "object" ? JSON.stringify(v) : v)}</span>
        </div>
      ))}
      <div className="text-xs text-ink-muted">
        รหัสเหตุการณ์ <code>{row.action}</code> · IP {row.ip ?? "ไม่ทราบ"}
      </div>
    </div>
  );
}

export default function AuditView(props: Props) {
  const { filters, users, total } = props;
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(filters.q ?? "");

  /** เปลี่ยนตัวกรองผ่าน query string (โหลดหน้าจาก server ใหม่ทีละหน้า) */
  const go = (patch: Partial<Record<keyof AuditFilters | "actor", string | number | undefined>>, keepPage = false) => {
    const next: Record<string, string | number | undefined> = {
      tab: filters.tab === "system" ? undefined : filters.tab,
      group: filters.group,
      action: filters.action,
      actor: filters.actorId,
      q: filters.q,
      from: filters.from,
      to: filters.to,
      page: keepPage ? filters.page : undefined,
      size: filters.size === 20 ? undefined : filters.size,
      ...patch,
    };
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v != null && v !== "" && !(k === "page" && v === 1)) sp.set(k, String(v));
    start(() => router.push(sp.size ? `${pathname}?${sp}` : pathname, { scroll: false }));
  };

  const pagination = {
    current: filters.page,
    pageSize: filters.size,
    total,
    showSizeChanger: true,
    pageSizeOptions: PAGE_SIZE_OPTIONS,
    showTotal: (t: number, [a, b]: [number, number]) => `${a}–${b} จาก ${t.toLocaleString("th-TH")} รายการ`,
    locale: { items_per_page: "/ หน้า" },
    onChange: (page: number, size: number) => go({ page, size: size === 20 ? undefined : size }, true),
  };

  const actionOptions = (Object.keys(AUDIT_ACTIONS) as AuditAction[])
    .filter((a) => !filters.group || groupOf(a) === filters.group)
    .map((a) => ({ value: a, label: AUDIT_ACTIONS[a].label }));

  const when = { title: "เวลา", dataIndex: "at", width: 150, render: (d: string) => <span className="whitespace-nowrap">{fmtDateTime(d)}</span> };

  const systemColumns: TableColumnsType<AuditRow> = [
    when,
    {
      title: "เหตุการณ์",
      dataIndex: "action",
      width: 200,
      render: (a: string) => (
        <div>
          <StatusBadge tone={auditTone(a)}>{auditLabel(a)}</StatusBadge>
          <div className="mt-0.5 text-xs text-ink-muted">{AUDIT_GROUPS[groupOf(a) as keyof typeof AUDIT_GROUPS] ?? ""}</div>
        </div>
      ),
    },
    { title: "ผู้กระทำ", dataIndex: "actor", width: 180, render: (n: string | null) => n ?? <span className="text-ink-muted">ไม่ทราบ</span> },
    {
      title: "รายละเอียด",
      dataIndex: "summary",
      render: (s: string, r) => (
        <div className="min-w-0">
          <div className="break-words">{s}</div>
          {r.target && (
            <div className="mt-0.5 text-xs text-ink-muted">
              {r.href ? <Link href={r.href}>{r.target}</Link> : r.target}
            </div>
          )}
        </div>
      ),
    },
    { title: "IP", dataIndex: "ip", width: 130, responsive: ["lg"], render: (ip: string | null) => <span className="text-xs text-ink-muted">{ip ?? "—"}</span> },
  ];

  const statusLabel = (s: string | null) => (s && isStatus(s) ? STATUS_META[s].label : "—");
  const reportColumns: TableColumnsType<StatusRow> = [
    when,
    {
      title: "เรื่อง",
      dataIndex: "code",
      width: 220,
      render: (c: string, r) => (
        <div className="min-w-0">
          <Link href={`/reports/${r.reportId}`} className="font-medium whitespace-nowrap">
            {c}
          </Link>
          <div className="truncate text-xs text-ink-muted" title={r.title}>
            {r.title}
          </div>
        </div>
      ),
    },
    { title: "ผู้กระทำ", dataIndex: "actor", width: 180 },
    {
      title: "สถานะ",
      key: "status",
      width: 210,
      render: (_, r) =>
        r.from === r.to ? (
          <StatusBadge tone={isStatus(r.to) ? STATUS_META[r.to].tone : "neutral"}>{statusLabel(r.to)}</StatusBadge>
        ) : (
          <span className="text-xs whitespace-nowrap">
            {statusLabel(r.from)} → <b>{statusLabel(r.to)}</b>
          </span>
        ),
    },
    { title: "บันทึก", dataIndex: "note", render: (n: string | null) => <span className="break-words">{n ?? "—"}</span> },
  ];

  const range: [dayjs.Dayjs, dayjs.Dayjs] | null =
    filters.from || filters.to ? [dayjs(filters.from ?? filters.to), dayjs(filters.to ?? filters.from)] : null;
  const filtered = !!(filters.group || filters.action || filters.actorId || filters.q || filters.from || filters.to);

  return (
    <div className="mx-auto max-w-350">
      <PageHeader
        title="บันทึกการใช้งานระบบ"
        description="ประวัติการเข้าสู่ระบบ การจัดการผู้ใช้ การตั้งค่า การลบ และการส่งออกข้อมูล รวมถึงการเปลี่ยนสถานะของทุกเรื่อง (แก้ไขหรือลบไม่ได้)"
      />
      <Card>
        <Tabs
          activeKey={filters.tab}
          onChange={(tab) => go({ tab: tab === "system" ? undefined : tab, group: undefined, action: undefined })}
          items={[
            { key: "system", label: "เหตุการณ์ระบบ" },
            { key: "reports", label: "ประวัติของเรื่อง" },
          ]}
        />
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {props.tab === "system" && (
            <>
              <Select
                allowClear
                placeholder="ทุกหมวด"
                className="w-44"
                value={filters.group}
                options={Object.entries(AUDIT_GROUPS).map(([value, label]) => ({ value, label }))}
                onChange={(group) => go({ group, action: undefined })}
              />
              <Select
                allowClear
                showSearch={{ optionFilterProp: "label" }}
                placeholder="ทุกเหตุการณ์"
                className="w-60"
                value={filters.action}
                options={actionOptions}
                onChange={(action) => go({ action })}
              />
            </>
          )}
          <Select
            allowClear
            showSearch={{ optionFilterProp: "label" }}
            placeholder="ผู้กระทำทุกคน"
            className="w-56"
            value={filters.actorId}
            options={users.map((u) => ({ value: u.id, label: u.name }))}
            onChange={(actor) => go({ actor })}
          />
          <DatePicker.RangePicker
            allowEmpty={[true, true]}
            value={range}
            format="D MMM YYYY"
            onChange={(v) => go({ from: v?.[0]?.format("YYYY-MM-DD"), to: v?.[1]?.format("YYYY-MM-DD") })}
          />
          <Input.Search
            allowClear
            className="w-72"
            placeholder={props.tab === "system" ? "ค้นหารายละเอียด ชื่อ อีเมล หรือ IP" : "ค้นหาเลขที่ หัวข้อ หรือบันทึก"}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onSearch={(v) => go({ q: v.trim() || undefined })}
          />
          {filtered && (
            <Button
              icon={<RotateCcw size={14} />}
              onClick={() => {
                setQ("");
                go({ group: undefined, action: undefined, actor: undefined, q: undefined, from: undefined, to: undefined });
              }}
            >
              ล้างตัวกรอง
            </Button>
          )}
        </div>
        {props.tab === "system" ? (
          <Table<AuditRow>
            rowKey="id"
            size="middle"
            loading={pending}
            columns={systemColumns}
            dataSource={props.rows}
            pagination={pagination}
            scroll={{ x: 900 }}
            expandable={{ expandedRowRender: (r) => <Detail row={r} />, rowExpandable: () => true }}
            locale={{ emptyText: "ไม่พบบันทึกตามเงื่อนไข" }}
          />
        ) : (
          <Table<StatusRow>
            rowKey="id"
            size="middle"
            loading={pending}
            columns={reportColumns}
            dataSource={props.rows}
            pagination={pagination}
            scroll={{ x: 900 }}
            locale={{ emptyText: "ไม่พบบันทึกตามเงื่อนไข" }}
          />
        )}
      </Card>
    </div>
  );
}
