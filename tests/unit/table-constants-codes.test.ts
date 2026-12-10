import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PAGE_SIZE_OPTIONS, tablePagination } from "../../lib/table";
import { ALL_ROLES, isStatus, RISK_LEVEL_META, riskLevelOf, ROLE_META, SIDER_COOKIE, STATUS_KEYS, STATUS_META } from "../../lib/constants";
import { levelOf } from "../../lib/risk";
import { TRANSITIONS } from "../../lib/workflow";
import { BADGE_TONES } from "../../lib/theme";
import { buddhistYear, nextCode } from "../../lib/codes";

describe("tablePagination", () => {
  it("ไม่มีข้อมูล → ไม่แสดงแถบแบ่งหน้า", () => assert.equal(tablePagination(0), false));
  it("ค่าตั้งต้น 10 แถว เลือกจำนวนแถวได้", () => {
    const p = tablePagination(35);
    assert.ok(p);
    assert.equal(p.defaultPageSize, 10);
    assert.equal(p.showSizeChanger, true);
    assert.deepEqual(p.pageSizeOptions, PAGE_SIZE_OPTIONS);
    assert.deepEqual(PAGE_SIZE_OPTIONS, [10, 20, 50, 100]);
  });
  it("กำหนดจำนวนแถวตั้งต้นได้", () => {
    const p = tablePagination(5, 20);
    assert.ok(p);
    assert.equal(p.defaultPageSize, 20);
  });
  it("ข้อความรวมเป็นภาษาไทย", () => {
    const p = tablePagination(35);
    assert.ok(p && p.showTotal);
    assert.equal(p.showTotal(35, [11, 20]), "11–20 จาก 35 รายการ");
    assert.equal(p.locale?.items_per_page, "/ หน้า");
  });
});

describe("constants", () => {
  it("สถานะทุกค่าใน workflow มีป้ายและสี", () => {
    const used = new Set(TRANSITIONS.flatMap((t) => [t.from, t.to]));
    for (const s of used) assert.ok(STATUS_META[s]?.label, s);
    assert.deepEqual(new Set(STATUS_KEYS), new Set(Object.keys(STATUS_META)));
    for (const s of STATUS_KEYS) assert.ok(STATUS_META[s].tone in BADGE_TONES, s);
  });
  it("isStatus", () => {
    for (const s of STATUS_KEYS) assert.equal(isStatus(s), true);
    for (const v of ["closed", "", null, 1, "DONE"]) assert.equal(isStatus(v), false);
  });
  it("role ครบ 4 และมีคำอธิบาย", () => {
    assert.deepEqual(new Set(ALL_ROLES), new Set(["ADMIN", "SECRETARY", "COMMITTEE", "USER"]));
    for (const r of ALL_ROLES) assert.ok(ROLE_META[r].label && ROLE_META[r].description, r);
  });
  it("ระดับความเสี่ยงมีครบ 4 ระดับ และ riskLevelOf = levelOf", () => {
    assert.deepEqual(Object.keys(RISK_LEVEL_META).sort(), ["EXTREME", "HIGH", "LOW", "MEDIUM"]);
    for (const lv of Object.values(RISK_LEVEL_META)) assert.match(lv.bg, /^#|^rgb|^var\(/);
    assert.equal(riskLevelOf, levelOf);
  });
  it("ชื่อ cookie ของ sidebar", () => assert.equal(SIDER_COOKIE, "edrisk_sider"));
});

describe("codes", () => {
  it("buddhistYear = ค.ศ. + 543", () => assert.equal(buddhistYear(new Date(2026, 5, 1)), 2569));
  it("nextCode เริ่มที่ 1 เมื่อยังไม่มีรหัส", () => assert.equal(nextCode("RR", null, 4, 2569), "RR-2569-0001"));
  it("nextCode ต่อจากรหัสล่าสุด", () => assert.equal(nextCode("RR", "RR-2569-0041", 4, 2569), "RR-2569-0042"));
  it("nextCode รหัสเสีย → เริ่มใหม่", () => assert.equal(nextCode("R", "R-2569-abc", 3, 2569), "R-2569-001"));
  it("nextCode ใช้ปีปัจจุบันเป็นค่าเริ่มต้น", () => assert.equal(nextCode("R", undefined, 2), `R-${buddhistYear()}-01`));
  it("เลขเกินความกว้างไม่ถูกตัด", () => assert.equal(nextCode("R", "R-2569-99", 2, 2569), "R-2569-100"));
});
