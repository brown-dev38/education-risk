"use client";

import { Modal } from "antd";
import Link from "next/link";
import StatusBadge from "@/components/status-badge";
import { RISK_LEVEL_META, riskLevelOf } from "@/lib/constants";
import type { BadgeTone } from "@/lib/theme";

export type CellListItem = {
  id: number;
  code: string;
  title: string;
  href: string;
  badge?: { label: string; tone: BadgeTone };
};

/** รายการในช่องที่คลิกบน Risk Matrix (หน้าภาพรวม / ทะเบียนความเสี่ยง) — ชื่อแสดงเต็ม ไม่ตัดเป็น ... */
export default function MatrixCellModal({
  cell,
  items,
  unit,
  note,
  onClose,
}: {
  /** [likelihood, impact] ที่คลิก (null = ปิด) */
  cell: [number, number] | null;
  items: CellListItem[];
  unit: string;
  /** ข้อความต่อท้ายหัว เช่น มุมมองหรือปีที่เลือก */
  note?: string;
  onClose: () => void;
}) {
  if (!cell) return null;
  const score = cell[0] * cell[1];
  const meta = RISK_LEVEL_META[riskLevelOf(score)];
  return (
    <Modal
      open
      footer={null}
      onCancel={onClose}
      title={
        <span className="flex flex-wrap items-center gap-2">
          โอกาสเกิด {cell[0]} × ผลกระทบ {cell[1]} = {score}
          <span className="rounded px-2 py-0.5 text-xs font-medium" style={{ background: meta.bg, color: meta.fg }}>
            {meta.label}
          </span>
          <span className="text-sm font-normal text-ink-muted">
            · {items.length} {unit}
            {note ? ` · ${note}` : ""}
          </span>
        </span>
      }
    >
      <ul className="m-0 flex max-h-[60vh] list-none flex-col gap-1 overflow-y-auto p-0">
        {items.map((it) => (
          <li key={it.id}>
            <Link href={it.href} className="flex items-start gap-3 rounded-lg px-3 py-2 text-ink! hover:bg-mint" onClick={onClose}>
              <span className="shrink-0 font-medium whitespace-nowrap text-primary">{it.code}</span>
              <span className="min-w-0 flex-1 wrap-break-word whitespace-normal">{it.title}</span>
              {it.badge && (
                <span className="shrink-0">
                  <StatusBadge tone={it.badge.tone}>{it.badge.label}</StatusBadge>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
