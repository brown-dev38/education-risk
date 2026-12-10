import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MAX_MEASURES, MEASURE_LABEL, parseMeasures } from "../../lib/measures";

describe("parseMeasures", () => {
  it("รับ array ที่ถูกต้อง และตัดช่องว่าง", () => {
    assert.deepEqual(parseMeasures([{ type: "CORRECTIVE", detail: "  แก้ไข  " }, { type: "PREVENTIVE", detail: "ป้องกัน" }]), [
      { type: "CORRECTIVE", detail: "แก้ไข" },
      { type: "PREVENTIVE", detail: "ป้องกัน" },
    ]);
  });
  it("รับ JSON string (ค่าที่ส่งจากฟอร์ม)", () => {
    assert.deepEqual(parseMeasures(JSON.stringify([{ type: "PREVENTIVE", detail: "x" }])), [{ type: "PREVENTIVE", detail: "x" }]);
  });
  it("JSON เสีย / ไม่ใช่ array → ว่าง", () => {
    assert.deepEqual(parseMeasures("{not json"), []);
    assert.deepEqual(parseMeasures({ type: "CORRECTIVE" }), []);
    assert.deepEqual(parseMeasures(null), []);
    assert.deepEqual(parseMeasures(undefined), []);
  });
  it("ตัดรายการชนิดไม่ถูกต้อง รายละเอียดว่าง หรือไม่ใช่ object", () => {
    assert.deepEqual(
      parseMeasures([null, 1, "x", { type: "OTHER", detail: "a" }, { type: "CORRECTIVE", detail: "   " }, { type: "CORRECTIVE", detail: 5 }, { type: "CORRECTIVE", detail: "ok" }]),
      [{ type: "CORRECTIVE", detail: "ok" }],
    );
  });
  it("ตัดรายละเอียดที่ 2,000 ตัวอักษร", () => {
    assert.equal(parseMeasures([{ type: "CORRECTIVE", detail: "ก".repeat(2500) }])[0].detail.length, 2000);
  });
  it(`เก็บได้ไม่เกิน ${MAX_MEASURES} รายการ`, () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ type: "PREVENTIVE", detail: `m${i}` }));
    assert.equal(parseMeasures(many).length, MAX_MEASURES);
  });
});

describe("MEASURE_LABEL", () => {
  it("มีป้ายภาษาไทยครบทุกชนิด", () => {
    assert.deepEqual(MEASURE_LABEL, { CORRECTIVE: "แก้ไข", PREVENTIVE: "ป้องกัน" });
  });
});
