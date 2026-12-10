import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as Q from "@/lib/queries";
import { getExportData } from "@/lib/export";
import { recurrenceFor } from "@/lib/recurrence";
import { runScheduledReminders } from "@/lib/reminders";
import { notify, notifyDepartment, usersWithRole } from "@/lib/notify";
import { readReportDetails, readTopic } from "@/lib/lookups-server";
import { getApiUser } from "./auth-mock";
import { assess, asUser, daysAgo, form, inbox, iso, ok, prisma, record, screen, seed, submit, toCommittee, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  f = await seed();
});

async function viewer(id: number) {
  asUser(id);
  return (await getApiUser())!;
}

describe("getReportDetail — สิทธิ์เห็นข้อมูลตามบทบาท", () => {
  let id: number;
  beforeEach(async () => {
    id = await submit(f, { isAnonymous: true, files: [new File(["x"], "a.png")] });
    await screen(f, id, { assigneeIds: [f.users.memberA1], screeningNote: "ภายใน" });
    await record(f, id, { files: null });
    await assess(f, id);
  });

  it("เลขานุการเห็นทุกอย่างรวมชื่อผู้รายงานที่ไม่เปิดเผย", async () => {
    const r = (await Q.getReportDetail(await viewer(f.users.secretary), id))!;
    assert.equal(r.reporter?.name, "Reporter");
    assert.equal(r.assessments.length, 2);
    assert.equal(r.screeningNote, "ภายใน");
  });

  it("กรรมการเห็นรายละเอียด แต่ชื่อผู้รายงานที่ไม่เปิดเผยถูกปิดทุกจุด", async () => {
    const r = (await Q.getReportDetail(await viewer(f.users.committee), id))!;
    assert.equal(r.reporter, null);
    assert.equal(r.reporterId, 0);
    assert.equal(r.attachments[0].uploadedBy.name, "ผู้รายงาน (ไม่เปิดเผย)");
    assert.equal(r.history[0].actor.name, "ผู้รายงาน (ไม่เปิดเผย)");
    assert.ok(!JSON.stringify(r).includes("reporter@it.test"));
  });

  it("สมาชิกหน่วยงาน: เห็นผลแก้ไขและผู้รับผิดชอบ ไม่เห็นผลประเมิน / ทะเบียน / ชื่อผู้รายงาน", async () => {
    const r = (await Q.getReportDetail(await viewer(f.users.memberA2), id))!;
    assert.equal(r.reporter, null);
    assert.equal(r.assessments.length, 0);
    assert.equal(r.risk, null);
    assert.equal(r.actions.length, 1);
    assert.equal(r.actions[0].rootCause, "ท่อรั่ว");
    assert.deepEqual(r.assignees.map((a) => a.user.name), ["MemberA1"]);
    assert.ok(r.history.every((h) => h.from !== h.to || h.note?.startsWith("บันทึกผลการแก้ไข")));
  });

  it("ผู้รายงาน: เห็นเฉพาะไฟล์ตน ไม่เห็นสาเหตุ / หมายเหตุคัดกรอง / ผู้รับผิดชอบ", async () => {
    const r = (await Q.getReportDetail(await viewer(f.users.reporter), id))!;
    assert.equal(r.screeningNote, null);
    assert.deepEqual(r.assignees, []);
    assert.equal(r.actions[0].rootCause, null);
    assert.equal(r.actions[0].createdBy.name, "");
    assert.equal(r.attachments.length, 1);
    assert.ok(r.history.every((h) => h.actor.name === ""));
  });

  it("หน่วยงานอื่น / ผู้ใช้ทั่วไปเปิดไม่ได้", async () => {
    assert.equal(await Q.getReportDetail(await viewer(f.users.memberB), id), null);
  });

  it("ย้ายหน่วยงานแล้วยังเห็นเรื่องที่เคยรับผิดชอบ (มุมมองหน่วยงาน) และอยู่ในประวัติ 'เฉพาะของฉัน'", async () => {
    await prisma.user.update({ where: { id: f.users.memberA1 }, data: { departmentId: f.deptB } });
    const u = await viewer(f.users.memberA1);
    const r = (await Q.getReportDetail(u, id))!;
    assert.equal(r.actions.length, 1);
    assert.equal(r.assessments.length, 0);
    assert.deepEqual((await Q.listDepartmentHistory(u, { mine: true })).map((x) => x.id), [id]);
    assert.deepEqual(await Q.listDepartmentHistory(u), [], "ประวัติของหน่วยงานใหม่ไม่มีเรื่องนี้");
    assert.equal((await Q.listReports(u)).length, 1);
  });
});

