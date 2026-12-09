"use client";

import { Card, Empty, Timeline } from "antd";
import Link from "next/link";
import RiskBadge from "@/components/risk-badge";
import StatusBadge from "@/components/status-badge";
import { fmtDateTime } from "@/lib/format";
import type { BadgeTone } from "@/lib/theme";

export type RegisterHistoryItem = {
  id: number;
  event: "CREATE" | "ASSESSMENT" | "REVIEW" | "COMMITTEE" | "EDIT";
  fromScore: number | null;
  likelihood: number | null;
  impact: number | null;
  score: number | null;
  measures: string | null;
  note: string | null;
  actor: string;
  createdAt: string;
  report: { id: number; code: string; visible: boolean } | null;
};

const EVENT_META: Record<RegisterHistoryItem["event"], { label: string; tone: BadgeTone; color: string }> = {
  CREATE: { label: "สร้างรายการ", tone: "neutral", color: "gray" },
  ASSESSMENT: { label: "ประเมินจากเหตุการณ์", tone: "info", color: "#32745b" },
  REVIEW: { label: "ทบทวน / ออกมาตรการ", tone: "success", color: "green" },
  COMMITTEE: { label: "มติคณะกรรมการ", tone: "warning", color: "orange" },
  EDIT: { label: "แก้ไขข้อมูล", tone: "neutral", color: "gray" },
};

/** ประวัติระดับความเสี่ยงคงเหลือและการออกมาตรการของรายการทะเบียน (ใหม่สุดก่อน) */
export default function RegisterHistory({ items }: { items: RegisterHistoryItem[] }) {
  return (
    <Card title={`ประวัติระดับความเสี่ยงและมาตรการ (${items.length})`}>
      {items.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่มีประวัติ (เริ่มบันทึกตั้งแต่มีการประเมิน ทบทวน หรือออกมาตรการ)" />
      ) : (
        <Timeline
          items={items.map((h) => {
            const meta = EVENT_META[h.event];
            return {
              color: meta.color,
              content: (
                <div className="flex flex-col gap-1 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                    {h.report &&
                      (h.report.visible ? (
                        <Link href={`/reports/${h.report.id}`} className="font-medium">
                          {h.report.code}
                        </Link>
                      ) : (
                        <span className="font-medium">{h.report.code}</span>
                      ))}
                    {h.score != null && (
                      <span className="flex items-center gap-1">
                        <span className="text-xs text-ink-muted">คงเหลือ</span>
                        {h.fromScore != null && (
                          <>
                            <RiskBadge score={h.fromScore} /> →
                          </>
                        )}
                        <RiskBadge score={h.score} />
                        <span className="text-xs text-ink-muted">{`(${h.likelihood}×${h.impact})`}</span>
                      </span>
                    )}
                  </div>
                  {h.measures && (
                    <div className="rounded-lg bg-mint px-3 py-2 whitespace-pre-wrap text-ink">
                      <div className="text-xs text-ink-muted">มาตรการ</div>
                      {h.measures}
                    </div>
                  )}
                  {h.note && <div className="text-ink-muted">{h.note}</div>}
                  <div className="text-xs text-ink-muted">{`${h.actor} · ${fmtDateTime(h.createdAt)}`}</div>
                </div>
              ),
            };
          })}
        />
      )}
    </Card>
  );
}
