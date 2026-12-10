import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { activeNav, canSee, matchNav, navFor, navGroups, type NavViewer } from "../../../lib/navigation";

const hrefs = (v: NavViewer) => navFor(v).flatMap((g) => g.items.map((i) => i.href));
const items = (v: NavViewer) => navFor(v).flatMap((g) => g.items);

describe("canSee / navFor", () => {
  it("USER ไม่มีหน่วยงาน: เมนูพื้นฐาน + บัญชี", () => {
    assert.deepEqual(hrefs({ roles: ["USER"], hasDepartment: false }), ["/dashboard", "/reports/new", "/my-reports", "/profile"]);
  });
  it("USER มีหน่วยงาน: เพิ่มงานของหน่วยงาน", () => {
    assert.ok(hrefs({ roles: ["USER"], hasDepartment: true }).includes("/department"));
  });
  it("COMMITTEE: เห็นเรื่องทั้งหมด ทะเบียน วาระ แต่ไม่เห็นงานรอดำเนินการ / ผู้ดูแล", () => {
    const h = hrefs({ roles: ["COMMITTEE"], hasDepartment: false });
    for (const x of ["/reports", "/risk-register", "/committee"]) assert.ok(h.includes(x), x);
    for (const x of ["/inbox", "/admin/users", "/admin/options"]) assert.ok(!h.includes(x), x);
  });
  it("SECRETARY: เห็นงานรอดำเนินการ แต่ไม่เห็นเมนูผู้ดูแล", () => {
    const h = hrefs({ roles: ["SECRETARY"], hasDepartment: false });
    assert.ok(h.includes("/inbox"));
    assert.ok(!h.includes("/admin/users"));
  });
  it("ADMIN เห็นทุกเมนูที่ไม่ต้องมีหน่วยงาน", () => {
    const all = navGroups.flatMap((g) => g.items).filter((i) => !i.needsDepartment).map((i) => i.href);
    assert.deepEqual(hrefs({ roles: ["ADMIN"], hasDepartment: false }), all);
  });
  it("กลุ่มที่ไม่มีเมนูเหลือถูกตัดทิ้ง", () => {
    const titles = navFor({ roles: ["USER"], hasDepartment: false }).map((g) => g.title);
    assert.ok(!titles.includes("ผู้ดูแลระบบ"));
    assert.ok(navFor({ roles: ["USER"], hasDepartment: false }).every((g) => g.items.length > 0));
  });
  it("canSee: needsDepartment มาก่อน roles", () => {
    assert.equal(canSee({ href: "/x", label: "x", icon: null, needsDepartment: true }, { roles: ["ADMIN"], hasDepartment: false }), false);
    assert.equal(canSee({ href: "/x", label: "x", icon: null, roles: ["ADMIN"] }, { roles: ["USER", "ADMIN"], hasDepartment: false }), true);
  });
});

describe("matchNav", () => {
  it("path ที่ยาวกว่าชนะ (/reports/new ชนะ /reports)", () => assert.equal(matchNav("/reports/new")?.href, "/reports/new"));
  it("หน้าย่อยจับเมนูแม่", () => assert.equal(matchNav("/risk-register/5")?.href, "/risk-register"));
  it("ไม่จับ prefix ที่ไม่ใช่ segment (/reportsX)", () => assert.equal(matchNav("/reportsX"), undefined));
  it("ไม่มีเมนู → undefined", () => assert.equal(matchNav("/notifications"), undefined));
  it("ค้นเฉพาะ items ที่ให้มา", () => assert.equal(matchNav("/reports/12", items({ roles: ["USER"], hasDepartment: false })), undefined));
});

describe("activeNav", () => {
  const sec = items({ roles: ["SECRETARY"], hasDepartment: true });
  const user = items({ roles: ["USER"], hasDepartment: false });
  it("ตรงกับเมนูโดยตรง", () => assert.equal(activeNav("/inbox", sec), "/inbox"));
  it("หน้ารายละเอียดเรื่อง: คงเมนูรายการเดิม", () => {
    assert.equal(activeNav("/reports/31", sec, "/inbox"), "/inbox");
    assert.equal(activeNav("/reports/31/print", sec, "/department"), "/department");
  });
  it("หน้ารายละเอียดเรื่อง: มาจากเมนูอื่น → เมนูรายการเรื่องแรกที่เห็น", () => {
    assert.equal(activeNav("/reports/31", sec, "/dashboard"), "/reports");
    assert.equal(activeNav("/reports/31", sec), "/reports");
  });
  it("USER เปิดเรื่องของตน → เรื่องที่ฉันรายงาน", () => assert.equal(activeNav("/reports/31", user), "/my-reports"));
  it("prev ที่ผู้ใช้มองไม่เห็นไม่ถูกใช้", () => assert.equal(activeNav("/reports/31", user, "/inbox"), "/my-reports"));
  it("/reports/new ไม่ใช่หน้ารายละเอียด", () => assert.equal(activeNav("/reports/new", sec, "/inbox"), "/reports/new"));
  it("หน้าย่อยอื่น → เมนูที่ใกล้ที่สุด, ไม่มีเมนู → undefined", () => {
    assert.equal(activeNav("/committee/4", sec), "/committee");
    assert.equal(activeNav("/notifications", sec), undefined);
  });
});