describe("รายการเรื่อง", () => {
  it("listReports: staff เห็นทั้งหมด · USER เห็นของตน + งานหน่วยงาน · ตัวกรอง", async () => {
    const a = await submit(f, { title: "ไฟไหม้", isUrgent: true });
    const b = await submit(f, { title: "น้ำท่วม" }, f.users.memberB);
    await screen(f, a);
    assert.equal((await Q.listReports(await viewer(f.users.committee))).length, 2);
    assert.deepEqual((await Q.listReports(await viewer(f.users.memberA2))).map((r) => r.id), [a]);
    assert.deepEqual((await Q.listReports(await viewer(f.users.memberB))).map((r) => r.id), [b]);
    const sec = await viewer(f.users.secretary);
    assert.deepEqual((await Q.listReports(sec, { q: "น้ำ" })).map((r) => r.id), [b]);
    assert.deepEqual((await Q.listReports(sec, { urgent: true })).map((r) => r.id), [a]);
    assert.deepEqual((await Q.listReports(sec, { status: "SUBMITTED" })).map((r) => r.id), [b]);
    assert.deepEqual((await Q.listReports(sec, { mine: true })), []);
    assert.equal((await Q.listReports(sec))[0].id, a, "เร่งด่วนขึ้นก่อน");
  });

  it("listReports window: แยกเรื่องที่เลยช่วงนับเกิดซ้ำ", async () => {
    const old = await submit(f, { occurredAt: iso(daysAgo(200)) });
    const recent = await submit(f);
    const sec = await viewer(f.users.secretary);
    assert.deepEqual((await Q.listReports(sec, { window: "out" })).map((r) => r.id), [old]);
    assert.deepEqual((await Q.listReports(sec, { window: "in" })).map((r) => r.id), [recent]);
    assert.equal((await Q.listReports(sec)).find((r) => r.id === old)?.windowExpired, true);
  });

  it("listDepartmentTasks / listInbox", async () => {
    const a = await submit(f);
    const b = await submit(f);
    await screen(f, a, { assigneeIds: [f.users.memberA1] });
    await screen(f, b);
    const m1 = await viewer(f.users.memberA1);
    assert.equal((await Q.listDepartmentTasks(m1)).length, 2);
    assert.deepEqual((await Q.listDepartmentTasks(m1, { mine: true })).map((r) => r.id), [a]);
    assert.deepEqual(await Q.listDepartmentTasks(await viewer(f.users.reporter)), []);
    assert.equal((await Q.listInbox(await viewer(f.users.secretary))).length, 2);
    assert.deepEqual(await Q.listInbox(await viewer(f.users.committee)), []);
  });

  it("listSimilarReports: หมวดเดียวกันใกล้วันเกิดเหตุ ไม่รวมตัวเองและที่ยกเลิก", async () => {
    const a = await submit(f);
    const b = await submit(f);
    const c = await submit(f, { categoryId: f.catCurriculum });
    const r = await prisma.riskReport.findUniqueOrThrow({ where: { id: a } });
    const rows = await Q.listSimilarReports(r);
    assert.deepEqual(rows.map((x) => x.id), [b]);
    assert.equal(rows[0].sameCategory, true);
    assert.ok(!rows.some((x) => x.id === c));
  });
});

