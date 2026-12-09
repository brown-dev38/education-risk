"use client";

import { Button, Tag, Tooltip } from "antd";
import { CopyCheck, ExternalLink, Search } from "lucide-react";
import Link from "next/link";
import StatusBadge from "@/components/status-badge";
import { STATUS_META } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import { SIMILAR_WINDOW_DAYS, type SimilarReport } from "@/lib/similar";

/**
 * รายการเทียบเคียงตอนคัดกรอง: เรื่องในหมวด/ทะเบียนเดียวกันที่ยังไม่ปิด หรือเกิดใกล้กัน
 * ช่วยแยก "ส่งซ้ำ → รวมซ้ำ" กับ "เหตุการณ์ใหม่ที่เกิดซ้ำ → รับเรื่อง + ผูกทะเบียน"
 */
export default function SimilarReports({ rows, onMerge }: { rows: SimilarReport[]; onMerge: (r: SimilarReport) => void }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="mb-1 flex items-center gap-2 font-medium text-ink">
        <Search size={16} className="text-primary" />
        เรื่องที่อาจซ้ำหรือเกี่ยวข้อง ({rows.length})
      </div>
      <p className="mb-3 text-xs text-ink-muted">
        เรื่องในหมวดหรือทะเบียนเดียวกันที่ยังไม่ปิด หรือเกิดห่างจากเรื่องนี้ไม่เกิน ±{SIMILAR_WINDOW_DAYS} วัน ·{" "}
        <b>เหตุการณ์เดียวกันที่ส่งซ้ำ</b> → รวมซ้ำ · <b>เหตุการณ์ใหม่ที่เกิดซ้ำ</b> → คัดกรองตามปกติและผูกกับทะเบียนเดิม
      </p>
      {rows.length === 0 ? (
        <div className="rounded-lg bg-mint px-3 py-2 text-sm text-ink-muted">ไม่พบเรื่องที่ใกล้เคียง น่าจะเป็นเรื่องใหม่</div>
      ) : (
        <ul className="flex max-h-80 flex-col divide-y divide-line overflow-y-auto">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-sm">
                  <Link href={`/reports/${r.id}`} target="_blank" className="inline-flex items-center gap-1 font-medium">
                    {r.code} <ExternalLink size={12} />
                  </Link>
                  <StatusBadge tone={STATUS_META[r.status].tone}>{STATUS_META[r.status].label}</StatusBadge>
                  {r.sameRisk && <Tag color="green">{`ทะเบียนเดียวกัน ${r.riskCode}`}</Tag>}
                  {!r.sameRisk && r.riskCode && <Tag>{r.riskCode}</Tag>}
                  {r.sameCategory && <Tag>หมวดเดียวกัน</Tag>}
                </div>
                <div className="text-sm wrap-break-word text-ink">{r.title}</div>
                <div className="text-xs text-ink-muted">
                  {`เกิด ${fmtDate(r.occurredAt)} · ${r.daysApart === 0 ? "วันเดียวกัน" : `ห่าง ${r.daysApart} วัน`}`}
                  {r.department && ` · ${r.department}`}
                </div>
              </div>
              <Tooltip title="เลือกเรื่องนี้เป็นเรื่องหลัก แล้วไปที่แท็บยกเลิก / รวมซ้ำ">
                <Button size="small" icon={<CopyCheck size={14} />} onClick={() => onMerge(r)}>
                  รวมซ้ำกับเรื่องนี้
                </Button>
              </Tooltip>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
