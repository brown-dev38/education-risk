"use client";

import { Tooltip } from "antd";
import { RISK_LEVEL_META, riskLevelOf, type RiskLevel } from "@/lib/constants";

const LEVELS: RiskLevel[] = ["LOW", "MEDIUM", "HIGH", "EXTREME"];
const AXIS = [1, 2, 3, 4, 5];

/** Heatmap 5×5: แกนตั้ง = ผลกระทบ (5 อยู่บน), แกนนอน = โอกาสเกิด */
export default function RiskMatrix({
  counts,
  unit = "เรื่อง",
  highlight,
  onCellClick,
}: {
  counts: [number, number, number][];
  unit?: string;
  /** [likelihood, impact] ที่จะเน้น */
  highlight?: [number, number];
  /** คลิกช่องที่มีข้อมูลเพื่อดูรายการ (ไม่ส่ง = ดูอย่างเดียว) */
  onCellClick?: (likelihood: number, impact: number) => void;
}) {
  const lookup = new Map(counts.map(([l, i, n]) => [`${l}-${i}`, n]));

  return (
    <div>
      <div className="flex gap-2">
        <div className="flex w-5 items-center justify-center">
          <span className="-rotate-90 whitespace-nowrap text-xs text-ink-muted">ผลกระทบ (Impact)</span>
        </div>
        <div className="flex-1">
          <div className="grid grid-cols-[20px_repeat(5,1fr)] gap-0.5">
            {[...AXIS].reverse().map((impact) => (
              <Row key={impact} impact={impact} lookup={lookup} unit={unit} highlight={highlight} onCellClick={onCellClick} />
            ))}
            <div />
            {AXIS.map((l) => (
              <div key={l} className="pt-1 text-center text-xs text-ink-muted">
                {l}
              </div>
            ))}
          </div>
          <div className="mt-1 text-center text-xs text-ink-muted">โอกาสเกิด (Likelihood)</div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5">
        {LEVELS.map((lv) => (
          <span key={lv} className="flex items-center gap-1.5 text-xs text-ink-muted">
            <span className="h-3 w-3 rounded-sm" style={{ background: RISK_LEVEL_META[lv].bg }} />
            {RISK_LEVEL_META[lv].label} ({RISK_LEVEL_META[lv].range})
          </span>
        ))}
      </div>
    </div>
  );
}

function Row({
  impact,
  lookup,
  unit,
  highlight,
  onCellClick,
}: {
  impact: number;
  lookup: Map<string, number>;
  unit: string;
  highlight?: [number, number];
  onCellClick?: (likelihood: number, impact: number) => void;
}) {
  return (
    <>
      <div className="flex items-center justify-center text-xs text-ink-muted">{impact}</div>
      {AXIS.map((likelihood) => {
        const score = likelihood * impact;
        const level = riskLevelOf(score);
        const meta = RISK_LEVEL_META[level];
        const n = lookup.get(`${likelihood}-${impact}`) ?? 0;
        const clickable = !!onCellClick && n > 0;
        return (
          <Tooltip
            key={likelihood}
            title={`โอกาสเกิด ${likelihood} × ผลกระทบ ${impact} = ${score} (${meta.label}) · ${n} ${unit}${clickable ? " · คลิกเพื่อดูรายการ" : ""}`}
          >
            <div
              role={clickable ? "button" : undefined}
              tabIndex={clickable ? 0 : undefined}
              aria-label={clickable ? `ดู ${n} ${unit} ที่โอกาสเกิด ${likelihood} ผลกระทบ ${impact}` : undefined}
              onClick={clickable ? () => onCellClick(likelihood, impact) : undefined}
              onKeyDown={
                clickable
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onCellClick(likelihood, impact);
                      }
                    }
                  : undefined
              }
              className={`flex aspect-[4/3] items-center justify-center rounded-md text-sm font-semibold transition-shadow hover:ring-2 hover:ring-primary focus-visible:ring-2 focus-visible:ring-green-dark focus-visible:outline-none ${clickable ? "cursor-pointer" : "cursor-default"} ${
                highlight?.[0] === likelihood && highlight?.[1] === impact ? "ring-3 ring-green-dark" : ""
              }`}
              style={{ background: meta.bg, color: meta.fg, opacity: n || highlight ? 1 : 0.55 }}
            >
              {n || ""}
            </div>
          </Tooltip>
        );
      })}
    </>
  );
}
