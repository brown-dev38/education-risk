import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calcScore,
  committeeTriggers,
  countRecurrence,
  DEFAULT_RISK_SETTINGS,
  DEFAULT_SCALES,
  isOutsideRecurrenceWindow,
  isScale,
  levelOf,
  parseScale,
  recurrenceCutoff,
  SCALE_LIMITS,
  SETTING_KEYS,
  SETTING_LIMITS,
  suggestLikelihood,
  TRIGGER_LABEL,
} from "../../lib/risk";

describe("calcScore / levelOf", () => {
  it("คูณโอกาสเกิด × ผลกระทบ", () => {
    assert.equal(calcScore(3, 4), 12);
    assert.equal(calcScore(5, 5), 25);
  });

  it("ปฏิเสธค่านอกช่วง 1–5", () => {
    assert.throws(() => calcScore(0, 3), RangeError);
    assert.throws(() => calcScore(3, 6), RangeError);
    assert.throws(() => calcScore(2.5, 3), RangeError);
  });

  it("แบ่งระดับตามขอบเขต 4/5, 9/10, 16/17", () => {
    assert.equal(levelOf(1), "LOW");
    assert.equal(levelOf(4), "LOW");
    assert.equal(levelOf(5), "MEDIUM");
    assert.equal(levelOf(9), "MEDIUM");
    assert.equal(levelOf(10), "HIGH");
    assert.equal(levelOf(16), "HIGH");
    assert.equal(levelOf(17), "EXTREME");
    assert.equal(levelOf(25), "EXTREME");
  });

  it("ทุกช่องใน matrix 5×5 ได้ระดับตามตารางในเอกสาร", () => {
    const expected: Record<number, string> = { 5: "MEDIUM", 10: "HIGH", 15: "HIGH", 20: "EXTREME", 16: "HIGH", 12: "HIGH", 8: "MEDIUM", 4: "LOW", 6: "MEDIUM", 9: "MEDIUM", 3: "LOW", 2: "LOW", 1: "LOW", 25: "EXTREME" };
    for (const [score, level] of Object.entries(expected)) assert.equal(levelOf(Number(score)), level);
  });
});

describe("countRecurrence", () => {
  const asOf = new Date("2026-12-01T00:00:00Z");
  const daysAgo = (n: number) => new Date(asOf.getTime() - n * 86_400_000);

  it("นับเฉพาะในช่วงเวลา รวมขอบ", () => {
    const dates = [daysAgo(0), daysAgo(10), daysAgo(365), daysAgo(366), daysAgo(800)];
    assert.equal(countRecurrence(dates, asOf, 365), 3);
  });

  it("ไม่นับเหตุการณ์ในอนาคต", () => {
    assert.equal(countRecurrence([daysAgo(-1), daysAgo(1)], asOf, 30), 1);
  });
});

describe("isOutsideRecurrenceWindow", () => {
  const asOf = new Date("2026-12-01T00:00:00Z");
  const daysAgo = (n: number) => new Date(asOf.getTime() - n * 86_400_000);

  it("ขอบวันแรกของช่วงยังอยู่ในช่วง เลยไป 1 วันหลุดช่วง", () => {
    assert.equal(isOutsideRecurrenceWindow(daysAgo(89), asOf, 90), false);
    assert.equal(isOutsideRecurrenceWindow(daysAgo(90), asOf, 90), false);
    assert.equal(isOutsideRecurrenceWindow(daysAgo(91), asOf, 90), true);
  });

  it("สอดคล้องกับ countRecurrence", () => {
    for (const n of [0, 30, 90, 91, 200]) {
      const d = daysAgo(n);
      assert.equal(isOutsideRecurrenceWindow(d, asOf, 90), countRecurrence([d], asOf, 90) === 0);
    }
  });

  it("ใช้ windowDays ที่ตั้งเอง", () => {
    assert.equal(isOutsideRecurrenceWindow(daysAgo(120), asOf, 180), false);
    assert.equal(isOutsideRecurrenceWindow(daysAgo(120), asOf, 90), true);
  });
});