describe("ทะเบียน / กรรมการ / แดชบอร์ด / export", () => {
  it("listRegister, getRegisterDetail, listCommitteeBoard, listMeetings, getMeetingDetail, getDashboard, getExportData", async () => {
    const id = await toCommittee(f);
    const risk = await prisma.riskRegister.create({
      data: { code: "RR-1", title: "พื้นลื่น", description: "d", categoryId: f.catSafety, ownerDepartmentId: f.deptA, currentLikelihood: 4, currentImpact: 4, currentScore: 16, currentLevel: "HIGH" },
    });
    await prisma.riskReport.update({ where: { id }, data: { riskId: risk.id } });

    const reg = await Q.listRegister();
    assert.equal(reg.rows.length, 1);
    assert.equal(reg.settings.recurrenceWindowDays, 90);
    assert.equal((await Q.getRegisterDetail(risk.id))?.code, "RR-1");
    assert.equal(await Q.getRegisterDetail(9999), null);

    const board = await Q.listCommitteeBoard();
    assert.deepEqual(board.agenda.map((r) => r.id), [id]);
    assert.deepEqual((await Q.listPendingAgenda()).map((r) => r.id), [id]);

    const { createMeeting } = await import("@/actions/committee");
    asUser(f.users.secretary);
    const m = ok(await createMeeting({ meetingNo: "1/2569", meetingDate: iso(new Date()), reportIds: [id] })).id;
    assert.equal((await Q.listMeetings()).length, 1);
    assert.equal((await Q.getMeetingDetail(m))?.agenda.length, 1);

    const sec = await viewer(f.users.secretary);
    const d = await Q.getDashboard(sec);
    assert.equal(d.staff, true);
    const reg2 = await Q.getDashboard(sec, { view: "register" });
    assert.equal(reg2.view, "register");
    const userDash = await Q.getDashboard(await viewer(f.users.reporter), { view: "register" });
    assert.equal(userDash.view, "open", "USER ดูได้เฉพาะ matrix เรื่องที่ยังไม่ปิด");
    assert.deepEqual(userDash.matrixItems, {});

    const exp = await getExportData(sec, {});
    assert.equal(exp.rows.length, 1);
    assert.equal(exp.registerRows.length, 1);
    assert.equal((await getExportData(sec, { status: "CLOSED" })).rows.length, 0);

    const opts = await Q.getFormOptions();
    assert.ok(opts);
  });
});

