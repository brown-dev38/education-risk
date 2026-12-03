import { BADGE_TONES, type BadgeTone } from "@/lib/theme";

/** badge สถานะ: พื้นอ่อน + ตัวอักษรเข้ม ขอบมนเต็ม */
export default function StatusBadge({ tone, children }: { tone: BadgeTone; children: React.ReactNode }) {
  const t = BADGE_TONES[tone];
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap"
      style={{ background: t.bg, color: t.fg }}
    >
      {children}
    </span>
  );
}
