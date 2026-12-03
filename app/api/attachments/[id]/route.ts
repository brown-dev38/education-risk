import { reportScope } from "@/lib/access";
import { getApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readStoredFile } from "@/lib/storage";

/** ดาวน์โหลดไฟล์แนบ: ต้องเห็นเรื่องนั้นได้เท่านั้น */
export async function GET(_req: Request, ctx: RouteContext<"/api/attachments/[id]">) {
  const user = await getApiUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });

  const file = await prisma.attachment.findFirst({
    where: { id, report: reportScope(user) },
  });
  if (!file) return new Response("Not found", { status: 404 });

  let body: Buffer;
  try {
    body = await readStoredFile(file.storageKey);
  } catch {
    return new Response("File missing", { status: 404 });
  }

  const inline = file.mimeType.startsWith("image/") || file.mimeType === "application/pdf";
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(body.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
