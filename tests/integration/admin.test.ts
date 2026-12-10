import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import * as L from "@/actions/lookups";
import * as R from "@/actions/register";
import * as S from "@/actions/settings";
import * as U from "@/actions/users";
import { changePassword, updateProfile } from "@/actions/profile";
import { markNotificationsRead } from "@/actions/notifications";
import { getLookupOptions } from "@/lib/lookups-server";
import { DEFAULT_RISK_SETTINGS, DEFAULT_SCALES } from "@/lib/risk";
import { getRiskScales, getRiskSettings } from "@/lib/settings";
import { assess, asUser, failed, inbox, notesOf, ok, PASSWORD, prisma, record, screen, seed, submit, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  f = await seed();
});

const riskInput = (over: Partial<R.RiskInput> = {}): R.RiskInput => ({
  title: "พื้นลื่น",
  description: "พื้นเปียก",
  categoryId: f.catSafety,
  ownerDepartmentId: f.deptA,
  likelihood: 3,
  impact: 4,
  ...over,
});

describe("ทะเบียนความเสี่ยง (createRisk / updateRisk / reviewRisk)", () => {
  it("สร้าง: รหัส RR ระดับก่อนมาตรการ ระดับคงเหลือ และประวัติ CREATE", async () => {
    asUser(f.users.secretary);
    const { id } = ok(await R.createRisk(riskInput({ residualLikelihood: 1, residualImpact: 2, program: "  แพทย์ " })));
    const r = await prisma.riskRegister.findUniqueOrThrow({ where: { id }, include: { history: true } });
    assert.match(r.code, /^RR-\d{4}-001$/);
    assert.equal(r.currentScore, 12);
    assert.equal(r.currentLevel, "HIGH");
    assert.equal(r.residualScore, 2);
    assert.equal(r.program, "แพทย์");
    assert.equal(r.history[0].event, "CREATE");
    assert.equal(r.history[0].score, 2);
    assert.match(ok(await R.createRisk(riskInput())) && (await prisma.riskRegister.findFirstOrThrow({ orderBy: { id: "desc" } })).code, /-002$/);
  });

  it("ตรวจข้อมูล และสิทธิ์", async () => {
    asUser(f.users.secretary);
    failed(await R.createRisk(riskInput({ title: "" })), /ชื่อความเสี่ยง/);
    failed(await R.createRisk(riskInput({ description: " " })), /รายละเอียด/);
    failed(await R.createRisk(riskInput({ likelihood: 0 })), /1–5/);
    failed(await R.createRisk(riskInput({ residualLikelihood: 2 })), /ให้ครบทั้งคู่/);
    failed(await R.createRisk(riskInput({ residualLikelihood: 6, residualImpact: 1 })), /ระหว่าง 1–5/);
    failed(await R.createRisk(riskInput({ reviewDueAt: "x" })), /กำหนดทบทวน/);
    failed(await R.createRisk(riskInput({ status: "DONE" as "ACTIVE" })), /สถานะ/);
    asUser(f.users.committee);
    await assert.rejects(R.createRisk(riskInput()), /ไม่มีสิทธิ์/);
  });

  it("แก้ไข: บันทึกประวัติเมื่อระดับ/มาตรการเปลี่ยน", async () => {
    asUser(f.users.secretary);
    const { id } = ok(await R.createRisk(riskInput({ residualLikelihood: 2, residualImpact: 2 })));
    ok(await R.updateRisk(id, riskInput({ likelihood: 2, residualLikelihood: null, residualImpact: null, extraMeasures: "ใหม่", status: "MONITORING" })));
    const r = await prisma.riskRegister.findUniqueOrThrow({ where: { id }, include: { history: { orderBy: { id: "asc" } } } });
    assert.equal(r.status, "MONITORING");
    assert.equal(r.residualScore, null);
    const h = r.history.at(-1)!;
    assert.equal(h.event, "EDIT");
    assert.equal(h.fromScore, 4);
    assert.equal(h.note, "แก้ไขรายการทะเบียน · ก่อนมาตรการ 3×4 → 2×4 · ล้างระดับคงเหลือ · แก้ไขมาตรการเพิ่มเติม");
    ok(await R.updateRisk(id, riskInput({ likelihood: 2, extraMeasures: "ใหม่", status: "MONITORING" })));
    assert.equal(await prisma.riskRegisterHistory.count({ where: { riskId: id } }), 2, "ไม่มีอะไรเปลี่ยน ไม่บันทึกประวัติ");
    failed(await R.updateRisk(9999, riskInput()), /ไม่พบรายการทะเบียน/);
  });

  it("ทบทวน: ต่อท้ายมาตรการพร้อมวันที่ ปรับระดับคงเหลือ และประวัติ REVIEW", async () => {
    asUser(f.users.secretary);
    const { id } = ok(await R.createRisk(riskInput({ extraMeasures: "เดิม", residualLikelihood: 3, residualImpact: 3 })));
    failed(await R.reviewRisk({ riskId: id, measures: " ", status: "ACTIVE" }), /มาตรการที่ออกครั้งนี้/);
    failed(await R.reviewRisk({ riskId: id, measures: "x", likelihood: 2, status: "ACTIVE" }), /ให้ครบทั้งคู่/);
    failed(await R.reviewRisk({ riskId: id, measures: "x", status: "OTHER" as "ACTIVE" }), /สถานะ/);
    failed(await R.reviewRisk({ riskId: 9999, measures: "x", status: "ACTIVE" }), /ไม่พบ/);
    ok(await R.reviewRisk({ riskId: id, measures: "ติดราวจับ", likelihood: 1, impact: 3, status: "RETIRED", note: "ปิดความเสี่ยง" }));
    const r = await prisma.riskRegister.findUniqueOrThrow({ where: { id }, include: { history: { orderBy: { id: "asc" } } } });
    assert.match(r.extraMeasures!, /^เดิม\n\[.+\] ติดราวจับ$/);
    assert.equal(r.residualScore, 3);
    assert.equal(r.status, "RETIRED");
    const h = r.history.at(-1)!;
    assert.equal(h.event, "REVIEW");
    assert.equal(h.fromScore, 9);
    assert.equal(h.measures, "ติดราวจับ");
    assert.equal(h.note, "สถานะ: เลิกใช้ · ปิดความเสี่ยง");
  });
});

