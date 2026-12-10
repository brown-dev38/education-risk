// ล้างข้อมูลการใช้งาน (ข้อมูลทดสอบ) ออกจาก DB ตาม DATABASE_URL — คงผู้ใช้ ทะเบียนความเสี่ยง และการตั้งค่าข้อมูลพื้นฐานไว้
//   npm run db:clear-data -- --yes
// ลบ: เรื่องที่รายงาน (พร้อมผลแก้ไข ผลประเมิน มติ ส่งต่อ ไฟล์แนบ ประวัติ ผู้รับผิดชอบ ความคิดเห็น) การประชุม/วาระ แจ้งเตือน
//     บันทึกการใช้งานระบบ (audit log) ช่วงทดสอบ
//     ไฟล์ใน storage/attachments ทั้งหมด (ไฟล์แนบ + รายงานการประชุม)
// ทะเบียน: รีเซ็ต "เกิดซ้ำ" ไม่ต้องทำ (คำนวณจากเรื่องที่ผูก) · ประวัติทะเบียนคงไว้ (ลิงก์ไปเรื่องเป็นค่าว่างอัตโนมัติ)
// ควรสำรองก่อนเสมอ (mysqldump) — ลบแล้วกู้คืนไม่ได้
import { readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { createClient } from "../prisma/production-data";

async function main() {
  if (!process.argv.includes("--yes")) {
    console.error("สคริปต์นี้ลบข้อมูลถาวร — สำรองฐานข้อมูลก่อน แล้วรันซ้ำพร้อม --yes");
    process.exit(1);
  }
  const db = createClient();
  try {
    const result = await db.$transaction(
      async (tx) => {
        const notifications = await tx.notification.deleteMany({});
        const agenda = await tx.agendaItem.deleteMany({});
        const decisions = await tx.committeeDecision.deleteMany({});
        const meetings = await tx.committeeMeeting.deleteMany({});
        await tx.riskReport.updateMany({ data: { duplicateOfId: null } });
        const reports = await tx.riskReport.deleteMany({});
        const auditLogs = await tx.auditLog.deleteMany({});
        return { auditLogs: auditLogs.count, reports: reports.count, meetings: meetings.count, decisions: decisions.count, agenda: agenda.count, notifications: notifications.count };
      },
      { timeout: 60_000 },
    );

    const dir = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? "storage", "attachments");
    let files = 0;
    try {
      for (const f of readdirSync(dir)) {
        rmSync(path.join(dir, f), { force: true });
        files++;
      }
    } catch {
      // ยังไม่มีโฟลเดอร์ไฟล์แนบ
    }

    console.log("ล้างข้อมูลแล้ว");
    console.table({ ...result, files });
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
