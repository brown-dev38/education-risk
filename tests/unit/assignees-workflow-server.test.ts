import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { parseAssigneeIds } from "../../lib/assignees";
import { errorMessage, WorkflowError } from "../../lib/workflow-server";

describe("parseAssigneeIds", () => {
  it("แปลงเป็นตัวเลข ตัดซ้ำ และค่าที่ไม่ใช่ id", () => {
    assert.deepEqual(parseAssigneeIds(["3", 3, "4", "x", 0, -1, 2.5, null]), [3, 4]);
  });
  it("ไม่ใช่ array → ว่าง", () => {
    assert.deepEqual(parseAssigneeIds("3"), []);
    assert.deepEqual(parseAssigneeIds(undefined), []);
  });
  it("สูงสุด 20 คน", () => {
    assert.equal(parseAssigneeIds(Array.from({ length: 30 }, (_, i) => i + 1)).length, 20);
  });
});

describe("errorMessage", () => {
  it("WorkflowError ส่งข้อความให้ผู้ใช้ได้", () => {
    assert.equal(errorMessage(new WorkflowError("สถานะเปลี่ยนแล้ว")), "สถานะเปลี่ยนแล้ว");
  });
  it("error อื่นซ่อนรายละเอียด และ log ไว้", () => {
    const log = mock.method(console, "error", () => {});
    try {
      assert.equal(errorMessage(new Error("SQL: secret")), "เกิดข้อผิดพลาด กรุณาลองใหม่");
      assert.equal(log.mock.callCount(), 1);
    } finally {
      log.mock.restore();
    }
  });
});