describe("deleteRisk (ADMIN ลบรายการทะเบียน)", () => {
  it("ลบรายการ + ประวัติ ปลดการผูกเรื่อง (เรื่องไม่ถูกลบ) และบันทึกในประวัติเรื่อง", async () => {
    asUser(f.users.secretary);
    const { id } = ok(await R.createRisk(riskInput()));
    const code = (await prisma.riskRegister.findUniqueOrThrow({ where: { id } })).code;
    const reportId = await submit(f);
    await screen(f, reportId, { riskMode: "existing", riskId: id });

    asUser(f.users.secretary);
    await assert.rejects(R.deleteRisk(id, code), /ไม่มีสิทธิ์/);
    asUser(f.users.admin);
    failed(await R.deleteRisk(id, "RR-ผิด"), /พิมพ์รหัส/);
    const r = ok(await R.deleteRisk(id, code.toLowerCase()));
    assert.equal(r.unlinked, 1);
    assert.equal(await prisma.riskRegister.count(), 0);
    assert.equal(await prisma.riskRegisterHistory.count(), 0);
    const rep = await prisma.riskReport.findUniqueOrThrow({ where: { id: reportId } });
    assert.equal(rep.riskId, null);
    assert.equal(rep.status, "IN_PROGRESS");
    assert.match((await notesOf(reportId)).at(-1)!, new RegExp(`^ลบรายการทะเบียน ${code} พื้นลื่น`));
    failed(await R.deleteRisk(id, code), /ไม่พบรายการทะเบียน/);
  });

  it("รายการที่ไม่มีเรื่องผูก", async () => {
    asUser(f.users.admin);
    const { id } = ok(await R.createRisk(riskInput()));
    const code = (await prisma.riskRegister.findUniqueOrThrow({ where: { id } })).code;
    assert.equal(ok(await R.deleteRisk(id, code)).unlinked, 0);
  });
});

