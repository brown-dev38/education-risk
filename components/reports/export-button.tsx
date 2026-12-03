"use client";

import { Button, DatePicker, Form, Modal, Radio } from "antd";
import type { Dayjs } from "dayjs";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

type Values = { format: "xlsx" | "pdf"; range?: [Dayjs | null, Dayjs | null] | null };

/** Export ตามตัวกรองปัจจุบันของหน้า + ช่วงวันที่เกิดเหตุ (Excel ดาวน์โหลดตรง, PDF เปิดหน้าพิมพ์) */
export default function ExportButton() {
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm<Values>();

  const onOk = async () => {
    const v = await form.validateFields();
    const q = new URLSearchParams();
    for (const k of ["status", "q", "urgent"]) {
      const val = params.get(k);
      if (val) q.set(k, val);
    }
    if (v.range?.[0]) q.set("from", v.range[0].format("YYYY-MM-DD"));
    if (v.range?.[1]) q.set("to", v.range[1].format("YYYY-MM-DD"));
    if (v.format === "xlsx") {
      // ดาวน์โหลดไฟล์จาก Route Handler (ไม่ใช่การเปลี่ยนหน้า)
      const a = document.createElement("a");
      a.href = `/api/export/reports?${q}`;
      a.download = "";
      a.click();
    }
    else window.open(`/export/reports?${q}`, "_blank", "noopener");
    setOpen(false);
  };

  const filtered = ["status", "q", "urgent"].some((k) => params.get(k));

  return (
    <>
      <Button icon={<Download size={16} />} onClick={() => setOpen(true)}>
        Export
      </Button>
      <Modal open={open} title="Export รายงาน" onCancel={() => setOpen(false)} onOk={onOk} okText="Export" cancelText="ยกเลิก" destroyOnHidden>
        <Form<Values> form={form} layout="vertical" initialValues={{ format: "xlsx" }} preserve={false}>
          <Form.Item name="format" label="รูปแบบ">
            <Radio.Group className="flex! flex-col gap-2">
              <Radio value="xlsx">
                <span className="inline-flex items-center gap-1.5">
                  <FileSpreadsheet size={15} className="text-[#2c6b3c]" /> Excel (.xlsx) — รายการเรื่อง + ทะเบียนความเสี่ยง แก้ไขต่อได้
                </span>
              </Radio>
              <Radio value="pdf">
                <span className="inline-flex items-center gap-1.5">
                  <FileText size={15} className="text-error-text" /> PDF — รายงานพร้อมพิมพ์ (เลือก &quot;บันทึกเป็น PDF&quot;)
                </span>
              </Radio>
            </Radio.Group>
          </Form.Item>
          <Form.Item name="range" label="ช่วงวันที่เกิดเหตุ" extra="เว้นว่าง = ทั้งหมด">
            <DatePicker.RangePicker format="D MMM BBBB" className="w-full" allowEmpty={[true, true]} />
          </Form.Item>
          <p className="m-0 text-xs text-ink-muted">
            {filtered ? "ใช้ตัวกรองสถานะ/คำค้นที่เลือกไว้ในหน้านี้ด้วย" : "ทุกสถานะ (เลือกตัวกรองในหน้านี้ก่อน ถ้าต้องการเฉพาะบางสถานะ)"} · ไม่ใส่ชื่อผู้รายงานของเรื่องที่ไม่เปิดเผยตัวตน
          </p>
        </Form>
      </Modal>
    </>
  );
}