describe("suggestLikelihood", () => {
  it("แปลงความถี่ต่อปีเป็นระดับ 1–5", () => {
    assert.equal(suggestLikelihood(1, 365), 1);
    assert.equal(suggestLikelihood(2, 365), 2);
    assert.equal(suggestLikelihood(3, 365), 3);
    assert.equal(suggestLikelihood(6, 365), 3);
    assert.equal(suggestLikelihood(12, 365), 4);
    assert.equal(suggestLikelihood(52, 365), 5);
  });

  it("ปรับตามความยาวช่วงเวลา", () => {
    assert.equal(suggestLikelihood(1, 30), 4); // 1 ครั้งใน 30 วัน ≈ 12 ครั้ง/ปี
  });
});

describe("committeeTriggers (OR)", () => {
  const s = DEFAULT_RISK_SETTINGS;

  it("ไม่เข้าเกณฑ์ใดเลย", () => {
    assert.deepEqual(committeeTriggers({ score: 9, recurrenceCount: 2, outcome: "RESOLVED" }, s), []);
  });

  it("คะแนน ≥ 10 อย่างเดียวก็เข้า", () => {
    assert.deepEqual(committeeTriggers({ score: 10, recurrenceCount: 1, outcome: "RESOLVED" }, s), ["SCORE"]);
  });

  it("เกิดซ้ำ ≥ 3 อย่างเดียวก็เข้า แม้คะแนนต่ำ", () => {
    assert.deepEqual(committeeTriggers({ score: 2, recurrenceCount: 3, outcome: "RESOLVED" }, s), ["RECURRENCE"]);
  });

  it("ยุติไม่ได้อย่างเดียวก็เข้า", () => {
    assert.deepEqual(committeeTriggers({ score: 2, recurrenceCount: 1, outcome: "UNRESOLVED" }, s), ["UNRESOLVED"]);
  });

  it("คืนทุกเกณฑ์ที่เข้า", () => {
    assert.deepEqual(committeeTriggers({ score: 20, likelihood: 4, impact: 5, recurrenceCount: 5, outcome: "UNRESOLVED" }, s), [
      "SCORE",
      "IMPACT",
      "LIKELIHOOD",
      "RECURRENCE",
      "UNRESOLVED",
    ]);
  });

  it("ใช้ค่าเกณฑ์จาก Setting", () => {
    const custom = { committeeScore: 17, committeeImpact: 5, committeeLikelihood: 5, recurrenceWindowDays: 180, recurrenceThreshold: 5 };
    assert.deepEqual(committeeTriggers({ score: 12, likelihood: 4, impact: 3, recurrenceCount: 4 }, custom), []);
  });

  it("ผลกระทบ ≥ 4 อย่างเดียวก็เข้า แม้คะแนนต่ำ", () => {
    assert.deepEqual(committeeTriggers({ score: 4, likelihood: 1, impact: 4, recurrenceCount: 1 }, s), ["IMPACT"]);
  });

  it("โอกาสเกิด ≥ 4 อย่างเดียวก็เข้า แม้คะแนนต่ำ", () => {
    assert.deepEqual(committeeTriggers({ score: 4, likelihood: 4, impact: 1, recurrenceCount: 1 }, s), ["LIKELIHOOD"]);
  });

  it("ค่าตั้งต้นตามเกณฑ์: คะแนน 10 / ผลกระทบ 4 / โอกาสเกิด 4 / ซ้ำ 3 ครั้งใน 90 วัน", () => {
    assert.equal(s.committeeScore, 10);
    assert.equal(s.committeeImpact, 4);
    assert.equal(s.committeeLikelihood, 4);
    assert.equal(s.recurrenceThreshold, 3);
    assert.equal(s.recurrenceWindowDays, 90);
  });
});

