"use server";

// ขั้นหน่วยงานแก้ไข และขั้นประเมิน (แยกกัน) — เลขานุการ / ADMIN บันทึกแทนหน่วยงาน
// 1. recordAction: ผลการแก้ไข + มาตรการแก้ไขและป้องกัน (สถานะยังเป็น IN_PROGRESS)
// 2. assessResult: ประเมิน Risk Matrix หลังแก้ไข + ตัดสินใจปิดเรื่อง / เข้าคณะกรรมการ

import { revalidatePath } from "next/cache";
import type { Prisma } from "@/lib/generated/prisma/client";
import { fail, int, str, type ActionResult } from "@/lib/action-result";
import { requireRole } from "@/lib/auth";
import { parseMeasures } from "@/lib/measures";
import { notify, usersWithRole } from "@/lib/notify";
import { prisma } from "@/lib/prisma";
import { recurrenceFor } from "@/lib/recurrence";
import { calcScore, committeeTriggers, isScale, levelOf, TRIGGER_LABEL } from "@/lib/risk";
import { getRiskSettings } from "@/lib/settings";
import { removeFiles, saveFiles, validateFiles } from "@/lib/storage";
import { errorMessage, transition, WorkflowError } from "@/lib/workflow-server";

type Tx = Prisma.TransactionClient;

/** ผลการแก้ไขรอบล่าสุดที่ยังไม่ได้ประเมิน (null = ยังไม่บันทึกผลการแก้ไขรอบนี้) */
async function pendingAction(tx: Tx, reportId: number) {
  const action = await tx.actionReport.findFirst({ where: { reportId }, orderBy: { round: "desc" } });
  if (!action) return null;
  const assessed = await tx.riskAssessment.count({ where: { reportId, stage: "RESIDUAL", round: action.round } });
  return assessed ? null : action;
}

/* ---------------- 1. หน่วยงานแก้ไข ---------------- */