describe("lib ที่ใช้ฐานข้อมูล", () => {
  it("recurrenceFor: นับเรื่องในทะเบียนเดียวกันภายในช่วง (ไม่นับที่ยกเลิก)", async () => {
    const risk = await prisma.riskRegister.create({
      data: { code: "RR-1", title: "t", description: "d", categoryId: f.catSafety, ownerDepartmentId: f.deptA, currentLikelihood: 1, currentImpact: 1, currentScore: 1, currentLevel: "LOW" },
    });
    const ids = [await submit(f, { occurredAt: iso(daysAgo(10)) }), await submit(f, { occurredAt: iso(daysAgo(200)) }), await submit(f, { occurredAt: iso(daysAgo(5)) })];
    await prisma.riskReport.updateMany({ where: { id: { in: ids } }, data: { riskId: risk.id } });
    await prisma.riskReport.update({ where: { id: ids[2] }, data: { status: "CANCELLED" } });
    const current = { id: 9999, occurredAt: new Date() };
    assert.equal(await recurrenceFor(prisma, { riskId: risk.id, report: current, asOf: new Date(), windowDays: 90 }), 2);
    assert.equal(await recurrenceFor(prisma, { riskId: null, report: current, asOf: new Date(), windowDays: 90 }), 1);
  });

  it("notify: ตัดซ้ำ ไม่แจ้งผู้กระทำ ตัดข้อความยาว และ dedupeKey กันซ้ำ", async () => {
    const n = await prisma.$transaction((tx) => notify(tx, [f.users.admin, f.users.admin, f.users.secretary], "ก".repeat(300), null, f.users.secretary));
    assert.equal(n, 1);
    assert.equal((await inbox(f.users.admin))[0].length, 191);
    for (let i = 0; i < 2; i++) {
      await prisma.$transaction((tx) => notify(tx, [f.users.committee], "x", null, undefined, { dedupeKey: "k1", skipEmailFlush: true }));
    }
    assert.equal((await inbox(f.users.committee)).length, 1);
    assert.deepEqual((await prisma.$transaction((tx) => usersWithRole(tx, "USER", f.deptA))).sort(), [f.users.memberA1, f.users.memberA2].sort());
  });

  it("notifyDepartment: USER ได้ลิงก์เรื่องเฉพาะเมื่อมอบหมายหน่วยงานแล้ว", async () => {
    const id = await submit(f);
    await prisma.user.update({ where: { id: f.users.committee }, data: { departmentId: f.deptA } });
    await prisma.$transaction((tx) => notifyDepartment(tx, f.deptA, "staff", "member", id));
    const m = await prisma.notification.findFirstOrThrow({ where: { userId: f.users.memberA1, message: "member" } });
    assert.equal(m.reportId, null);
    const s = await prisma.notification.findFirstOrThrow({ where: { userId: f.users.committee, message: "staff" } });
    assert.equal(s.reportId, id);
  });

  it("readReportDetails / readTopic", async () => {
    const d = await readReportDetails(form({ program: "  ก   ข ", witness: "", yearLevelIds: [f.year1, f.year1] }));
    assert.ok(d.ok);
    if (d.ok) {
      assert.equal(d.text.program, "ก ข");
      assert.equal(d.text.witness, null);
      assert.deepEqual(d.yearLevelIds, [f.year1]);
    }
    assert.equal((await readReportDetails(form({ yearLevelIds: [f.year2] }))).ok, false);
    assert.equal((await readReportDetails(form({ yearLevelIds: [f.year2] }), [f.year2])).ok, true);
    assert.deepEqual(await readTopic(form({}), f.catSafety), { ok: true, topicId: null });
    assert.deepEqual(await readTopic(form({ topicId: f.topic }), f.catSafety), { ok: true, topicId: f.topic });
    assert.equal((await readTopic(form({ topicId: f.topic }), f.catCurriculum)).ok, false);
    await prisma.categoryTopic.update({ where: { id: f.topic }, data: { active: false } });
    assert.equal((await readTopic(form({ topicId: f.topic }), f.catSafety)).ok, false);
    assert.equal((await readTopic(form({ topicId: f.topic }), f.catSafety, f.topic)).ok, true);
  });

  it("runScheduledReminders: ใกล้ครบกำหนด / เกินกำหนด / ทบทวนทะเบียน แจ้งครั้งเดียวต่อวัน", async () => {
    const soon = await submit(f);
    await screen(f, soon, { dueDate: iso(daysAgo(-2)) });
    const late = await submit(f);
    await screen(f, late, { dueDate: iso(daysAgo(2)) });
    const far = await submit(f);
    await screen(f, far, { dueDate: iso(daysAgo(-30)) });
    await prisma.riskRegister.create({
      data: { code: "RR-1", title: "t", description: "d", categoryId: f.catSafety, ownerDepartmentId: f.deptB, currentLikelihood: 1, currentImpact: 1, currentScore: 1, currentLevel: "LOW", reviewDueAt: daysAgo(-3) },
    });
    const s1 = await runScheduledReminders();
    assert.equal(s1.dueSoonReports, 1);
    assert.equal(s1.overdueReports, 1);
    assert.equal(s1.registerReviewsDue, 1);
    assert.ok(s1.notificationsCreated > 0);
    assert.ok((await inbox(f.users.memberA1)).some((m) => m.includes("เกินกำหนด")));
    assert.ok((await inbox(f.users.memberB)).some((m) => m.includes("ใกล้ครบกำหนดทบทวน")));
    const s2 = await runScheduledReminders();
    assert.equal(s2.notificationsCreated, 0, "เรียกซ้ำวันเดียวกันไม่แจ้งซ้ำ");
  });
});
