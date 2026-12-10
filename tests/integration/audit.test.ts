import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as C from "@/actions/committee";
import * as L from "@/actions/lookups";
import * as P from "@/actions/profile";
import * as R from "@/actions/register";
import * as Rep from "@/actions/reports";
import * as S from "@/actions/settings";
import * as U from "@/actions/users";
import { audit } from "@/lib/audit";
import { listAuditLogs, listStatusHistory, parseAuditFilters } from "@/lib/audit-queries";
import { DEFAULT_RISK_SETTINGS } from "@/lib/risk";
import { asUser, ok, PASSWORD, prisma, seed, submit, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  f = await seed();
});

const logs = (action?: string) => prisma.auditLog.findMany({ where: action ? { action } : {}, orderBy: { id: "asc" } });
const one = async (action: string) => {
  const rows = await logs(action);
  assert.equal(rows.length, 1, `${action} ควรมี 1 รายการ (พบ ${rows.length})`);
  return rows[0];
};

describe("audit log: ผู้ใช้งาน", () => {
  it("เพิ่มผู้ใช้ → user.create พร้อมผู้กระทำ", async () => {
    asUser(f.users.admin);
    ok(await U.saveUser(null, { email: "new@x.test", name: "ผู้ใช้ใหม่", role: "USER", departmentId: f.deptA, active: true, password: "password-xyz" }));
    const log = await one("user.create");
    assert.equal(log.actorId, f.users.admin);
    assert.equal(log.actorName, "Admin");
    assert.equal(log.targetType, "user");
    assert.match(log.targetLabel ?? "", /ผู้ใช้ใหม่ <new@x\.test>/);
    assert.equal(log.ip, null); // นอกคำขอจริง
  });

  it("แก้ไข → user.update เก็บเฉพาะค่าที่เปลี่ยน ไม่เก็บรหัสผ่านจริง", async () => {
    asUser(f.users.admin);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: f.users.memberA1 } });
    ok(await U.saveUser(u.id, { email: u.email, name: u.name, role: "SECRETARY", departmentId: f.deptB, active: true, password: "new-password-1" }));
    const log = await one("user.update");
    const changes = (log.detail as { changes: Record<string, [unknown, unknown]> }).changes;
    assert.deepEqual(changes["บทบาท"], ["USER", "SECRETARY"]);
    assert.deepEqual(changes["หน่วยงาน"], ["หน่วยงาน A", "หน่วยงาน B"]);
    assert.deepEqual(changes["รหัสผ่าน"], ["(เดิม)", "(ตั้งใหม่)"]);
    assert.equal(changes["ชื่อ"], undefined);
    assert.ok(!JSON.stringify(log.detail).includes("new-password-1"));
    assert.match(log.summary, /บทบาท/);
  });

  it("บันทึกไม่สำเร็จ (validation) → ไม่มี log", async () => {
    asUser(f.users.admin);
    await U.saveUser(null, { email: "bad", name: "x", role: "USER", active: true, password: "password-xyz" });
    assert.equal((await logs()).length, 0);
  });

  it("ลบผู้ใช้ → user.delete · ชื่อคงอยู่แม้บัญชีหายไป", async () => {
    asUser(f.users.admin);
    ok(await U.saveUser(null, { email: "tmp@x.test", name: "ชั่วคราว", role: "USER", active: true, password: "password-xyz" }));
    const tmp = await prisma.user.findUniqueOrThrow({ where: { email: "tmp@x.test" } });
    // log ที่บัญชีนี้เป็นผู้กระทำ ต้องไม่ขวางการลบ (actorId → null)
    await audit({ action: "auth.login", actor: tmp, summary: "login", ip: null });
    ok(await U.deleteUser(tmp.id));
    const log = await one("user.delete");
    assert.match(log.summary, /ชั่วคราว/);
    const login = await one("auth.login");
    assert.equal(login.actorId, null);
    assert.equal(login.actorName, "ชั่วคราว");
  });

  it("เปลี่ยนรหัสผ่านตนเอง / เปลี่ยนชื่อ", async () => {
    asUser(f.users.reporter);
    ok(await P.changePassword({ current: PASSWORD, next: "another-pass-9" }));
    assert.equal((await one("auth.password_change")).actorId, f.users.reporter);
    ok(await P.updateProfile({ name: "Reporter" })); // ชื่อเดิม → ไม่บันทึก
    assert.equal((await logs("user.profile")).length, 0);
    ok(await P.updateProfile({ name: "ผู้รายงาน" }));
    assert.match((await one("user.profile")).summary, /Reporter เป็น ผู้รายงาน/);
  });
});

