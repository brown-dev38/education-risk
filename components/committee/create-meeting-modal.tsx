"use client";

import { Checkbox, DatePicker, Form, Input, Modal } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { createMeeting } from "@/actions/committee";

type Pending = { id: number; code: string; title: string };
type Values = { meetingNo: string; meetingDate: Dayjs; reportIds: number[] };

export default function CreateMeetingModal({ open, onClose, pending }: { open: boolean; onClose: () => void; pending: Pending[] }) {
  const [form] = Form.useForm<Values>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const onOk = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      const res = await createMeeting({ meetingNo: v.meetingNo, meetingDate: v.meetingDate.toISOString(), reportIds: v.reportIds ?? [] });
      if (!res.ok) return void toast.error(res.error);
      toast.success("สร้างการประชุมแล้ว");
      onClose();
      router.push(`/committee/meetings/${res.id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="สร้างการประชุมคณะกรรมการ" onCancel={onClose} onOk={onOk} okText="สร้าง" cancelText="ยกเลิก" confirmLoading={saving} destroyOnHidden width={640}>
      <Form<Values>
        form={form}
        layout="vertical"
        preserve={false}
        initialValues={{ meetingDate: dayjs().add(7, "day").hour(13).minute(30), reportIds: pending.map((p) => p.id) }}
      >
        <div className="grid gap-x-4 md:grid-cols-2">
          <Form.Item name="meetingNo" label="ครั้งที่ประชุม" rules={[{ required: true, message: "กรุณาระบุ" }]}>
            <Input placeholder={`เช่น 1/${dayjs().year() + 543}`} maxLength={100} />
          </Form.Item>
          <Form.Item name="meetingDate" label="วันและเวลาประชุม" rules={[{ required: true, message: "กรุณาระบุ" }]}>
            <DatePicker showTime={{ format: "HH:mm" }} format="D MMM BBBB HH:mm" className="w-full" />
          </Form.Item>
        </div>
        <Form.Item name="reportIds" label={`นำเรื่องเข้าวาระ (${pending.length} เรื่องรอเข้าที่ประชุม)`}>
          {pending.length ? (
            <Checkbox.Group className="flex! flex-col gap-2">
              {pending.map((p) => (
                <Checkbox key={p.id} value={p.id}>
                  <span className="font-medium">{p.code}</span> {p.title}
                </Checkbox>
              ))}
            </Checkbox.Group>
          ) : (
            <span className="text-sm text-ink-muted">ไม่มีเรื่องรอเข้าที่ประชุม (เพิ่มภายหลังได้)</span>
          )}
        </Form.Item>
      </Form>
    </Modal>
  );
}
