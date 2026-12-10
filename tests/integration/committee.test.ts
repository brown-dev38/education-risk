import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import * as C from "@/actions/committee";
import { asUser, failed, form, inbox, iso, ok, prisma, seed, status, submit, toCommittee, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  f = await seed();
});

const minutes = () => new File(["%PDF"], "รายงานการประชุม.pdf", { type: "application/pdf" });
const stored = (key: string) => existsSync(path.resolve(process.env.STORAGE_DIR!, "attachments", key));
const agenda = async (meetingId: number) =>
  (await prisma.agendaItem.findMany({ where: { meetingId }, orderBy: { order: "asc" } })).map((a) => a.reportId);

async function meeting(reportIds: number[] = []) {
  asUser(f.users.secretary);
  return ok(await C.createMeeting({ meetingNo: "1/2569", meetingDate: iso(new Date("2026-12-01T03:00:00Z")), reportIds })).id;
}

describe("การประชุมและวาระ", () => {
  it("createMeeting นำเข้าเฉพาะเรื่องที่รอเข้าที่ประชุม", async () => {
    const ready = await toCommittee(f);
    const notReady = await submit(f);
    const m = await meeting([ready, notReady]);
    assert.deepEqual(await agenda(m), [ready]);
    asUser(f.users.secretary);
    failed(await C.createMeeting({ meetingNo: " ", meetingDate: iso(new Date()) }), /ครั้งที่ประชุม/);
    failed(await C.createMeeting({ meetingNo: "2", meetingDate: "x" }), /วันที่ประชุม/);
    asUser(f.users.committee);
    await assert.rejects(C.createMeeting({ meetingNo: "2", meetingDate: iso(new Date()) }), /ไม่มีสิทธิ์/);
  });

  it("addToAgenda ไม่ซ้ำ เรียงต่อท้าย · moveAgenda สลับลำดับ · removeFromAgenda", async () => {
    const r1 = await toCommittee(f);
    const r2 = await toCommittee(f);
    const r3 = await toCommittee(f);
    const m = await meeting([r1]);
    ok(await C.addToAgenda(m, [r1, r2, r3]));
    assert.deepEqual(await agenda(m), [r1, r2, r3]);
    ok(await C.moveAgenda(m, r3, "up"));
    assert.deepEqual(await agenda(m), [r1, r3, r2]);
    ok(await C.moveAgenda(m, r1, "up")); // บนสุดแล้ว
    assert.deepEqual(await agenda(m), [r1, r3, r2]);
    failed(await C.moveAgenda(m, 9999, "down"), /ไม่พบเรื่องนี้ในวาระ/);
    ok(await C.removeFromAgenda(m, r3));
    assert.deepEqual(await agenda(m), [r1, r2]);
    failed(await C.addToAgenda(9999, [r1]), /ไม่พบการประชุม/);
  });

  it("updateMeeting ปรับวันที่มติตามวันประชุม", async () => {
    const r = await toCommittee(f);
    const m = await meeting([r]);
    ok(await C.uploadMinutes(form({ meetingId: m, file: [minutes()] })));
    ok(await C.recordDecision({ reportId: r, meetingId: m, summary: "รับทราบ" }));
    const d = new Date("2026-12-05T03:00:00Z");
    ok(await C.updateMeeting({ meetingId: m, meetingNo: "1/2569 (แก้)", meetingDate: iso(d) }));
    assert.equal((await prisma.committeeDecision.findFirstOrThrow()).decidedAt.getTime(), d.getTime());
    failed(await C.updateMeeting({ meetingId: 9999, meetingNo: "x", meetingDate: iso(d) }), /ไม่พบการประชุม/);
  });
});

describe("uploadMinutes", () => {
  it("บันทึกไฟล์ แทนที่ไฟล์เดิมและลบไฟล์เก่า", async () => {
    const m = await meeting();
    failed(await C.uploadMinutes(form({ meetingId: m })), /เลือกไฟล์/);
    failed(await C.uploadMinutes(form({ meetingId: m, file: [new File(["x"], "a.exe")] })), /ไม่รองรับ/);
    ok(await C.uploadMinutes(form({ meetingId: m, file: [minutes()] })));
    const first = (await prisma.committeeMeeting.findUniqueOrThrow({ where: { id: m } })).minutesKey!;
    ok(await C.uploadMinutes(form({ meetingId: m, file: [minutes()] })));
    const second = (await prisma.committeeMeeting.findUniqueOrThrow({ where: { id: m } })).minutesKey!;
    assert.notEqual(first, second);
    assert.ok(!stored(first));
    assert.ok(stored(second));
  });
});