describe("audit log: ตั้งค่า / ข้อมูลพื้นฐาน", () => {
  it("เกณฑ์ความเสี่ยง: บันทึกเฉพาะเมื่อมีค่าเปลี่ยน", async () => {
    asUser(f.users.admin);
    ok(await S.saveRiskSettings({ ...DEFAULT_RISK_SETTINGS, committeeScore: 12 }));
    const log = await one("settings.criteria");
    assert.deepEqual((log.detail as { changes: Record<string, unknown> }).changes["คะแนนความเสี่ยง"], [null, 12]);
    ok(await S.saveRiskSettings({ ...DEFAULT_RISK_SETTINGS, committeeScore: 12 }));
    assert.equal((await logs("settings.criteria")).length, 1);
  });

  it("เพิ่ม / แก้ไข / ลบ ข้อมูลพื้นฐานและประเด็นย่อย", async () => {
    asUser(f.users.admin);
    ok(await L.saveOption(null, { kind: "PROGRAM", name: "แพทยศาสตร์", active: true }));
    const prog = await prisma.lookupOption.findFirstOrThrow({ where: { kind: "PROGRAM" } });
    ok(await L.saveOption(prog.id, { kind: "PROGRAM", name: "แพทยศาสตร์", active: false }));
    ok(await L.deleteOption("PROGRAM", prog.id));
    ok(await L.saveTopic(null, { categoryId: f.catSafety, name: "ไฟไหม้", active: true }));
    const t = await prisma.categoryTopic.findFirstOrThrow({ where: { name: "ไฟไหม้" } });
    ok(await L.deleteTopic(t.id));

    const actions = (await logs()).map((l) => l.action);
    assert.deepEqual(actions, ["settings.option_create", "settings.option_update", "settings.option_delete", "settings.option_create", "settings.option_delete"]);
    assert.match((await logs("settings.option_update"))[0].summary, /ปิดใช้งาน/);
  });

  it("ลบไม่ได้ (ถูกใช้แล้ว) → ไม่มี log", async () => {
    asUser(f.users.admin);
    await L.deleteOption("DEPARTMENT", f.deptA);
    assert.equal((await logs("settings.option_delete")).length, 0);
  });
});

describe("audit log: ทะเบียน / เรื่อง / การประชุม", () => {
  it("ทะเบียน: สร้าง แก้ไข ทบทวน ลบ", async () => {
    asUser(f.users.admin);
    const input = { title: "พื้นลื่น", description: "x", categoryId: f.catSafety, ownerDepartmentId: f.deptA, likelihood: 3, impact: 4 };
    const { id } = ok(await R.createRisk(input));
    ok(await R.updateRisk(id, { ...input, title: "พื้นลื่นมาก" }));
    ok(await R.reviewRisk({ riskId: id, measures: "ติดป้าย", status: "ACTIVE" }));
    const code = (await prisma.riskRegister.findUniqueOrThrow({ where: { id } })).code;
    ok(await R.deleteRisk(id, code));
    assert.deepEqual(
      (await logs()).map((l) => l.action),
      ["register.create", "register.update", "register.review", "register.delete"],
    );
    const del = await one("register.delete");
    assert.equal(del.targetId, id);
    assert.deepEqual(del.detail, { unlinked: 0 });
  });

  it("ลบเรื่อง → report.delete คงอยู่แม้ประวัติของเรื่องถูกลบ", async () => {
    const id = await submit(f);
    const code = (await prisma.riskReport.findUniqueOrThrow({ where: { id } })).code;
    asUser(f.users.admin);
    ok(await Rep.deleteReport(id, code));
    const log = await one("report.delete");
    assert.match(log.summary, new RegExp(code));
    assert.equal(await prisma.statusHistory.count({ where: { reportId: id } }), 0);
  });

  it("แก้ไขและลบการประชุม", async () => {
    asUser(f.users.secretary);
    const { id } = ok(await C.createMeeting({ meetingNo: "1/2569", meetingDate: "2026-12-01" }));
    ok(await C.updateMeeting({ meetingId: id, meetingNo: "2/2569", meetingDate: "2026-12-01" }));
    const upd = await one("committee.meeting_update");
    assert.deepEqual(Object.keys((upd.detail as { changes: object }).changes), ["ครั้งที่"]);
    asUser(f.users.admin);
    ok(await C.deleteMeeting(id));
    assert.match((await one("committee.meeting_delete")).summary, /2\/2569/);
  });
});

