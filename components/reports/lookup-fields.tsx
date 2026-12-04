"use client";

import { AutoComplete, Col, Form, Row, Select } from "antd";
import { LOOKUP_META, TEXT_FIELD, TEXT_KINDS, type LookupOptions } from "@/lib/lookups";

/**
 * ข้อมูลประกอบรายงาน (ไม่บังคับ) ใช้ภายใน antd Form
 * - หลักสูตร / หน่วยงานหรือแหล่งฝึก / รายวิชาหรือกิจกรรม / ผู้พบเห็นเหตุการณ์: เลือกจากรายการหรือพิมพ์เอง
 * - ชั้นปี: เลือกจากรายการเท่านั้น ได้หลายชั้นปี
 * `currentYearIds` = ชั้นปีเดิมของเรื่อง (ให้ยังแสดงค่าที่ถูกปิดใช้งานภายหลังได้)
 */
export default function LookupFields({ lookups, currentYearIds = [] }: { lookups: LookupOptions; currentYearIds?: number[] }) {
  const years = lookups.YEAR_LEVEL.filter((o) => o.active || currentYearIds.includes(o.id)).map((o) => ({
    value: o.id,
    label: o.active ? o.name : `${o.name} (ปิดใช้งาน)`,
  }));

  const textField = (k: (typeof TEXT_KINDS)[number]) => (
    <Col key={k} xs={24} md={12}>
      <Form.Item name={TEXT_FIELD[k]} label={LOOKUP_META[k].label}>
        <AutoComplete
          allowClear
          placeholder={LOOKUP_META[k].placeholder}
          maxLength={191}
          options={lookups[k].filter((o) => o.active).map((o) => ({ value: o.name }))}
          showSearch={{
            filterOption: (input, option) => String(option?.value ?? "").toLowerCase().includes(input.trim().toLowerCase()),
          }}
        />
      </Form.Item>
    </Col>
  );

  return (
    <Row gutter={16}>
      {textField("PROGRAM")}
      <Col xs={24} md={12}>
        <Form.Item name="yearLevelIds" label={LOOKUP_META.YEAR_LEVEL.label}>
          <Select
            mode="multiple"
            allowClear
            placeholder={LOOKUP_META.YEAR_LEVEL.placeholder}
            options={years}
            notFoundContent="ยังไม่มีชั้นปีในหน้าตั้งค่า"
            showSearch={{ optionFilterProp: "label" }}
          />
        </Form.Item>
      </Col>
      {textField("SITE")}
      {textField("COURSE")}
      {textField("WITNESS")}
    </Row>
  );
}
