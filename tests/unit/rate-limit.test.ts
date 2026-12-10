import { afterEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { hit, isLimited, reset } from "../../lib/rate-limit";

describe("rate-limit", () => {
  afterEach(() => mock.timers.reset());

  it("ยังไม่เคยผิด → ไม่ล็อก", () => assert.equal(isLimited("fresh", 3), false));

  it("ล็อกเมื่อครบ limit", () => {
    for (let i = 0; i < 2; i++) hit("a", 60_000);
    assert.equal(isLimited("a", 3), false);
    hit("a", 60_000);
    assert.equal(isLimited("a", 3), true);
    reset("a");
  });

  it("reset ปลดล็อก", () => {
    for (let i = 0; i < 5; i++) hit("b", 60_000);
    reset("b");
    assert.equal(isLimited("b", 1), false);
  });

  it("key แยกกัน", () => {
    hit("c1", 60_000);
    assert.equal(isLimited("c1", 1), true);
    assert.equal(isLimited("c2", 1), false);
    reset("c1");
  });

  it("หมดช่วงเวลาแล้วปลดล็อกและนับใหม่", () => {
    mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
    hit("d", 1000);
    hit("d", 1000);
    assert.equal(isLimited("d", 2), true);
    mock.timers.tick(1001);
    assert.equal(isLimited("d", 2), false);
    hit("d", 1000);
    assert.equal(isLimited("d", 2), false);
    reset("d");
  });
});