describe("audit-queries", () => {
  const at = (d: string) => new Date(`${d}T10:00:00+07:00`);

  async function fixtures() {
    await prisma.auditLog.createMany({
      data: [
        { action: "auth.login", actorId: f.users.admin, actorName: "Admin", summary: "Admin เข้าสู่ระบบ", ip: "10.0.0.1", createdAt: at("2026-12-01") },
        { action: "auth.login_failed", actorName: "x@y.test", summary: "เข้าสู่ระบบไม่สำเร็จ", ip: "10.0.0.9", createdAt: at("2026-12-02") },
        { action: "user.update", actorId: f.users.admin, actorName: "Admin", targetType: "user", targetId: 1, targetLabel: "MemberA1", summary: "แก้ไขผู้ใช้", createdAt: at("2026-12-03") },
        { action: "report.delete", actorId: f.users.admin, actorName: "Admin", targetType: "report", targetId: 99, targetLabel: "ER-2569-0099", summary: "ลบเรื่อง", createdAt: at("2026-12-04") },
        { action: "register.update", actorId: f.users.secretary, actorName: "Secretary", targetType: "risk", targetId: 5, targetLabel: "RR-2569-005", summary: "แก้ไขทะเบียน", createdAt: at("2026-12-05") },
      ],
    });
  }
  const list = (sp: Record<string, string> = {}) => listAuditLogs(parseAuditFilters(sp));

  it("เรียงล่าสุดก่อน + แบ่งหน้า", async () => {
    await fixtures();
    const all = await list();
    assert.equal(all.total, 5);
    assert.equal(all.rows[0].action, "register.update");
    const p2 = await list({ size: "10", page: "2" });
    assert.equal(p2.rows.length, 0);
    assert.equal(p2.total, 5);
  });

  it("กรองตามหมวด / เหตุการณ์ / ผู้กระทำ / ค้นหา / ช่วงวันที่", async () => {
    await fixtures();
    assert.deepEqual((await list({ group: "auth" })).rows.map((r) => r.action), ["auth.login_failed", "auth.login"]);
    assert.equal((await list({ action: "user.update" })).total, 1);
    assert.equal((await list({ actor: String(f.users.secretary) })).total, 1);
    assert.equal((await list({ q: "x@y.test" })).total, 1); // actorName
    assert.equal((await list({ q: "RR-2569" })).total, 1); // targetLabel
    assert.equal((await list({ q: "10.0.0.9" })).total, 1); // ip
    assert.equal((await list({ from: "2026-12-02", to: "2026-12-03" })).total, 2);
  });

  it("ลิงก์: เรื่อง/ทะเบียนที่ยังอยู่มีลิงก์ ลบแล้วไม่มี · ผู้กระทำใช้ชื่อปัจจุบัน", async () => {
    await fixtures();
    await prisma.user.update({ where: { id: f.users.secretary }, data: { name: "เลขา" } });
    const { rows } = await list();
    assert.equal(rows.find((r) => r.action === "register.update")?.href, "/risk-register/5");
    assert.equal(rows.find((r) => r.action === "register.update")?.actor, "เลขา");
    assert.equal(rows.find((r) => r.action === "report.delete")?.href, null);
    assert.equal(rows.find((r) => r.action === "auth.login_failed")?.actor, "x@y.test");
  });

  it("listStatusHistory: ประวัติทุกเรื่อง ค้นหาตามเลขที่และผู้กระทำ", async () => {
    const id = await submit(f);
    const code = (await prisma.riskReport.findUniqueOrThrow({ where: { id } })).code;
    const all = await listStatusHistory(parseAuditFilters({ tab: "reports" }));
    assert.equal(all.total, 1);
    assert.equal(all.rows[0].code, code);
    assert.equal(all.rows[0].to, "SUBMITTED");
    assert.equal(all.rows[0].actor, "Reporter");
    assert.equal((await listStatusHistory(parseAuditFilters({ tab: "reports", q: code }))).total, 1);
    assert.equal((await listStatusHistory(parseAuditFilters({ tab: "reports", actor: String(f.users.admin) }))).total, 0);
  });
});

describe("audit()", () => {
  it("ตัดข้อความยาว และไม่โยน error เมื่อบันทึกไม่สำเร็จ", async () => {
    await audit({ action: "auth.login", actorName: "x".repeat(500), summary: "s".repeat(6000), ip: null });
    const log = await one("auth.login");
    assert.equal(log.actorName?.length, 191);
    assert.equal(log.summary.length, 5000);
    // actorId ที่ไม่มีอยู่จริง → FK ล้ม → ต้องไม่โยน
    const err = console.error;
    console.error = () => {};
    try {
      await audit({ action: "auth.login", actor: { id: 999_999, name: "ghost" }, summary: "x", ip: null });
    } finally {
      console.error = err;
    }
    assert.equal((await logs("auth.login")).length, 1);
  });
});
