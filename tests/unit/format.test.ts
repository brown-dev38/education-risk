import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fmtDate, fmtDateTime, fmtSize, isOverdue } from "../../lib/format";

// ใช้เวลาเที่ยงวันเพื่อไม่ให้เขตเวลาของเครื่องทดสอบเลื่อนวัน
const NOON = new Date(2026, 11, 3, 12, 0); // 3 ธ.ค. 2026 = 2569

describe("fmtDate / fmtDateTime (พ.ศ. ภาษาไทย)", () => {
  it("วันที่แบบย่อเป็นปี พ.ศ.", () => assert.equal(fmtDate(NOON), "3 ธ.ค. 2569"));
  it("วันที่และเวลา", () => assert.equal(fmtDateTime(new Date(2026, 11, 3, 14, 5)), "3 ธ.ค. 2569 14:05"));
  it("รับ string ได้", () => assert.equal(fmtDate(NOON.toISOString()), "3 ธ.ค. 2569"));
  it("ไม่มีค่า → —", () => {
    for (const v of [null, undefined, ""]) {
      assert.equal(fmtDate(v), "—");
      assert.equal(fmtDateTime(v), "—");
    }
  });
});

describe("isOverdue (เทียบระดับวัน)", () => {
  const now = new Date(2026, 11, 10, 15, 0);
  it("เมื่อวาน → เกินกำหนด", () => assert.equal(isOverdue(new Date(2026, 11, 9, 23, 59), now), true));
  it("วันนี้ (แม้เวลาผ่านไปแล้ว) → ยังไม่เกิน", () => assert.equal(isOverdue(new Date(2026, 11, 10, 0, 1), now), false));
  it("พรุ่งนี้ → ยังไม่เกิน", () => assert.equal(isOverdue(new Date(2026, 11, 11), now), false));
  it("ไม่มีกำหนด → ไม่เกิน", () => {
    assert.equal(isOverdue(null, now), false);
    assert.equal(isOverdue(undefined, now), false);
  });
  it("ค่าเริ่มต้นเทียบกับเวลาปัจจุบัน", () => assert.equal(isOverdue(new Date(2000, 0, 1)), true));
});

describe("fmtSize", () => {
  it("ไบต์", () => assert.equal(fmtSize(512), "512 B"));
  it("กิโลไบต์ (ปัดเป็นจำนวนเต็ม)", () => assert.equal(fmtSize(1536), "2 KB"));
  it("เมกะไบต์ (ทศนิยม 1 ตำแหน่ง)", () => assert.equal(fmtSize(10 * 1024 * 1024), "10.0 MB"));
  it("ขอบ 1024", () => {
    assert.equal(fmtSize(1023), "1023 B");
    assert.equal(fmtSize(1024), "1 KB");
    assert.equal(fmtSize(1024 * 1024), "1.0 MB");
  });
});
