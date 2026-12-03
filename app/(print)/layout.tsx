import { Suspense } from "react";

/** หน้าสำหรับพิมพ์ / บันทึกเป็น PDF (ไม่มี sidebar/header) */
export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-ink-muted">กำลังเตรียมรายงาน…</p>}>
      <div className="min-h-screen bg-white">{children}</div>
    </Suspense>
  );
}
