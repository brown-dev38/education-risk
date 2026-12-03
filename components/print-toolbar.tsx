"use client";

import { Printer } from "lucide-react";
import { useEffect } from "react";

/** แถบปุ่มบนหน้าพิมพ์ (ไม่ถูกพิมพ์) — เปิดหน้าแล้วเรียกหน้าต่างพิมพ์ให้อัตโนมัติ */
export default function PrintToolbar() {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="no-print mb-6 flex items-center justify-between rounded-lg bg-mint px-4 py-3 text-sm">
      <span>เลือก &quot;บันทึกเป็น PDF&quot; ในหน้าต่างพิมพ์ เพื่อได้ไฟล์ PDF</span>
      <button
        onClick={() => window.print()}
        className="inline-flex cursor-pointer items-center gap-2 rounded-lg border-0 bg-primary px-4 py-2 text-white hover:bg-primary-hover"
      >
        <Printer size={16} /> พิมพ์ / บันทึก PDF
      </button>
    </div>
  );
}
