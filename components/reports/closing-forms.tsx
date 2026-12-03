"use client";

// ปิดเรื่องที่ส่งต่อภายนอก (เลขานุการ)

import { Button, DatePicker, Form, Input } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { closeReferral } from "@/actions/closing";

function useSubmit() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const submit = async (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) => {
    setSaving(true);
    try {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? "ไม่สำเร็จ");
      toast.success(msg);
      router.refresh();
    } catch {
      toast.error("บันทึกไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setSaving(false);
    }
  };
  return { saving, submit };
}

/* ---------------- เลขานุการ: ปิดเรื่องที่ส่งต่อภายนอก ---------------- */

export function CloseReferralForm({ reportId, organization }: { reportId: number; organization: string }) {
  const { saving, submit } = useSubmit();
  return (
    <Form
      layout="vertical"
      requiredMark="optional"
      disabled={saving}
      initialValues={{ respondedAt: dayjs() }}
      onFinish={(v: { respondedAt: Dayjs; outcome: string }) =>
        submit(() => closeReferral({ reportId, respondedAt: v.respondedAt.toISOString(), outcome: v.outcome }), "ปิดเรื่องแล้ว")
      }
    >
      <p className="mt-0 text-sm text-ink-muted">บันทึกเมื่อได้รับการตอบรับและผลการแก้ไขจาก {organization} ครบแล้ว</p>
      <Form.Item name="respondedAt" label="วันที่ได้รับตอบกลับ" rules={[{ required: true, message: "กรุณาระบุ" }]}>
        <DatePicker format="D MMM BBBB" className="w-full md:w-60" />
      </Form.Item>
      <Form.Item name="outcome" label="ผลการแก้ไขจากหน่วยงานภายนอก" rules={[{ required: true, message: "กรุณาสรุปผล" }]}>
        <Input.TextArea rows={3} maxLength={5000} />
      </Form.Item>
      <div className="flex justify-end border-t border-line pt-4">
        <Button type="primary" htmlType="submit" loading={saving}>
          ปิดเรื่อง
        </Button>
      </div>
    </Form>
  );
}

