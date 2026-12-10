import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { assessResult, recordAction } from "@/actions/handling";
import { assess, asUser, failed, form, inbox, notesOf, ok, prisma, record, screen, seed, status, submit, type Fixture } from "./helpers";

let f: Fixture;
let id: number;
beforeEach(async () => {
  f = await seed();
  id = await submit(f);
  await screen(f, id);
});

describe("recordAction (หน่วยงานบันทึกผลแก้ไข)", () => {
  it("สมาชิกหน่วยงานบันทึกได้: รอบที่ 1 + มาตรการ + ไฟล์ + แจ้งเลขานุการ สถานะยังเป็น IN_PROGRESS", async () => {
    asUser(f.users.memberA2);
    ok(
      await recordAction(
        form({
          reportId: id,
          actionTaken: "ซ่อมท่อ",
          outcome: "RESOLVED",
          measures: JSON.stringify([{ type: "PREVENTIVE", detail: "ตรวจทุกเดือน" }]),
          files: [new File(["x"], "รูป.png")],
        }),
      ),
    );
    const a = await prisma.actionReport.findFirstOrThrow({ where: { reportId: id } });
    assert.equal(a.round, 1);
    assert.equal(a.createdById, f.users.memberA2);
    assert.deepEqual(a.measures, [{ type: "PREVENTIVE", detail: "ตรวจทุกเดือน" }]);
    assert.equal((await prisma.attachment.findFirstOrThrow({ where: { reportId: id } })).stage, "IN_PROGRESS");
    assert.equal(await status(id), "IN_PROGRESS");
    assert.match((await notesOf(id)).at(-1)!, /บันทึกผลการแก้ไข: ยุติได้ · มาตรการ 1 ข้อ → รอประเมิน/);
    assert.match((await inbox(f.users.secretary)).at(-1)!, /หน่วยงาน Aบันทึกผลแก้ไข .* รอประเมิน/);
  });

  it("เลขานุการบันทึกแทนได้ (ไม่แจ้งเตือนตัวเอง)", async () => {
    const before = (await inbox(f.users.admin)).length;
    asUser(f.users.secretary);
    ok(await recordAction(form({ reportId: id, actionTaken: "x", outcome: "UNRESOLVED", unresolvedReason: "รองบ" })));
    assert.equal((await prisma.actionReport.findFirstOrThrow()).unresolvedReason, "รองบ");
    assert.equal((await inbox(f.users.admin)).length, before);
  });

  it("ปฏิเสธ: หน่วยงานอื่น / ผู้รายงาน / ข้อมูลไม่ครบ / บันทึกซ้ำก่อนประเมิน", async () => {
    asUser(f.users.memberB);
    failed(await recordAction(form({ reportId: id, actionTaken: "x", outcome: "RESOLVED" })), /ไม่มีสิทธิ์/);
    asUser(f.users.reporter);
    failed(await recordAction(form({ reportId: id, actionTaken: "x", outcome: "RESOLVED" })), /ไม่มีสิทธิ์/);
    asUser(f.users.memberA1);
    failed(await recordAction(form({ reportId: id, actionTaken: "", outcome: "RESOLVED" })), /การแก้ไข/);
    failed(await recordAction(form({ reportId: id, actionTaken: "x", outcome: "MAYBE" })), /ผลการแก้ไข/);
    failed(await recordAction(form({ reportId: id, actionTaken: "x", outcome: "UNRESOLVED" })), /เหตุผลที่ยุติปัญหาไม่ได้/);
    await record(f, id);
    failed(await recordAction(form({ reportId: id, actionTaken: "x", outcome: "RESOLVED" })), /รอประเมิน/);
  });

  it("เรื่องที่ยังไม่คัดกรอง สมาชิกหน่วยงานบันทึกไม่ได้", async () => {
    const other = await submit(f);
    asUser(f.users.memberA1);
    failed(await recordAction(form({ reportId: other, actionTaken: "x", outcome: "RESOLVED" })), /ไม่มีสิทธิ์/);
  });
});