export async function recordAction(formData: FormData): Promise<ActionResult> {
  const user = await requireRole("SECRETARY", "ADMIN");

  const reportId = int(formData.get("reportId"));
  const rootCause = str(formData.get("rootCause"), 5000) || null;
  const actionTaken = str(formData.get("actionTaken"), 5000);
  const outcome = formData.get("outcome");
  const measures = parseMeasures(formData.get("measures"));
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);

  if (reportId == null) return fail("ไม่พบเรื่อง");
  if (!actionTaken) return fail("กรุณาระบุการแก้ไขที่หน่วยงานดำเนินการ");
  if (outcome !== "RESOLVED" && outcome !== "UNRESOLVED") return fail("กรุณาระบุผลการแก้ไข");
  const fileError = validateFiles(files);
  if (fileError) return fail(fileError);

  const stored = await saveFiles(files);
  try {
    await prisma.$transaction(async (tx) => {
      const report = await tx.riskReport.findUnique({ where: { id: reportId }, select: { id: true, status: true } });
      if (!report) throw new WorkflowError("ไม่พบเรื่องนี้");
      if (report.status !== "IN_PROGRESS") throw new WorkflowError("สถานะของเรื่องเปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่");
      if (await pendingAction(tx, reportId)) throw new WorkflowError("บันทึกผลการแก้ไขแล้ว รอประเมิน กรุณาโหลดหน้าใหม่");

      const round = (await tx.actionReport.count({ where: { reportId } })) + 1;
      await tx.actionReport.create({
        data: { reportId, round, rootCause, actionTaken, outcome, measures: measures.length ? measures : undefined, createdById: user.id },
      });
      if (stored.length) {
        await tx.attachment.createMany({
          data: stored.map((s) => ({ ...s, reportId, stage: "IN_PROGRESS" as const, uploadedById: user.id })),
        });
      }
      await tx.statusHistory.create({
        data: {
          reportId,
          from: "IN_PROGRESS",
          to: "IN_PROGRESS",
          actorId: user.id,
          note: `บันทึกผลการแก้ไข: ${outcome === "RESOLVED" ? "ยุติได้" : "ยุติไม่ได้"}${measures.length ? ` · มาตรการ ${measures.length} ข้อ` : ""} → รอประเมิน`,
        },
      });
    });
  } catch (e) {
    await removeFiles(stored.map((s) => s.storageKey));
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ---------------- 2. ประเมิน ---------------- */

export type AssessInput = {
  reportId: number;
  likelihood: number;
  impact: number;
  toCommittee: boolean;
  reason?: string;
  closingSummary?: string;
  messageToReporter?: string;
  updateRegister: boolean;
};

export async function assessResult(input: AssessInput): Promise<ActionResult<{ closed: boolean }>> {
  const user = await requireRole("SECRETARY", "ADMIN");
  const reportId = int(input.reportId);
  const { likelihood, impact } = input;
  const toCommittee = input.toCommittee === true;
  const reason = input.reason?.trim().slice(0, 5000) || null;
  const closingSummary = input.closingSummary?.trim().slice(0, 5000) ?? "";
  const messageToReporter = input.messageToReporter?.trim().slice(0, 500) ?? "";

  if (reportId == null) return fail("ไม่พบเรื่อง");
  if (!isScale(likelihood) || !isScale(impact)) return fail("กรุณาประเมินโอกาสเกิดและผลกระทบหลังแก้ไข (1–5)");
  if (!toCommittee && !closingSummary) return fail("กรุณาสรุปผลการดำเนินการเพื่อปิดเรื่อง");

  const settings = await getRiskSettings();
  const score = calcScore(likelihood, impact);

  try {
    await transition(reportId, toCommittee ? "resultCommittee" : "resultClose", user, async (tx, report) => {
      const action = await pendingAction(tx, reportId);
      if (!action) throw new WorkflowError("กรุณาบันทึกผลการแก้ไขของหน่วยงานก่อนประเมิน");
      const outcome = action.outcome;

      const recurrenceCount = await recurrenceFor(tx, {
        riskId: report.riskId,
        report,
        asOf: new Date(),
        windowDays: settings.recurrenceWindowDays,
      });
      const triggers = committeeTriggers({ score, likelihood, impact, recurrenceCount, outcome }, settings);
      const suggested = triggers.length > 0;
      if (toCommittee !== suggested && !reason) {
        throw new WorkflowError(
          suggested
            ? `ระบบเสนอให้เข้าคณะกรรมการ (${triggers.map((t) => TRIGGER_LABEL[t]).join(", ")}) ถ้าจะปิดเรื่องต้องระบุเหตุผล`
            : "ระบบเสนอไม่เข้าคณะกรรมการ ถ้าจะส่งเข้าต้องระบุเหตุผล",
        );
      }

      await tx.riskAssessment.create({
        data: {
          reportId,
          round: action.round,
          stage: "RESIDUAL",
          likelihood,
          impact,
          score,
          level: levelOf(score),
          recurrenceCount,
          triggers,
          needsCommittee: toCommittee,
          systemSuggested: suggested,
          decisionReason: reason,
          assessedById: user.id,
          confirmedById: user.id,
        },
      });

      if (input.updateRegister && report.riskId != null) {
        await tx.riskRegister.update({
          where: { id: report.riskId },
          data: { currentLikelihood: likelihood, currentImpact: impact, currentScore: score, currentLevel: levelOf(score) },
        });
      }

      const assessed = `ประเมินหลังแก้ไข ${likelihood}×${impact}=${score} · เกิดซ้ำ ${recurrenceCount} ครั้ง`;
      const overridden = toCommittee !== suggested ? ` · เปลี่ยนจากที่ระบบเสนอ: ${reason}` : "";

      if (toCommittee) {
        const committee = await usersWithRole(tx, "COMMITTEE");
        await notify(tx, committee, `เรื่องรอเข้าที่ประชุม ${report.code}: ${report.title}`, report.id, user.id);
        return { note: `${assessed} → เข้าคณะกรรมการ${overridden}` };
      }

      await notify(tx, [report.reporterId], `ปิดเรื่อง ${report.code} แล้ว${messageToReporter ? `: ${messageToReporter}` : ""}`, report.id, user.id);
      return {
        note: `${assessed} → ปิดเรื่อง${overridden} · ${closingSummary}`,
        data: { closingSummary, closedAt: new Date() },
      };
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true, closed: !toCommittee };
}
