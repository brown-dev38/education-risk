import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AUDIT_ACTIONS, AUDIT_GROUPS, auditLabel, auditTone, diffFields, groupOf, isAuditAction, isAuditGroup } from "../../lib/audit-actions";
import { ipFrom } from "../../lib/audit";
import { dateRange, parseAuditFilters } from "../../lib/audit-queries";
import { BADGE_TONES } from "../../lib/theme";

describe("audit-actions", () => {
  it("ทุกเหตุการณ์อยู่ในหมวดที่รู้จัก และสีป้ายมีจริง", () => {
    for (const [action, meta] of Object.entries(AUDIT_ACTIONS)) {
      assert.ok(groupOf(action) in AUDIT_GROUPS, action);
      assert.ok(meta.tone in BADGE_TONES, action);
      assert.ok(meta.label.length > 0);
    }
  });

  it("isAuditAction / isAuditGroup", () => {
    assert.equal(isAuditAction("user.update"), true);
    assert.equal(isAuditAction("user.hack"), false);
    assert.equal(isAuditAction(1), false);
    assert.equal(isAuditGroup("auth"), true);
    assert.equal(isAuditGroup("auth.login"), false);
  });

  it("auditLabel / auditTone: รหัสที่ไม่รู้จักแสดงรหัสเดิม สีกลาง", () => {
    assert.equal(auditLabel("auth.login"), "เข้าสู่ระบบ");
    assert.equal(auditLabel("legacy.thing"), "legacy.thing");
    assert.equal(auditTone("report.delete"), "error");
    assert.equal(auditTone("legacy.thing"), "neutral");
  });

  it("groupOf", () => assert.equal(groupOf("export.risk_pdf"), "export"));

  describe("diffFields", () => {
    const labels = { name: "ชื่อ", active: "เปิดใช้งาน", at: "วันที่", tags: "แท็ก" };

    it("เฉพาะ field ที่เปลี่ยน ใช้ชื่อภาษาไทยเป็น key", () => {
      assert.deepEqual(diffFields(labels, { name: "ก", active: true }, { name: "ข", active: true }), { ชื่อ: ["ก", "ข"] });
    });

    it("before = null (สร้างใหม่) → ทุก field ที่ส่งมาเป็นการเปลี่ยน", () => {
      assert.deepEqual(diffFields(labels, null, { name: "ก" }), { ชื่อ: [null, "ก"] });
    });

    it("ข้าม field ที่ after ไม่มี และไม่อยู่ใน labels", () => {
      assert.deepEqual(diffFields(labels, { name: "ก" }, { other: 1 }), {});
    });

    it("เทียบวันที่ตามค่าเวลา และ array/object แบบ JSON", () => {
      const d = new Date("2026-01-01T00:00:00Z");
      assert.deepEqual(diffFields(labels, { at: d }, { at: new Date(d) }), {});
      assert.deepEqual(diffFields(labels, { at: d }, { at: new Date("2026-01-02T00:00:00Z") }), {
        วันที่: ["2026-01-01T00:00:00.000Z", "2026-01-02T00:00:00.000Z"],
      });
      assert.deepEqual(diffFields(labels, { tags: [1, 2] }, { tags: [1, 2] }), {});
    });

    it("undefined กับ null ถือว่าเท่ากัน", () => {
      assert.deepEqual(diffFields(labels, { name: undefined }, { name: null }), {});
    });
  });
});

describe("audit.ipFrom", () => {
  const h = (m: Record<string, string>) => (n: string) => m[n];
  it("X-Forwarded-For ตัวแรก", () => assert.equal(ipFrom(h({ "x-forwarded-for": "10.0.0.1, 127.0.0.1" })), "10.0.0.1"));
  it("ไม่มี XFF → X-Real-IP", () => assert.equal(ipFrom(h({ "x-real-ip": " 10.0.0.2 " })), "10.0.0.2"));
  it("ไม่มีทั้งคู่ → null", () => assert.equal(ipFrom(h({})), null));
  it("ตัดยาวไม่เกิน 64", () => assert.equal(ipFrom(h({ "x-real-ip": "x".repeat(100) }))?.length, 64));
});

describe("audit-queries.parseAuditFilters", () => {
  it("ค่าเริ่มต้น", () => {
    assert.deepEqual(parseAuditFilters({}), {
      tab: "system",
      group: undefined,
      action: undefined,
      actorId: undefined,
      q: undefined,
      from: undefined,
      to: undefined,
      page: 1,
      size: 20,
    });
  });

  it("อ่านค่าที่ถูกต้อง", () => {
    const f = parseAuditFilters({ tab: "reports", group: "user", action: "user.delete", actor: "7", q: "  abc ", from: "2026-12-01", to: "2026-12-10", page: "3", size: "50" });
    assert.deepEqual(f, { tab: "reports", group: "user", action: "user.delete", actorId: 7, q: "abc", from: "2026-12-01", to: "2026-12-10", page: 3, size: 50 });
  });

  it("ทิ้งค่าที่ไม่ถูกต้อง", () => {
    const f = parseAuditFilters({ tab: "x", group: "nope", action: "user.hack", actor: "-1", from: "1/12/2026", page: "0", size: "33" });
    assert.equal(f.tab, "system");
    assert.equal(f.group, undefined);
    assert.equal(f.action, undefined);
    assert.equal(f.actorId, undefined);
    assert.equal(f.from, undefined);
    assert.equal(f.page, 1);
    assert.equal(f.size, 20);
  });

  it("query ซ้ำ (array) ใช้ค่าแรก · q ยาวตัดที่ 100 · page สูงสุด 10000", () => {
    const f = parseAuditFilters({ group: ["auth", "user"], q: "ก".repeat(200), page: "999999" });
    assert.equal(f.group, "auth");
    assert.equal(f.q?.length, 100);
    assert.equal(f.page, 10_000);
  });
});

describe("audit-queries.dateRange (เวลาไทย)", () => {
  it("ไม่มีช่วง → undefined", () => assert.equal(dateRange(), undefined));
  it("from 00:00 ไทย ถึงก่อนเที่ยงคืนหลัง to", () => {
    assert.deepEqual(dateRange("2026-12-01", "2026-12-10"), {
      gte: new Date("2026-11-30T17:00:00.000Z"),
      lt: new Date("2026-12-10T17:00:00.000Z"),
    });
  });
  it("ระบุข้างเดียว", () => {
    assert.deepEqual(dateRange("2026-12-01"), { gte: new Date("2026-11-30T17:00:00.000Z") });
    assert.deepEqual(dateRange(undefined, "2026-12-01"), { lt: new Date("2026-12-01T17:00:00.000Z") });
  });
});
