import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { prisma } from "@/lib/prisma";

let transporter: Transporter | null | undefined;

/** null = ยังไม่ตั้งค่า SMTP (ระบบแจ้งเตือนในเว็บอย่างเดียว) */
function getTransporter() {
  if (transporter !== undefined) return transporter;
  const host = process.env.SMTP_HOST;
  transporter = host
    ? nodemailer.createTransport({
        host,
        port: Number(process.env.SMTP_PORT ?? 587),
        secure: process.env.SMTP_SECURE === "true",
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      })
    : null;
  return transporter;
}

export function mailEnabled() {
  return getTransporter() != null;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * ส่งอีเมลของการแจ้งเตือนที่ยังไม่ได้ส่ง (เรียกหลัง transaction commit ผ่าน after())
 * จองทีละรายการด้วย updateMany เงื่อนไข emailedAt = null กันส่งซ้ำเมื่อมีหลายคำขอพร้อมกัน
 */
export async function flushEmails(opts: { includeOlder?: boolean } = {}) {
  const t = getTransporter();
  if (!t) return { sent: 0, failed: 0, enabled: false as const };
  const base = (process.env.NEXTAUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const maxAgeMs = (opts.includeOlder ? 7 * 24 : 24) * 60 * 60 * 1000;
  const pending = await prisma.notification.findMany({
    where: { emailedAt: null, createdAt: { gte: new Date(Date.now() - maxAgeMs) } },
    include: { user: { select: { email: true, name: true, active: true } } },
    orderBy: { id: "asc" },
    take: 100,
  });
  let sent = 0;
  let failed = 0;
  for (const n of pending) {
    const claimed = await prisma.notification.updateMany({ where: { id: n.id, emailedAt: null }, data: { emailedAt: new Date() } });
    if (claimed.count !== 1 || !n.user.active) continue;
    const link = n.reportId ? `${base}/reports/${n.reportId}` : `${base}/dashboard`;
    try {
      await t.sendMail({
        from: process.env.MAIL_FROM ?? "Education Risk <no-reply@localhost>",
        to: n.user.email,
        subject: `[Education Risk] ${n.message.slice(0, 120)}`,
        text: `เรียน ${n.user.name}\n\n${n.message}\n\nดูรายละเอียด: ${link}\n\n— ระบบความเสี่ยงด้านการศึกษา คณะแพทยศาสตร์ มหาวิทยาลัยพะเยา`,
        html: `<div style="font-family:sans-serif;color:#243e34"><p>เรียน ${escapeHtml(n.user.name)}</p><p style="font-size:16px">${escapeHtml(n.message)}</p><p><a href="${link}" style="background:#32745b;color:#fff;padding:8px 16px;border-radius:8px;text-decoration:none">ดูรายละเอียด</a></p><p style="color:#6e7d73;font-size:12px">ระบบความเสี่ยงด้านการศึกษา คณะแพทยศาสตร์ มหาวิทยาลัยพะเยา</p></div>`,
      });
      sent++;
    } catch (e) {
      // ส่งไม่สำเร็จ: คืนสถานะให้ลองใหม่ครั้งถัดไป
      failed++;
      console.error("ส่งอีเมลไม่สำเร็จ", n.id, e);
      await prisma.notification.update({ where: { id: n.id }, data: { emailedAt: null } });
    }
  }
  return { sent, failed, enabled: true as const };
}