describe("ตั้งค่าข้อมูลพื้นฐาน (lookups)", () => {
  it("เพิ่ม/แก้ หน่วยงาน (รหัส D### อัตโนมัติ) หมวด และข้อมูลพื้นฐาน · ชื่อซ้ำไม่ได้", async () => {
    asUser(f.users.admin);
    ok(await L.saveOption(null, { kind: "DEPARTMENT", name: "  หน่วยงาน   C ", active: true }));
    const c = await prisma.department.findUniqueOrThrow({ where: { name: "หน่วยงาน C" } });
    assert.equal(c.code, "D003");
    assert.equal(c.sortOrder, 3);
    failed(await L.saveOption(null, { kind: "DEPARTMENT", name: "หน่วยงาน C", active: true }), /มีหน่วยงาน "หน่วยงาน C" อยู่แล้ว/);
    ok(await L.saveOption(c.id, { kind: "DEPARTMENT", name: "หน่วยงาน C2", active: false }));
    assert.equal((await prisma.department.findUniqueOrThrow({ where: { id: c.id } })).active, false);

    ok(await L.saveOption(null, { kind: "CATEGORY", name: "การเงิน", active: true, departmentId: f.deptB }));
    assert.equal((await prisma.riskCategory.findUniqueOrThrow({ where: { name: "การเงิน" } })).departmentId, f.deptB);
    failed(await L.saveOption(null, { kind: "CATEGORY", name: "อื่น", active: true, departmentId: 9999 }), /ไม่พบหน่วยงาน/);

    ok(await L.saveOption(null, { kind: "PROGRAM", name: "พยาบาล", active: true }));
    const p = await prisma.lookupOption.findFirstOrThrow({ where: { kind: "PROGRAM" } });
    failed(await L.saveOption(p.id, { kind: "SITE", name: "x", active: true }), /ไม่พบรายการนี้/);
    failed(await L.saveOption(9999, { kind: "DEPARTMENT", name: "x", active: true }), /ไม่พบรายการนี้/);
    failed(await L.saveOption(null, { kind: "PROGRAM", name: " ", active: true }), /ระบุชื่อ/);
    failed(await L.saveOption(null, { kind: "NOPE" as "PROGRAM", name: "x", active: true }), /ไม่พบประเภทข้อมูล/);
    assert.deepEqual((await getLookupOptions()).PROGRAM.map((o) => o.name), ["พยาบาล"]);
    assert.deepEqual((await getLookupOptions()).YEAR_LEVEL.map((o) => [o.name, o.active]), [["ปี 1", true], ["ปี 2", false]]);
  });

  it("เลื่อนลำดับ (จัดเลขใหม่ 1..n)", async () => {
    asUser(f.users.admin);
    ok(await L.moveOption("DEPARTMENT", f.deptB, -1));
    assert.deepEqual((await prisma.department.findMany({ orderBy: { sortOrder: "asc" } })).map((d) => d.id), [f.deptB, f.deptA]);
    ok(await L.moveOption("DEPARTMENT", f.deptB, -1)); // บนสุดแล้ว
    ok(await L.moveOption("YEAR_LEVEL", f.year1, 1));
    assert.deepEqual((await prisma.lookupOption.findMany({ where: { kind: "YEAR_LEVEL" }, orderBy: { sortOrder: "asc" } })).map((o) => o.id), [f.year2, f.year1]);
    ok(await L.moveOption("CATEGORY", f.catCurriculum, -1));
    failed(await L.moveOption("CATEGORY", 9999, 1), /ไม่พบรายการนี้/);
  });

  it("ลบได้เฉพาะที่ยังไม่ถูกใช้ (ข้อความอิสระลบได้เสมอ)", async () => {
    asUser(f.users.admin);
    failed(await L.deleteOption("DEPARTMENT", f.deptA), /ถูกใช้แล้ว \(0 เรื่อง, 0 รายการทะเบียน, 2 ผู้ใช้\)/);
    await submit(f, { yearLevelIds: [f.year1] as unknown as string });
    asUser(f.users.admin);
    failed(await L.deleteOption("CATEGORY", f.catSafety), /ถูกใช้ใน 1 เรื่อง/);
    failed(await L.deleteOption("YEAR_LEVEL", f.year1), /ถูกใช้ใน 1 เรื่อง/);
    ok(await L.deleteOption("YEAR_LEVEL", f.year2));
    ok(await L.deleteOption("CATEGORY", f.catCurriculum));
    ok(await L.saveOption(null, { kind: "DEPARTMENT", name: "ว่าง", active: true }));
    ok(await L.deleteOption("DEPARTMENT", (await prisma.department.findUniqueOrThrow({ where: { name: "ว่าง" } })).id));
    failed(await L.deleteOption("SITE", f.year1), /ไม่พบรายการนี้/);
  });

  it("ประเด็นย่อย: เพิ่ม แก้ เลื่อน ลบ", async () => {
    asUser(f.users.admin);
    ok(await L.saveTopic(null, { categoryId: f.catSafety, name: "ไฟไหม้", active: true }));
    failed(await L.saveTopic(null, { categoryId: f.catSafety, name: "ไฟไหม้", active: true }), /มีประเด็นย่อย "ไฟไหม้"/);
    failed(await L.saveTopic(null, { categoryId: 9999, name: "x", active: true }), /ไม่พบหมวด/);
    failed(await L.saveTopic(f.topic, { categoryId: f.catCurriculum, name: "x", active: true }), /ไม่พบประเด็นย่อยนี้/);
    const fire = await prisma.categoryTopic.findFirstOrThrow({ where: { name: "ไฟไหม้" } });
    ok(await L.moveTopic(fire.id, -1));
    assert.deepEqual((await prisma.categoryTopic.findMany({ orderBy: { sortOrder: "asc" } })).map((t) => t.id), [fire.id, f.topic]);
    await submit(f, { topicId: f.topic });
    asUser(f.users.admin);
    failed(await L.deleteTopic(f.topic), /ถูกใช้ใน 1 เรื่อง/);
    ok(await L.saveTopic(f.topic, { categoryId: f.catSafety, name: "อุบัติเหตุ", active: false }));
    ok(await L.deleteTopic(fire.id));
    failed(await L.deleteTopic(fire.id), /ไม่พบ/);
  });

  it("เฉพาะ ADMIN", async () => {
    asUser(f.users.secretary);
    await assert.rejects(L.saveOption(null, { kind: "PROGRAM", name: "x", active: true }), /ไม่มีสิทธิ์/);
    await assert.rejects(L.deleteTopic(f.topic), /ไม่มีสิทธิ์/);
  });
});