describe("parseScale (คำอธิบายระดับ 1–5 ที่ตั้งค่าได้)", () => {
  const five = [1, 2, 3, 4, 5].map((n) => ({ label: ` ระดับ ${n} `, hint: `คำอธิบาย ${n}` }));

  it("รับ 5 ระดับ ตัดช่องว่าง และกำหนด value 1–5 ตามลำดับ", () => {
    const s = parseScale(five);
    assert.equal(s?.length, 5);
    assert.deepEqual(s?.[0], { value: 1, label: "ระดับ 1", hint: "คำอธิบาย 1" });
    assert.equal(s?.[4].value, 5);
  });

  it("ไม่ครบ 5 ระดับ หรือชื่อว่าง หรือยาวเกิน → null (ใช้ค่าตั้งต้น)", () => {
    assert.equal(parseScale(five.slice(0, 4)), null);
    assert.equal(parseScale([...five.slice(0, 4), { label: "  ", hint: "" }]), null);
    assert.equal(parseScale([...five.slice(0, 4), { label: "x".repeat(41), hint: "" }]), null);
    assert.equal(parseScale("ไม่ใช่ array"), null);
  });

  it("ค่าตั้งต้นมีครบ 5 ระดับทั้งสองแบบ", () => {
    assert.equal(parseScale(DEFAULT_SCALES.likelihood)?.length, 5);
    assert.equal(parseScale(DEFAULT_SCALES.impact)?.length, 5);
  });
});

describe("isScale / recurrenceCutoff / ค่าคงที่", () => {
  it("isScale รับเฉพาะจำนวนเต็ม 1–5", () => {
    for (const n of [1, 2, 3, 4, 5]) assert.equal(isScale(n), true);
    for (const v of [0, 6, 2.5, "3", null, undefined, NaN]) assert.equal(isScale(v), false);
  });
  it("recurrenceCutoff = asOf − windowDays และสอดคล้องกับ isOutsideRecurrenceWindow", () => {
    const asOf = new Date("2026-12-10T00:00:00Z");
    const cut = recurrenceCutoff(asOf, 90);
    assert.equal(cut.toISOString(), "2026-09-11T00:00:00.000Z");
    assert.equal(isOutsideRecurrenceWindow(cut, asOf, 90), false);
    assert.equal(isOutsideRecurrenceWindow(new Date(cut.getTime() - 1), asOf, 90), true);
  });
  it("suggestLikelihood ปฏิเสธ windowDays ≤ 0", () => {
    assert.throws(() => suggestLikelihood(1, 0), RangeError);
    assert.throws(() => suggestLikelihood(1, -5), RangeError);
  });
  it("ค่าตั้งต้นอยู่ในขอบเขตที่ตั้งได้ และทุกเกณฑ์มี key ใน Setting", () => {
    for (const k of Object.keys(DEFAULT_RISK_SETTINGS) as (keyof typeof DEFAULT_RISK_SETTINGS)[]) {
      const lim = SETTING_LIMITS[k];
      assert.ok(lim.min <= DEFAULT_RISK_SETTINGS[k] && DEFAULT_RISK_SETTINGS[k] <= lim.max, k);
      assert.ok(SETTING_KEYS[k], k);
    }
  });
  it("ทุกเกณฑ์เข้าคณะกรรมการมีป้ายภาษาไทย", () => {
    assert.deepEqual(Object.keys(TRIGGER_LABEL).sort(), ["IMPACT", "LIKELIHOOD", "RECURRENCE", "SCORE", "UNRESOLVED"]);
  });
  it("parseScale ตัดสิทธิ์ hint ยาวเกิน และรายการที่ไม่ใช่ object", () => {
    const ok = DEFAULT_SCALES.impact.map(({ label, hint }) => ({ label, hint }));
    assert.equal(parseScale(ok.map((r, i) => (i === 2 ? { ...r, hint: "x".repeat(SCALE_LIMITS.hint + 1) } : r))), null);
    assert.equal(parseScale(ok.map((r, i) => (i === 0 ? null : r))), null);
    assert.equal(parseScale("not array"), null);
    assert.deepEqual(parseScale(ok.map((r) => ({ label: r.label })))?.[0].hint, "");
  });
});
