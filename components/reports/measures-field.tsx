"use client";

import { Button, Form, Input, Select } from "antd";
import { Plus, Trash2 } from "lucide-react";
import { MAX_MEASURES, MEASURE_LABEL, parseMeasures, type Measure, type MeasureType } from "@/lib/measures";

/* ---------------- มาตรการแก้ไขและป้องกัน (ใช้ทั้งฟอร์มบันทึกและฟอร์มแก้ไข) ---------------- */

const MEASURE_OPTIONS = (Object.keys(MEASURE_LABEL) as MeasureType[]).map((t) => ({ value: t, label: MEASURE_LABEL[t] }));

/** รายการมาตรการ กดปุ่ม "เพิ่มมาตรการแก้ไขและป้องกัน" เพื่อเพิ่มทีละข้อ (ไม่บังคับ) */
export function MeasuresField() {
  return (
    <Form.List name="measures">
      {(fields, { add, remove }) => (
        <div className="mb-4">
          <div className="mb-2 text-sm text-ink">มาตรการแก้ไขและป้องกัน</div>
          {fields.length === 0 && <p className="mt-0 mb-2 text-xs text-ink-muted">ยังไม่มีมาตรการ (ไม่บังคับ)</p>}
          <div className="flex flex-col gap-2">
            {fields.map((field, i) => (
              <div key={field.key} className="flex items-start gap-2 rounded-lg border border-line p-2">
                <span className="mt-1.5 w-5 shrink-0 text-right text-xs text-ink-muted">{i + 1}.</span>
                <Form.Item name={[field.name, "type"]} className="mb-0! w-28 shrink-0" rules={[{ required: true, message: "เลือก" }]}>
                  <Select options={MEASURE_OPTIONS} aria-label={`ประเภทมาตรการที่ ${i + 1}`} />
                </Form.Item>
                <Form.Item
                  name={[field.name, "detail"]}
                  className="mb-0! min-w-0 flex-1"
                  rules={[{ required: true, whitespace: true, message: "กรุณาระบุมาตรการ" }]}
                >
                  <Input.TextArea autoSize={{ minRows: 1, maxRows: 6 }} maxLength={2000} placeholder="รายละเอียดมาตรการ" />
                </Form.Item>
                <Button
                  type="text"
                  danger
                  icon={<Trash2 size={15} />}
                  onClick={() => remove(field.name)}
                  aria-label={`ลบมาตรการที่ ${i + 1}`}
                />
              </div>
            ))}
          </div>
          {fields.length < MAX_MEASURES && (
            <Button className="mt-2" type="dashed" icon={<Plus size={15} />} onClick={() => add({ type: "CORRECTIVE", detail: "" })}>
              เพิ่มมาตรการแก้ไขและป้องกัน
            </Button>
          )}
        </div>
      )}
    </Form.List>
  );
}

/** แสดงรายการมาตรการ (ดูย้อนหลัง) */
export function MeasureList({ measures }: { measures: unknown }) {
  const list = parseMeasures(measures);
  if (!list.length) return null;
  return (
    <div className="mt-3 text-sm">
      <div className="mb-1 text-xs text-ink-muted">มาตรการแก้ไขและป้องกัน</div>
      <ol className="m-0 flex flex-col gap-1 pl-5">
        {list.map((m, i) => (
          <li key={i}>
            <span className={`mr-1.5 rounded px-1.5 py-0.5 text-xs ${m.type === "PREVENTIVE" ? "bg-mint text-green-dark" : "bg-[#fdf0dc] text-[#8a5a12]"}`}>
              {MEASURE_LABEL[m.type]}
            </span>
            <span className="whitespace-pre-wrap">{m.detail}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** ค่ามาตรการจากฟอร์ม → JSON ส่งให้ server */
export function measuresJson(v: Measure[] | undefined) {
  return JSON.stringify((v ?? []).filter((m) => m?.detail?.trim()));
}