describe("assessResult (ประเมินหลังแก้ไข)", () => {
  it("ต้องบันทึกผลแก้ไขก่อน", async () => {
    asUser(f.users.secretary);
    failed(await assessResult({ reportId: id, likelihood: 1, impact: 1, toCommittee: false, closingSummary: "x" }), /บันทึกผลการแก้ไขของหน่วยงานก่อน/);
  });

  it("ไม่เข้าเกณฑ์ → ปิดเรื่อง แจ้งผู้รายงานพร้อมข้อความ", async () => {
    await record(f, id);
    asUser(f.users.secretary);
    failed(await assessResult({ reportId: id, likelihood: 1, impact: 1, toCommittee: false }), /สรุปผล/);
    const r = ok(await assessResult({ reportId: id, likelihood: 1, impact: 2, toCommittee: false, closingSummary: "เรียบร้อย", messageToReporter: "ขอบคุณ" }));
    assert.equal(r.closed, true);
    const rep = await prisma.riskReport.findUniqueOrThrow({ where: { id } });
    assert.equal(rep.status, "CLOSED");
    assert.equal(rep.closingSummary, "เรียบร้อย");
    assert.ok(rep.closedAt);
    const res = await prisma.riskAssessment.findFirstOrThrow({ where: { reportId: id, stage: "RESIDUAL" } });
    assert.equal(res.round, 1);
    assert.equal(res.systemSuggested, false);
    assert.match((await inbox(f.users.reporter)).at(-1)!, /ปิดเรื่อง .* แล้ว: ขอบคุณ/);
  });

  it("เข้าเกณฑ์แต่จะปิด ต้องมีเหตุผล", async () => {
    await record(f, id);
    asUser(f.users.secretary);
    failed(await assessResult({ reportId: id, likelihood: 4, impact: 4, toCommittee: false, closingSummary: "x" }), /ระบบเสนอให้เข้าคณะกรรมการ \(คะแนนความเสี่ยงสูง, ผลกระทบสูง, โอกาสเกิดสูง\)/);
    ok(await assessResult({ reportId: id, likelihood: 4, impact: 4, toCommittee: false, closingSummary: "x", reason: "แก้ถาวรแล้ว" }));
    const res = await prisma.riskAssessment.findFirstOrThrow({ where: { stage: "RESIDUAL" } });
    assert.equal(res.decisionReason, "แก้ถาวรแล้ว");
    assert.match((await notesOf(id)).at(-1)!, /เปลี่ยนจากที่ระบบเสนอ: แก้ถาวรแล้ว/);
  });

  it("ยุติไม่ได้ → ระบบเสนอเข้ากรรมการ ส่งเข้าแล้วแจ้งกรรมการ", async () => {
    await record(f, id, { outcome: "UNRESOLVED", unresolvedReason: "รองบ" });
    asUser(f.users.secretary);
    const r = ok(await assessResult({ reportId: id, likelihood: 1, impact: 1, toCommittee: true }));
    assert.equal(r.closed, false);
    assert.equal(await status(id), "COMMITTEE_REVIEW");
    assert.deepEqual((await prisma.riskAssessment.findFirstOrThrow({ where: { stage: "RESIDUAL" } })).triggers, ["UNRESOLVED"]);
    assert.match((await inbox(f.users.committee)).at(-1)!, /^เรื่องรอเข้าที่ประชุม/);
  });

  it("ไม่เข้าเกณฑ์แต่ส่งเข้ากรรมการ ต้องมีเหตุผล", async () => {
    await record(f, id);
    asUser(f.users.secretary);
    failed(await assessResult({ reportId: id, likelihood: 1, impact: 1, toCommittee: true }), /ระบบเสนอไม่เข้าคณะกรรมการ/);
  });

  it("ปรับระดับคงเหลือของทะเบียนที่ผูกไว้ + ประวัติทะเบียน (ไม่ปรับทะเบียนที่เลิกใช้)", async () => {
    const risk = await prisma.riskRegister.create({
      data: { code: "RR-1", title: "t", description: "d", categoryId: f.catSafety, ownerDepartmentId: f.deptA, currentLikelihood: 3, currentImpact: 3, currentScore: 9, currentLevel: "MEDIUM" },
    });
    await prisma.riskReport.update({ where: { id }, data: { riskId: risk.id } });
    await record(f, id);
    await assess(f, id, { likelihood: 2, impact: 1 });
    const after = await prisma.riskRegister.findUniqueOrThrow({ where: { id: risk.id }, include: { history: true } });
    assert.equal(after.residualScore, 2);
    assert.equal(after.residualLevel, "LOW");
    assert.equal(after.history[0].event, "ASSESSMENT");
    assert.equal(after.history[0].fromScore, null);

    const id2 = await submit(f);
    await screen(f, id2);
    await prisma.riskReport.update({ where: { id: id2 }, data: { riskId: risk.id } });
    await prisma.riskRegister.update({ where: { id: risk.id }, data: { status: "RETIRED" } });
    await record(f, id2);
    await assess(f, id2, { likelihood: 1, impact: 1 });
    assert.equal((await prisma.riskRegister.findUniqueOrThrow({ where: { id: risk.id } })).residualScore, 2);
  });

  it("COMMITTEE / USER ประเมินไม่ได้", async () => {
    asUser(f.users.committee);
    await assert.rejects(assessResult({ reportId: id, likelihood: 1, impact: 1, toCommittee: false }), /ไม่มีสิทธิ์/);
  });
});
