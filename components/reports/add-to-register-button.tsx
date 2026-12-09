"use client";

import { Button, Col, Form, Input, Modal, Row, Select } from "antd";
import { BookPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { addReportToRegister } from "@/actions/reports";
import RiskBadge from "@/components/risk-badge";
import RiskScalePicker from "@/components/risk-scale-picker";

type Option = { id: number; name: string };
type Values = { title: string; description: string; categoryId: number; ownerDepartmentId?: number; likelihood?: number; impact?: number };

/** เปิดรายการใหม่ในทะเบียนความเสี่ยงจากเรื่องนี้ แล้วผูกเรื่องเข้ากับรายการนั้น (เลขานุการ, ADMIN) */
export default function AddToRegisterButton({
  report,
  categories,
  departments,
}: {
  report: {
    id: number;
    title: string;
    description: string;
    categoryId: number;
    reportedSeverity: number | null;
    /** ประเมินเบื้องต้นตอนคัดกรอง (ถ้ามี) ใช้เป็นระดับตั้งต้น */
    initial?: { likelihood: number; impact: number } | null;
    /** ผลประเมินหลังแก้ไขรอบล่าสุด (ถ้ามี) บันทึกเป็นระดับคงเหลือของรายการทะเบียนอัตโนมัติ */
    residual?: { likelihood: number; impact: number; score: number } | null;
  };
  categories: (Option & { departmentId?: number | null })[];
  departments: Option[];
}) {
  const [form] = Form.useForm<Values>();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const likelihood = Form.useWatch("likelihood", form);
  const impact = Form.useWatch("impact", form);

  const deptOf = (categoryId?: number) => {
    const id = categories.find((c) => c.id === categoryId)?.departmentId;
    return id != null && departments.some((d) => d.id === id) ? id : undefined;
  };

  const onOk = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      const res = await addReportToRegister({
        reportId: report.id,
        title: v.title,
        description: v.description,
        categoryId: v.categoryId,
        ownerDepartmentId: v.ownerDepartmentId!,
        likelihood: v.likelihood!,
        impact: v.impact!,
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(`เพิ่มเข้าทะเบียนแล้ว ${res.code}`);
      setOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button icon={<BookPlus size={15} />} onClick={() => setOpen(true)}>
        เพิ่มเข้าทะเบียนความเสี่ยง
      </Button>
      <Modal
        open={open}
        title="เพิ่มเข้าทะเบียนความเสี่ยง"
        onCancel={() => setOpen(false)}
        onOk={onOk}
        okText="เพิ่มและผูกกับเรื่องนี้"
        cancelText="ยกเลิก"
        confirmLoading={saving}
        destroyOnHidden
        width={680}
      >
        <p className="mt-0 text-sm text-ink-muted">เปิดรายการใหม่ในทะเบียนความเสี่ยงจากเรื่องนี้ แล้วผูกเรื่องเข้ากับรายการนั้น เพื่อนับการเกิดซ้ำต่อไป</p>
        <Form<Values>
          form={form}
          layout="vertical"
          preserve={false}
          disabled={saving}
          initialValues={{
            title: report.title,
            description: report.description,
            categoryId: report.categoryId,
            ownerDepartmentId: deptOf(report.categoryId),
            likelihood: report.initial?.likelihood,
            impact: report.initial?.impact ?? report.reportedSeverity ?? undefined,
          }}
        >
          <Form.Item name="title" label="ชื่อความเสี่ยง" rules={[{ required: true, whitespace: true, message: "กรุณาระบุชื่อ" }]}>
            <Input maxLength={200} placeholder="เขียนเป็นความเสี่ยงทั่วไป ไม่ใช่เหตุการณ์เฉพาะครั้ง" />
          </Form.Item>
          <Form.Item name="description" label="รายละเอียด" rules={[{ required: true, whitespace: true, message: "กรุณาระบุรายละเอียด" }]}>
            <Input.TextArea rows={3} maxLength={5000} />
          </Form.Item>
          <Row gutter={12}>
            <Col xs={24} md={12}>
              <Form.Item name="categoryId" label="หมวดความเสี่ยงหลัก" rules={[{ required: true, message: "กรุณาเลือก" }]}>
                <Select
                  options={categories.map((c) => ({ value: c.id, label: c.name }))}
                  onChange={(id: number) => {
                    const dept = deptOf(id);
                    if (dept != null) form.setFieldValue("ownerDepartmentId", dept);
                  }}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="ownerDepartmentId" label="หน่วยงานรับผิดชอบ" rules={[{ required: true, message: "กรุณาเลือก" }]}>
                <Select showSearch={{ optionFilterProp: "label" }} options={departments.map((d) => ({ value: d.id, label: d.name }))} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item name="likelihood" label="โอกาสเกิด (ก่อนมาตรการ)" rules={[{ required: true, message: "กรุณาเลือก" }]}>
                <RiskScalePicker kind="likelihood" />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="impact" label="ผลกระทบ (ก่อนมาตรการ)" rules={[{ required: true, message: "กรุณาเลือก" }]}>
                <RiskScalePicker kind="impact" />
              </Form.Item>
            </Col>
          </Row>
          {likelihood && impact ? (
            <div className="flex items-center gap-2 text-sm">
              ก่อนมาตรการ {likelihood} × {impact} = <RiskBadge score={likelihood * impact} />
              <span className="text-xs text-ink-muted">(ตั้งต้นจากการประเมินเบื้องต้นตอนคัดกรอง)</span>
            </div>
          ) : null}
          {report.residual && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              ระดับคงเหลือ (หลังมาตรการ) {report.residual.likelihood} × {report.residual.impact} ={" "}
              <RiskBadge score={report.residual.score} />
              <span className="text-xs text-ink-muted">บันทึกให้อัตโนมัติจากผลประเมินหลังแก้ไขของเรื่องนี้</span>
            </div>
          )}
        </Form>
      </Modal>
    </>
  );
}
