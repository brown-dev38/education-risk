import { getToken } from "next-auth/jwt";
import { NextResponse, type NextRequest } from "next/server";
import type { Role } from "@/lib/workflow";

/**
 * ด่านแรก (optimistic): ยังไม่ login → /login, เข้าหน้า /admin โดยไม่ใช่ ADMIN → /dashboard
 * การตรวจสิทธิ์จริงอยู่ใน Server Component / Server Action ทุกจุด (docs/DESIGN.md ข้อ 8)
 */
export async function proxy(request: NextRequest) {
  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
  const { pathname, search } = request.nextUrl;

  if (!token) {
    const url = new URL("/login", request.url);
    url.searchParams.set("callbackUrl", pathname + search);
    return NextResponse.redirect(url);
  }

  const roles = (token.roles ?? []) as Role[];
  if (pathname.startsWith("/admin") && !roles.includes("ADMIN")) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  // ทุกหน้า ยกเว้น login, api/auth, api/cron (ตรวจ secret เอง), ไฟล์ static
  matcher: ["/((?!login|api/auth|api/cron|_next/static|_next/image|favicon.ico|icon.png|logo.png).*)"],
};
