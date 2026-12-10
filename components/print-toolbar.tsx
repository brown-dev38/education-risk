"use client";

import { Download, Printer } from "lucide-react";

/** แถบปุ่มบนหน้าพิมพ์ (ไม่ถูกพิมพ์): ดาวน์โหลด PDF ตรง หรือพิมพ์ผ่านหน้าต่างพิมพ์ของเบราว์เซอร์ */
export default function PrintToolbar({ pdfHref }: { pdfHref?: string }) {
  return (
    <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-mint px-4 py-3 text-sm">
      <span>ตัวอย่างรายงาน · ดาวน์โหลดเป็นไฟล์ PDF หรือสั่งพิมพ์</span>
      <span className="flex gap-2">
        {pdfHref && (
          <a
            href={pdfHref}
            download
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-white! no-underline hover:bg-primary-hover"
          >
            <Download size={16} /> ดาวน์โหลด PDF
          </a>
        )}
        <button
          onClick={() => window.print()}
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-4 py-2 text-ink hover:bg-page"
        >
          <Printer size={16} /> พิมพ์
        </button>
      </span>
    </div>
  );
}
