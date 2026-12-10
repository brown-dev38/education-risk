import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { availableTransitions, checkTransition, findTransition, TRANSITIONS, type Actor, type ReportStatus, type TransitionKey } from "../../lib/workflow";

const secretary: Actor = { roles: ["SECRETARY"] };
const admin: Actor = { roles: ["ADMIN"] };
const committee: Actor = { roles: ["COMMITTEE"] };
const user: Actor = { roles: ["USER"] };

const at = (status: ReportStatus) => ({ status });

describe("ตาราง transition", () => {
  it("ตรงกับ state diagram ในเอกสาร", () => {
    const edges = TRANSITIONS.map((t) => `${t.from}->${t.to}`).sort();
    assert.deepEqual(edges, [
      "COMMITTEE_REVIEW->CLOSED",
      "EXTERNAL_REFERRAL->CLOSED",
      "IN_PROGRESS->CLOSED",
      "IN_PROGRESS->COMMITTEE_REVIEW",
      "SUBMITTED->CANCELLED",
      "SUBMITTED->EXTERNAL_REFERRAL",
      "SUBMITTED->IN_PROGRESS",
    ]);
  });

  it("CLOSED และ CANCELLED ไม่มีทางออก", () => {
    assert.equal(TRANSITIONS.filter((t) => t.from === "CLOSED" || t.from === "CANCELLED").length, 0);
  });

  it("ไม่มีทางลัดจาก SUBMITTED เข้าคณะกรรมการ (หน่วยงานแก้ไขก่อนเสมอ)", () => {
    assert.ok(!TRANSITIONS.some((t) => t.from === "SUBMITTED" && t.to === "COMMITTEE_REVIEW"));
  });
});

describe("สิทธิ์", () => {
  it("SECRETARY และ ADMIN คัดกรองได้", () => {
    for (const a of [secretary, admin]) {
      assert.ok(checkTransition("assign", at("SUBMITTED"), a).ok);
      assert.ok(checkTransition("refer", at("SUBMITTED"), a).ok);
      assert.ok(checkTransition("cancel", at("SUBMITTED"), a).ok);
    }
  });

  it("SECRETARY และ ADMIN ปิดเรื่องได้ทุกทาง; COMMITTEE/USER ไม่ได้", () => {
    const closing: [TransitionKey, ReportStatus][] = [
      ["resultClose", "IN_PROGRESS"],
      ["closeCommittee", "COMMITTEE_REVIEW"],
      ["closeReferral", "EXTERNAL_REFERRAL"],
    ];
    for (const [k, s] of closing) {
      for (const a of [secretary, admin]) assert.ok(checkTransition(k, at(s), a).ok, `${k} ${a.roles}`);
      for (const a of [committee, user]) assert.ok(!checkTransition(k, at(s), a).ok, `${k} ${a.roles}`);
    }
  });

  it("COMMITTEE และ USER ไม่มี transition ใดเลย", () => {
    for (const a of [committee, user]) {
      for (const t of TRANSITIONS) assert.ok(!checkTransition(t.key, at(t.from), a).ok, `${t.key} ${a.roles}`);
    }
  });

  it("สถานะไม่ตรงถูกปฏิเสธ", () => {
    assert.ok(!checkTransition("resultClose", at("SUBMITTED"), secretary).ok);
  });

  it("SECRETARY และ ADMIN ที่ IN_PROGRESS เลือกได้ทั้งปิดหรือเข้ากรรมการ", () => {
    for (const a of [secretary, admin]) {
      assert.deepEqual(availableTransitions(at("IN_PROGRESS"), a).map((t) => t.key), ["resultClose", "resultCommittee"]);
    }
  });
});

describe("เส้นทางเต็มตาม flowchart", () => {
  function walk(keys: TransitionKey[], actor: Actor): ReportStatus {
    let status: ReportStatus = "SUBMITTED";
    for (const k of keys) {
      const res = checkTransition(k, at(status), actor);
      assert.ok(res.ok, `${k} จาก ${status}: ${!res.ok ? res.reason : ""}`);
      status = TRANSITIONS.find((t) => t.key === k)!.to;
    }
    return status;
  }

  it("แก้ไขได้ → ปิดเรื่อง", () => {
    assert.equal(walk(["assign", "resultClose"], secretary), "CLOSED");
  });

  it("เข้ากรรมการ → มติ + รายงานการประชุม → ปิด", () => {
    assert.equal(walk(["assign", "resultCommittee", "closeCommittee"], secretary), "CLOSED");
  });

  it("ส่งต่อภายนอก → ปิด", () => {
    assert.equal(walk(["refer", "closeReferral"], secretary), "CLOSED");
  });

  it("ยกเลิก / รวมเรื่องซ้ำ → CANCELLED", () => {
    assert.equal(walk(["cancel"], secretary), "CANCELLED");
  });

  it("ADMIN ทำได้ครบทุกเส้นทางเหมือนเลขานุการ", () => {
    assert.equal(walk(["assign", "resultClose"], admin), "CLOSED");
    assert.equal(walk(["assign", "resultCommittee", "closeCommittee"], admin), "CLOSED");
    assert.equal(walk(["refer", "closeReferral"], admin), "CLOSED");
  });
});

describe("findTransition", () => {
  it("คืน transition ตาม key", () => {
    assert.equal(findTransition("assign").to, "IN_PROGRESS");
  });
  it("key ที่ไม่รู้จัก → throw", () => {
    assert.throws(() => findTransition("nope" as TransitionKey), /ไม่รู้จัก transition/);
  });
  it("key ไม่ซ้ำกัน", () => {
    assert.equal(new Set(TRANSITIONS.map((t) => t.key)).size, TRANSITIONS.length);
  });
  it("ผู้ใช้หลายบทบาท: มีบทบาทใดบทบาทหนึ่งที่อนุญาตก็พอ", () => {
    assert.deepEqual(checkTransition("assign", at("SUBMITTED"), { roles: ["USER", "SECRETARY"] }), { ok: true });
  });
});
