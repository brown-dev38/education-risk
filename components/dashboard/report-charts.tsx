"use client";

import { Empty, Tooltip } from "antd";
import type { DashboardData } from "@/lib/queries";

/** ค่าสูงสุดของแกนให้เป็นเลขกลม ๆ (อย่างน้อย 4 เพื่อให้เส้นแบ่งเป็นจำนวนเต็ม) */
function niceMax(n: number) {
  if (n <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= n && (m * step) % 4 === 0) return m * step;
  return Math.ceil(n / 4) * 4;
}

/** แนวโน้มการรายงาน: จำนวนเหตุการณ์ต่อเดือน (ตามวันที่เกิดเหตุ) 12 เดือน */
export function TrendChart({ data }: { data: DashboardData["trend"] }) {
  const max = niceMax(Math.max(0, ...data.map((d) => d.count)));
  const ticks = [max, max / 2, 0];
  const peak = Math.max(...data.map((d) => d.count));

  return (
    <div role="img" aria-label={`จำนวนเหตุการณ์รายเดือน: ${data.map((d) => `${d.label} ${d.year} ${d.count}`).join(", ")}`}>
      <div className="flex gap-2">
        {/* แกนตั้ง */}
        <div className="relative h-44 w-6 shrink-0 text-right text-[11px] text-ink-muted tabular-nums">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - t / max) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>
        <div className="relative h-44 flex-1">
          {/* เส้นแบ่ง (จาง) */}
          {ticks.map((t) => (
            <div
              key={t}
              className={`absolute inset-x-0 border-t ${t === 0 ? "border-line" : "border-dashed border-line/70"}`}
              style={{ top: `${(1 - t / max) * 100}%` }}
            />
          ))}
          <div className="absolute inset-0 flex items-end gap-1.5">
            {data.map((d, i) => (
              <Tooltip key={i} title={`${d.label} ${d.year} · ${d.count} เหตุการณ์`}>
                {/* พื้นที่ hover เต็มความสูง ใหญ่กว่าแท่ง */}
                <div className="group relative flex h-full flex-1 cursor-default items-end justify-center">
                  {d.count === peak && peak > 0 && (
                    <span
                      className="absolute -translate-y-full pb-0.5 text-[11px] font-semibold text-ink tabular-nums"
                      style={{ bottom: `${(d.count / max) * 100}%` }}
                    >
                      {d.count}
                    </span>
                  )}
                  <div
                    className="w-full max-w-7 rounded-t bg-primary transition-colors group-hover:bg-green-dark"
                    style={{ height: `${(d.count / max) * 100}%`, minHeight: d.count ? 3 : 0 }}
                  />
                </div>
              </Tooltip>
            ))}
          </div>
        </div>
      </div>
      {/* แกนนอน: เดือน (แสดงปีที่ ม.ค. และเดือนแรก) */}
      <div className="mt-1.5 flex gap-2">
        <div className="w-6 shrink-0" />
        <div className="flex flex-1 gap-1.5">
          {data.map((d, i) => (
            <div key={i} className="flex-1 text-center text-[11px] leading-tight text-ink-muted">
              {d.label}
              {(i === 0 || d.label === "ม.ค.") && <div className="text-[10px]">{String(d.year).slice(2)}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const MAX_CATEGORIES = 8;

/** รายงานตามหมวด: แท่งนอนเรียงจากมากไปน้อย หมวดที่เกิน 8 อันดับรวมเป็น "อื่น ๆ" */
export function CategoryChart({ data }: { data: DashboardData["categoryCounts"] }) {
  if (!data.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่มีเหตุการณ์" />;
  const rows =
    data.length > MAX_CATEGORIES
      ? [
          ...data.slice(0, MAX_CATEGORIES - 1),
          { id: -1, name: `อื่น ๆ (${data.length - MAX_CATEGORIES + 1} หมวด)`, count: data.slice(MAX_CATEGORIES - 1).reduce((s, c) => s + c.count, 0) },
        ]
      : data;
  const total = data.reduce((s, c) => s + c.count, 0);
  const max = Math.max(1, ...rows.map((r) => r.count));

  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
      {rows.map((r) => (
        <Tooltip key={r.id} placement="topLeft" title={`${r.name} · ${r.count} เหตุการณ์ (${Math.round((r.count / total) * 100)}%)`}>
          <li className="grid cursor-default grid-cols-[minmax(0,1fr)_36px] items-center gap-x-3 gap-y-1 sm:grid-cols-[150px_minmax(0,1fr)_36px]">
            <span className="truncate text-sm text-ink">{r.name}</span>
            <div className="col-span-2 row-start-2 h-2.5 rounded bg-mint sm:col-span-1 sm:col-start-2 sm:row-start-1">
              <div className="h-full rounded bg-primary" style={{ width: `${(r.count / max) * 100}%`, minWidth: r.count ? 6 : 0 }} />
            </div>
            <span className="col-start-2 row-start-1 text-right text-sm font-semibold text-ink tabular-nums sm:col-start-3">{r.count}</span>
          </li>
        </Tooltip>
      ))}
    </ul>
  );
}
