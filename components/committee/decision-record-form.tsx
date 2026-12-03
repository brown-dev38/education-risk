"use client";

import { Button, Form, Input } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { recordDecision } from "@/actions/committee";

type Values = { summary: string; messageToReporter?: string };

/** เลขานุการบันทึกมติของเรื่องในวาระ แล้วปิดเรื่อง */
export default function DecisionRecordForm({ reportId, meetingId, disabled }: { reportId: number; meetingId: number; disabled: boolean }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const onFinish = async (v: Values) => {
    setSaving(true);
    try {
      const res = await recordDecision({ reportId, meetingId, ...v });
      if (!res.ok) return void toast.error(res.error);
      toast.success("บันทึกมติและปิดเรื่องแล้ว");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Form<Values> layout="vertical" requiredMark="optional" disabled={saving || disabled} onFinish={onFinish}>
      <Form.Item name="summary" label="มติที่ประชุม" rules={[{ required: true, message: "กรุณาสรุปมติ" }]}>
        <Input.TextArea rows={2} maxLength={5000} placeholder="เช่น รับทราบ ให้หน่วยงานติดตามผลในทะเบียนความเสี่ยงทุกภาคการศึกษา" />
      </Form.Item>
      <Form.Item name="messageToReporter" label="ข้อความแจ้งผู้รายงาน">
        <Input.TextArea rows={1} maxLength={500} />
      </Form.Item>
      <div className="flex items-center justify-end gap-3">
        {disabled && <span className="text-xs text-ink-muted">import รายงานการประชุมก่อน</span>}
        <Button type="primary" htmlType="submit" loading={saving}>
          บันทึกมติและปิดเรื่อง
        </Button>
      </div>
    </Form>
  );
}