describe("recordDecision", () => {
  it("ต้อง import รายงานการประชุมก่อน แล้วปิดเรื่อง + แจ้งผู้รายงาน", async () => {
    const r = await toCommittee(f);
    const m = await meeting();
    failed(await C.recordDecision({ reportId: r, meetingId: m, summary: " " }), /สรุปมติ/);
    failed(await C.recordDecision({ reportId: r, meetingId: m, summary: "x" }), /import รายงานการประชุม/);
    ok(await C.uploadMinutes(form({ meetingId: m, file: [minutes()] })));
    ok(await C.recordDecision({ reportId: r, meetingId: m, summary: "ให้ปรับปรุง", messageToReporter: "ดำเนินการแล้ว" }));
    const rep = await prisma.riskReport.findUniqueOrThrow({ where: { id: r } });
    assert.equal(rep.status, "CLOSED");
    assert.equal(rep.closingSummary, "มติที่ประชุม 1/2569: ให้ปรับปรุง");
    assert.deepEqual(await agenda(m), [r], "เพิ่มเข้าวาระอัตโนมัติ");
    assert.match((await inbox(f.users.reporter)).at(-1)!, /: ดำเนินการแล้ว$/);
    failed(await C.recordDecision({ reportId: r, meetingId: m, summary: "x" }), /สถานะของเรื่องเปลี่ยนไปแล้ว/);
  });

  it("อัปเดตทะเบียนตามมติ + ประวัติทะเบียน + แจ้งหน่วยงานเจ้าของ", async () => {
    const risk = await prisma.riskRegister.create({
      data: { code: "RR-1", title: "t", description: "d", categoryId: f.catSafety, ownerDepartmentId: f.deptB, currentLikelihood: 3, currentImpact: 3, currentScore: 9, currentLevel: "MEDIUM" },
    });
    const r = await toCommittee(f);
    await prisma.riskReport.update({ where: { id: r }, data: { riskId: risk.id } });
    const m = await meeting([r]);
    ok(await C.uploadMinutes(form({ meetingId: m, file: [minutes()] })));
    failed(await C.recordDecision({ reportId: r, meetingId: m, summary: "x", registerUpdate: { status: "RETIRED" as "ACTIVE" } }), /สถานะทะเบียน/);
    failed(await C.recordDecision({ reportId: r, meetingId: m, summary: "x", registerUpdate: { status: "ACTIVE", reviewDueAt: "x" } }), /กำหนดทบทวน/);
    ok(
      await C.recordDecision({
        reportId: r,
        meetingId: m,
        summary: "ติดตั้งราวจับ",
        registerUpdate: { status: "MONITORING", extraMeasures: "ราวจับ", indicators: "อุบัติเหตุ 0", reviewDueAt: iso(new Date("2027-06-01")) },
      }),
    );
    const reg = await prisma.riskRegister.findUniqueOrThrow({ where: { id: risk.id }, include: { history: true } });
    assert.equal(reg.status, "MONITORING");
    assert.equal(reg.extraMeasures, "ราวจับ");
    assert.equal(reg.history[0].event, "COMMITTEE");
    assert.ok((await inbox(f.users.memberB)).some((m) => m.includes("กำหนดมาตรการติดตามในทะเบียน RR-1")));
  });
});

describe("deleteMeeting", () => {
  it("ADMIN ลบการประชุมที่ยังไม่มีมติ (เรื่องกลับไปรอ, ลบไฟล์)", async () => {
    const r = await toCommittee(f);
    const m = await meeting([r]);
    ok(await C.uploadMinutes(form({ meetingId: m, file: [minutes()] })));
    const key = (await prisma.committeeMeeting.findUniqueOrThrow({ where: { id: m } })).minutesKey!;
    asUser(f.users.secretary);
    await assert.rejects(C.deleteMeeting(m), /ไม่มีสิทธิ์/);
    asUser(f.users.admin);
    ok(await C.deleteMeeting(m));
    assert.equal(await prisma.committeeMeeting.count(), 0);
    assert.equal(await prisma.agendaItem.count(), 0);
    assert.equal(await status(r), "COMMITTEE_REVIEW");
    assert.ok(!stored(key));
    failed(await C.deleteMeeting(m), /ไม่พบการประชุม/);
  });

  it("มีมติแล้วลบไม่ได้ และถอดเรื่องที่มีมติออกจากวาระไม่ได้", async () => {
    const r = await toCommittee(f);
    const m = await meeting([r]);
    ok(await C.uploadMinutes(form({ meetingId: m, file: [minutes()] })));
    ok(await C.recordDecision({ reportId: r, meetingId: m, summary: "x" }));
    failed(await C.removeFromAgenda(m, r), /บันทึกมติของเรื่องนี้แล้ว/);
    asUser(f.users.admin);
    failed(await C.deleteMeeting(m), /บันทึกมติแล้ว 1 เรื่อง/);
  });
});
