"use client";

import { Button, DatePicker, Form, Input } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { referReport } from "@/actions/reports";

type Values = { organization: string; letterNo?: string; sentAt: Dayjs; note?: string };

export default function ReferForm({ reportId }: { reportId: number }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const onFinish = async (v: Values) => {
    setSaving(true);
    try {
      const res = await referReport({
        reportId,
        organization: v.organization,
        letterNo: v.letterNo,
        sentAt: v.sentAt.toISOString(),
        note: v.note,
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success("บันทึกการส่งต่อภายนอกแล้ว");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Form<Values> layout="vertical" requiredMark="optional" disabled={saving} onFinish={onFinish} initialValues={{ sentAt: dayjs() }}>
      <p className="mt-0 text-sm text-ink-muted">
        ใช้เมื่อเรื่องอยู่นอกอำนาจของคณะ เช่น ต้องส่งให้โรงพยาบาลหรือหน่วยงานของมหาวิทยาลัย ระบบจะติดตามจนได้รับผลตอบกลับ
      </p>
      <Form.Item name="organization" label="หน่วยงานภายนอก" rules={[{ required: true, message: "กรุณาระบุหน่วยงาน" }]}>
        <Input maxLength={200} />
      </Form.Item>
      <div className="grid gap-x-4 md:grid-cols-2">
        <Form.Item name="letterNo" label="เลขที่หนังสือ">
          <Input maxLength={100} />
        </Form.Item>
        <Form.Item name="sentAt" label="วันที่ส่ง" rules={[{ required: true, message: "กรุณาระบุ" }]}>
          <DatePicker format="D MMM BBBB" className="w-full" />
        </Form.Item>
      </div>
      <Form.Item name="note" label="หมายเหตุ">
        <Input.TextArea rows={2} maxLength={1000} />
      </Form.Item>
      <div className="flex justify-end border-t border-line pt-4">
        <Button type="primary" htmlType="submit" loading={saving}>
          ส่งต่อภายนอก
        </Button>
      </div>
    </Form>
  );
}
