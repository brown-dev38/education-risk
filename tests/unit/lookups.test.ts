import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { appendDetails, emptyLookups, isLookupKind, LOOKUP_KINDS, LOOKUP_META, OPTION_TABS, TEXT_FIELD, TEXT_KINDS } from "../../lib/lookups";

describe("ชนิดข้อมูลพื้นฐาน", () => {
  it("isLookupKind รับเฉพาะชนิดที่รู้จัก", () => {
    for (const k of LOOKUP_KINDS) assert.equal(isLookupKind(k), true);
    for (const v of ["CATEGORY", "program", "", null, 1, undefined]) assert.equal(isLookupKind(v), false);
  });
  it("ข้อความ 4 ชนิด (ชั้นปีเป็นรายการเลือก ไม่ใช่ข้อความ)", () => {
    assert.deepEqual([...TEXT_KINDS], ["PROGRAM", "SITE", "COURSE", "WITNESS"]);
    assert.ok(!(TEXT_KINDS as readonly string[]).includes("YEAR_LEVEL"));
  });
  it("ทุกชนิดมีป้าย / placeholder / ตัวอย่าง", () => {
    for (const k of LOOKUP_KINDS) {
      assert.ok(LOOKUP_META[k].label && LOOKUP_META[k].placeholder && LOOKUP_META[k].example, k);
    }
  });
  it("ข้อความแต่ละชนิดผูกกับคอลัมน์ของเรื่อง", () => {
    assert.deepEqual(TEXT_FIELD, { PROGRAM: "program", SITE: "site", COURSE: "course", WITNESS: "witness" });
  });
  it("แท็บหน้าตั้งค่ามีหมวด หน่วยงาน ทุกชนิดข้อมูล ระดับ และเกณฑ์", () => {
    assert.deepEqual([...OPTION_TABS], ["CATEGORY", "DEPARTMENT", ...LOOKUP_KINDS, "SCALES", "CRITERIA"]);
  });
});

describe("emptyLookups", () => {
  it("มีทุกชนิดเป็นรายการว่าง และเป็นอ็อบเจกต์ใหม่ทุกครั้ง", () => {
    const a = emptyLookups();
    for (const k of LOOKUP_KINDS) assert.deepEqual(a[k], []);
    a.PROGRAM.push({ id: 1, name: "x", active: true });
    assert.deepEqual(emptyLookups().PROGRAM, []);
  });
});

describe("appendDetails", () => {
  it("ใส่ข้อความทุกช่อง (ตัดช่องว่าง ค่าว่างเป็น '') และชั้นปีหลายค่า", () => {
    const fd = new FormData();
    appendDetails(fd, { program: "  แพทยศาสตร์ ", site: null, yearLevelIds: [3, 4] });
    assert.equal(fd.get("program"), "แพทยศาสตร์");
    assert.equal(fd.get("site"), "");
    assert.equal(fd.get("course"), "");
    assert.equal(fd.get("witness"), "");
    assert.deepEqual(fd.getAll("yearLevelIds"), ["3", "4"]);
  });
  it("ไม่มีชั้นปี → ไม่ใส่ yearLevelIds", () => {
    const fd = new FormData();
    appendDetails(fd, {});
    assert.deepEqual(fd.getAll("yearLevelIds"), []);
  });
  it("set ทับค่าเดิม (ไม่ซ้ำ)", () => {
    const fd = new FormData();
    fd.set("program", "เก่า");
    appendDetails(fd, { program: "ใหม่" });
    assert.deepEqual(fd.getAll("program"), ["ใหม่"]);
  });
});
