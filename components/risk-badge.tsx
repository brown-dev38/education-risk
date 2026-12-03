import { RISK_LEVEL_META } from "@/lib/constants";
import { levelOf } from "@/lib/risk";

/** ระดับความเสี่ยง + คะแนน เช่น "สูง (12)" */
export default function RiskBadge({ score }: { score: number | null | undefined }) {
  if (score == null) return <span className="text-sm text-ink-muted">ยังไม่ประเมิน</span>;
  const meta = RISK_LEVEL_META[levelOf(score)];
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
      style={{ background: meta.bg, color: meta.fg }}
    >
      {meta.label} ({score})
    </span>
  );
}
