import { timingSafeEqual } from "node:crypto";
import { getApiUser, hasRole } from "@/lib/auth";
import { runScheduledReminders } from "@/lib/reminders";

function matchSecret(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function authorize(req: Request): Promise<"ok" | "unconfigured" | "unauthorized"> {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret) {
    const auth = req.headers.get("authorization");
    const bearer = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : null;
    const headerSecret = req.headers.get("x-cron-secret")?.trim() ?? null;
    if (matchSecret(bearer, secret) || matchSecret(headerSecret, secret)) return "ok";
  }

  const user = await getApiUser();
  if (user && hasRole(user, "ADMIN")) return "ok";

  return secret ? "unauthorized" : "unconfigured";
}

async function handle(req: Request) {
  const auth = await authorize(req);
  if (auth === "unconfigured") {
    return Response.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  }
  if (auth === "unauthorized") {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await runScheduledReminders();
  return Response.json({ ok: true, ...summary }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  return handle(req);
}

export async function GET(req: Request) {
  return handle(req);
}
