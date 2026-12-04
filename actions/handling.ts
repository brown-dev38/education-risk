"use server";

// เลขานุการบันทึกผลการแก้ไขแทนหน่วยงาน + ประเมินหลังแก้ไข + ตัดสินใจ (ปิดเรื่อง / เข้าคณะกรรมการ) ในขั้นเดียว

import { revalidatePath } from "next/cache";
import { fail, int, str, type ActionResult } from "@/lib/action-result";
import { requireRole } from "@/lib/auth";
import { notify, usersWithRole } from "@/lib/notify";
import { recurrenceFor } from "@/lib/recurrence";
import { calcScore, committeeTriggers, isScale, levelOf, TRIGGER_LABEL } from "@/lib/risk";
import { getRiskSettings } from "@/lib/settings";
import { removeFiles, saveFiles, validateFiles } from "@/lib/storage";
import { errorMessage, transition, WorkflowError } from "@/lib/workflow-server";

export async function recordResult(formData: FormData): Promise<ActionResult<{ closed: boolean }>> {
  const user = await requireRole("SECRETARY", "ADMIN");

  const reportId = int(formData.get("reportId"));
  const rootCause = str(formData.get("rootCause"), 5000) || null;
  const actionTaken = str(formData.get("actionTaken"), 5000);
  const outcome = formData.get("outcome");
  const likelihood = int(formData.get("likelihood"));
  const impact = int(formData.get("impact"));
  const toCommittee = formData.get("toCommittee") === "true";
  const reason = str(formData.get("reason"), 5000) || null;
  const closingSummary = str(formData.get("closingSummary"), 5000);
  const messageToReporter = str(formData.get("messageToReporter"), 500);
  const updateRegister = formData.get("updateRegister") === "true";
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);

  if (reportId == null) return fail("ไม่พบเรื่อง");
  if (!actionTaken) return fail("กรุณาระบุการแก้ไขที่หน่วยงานดำเนินการ");
  if (outcome !== "RESOLVED" && outcome !== "UNRESOLVED") return fail("กรุณาระบุผลการแก้ไข");
  if (!isScale(likelihood) || !isScale(impact)) return fail("กรุณาประเมินโอกาสเกิดและผลกระทบหลังแก้ไข (1–5)");
  if (!toCommittee && !closingSummary) return fail("กรุณาสรุปผลการดำเนินการเพื่อปิดเรื่อง");
  const fileError = validateFiles(files);
  if (fileError) return fail(fileError);

  const settings = await getRiskSettings();
  const score = calcScore(likelihood, impact);
  const stored = await saveFiles(files);

  try {
    await transition(reportId, toCommittee ? "resultCommittee" : "resultClose", user, async (tx, report) => {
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

      const round = (await tx.actionReport.count({ where: { reportId } })) + 1;
      await tx.actionReport.create({ data: { reportId, round, rootCause, actionTaken, outcome, createdById: user.id } });
      if (stored.length) {
        await tx.attachment.createMany({
          data: stored.map((s) => ({ ...s, reportId, stage: "IN_PROGRESS" as const, uploadedById: user.id })),
        });
      }
      await tx.riskAssessment.create({
        data: {
          reportId,
          round,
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

      if (updateRegister && report.riskId != null) {
        await tx.riskRegister.update({
          where: { id: report.riskId },
          data: { currentLikelihood: likelihood, currentImpact: impact, currentScore: score, currentLevel: levelOf(score) },
        });
      }

      const assessed = `ผลแก้ไข: ${outcome === "RESOLVED" ? "ยุติได้" : "ยุติไม่ได้"} · ประเมินหลังแก้ไข ${likelihood}×${impact}=${score} · เกิดซ้ำ ${recurrenceCount} ครั้ง`;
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
    await removeFiles(stored.map((s) => s.storageKey));
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true, closed: !toCommittee };
}
