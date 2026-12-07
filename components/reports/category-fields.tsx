"use client";

import { Col, Form, Select } from "antd";

export type CategoryOption = {
  id: number;
  name: string;
  departmentId?: number | null;
  topics?: { id: number; name: string; active: boolean }[];
};

/**
 * หมวดความเสี่ยงหลัก (บังคับ) + ประเด็นย่อยของหมวดนั้น (ไม่บังคับ) ใช้ภายใน antd Form ที่มีฟิลด์ categoryId / topicId
 * คืนเป็น <Col> ให้ผู้เรียกวางใน <Row> เอง · ช่องประเด็นย่อยแสดงเมื่อหมวดที่เลือกมีประเด็นย่อย
 * `currentTopicId` = ค่าเดิมของเรื่อง (ให้ยังแสดงประเด็นที่ถูกปิดใช้งานภายหลังได้)
 */
export default function CategoryFields({
  categories,
  currentTopicId = null,
  colMd = 12,
}: {
  categories: CategoryOption[];
  currentTopicId?: number | null;
  colMd?: number;
}) {
  const form = Form.useFormInstance();
  const categoryId = Form.useWatch("categoryId", form) as number | undefined;
  const topics = (categories.find((c) => c.id === categoryId)?.topics ?? []).filter(
    (t) => t.active || t.id === currentTopicId,
  );

  return (
    <>
      <Col xs={24} md={colMd}>
        <Form.Item name="categoryId" label="หมวดความเสี่ยงหลัก" rules={[{ required: true, message: "กรุณาเลือกหมวดความเสี่ยงหลัก" }]}>
          <Select
            placeholder="เลือกหมวดความเสี่ยงหลัก"
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
            showSearch={{ optionFilterProp: "label" }}
            // เปลี่ยนหมวดแล้ว ประเด็นย่อยเดิมใช้ไม่ได้
            onChange={() => form.setFieldValue("topicId", undefined)}
          />
        </Form.Item>
      </Col>
      {topics.length > 0 && (
        <Col xs={24} md={colMd}>
          <Form.Item name="topicId" label="ประเด็นย่อย">
            <Select
              allowClear
              placeholder="เลือกประเด็นย่อย (ถ้ามี)"
              options={topics.map((t) => ({ value: t.id, label: t.active ? t.name : `${t.name} (ปิดใช้งาน)` }))}
              showSearch={{ optionFilterProp: "label" }}
            />
          </Form.Item>
        </Col>
      )}
    </>
  );
}