describe("เกณฑ์และคำอธิบายระดับ (settings)", () => {
  it("ค่าตั้งต้นเมื่อยังไม่ตั้ง หรือค่าในฐานข้อมูลเสีย", async () => {
    assert.deepEqual(await getRiskSettings(), DEFAULT_RISK_SETTINGS);
    assert.deepEqual(await getRiskScales(), DEFAULT_SCALES);
    await prisma.setting.createMany({ data: [{ key: "risk.committeeScore", value: "999" }, { key: "scale.impact", value: "{bad json" }] });
    assert.equal((await getRiskSettings()).committeeScore, DEFAULT_RISK_SETTINGS.committeeScore);
    assert.deepEqual((await getRiskScales()).impact, DEFAULT_SCALES.impact);
  });

  it("บันทึกเกณฑ์ (ตรวจขอบเขต) แล้วมีผลกับการประเมินครั้งถัดไป", async () => {
    asUser(f.users.admin);
    failed(await S.saveRiskSettings({ ...DEFAULT_RISK_SETTINGS, committeeScore: 30 }), /คะแนนความเสี่ยง ต้องเป็นจำนวนเต็ม 1–25/);
    failed(await S.saveRiskSettings({ ...DEFAULT_RISK_SETTINGS, recurrenceThreshold: 1.5 }), /จำนวนครั้งที่เกิดซ้ำ/);
    ok(await S.saveRiskSettings({ ...DEFAULT_RISK_SETTINGS, committeeScore: 4 }));
    assert.equal((await getRiskSettings()).committeeScore, 4);
    const id = await submit(f);
    const r = await screen(f, id, { likelihood: 2, impact: 2 });
    assert.equal(r.committeeWatch, true);
    asUser(f.users.secretary);
    await assert.rejects(S.saveRiskSettings(DEFAULT_RISK_SETTINGS), /ไม่มีสิทธิ์/);
  });

  it("บันทึกคำอธิบายระดับ 1–5", async () => {
    asUser(f.users.admin);
    const scales = { likelihood: DEFAULT_SCALES.likelihood, impact: DEFAULT_SCALES.impact.map((l, i) => ({ ...l, label: `ระดับ ${i + 1}` })) };
    failed(await S.saveRiskScales({ ...scales, likelihood: scales.likelihood.slice(0, 4) }), /^โอกาสเกิด: ต้องมีชื่อระดับครบ 5 ระดับ/);
    ok(await S.saveRiskScales(scales));
    assert.equal((await getRiskScales()).impact[4].label, "ระดับ 5");
  });
});

