import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { date, fail, int, str } from "../../lib/action-result";

describe("fail", () => {
  it("คืนผลล้มเหลวพร้อมข้อความ", () => {
    assert.deepEqual(fail("ผิดพลาด"), { ok: false, error: "ผิดพลาด" });
  });
});

describe("str", () => {
  it("ตัดช่องว่างหัวท้าย", () => assert.equal(str("  ทดสอบ  "), "ทดสอบ"));
  it("ตัดความยาวตาม max", () => assert.equal(str("abcdef", 3), "abc"));
  it("ค่าเริ่มต้นตัดที่ 10,000 ตัวอักษร", () => assert.equal(str("x".repeat(10_050)).length, 10_000));
  it("ค่าที่ไม่ใช่ string (null, undefined, File) → ว่าง", () => {
    assert.equal(str(null), "");
    assert.equal(str(undefined), "");
    assert.equal(str(new File(["a"], "a.txt")), "");
  });
});

describe("int", () => {
  it("รับ number ที่เป็นจำนวนเต็ม", () => assert.equal(int(42), 42));
  it("แปลง string ตัวเลข", () => {
    assert.equal(int("7"), 7);
    assert.equal(int(" 12 "), 12);
    assert.equal(int("-3"), -3);
  });
  it("ทศนิยม / ข้อความ / ค่าว่าง → null", () => {
    assert.equal(int(1.5), null);
    assert.equal(int("1.5"), null);
    assert.equal(int("abc"), null);
    assert.equal(int(""), null);
    assert.equal(int("   "), null);
    assert.equal(int(null), null);
    assert.equal(int(undefined), null);
    assert.equal(int(NaN), null);
    assert.equal(int(Infinity), null);
    assert.equal(int({}), null);
  });
});

describe("date", () => {
  it("แปลง ISO string", () => {
    assert.equal(date("2026-12-10T00:00:00.000Z")?.toISOString(), "2026-12-10T00:00:00.000Z");
  });
  it("รับ Date ตรง ๆ", () => {
    const d = new Date("2026-01-01T00:00:00Z");
    assert.equal(date(d)?.getTime(), d.getTime());
  });
  it("ค่าไม่ถูกต้อง → null", () => {
    assert.equal(date("not-a-date"), null);
    assert.equal(date(123), null);
    assert.equal(date(null), null);
    assert.equal(date(undefined), null);
    assert.equal(date(new Date("invalid")), null);
  });
});
