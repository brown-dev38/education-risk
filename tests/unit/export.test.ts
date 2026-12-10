import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { describeFilters, parseExportFilters } from "../../lib/export";

describe("parseExportFilters", () => {
  it("ไม่มีตัวกรอง", () => {
    assert.deepEqual(parseExportFilters(new URLSearchParams()), {
      status: undefined,
      urgent: false,
      q: undefined,
      from: undefined,
      to: undefined,
    });
  });
  it("อ่านจาก URLSearchParams: ช่วงวันที่ตามเวลาไทย (ทั้งวัน)", () => {
    const f = parseExportFilters(new URLSearchParams("status=CLOSED&urgent=1&q=%20ไฟไหม้%20&from=2026-12-01&to=2026-12-31"));
    assert.equal(f.status, "CLOSED");
    assert.equal(f.urgent, true);
    assert.equal(f.q, "ไฟไหม้");
    assert.equal(f.from?.toISOString(), "2026-11-30T17:00:00.000Z");
    assert.equal(f.to?.toISOString(), "2026-12-31T16:59:59.999Z");
  });
  it("อ่านจาก searchParams ของหน้า (ค่า array ไม่นับ)", () => {
    const f = parseExportFilters({ status: ["CLOSED", "CANCELLED"], q: "abc" });
    assert.equal(f.status, undefined);
    assert.equal(f.q, "abc");
  });
  it("ค่าไม่ถูกต้องถูกตัดทิ้ง", () => {
    const f = parseExportFilters({ status: "DONE", urgent: "true", from: "1/12/2026", to: "2026-13-45", q: "   " });
    assert.equal(f.status, undefined);
    assert.equal(f.urgent, false);
    assert.equal(f.from, undefined);
    assert.equal(f.to, undefined);
    assert.equal(f.q, undefined);
  });
  it("คำค้นยาวสุด 100 ตัวอักษร", () => {
    assert.equal(parseExportFilters({ q: "ก".repeat(150) }).q?.length, 100);
  });
});

describe("describeFilters", () => {
  it("ไม่มีตัวกรอง", () => assert.equal(describeFilters({}), "ทุกสถานะ · ทุกช่วงเวลา"));
  it("ครบทุกตัวกรอง", () => {
    const f = parseExportFilters({ status: "CLOSED", urgent: "1", q: "x", from: "2026-12-01", to: "2026-12-31" });
    assert.equal(describeFilters(f), 'สถานะ: ปิดเรื่อง · วันที่เกิดเหตุ 1 ธ.ค. 2569 – 31 ธ.ค. 2569 · เฉพาะเหตุเร่งด่วนที่ยังไม่ปิด · ค้นหา "x"');
  });
  it("ช่วงวันที่ด้านเดียว", () => {
    assert.match(describeFilters(parseExportFilters({ from: "2026-12-01" })), /วันที่เกิดเหตุ 1 ธ\.ค\. 2569 – …/);
    assert.match(describeFilters(parseExportFilters({ to: "2026-12-01" })), /วันที่เกิดเหตุ … – 1 ธ\.ค\. 2569/);
  });
});
