import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  canExport,
  canSeeReporter,
  departmentTasksWhere,
  involvedWhere,
  isDepartmentMember,
  isInvolved,
  reportScope,
  seesAllReports,
} from "../../lib/access";
import type { CurrentUser } from "../../lib/auth";
import type { Role } from "../../lib/workflow";

const u = (roles: Role[], extra: Partial<CurrentUser> = {}): CurrentUser =>
  ({ id: 7, name: "ทดสอบ", email: "t@example.com", roles, departmentId: null, departmentName: null, ...extra }) as CurrentUser;

describe("seesAllReports / canExport", () => {
  it("ADMIN, SECRETARY, COMMITTEE เห็นทุกเรื่องและ export ได้", () => {
    for (const r of ["ADMIN", "SECRETARY", "COMMITTEE"] as Role[]) {
      assert.equal(seesAllReports({ roles: [r] }), true, r);
      assert.equal(canExport({ roles: [r] }), true, r);
    }
  });
  it("USER อย่างเดียวไม่เห็นทุกเรื่อง", () => {
    assert.equal(seesAllReports({ roles: ["USER"] }), false);
    assert.equal(seesAllReports({ roles: [] }), false);
  });
  it("USER ที่มีบทบาท staff ด้วยก็เห็น", () => assert.equal(seesAllReports({ roles: ["USER", "COMMITTEE"] }), true));
});

describe("เงื่อนไข query", () => {
  it("departmentTasksWhere ตัดเรื่องที่ยังไม่คัดกรอง", () => {
    assert.deepEqual(departmentTasksWhere(3), { departmentId: 3, status: { not: "SUBMITTED" } });
  });
  it("involvedWhere = เป็นผู้รับผิดชอบ หรือเคยบันทึกผล", () => {
    assert.deepEqual(involvedWhere(9), {
      OR: [{ assignees: { some: { userId: 9 } } }, { actions: { some: { createdById: 9 } } }],
    });
  });
  it("reportScope: staff ไม่จำกัด", () => {
    assert.deepEqual(reportScope(u(["SECRETARY"])), {});
  });
  it("reportScope: USER ไม่มีหน่วยงาน = เรื่องของตน + ที่เคยมีส่วนร่วม", () => {
    assert.deepEqual(reportScope(u(["USER"])), { OR: [{ reporterId: 7 }, involvedWhere(7)] });
  });
  it("reportScope: USER มีหน่วยงาน = เพิ่มงานของหน่วยงาน", () => {
    assert.deepEqual(reportScope(u(["USER"], { departmentId: 2 })), {
      OR: [{ reporterId: 7 }, involvedWhere(7), departmentTasksWhere(2)],
    });
  });
});

describe("isInvolved", () => {
  const none = { assignees: [], actions: [] };
  it("ไม่เกี่ยวข้อง", () => assert.equal(isInvolved({ id: 1 }, none), false));
  it("เป็นผู้รับผิดชอบ", () => assert.equal(isInvolved({ id: 1 }, { ...none, assignees: [{ user: { id: 1 } }] }), true));
  it("เคยบันทึกผล", () => assert.equal(isInvolved({ id: 1 }, { ...none, actions: [{ createdById: 1 }] }), true));
  it("คนอื่นทำ ไม่นับ", () =>
    assert.equal(isInvolved({ id: 1 }, { assignees: [{ user: { id: 2 } }], actions: [{ createdById: 3 }] }), false));
});

describe("isDepartmentMember", () => {
  it("หน่วยงานตรงกันและคัดกรองแล้ว", () =>
    assert.equal(isDepartmentMember({ departmentId: 2 }, { departmentId: 2, status: "IN_PROGRESS" }), true));
  it("ยังไม่คัดกรอง → ไม่ใช่", () =>
    assert.equal(isDepartmentMember({ departmentId: 2 }, { departmentId: 2, status: "SUBMITTED" }), false));
  it("หน่วยงานต่างกัน หรือไม่มีหน่วยงาน → ไม่ใช่", () => {
    assert.equal(isDepartmentMember({ departmentId: 2 }, { departmentId: 3, status: "CLOSED" }), false);
    assert.equal(isDepartmentMember({ departmentId: null }, { departmentId: null, status: "CLOSED" }), false);
  });
});

describe("canSeeReporter", () => {
  const anon = { isAnonymous: true, reporterId: 99 };
  it("เรื่องเปิดเผยชื่อ ทุกคนเห็น", () => assert.equal(canSeeReporter(u(["USER"]), { isAnonymous: false, reporterId: 99 }), true));
  it("เรื่องไม่ระบุตัวตน: เลขานุการ / ADMIN / ผู้รายงานเอง เห็น", () => {
    assert.equal(canSeeReporter(u(["SECRETARY"]), anon), true);
    assert.equal(canSeeReporter(u(["ADMIN"]), anon), true);
    assert.equal(canSeeReporter(u(["USER"], { id: 99 }), anon), true);
  });
  it("เรื่องไม่ระบุตัวตน: คณะกรรมการ / ผู้ใช้อื่น ไม่เห็น", () => {
    assert.equal(canSeeReporter(u(["COMMITTEE"]), anon), false);
    assert.equal(canSeeReporter(u(["USER"]), anon), false);
  });
});
