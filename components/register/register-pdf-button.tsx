"use client";

import { Button, Dropdown } from "antd";
import { Download, FileText, Printer } from "lucide-react";

/** ดาวน์โหลด PDF ทะเบียน (สร้างที่เซิร์ฟเวอร์) หรือเปิดหน้าตัวอย่างเพื่อพิมพ์ */
export default function RegisterPdfButton({ path, query, filename }: { path: string; query?: string; filename?: string }) {
  const qs = query ? `?${query}` : "";
  return (
    <Dropdown
      trigger={["click"]}
      menu={{
        items: [
          {
            key: "pdf",
            icon: <FileText size={14} />,
            label: (
              <a href={`/api/export${path}/pdf${qs}`} download={filename ?? ""}>
                ดาวน์โหลด PDF
              </a>
            ),
          },
          {
            key: "print",
            icon: <Printer size={14} />,
            label: (
              <a href={`/export${path}${qs}`} target="_blank" rel="noopener">
                ดูตัวอย่าง / พิมพ์
              </a>
            ),
          },
        ],
      }}
    >
      <Button icon={<Download size={16} />}>Export PDF</Button>
    </Dropdown>
  );
}
