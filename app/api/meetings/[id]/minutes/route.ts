import { seesAllReports } from "@/lib/access";
import { getApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readStoredFile } from "@/lib/storage";

/** ดาวน์โหลดรายงานการประชุม: ADMIN / SECRETARY / COMMITTEE */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getApiUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (!seesAllReports(user)) return new Response("Forbidden", { status: 403 });

  const id = Number((await ctx.params).id);
  const meeting = Number.isInteger(id) ? await prisma.committeeMeeting.findUnique({ where: { id } }) : null;
  if (!meeting?.minutesKey) return new Response("Not found", { status: 404 });

  let body: Buffer;
  try {
    body = await readStoredFile(meeting.minutesKey);
  } catch {
    return new Response("File missing", { status: 404 });
  }
  const inline = meeting.minutesMimeType === "application/pdf";
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": meeting.minutesMimeType ?? "application/octet-stream",
      "Content-Length": String(body.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(meeting.minutesFileName ?? "minutes")}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
