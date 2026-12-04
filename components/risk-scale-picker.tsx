"use client";

import { Radio, Tooltip } from "antd";
import { useRiskScale } from "@/components/risk-scales-context";

/** เลือกระดับ 1–5 พร้อมคำอธิบายเกณฑ์ (docs/DESIGN.md ข้อ 5.1–5.2) */
export default function RiskScalePicker({
  kind,
  value,
  onChange,
}: {
  kind: "likelihood" | "impact";
  value?: number;
  onChange?: (v: number) => void;
}) {
  // ข้อความแต่ละระดับตั้งค่าได้ที่ ตั้งค่าข้อมูลพื้นฐาน → คำอธิบายระดับ 1–5
  const scale = useRiskScale(kind);
  const selected = scale.find((s) => s.value === value);
  return (
    <div>
      <Radio.Group
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        optionType="button"
        buttonStyle="solid"
        className="flex! w-full"
      >
        {scale.map((s) => (
          <Tooltip key={s.value} title={s.hint}>
            <Radio.Button value={s.value} className="flex-1 text-center">
              {s.value}
            </Radio.Button>
          </Tooltip>
        ))}
      </Radio.Group>
      <div className="mt-1 min-h-5 text-xs text-ink-muted">
        {selected ? (
          <>
            <span className="font-medium text-ink">{selected.label}</span> — {selected.hint}
          </>
        ) : (
          "เลือกระดับ 1–5 (ชี้ที่ตัวเลขเพื่อดูเกณฑ์)"
        )}
      </div>
    </div>
  );
}