describe("ผู้ใช้งาน (saveUser / deleteUser)", () => {
  const input = (over: Partial<U.UserInput> = {}): U.UserInput => ({
    email: "New@It.Test ",
    name: "ผู้ใช้ใหม่",
    role: "USER",
    departmentId: f.deptA,
    active: true,
    password: "longpassword",
    ...over,
  });

  it("สร้างผู้ใช้ (อีเมลตัวพิมพ์เล็ก รหัสผ่านเข้ารหัส) · อีเมลซ้ำไม่ได้", async () => {
    asUser(f.users.admin);
    ok(await U.saveUser(null, input()));
    const u = await prisma.user.findUniqueOrThrow({ where: { email: "new@it.test" }, include: { roles: true } });
    assert.deepEqual(u.roles.map((r) => r.role), ["USER"]);
    assert.ok(await bcrypt.compare("longpassword", u.passwordHash));
    failed(await U.saveUser(null, input()), /อีเมลนี้มีผู้ใช้แล้ว/);
  });

  it("ตรวจข้อมูล และกันลดสิทธิ์ / ปิดบัญชีตัวเอง", async () => {
    asUser(f.users.admin);
    failed(await U.saveUser(null, input({ name: " " })), /ระบุชื่อ/);
    failed(await U.saveUser(null, input({ email: "bad" })), /อีเมลไม่ถูกต้อง/);
    failed(await U.saveUser(null, input({ role: "ROOT" as "USER" })), /บทบาท/);
    failed(await U.saveUser(null, input({ password: "" })), /ตั้งรหัสผ่าน/);
    failed(await U.saveUser(null, input({ password: "short" })), /อย่างน้อย 8/);
    failed(await U.saveUser(f.users.admin, input({ email: "admin@it.test", role: "SECRETARY", password: undefined })), /ของตัวเอง/);
    failed(await U.saveUser(f.users.admin, input({ email: "admin@it.test", role: "ADMIN", active: false, password: undefined })), /ของตัวเอง/);
  });

  it("แก้ไขโดยไม่เปลี่ยนรหัสผ่าน และเปลี่ยนบทบาท", async () => {
    asUser(f.users.admin);
    const before = await prisma.user.findUniqueOrThrow({ where: { id: f.users.memberA2 } });
    ok(await U.saveUser(f.users.memberA2, input({ email: "membera2@it.test", role: "COMMITTEE", password: "" })));
    const after = await prisma.user.findUniqueOrThrow({ where: { id: f.users.memberA2 }, include: { roles: true } });
    assert.equal(after.passwordHash, before.passwordHash);
    assert.deepEqual(after.roles.map((r) => r.role), ["COMMITTEE"]);
  });

  it("ย้ายหน่วยงาน: ถอดออกจากงานที่ยังไม่ปิดของหน่วยงานเดิม คงชื่อในเรื่องที่ปิดแล้ว", async () => {
    const open = await submit(f);
    await screen(f, open, { assigneeIds: [f.users.memberA1] });
    const closed = await submit(f);
    await screen(f, closed, { assigneeIds: [f.users.memberA1] });
    await record(f, closed);
    await assess(f, closed);

    asUser(f.users.admin);
    const r = ok(await U.saveUser(f.users.memberA1, input({ email: "membera1@it.test", name: "MemberA1", departmentId: f.deptB, password: undefined })));
    assert.equal(r.unassigned, 1);
    assert.equal(await prisma.reportAssignee.count({ where: { reportId: open } }), 0);
    assert.equal(await prisma.reportAssignee.count({ where: { reportId: closed } }), 1);
    assert.equal((await notesOf(open)).at(-1), "ถอด MemberA1 ออกจากผู้รับผิดชอบ (ย้ายไปหน่วยงาน หน่วยงาน B)");
    assert.match((await inbox(f.users.secretary)).at(-1)!, /MemberA1 ย้ายหน่วยงาน ถูกถอดจากผู้รับผิดชอบ/);

    const r2 = ok(await U.saveUser(f.users.memberA1, input({ email: "membera1@it.test", name: "MemberA1", departmentId: f.deptB, password: undefined })));
    assert.equal(r2.unassigned, 0, "หน่วยงานไม่เปลี่ยน ไม่ถอด");
  });

  it("ลบได้เฉพาะบัญชีที่ไม่มีประวัติ", async () => {
    await submit(f);
    asUser(f.users.admin);
    failed(await U.deleteUser(f.users.admin), /ของตัวเอง/);
    failed(await U.deleteUser(f.users.reporter), /มีประวัติในระบบ \(1 เรื่องที่รายงาน/);
    ok(await U.deleteUser(f.users.memberB));
    assert.equal(await prisma.user.count({ where: { id: f.users.memberB } }), 0);
    failed(await U.deleteUser(f.users.memberB), /ไม่พบผู้ใช้/);
  });

  it("ปิดใช้งานแล้วใช้งานระบบไม่ได้ทันที", async () => {
    asUser(f.users.admin);
    ok(await U.saveUser(f.users.reporter, input({ email: "reporter@it.test", departmentId: null, active: false, password: undefined })));
    asUser(f.users.reporter);
    await assert.rejects(updateProfile({ name: "x" }), /disabled/);
  });
});

describe("ข้อมูลของฉัน (profile)", () => {
  it("แก้ชื่อ", async () => {
    asUser(f.users.reporter);
    failed(await updateProfile({ name: "  " }), /ชื่อ-สกุล/);
    ok(await updateProfile({ name: "  ชื่อใหม่ " }));
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: f.users.reporter } })).name, "ชื่อใหม่");
  });

  it("เปลี่ยนรหัสผ่าน", async () => {
    asUser(f.users.reporter);
    failed(await changePassword({ current: PASSWORD, next: "short" }), /อย่างน้อย 8/);
    failed(await changePassword({ current: PASSWORD, next: "x".repeat(201) }), /ยาวเกินไป/);
    failed(await changePassword({ current: PASSWORD, next: PASSWORD }), /ไม่ซ้ำกับรหัสเดิม/);
    failed(await changePassword({ current: "wrong-pass", next: "new-password" }), /ไม่ถูกต้อง/);
    ok(await changePassword({ current: PASSWORD, next: "new-password" }));
    const u = await prisma.user.findUniqueOrThrow({ where: { id: f.users.reporter } });
    assert.ok(await bcrypt.compare("new-password", u.passwordHash));
  });
});

describe("markNotificationsRead", () => {
  it("อ่านรายการที่เลือก / ทั้งหมด เฉพาะของตนเอง", async () => {
    await submit(f);
    await submit(f);
    const [n1] = await prisma.notification.findMany({ where: { userId: f.users.secretary }, orderBy: { id: "asc" } });
    asUser(f.users.secretary);
    ok(await markNotificationsRead([n1.id, 1.5 as number]));
    assert.equal(await prisma.notification.count({ where: { userId: f.users.secretary, readAt: null } }), 1);
    const adminN = await prisma.notification.findFirstOrThrow({ where: { userId: f.users.admin } });
    ok(await markNotificationsRead([adminN.id]));
    assert.equal((await prisma.notification.findUniqueOrThrow({ where: { id: adminN.id } })).readAt, null, "อ่านแทนคนอื่นไม่ได้");
    ok(await markNotificationsRead());
    assert.equal(await prisma.notification.count({ where: { userId: f.users.secretary, readAt: null } }), 0);
    assert.equal(await prisma.notification.count({ where: { userId: f.users.admin, readAt: null } }), 2);
  });
});
