"use client";

import { Alert, Button, Form, Input, Radio, Select } from "antd";
import { Ban } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { cancelReport, searchDuplicateTargets } from "@/actions/reports";
import { STATUS_META } from "@/lib/constants";
import type { ReportStatus } from "@/lib/workflow";

type Candidate = { id: number; code: string; title: string; status: ReportStatus };
/** เรื่องหลักที่เลือกมาจากรายการเทียบเคียง · at ใช้ให้กดเรื่องเดิมซ้ำแล้วตั้งค่าใหม่ได้ */
export type DuplicatePreset = Candidate & { at: number };
type Values = { mode: "cancel" | "duplicate"; duplicateOfId?: number; reason: string };

/** เลขานุการ / ADMIN ยกเลิกหรือรวมเรื่องซ้ำตั้งแต่ขั้นคัดกรอง (คงประวัติ audit trail) */
export default function CancelReportForm({ reportId, preset = null }: { reportId: number; preset?: DuplicatePreset | null }) {
  const [form] = Form.useForm<Values>();
  const router = useRouter();
  const mode = Form.useWatch("mode", form);
  const [saving, setSaving] = useState(false);
  const [searching, setSearching] = useState(false);
  const [options, setOptions] = useState<Candidate[]>([]);

  const loadCandidates = async (q = "") => {
    setSearching(true);
    try {
      const rows = await searchDuplicateTargets(reportId, q);
      setOptions(rows);
    } finally {
      setSearching(false);
    }
  };

  // เลือกมาจากรายการเทียบเคียง: ตั้งเป็นรวมซ้ำกับเรื่องนั้นทันที
  useEffect(() => {
    if (!preset) return;
    form.setFieldsValue({ mode: "duplicate", duplicateOfId: preset.id });
  }, [preset, form]);

  // ให้ตัวเลือกมีเรื่องที่ preset ไว้เสมอ แม้ไม่อยู่ในผลค้นหา 20 รายการล่าสุด
  const choices = preset && !options.some((o) => o.id === preset.id) ? [preset, ...options] : options;

  useEffect(() => {
    if (mode !== "duplicate") return;
    let active = true;
    void searchDuplicateTargets(reportId, "").then((rows) => {
      if (active) setOptions(rows);
    });
    return () => {
      active = false;
    };
  }, [mode, reportId]);

  const onFinish = async (v: Values) => {
    setSaving(true);
    try {
      const res = await cancelReport({
        reportId,
        reason: v.reason,
        duplicateOfId: v.mode === "duplicate" ? v.duplicateOfId ?? null : null,
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(v.mode === "duplicate" ? "รวมเรื่องซ้ำและปิดเรื่องแล้ว" : "ยกเลิกเรื่องแล้ว");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Form<Values>
      form={form}
      layout="vertical"
      requiredMark="optional"
      disabled={saving}
      onFinish={onFinish}
      initialValues={{ mode: "duplicate" }}
    >
      <Alert
        type="info"
        showIcon
        className="mb-4!"
        title="ยกเลิก / รวมเรื่องซ้ำ (เก็บประวัติไว้ในระบบ)"
        description="เรื่องที่ถูกยกเลิกจะไม่นับรวมในการเกิดซ้ำและไม่แสดงเป็นงานค้าง โดยยังคงประวัติการรายงานและเหตุผลไว้เพื่อการตรวจสอบ"
      />

      <Form.Item name="mode" label="ประเภทการดำเนินการ">
        <Radio.Group
          optionType="button"
          options={[
            { value: "duplicate", label: "รวมเป็นเรื่องซ้ำ" },
            { value: "cancel", label: "ยกเลิก / ไม่เข้าข่ายความเสี่ยง" },
          ]}
        />
      </Form.Item>

      {mode === "duplicate" && (
        <Form.Item
          name="duplicateOfId"
          label="เรื่องหลักที่ซ้ำกัน"
          rules={[{ required: true, message: "กรุณาเลือกเรื่องหลักที่ซ้ำกัน" }]}
        >
          <Select
            showSearch={{
              filterOption: false,
              onSearch: (q) => void loadCandidates(q),
            }}
            loading={searching}
            placeholder="พิมพ์เลขที่เรื่องหรือหัวข้อเพื่อค้นหา"
            options={choices.map((o) => ({
              value: o.id,
              label: `${o.code} · ${o.title} (${STATUS_META[o.status].label})`,
            }))}
          />
        </Form.Item>
      )}

      <Form.Item
        name="reason"
        label="เหตุผลและข้อความแจ้งผู้รายงาน"
        rules={[{ required: true, whitespace: true, message: "กรุณาระบุเหตุผล" }]}
      >
        <Input.TextArea
          rows={3}
          maxLength={5000}
          placeholder={
            mode === "duplicate"
              ? "เช่น เหตุการณ์เดียวกันกับที่รายงานไว้แล้ว ติดตามต่อเนื่องในเรื่องหลัก"
              : "เช่น เป็นคำร้องซ่อมบำรุงทั่วไป ไม่ใช่ความเสี่ยงด้านการศึกษา"
          }
        />
      </Form.Item>

      <div className="flex justify-end border-t border-line pt-4">
        <Button type="primary" danger htmlType="submit" icon={<Ban size={15} />} loading={saving}>
          {mode === "duplicate" ? "ยืนยันรวมเรื่องซ้ำ" : "ยืนยันยกเลิกเรื่อง"}
        </Button>
      </div>
    </Form>
  );
}
