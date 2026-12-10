import "server-only";
import bcrypt from "bcrypt";
import type { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { hit, isLimited, reset } from "@/lib/rate-limit";
import type { Role } from "@/lib/workflow";

// กันเดารหัสผ่าน: ผิดเกินจำนวนในช่วง 15 นาที → ปฏิเสธการเข้าสู่ระบบจนหมดช่วง (แม้รหัสถูก)
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_EMAIL = 10;
const MAX_FAILS_PER_IP = 50;

function clientIp(headers: Record<string, unknown> | undefined) {
  const xff = headers?.["x-forwarded-for"];
  const first = (Array.isArray(xff) ? xff[0] : typeof xff === "string" ? xff : "").split(",")[0]?.trim();
  const real = headers?.["x-real-ip"];
  return first || (typeof real === "string" ? real : "") || "unknown";
}

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    CredentialsProvider({
      name: "อีเมลและรหัสผ่าน",
      credentials: {
        email: { label: "อีเมล", type: "email" },
        password: { label: "รหัสผ่าน", type: "password" },
      },
      async authorize(credentials, req) {
        const email = credentials?.email?.trim().toLowerCase().slice(0, 191);
        const password = credentials?.password?.slice(0, 200);
        if (!email || !password) return null;

        const ip = clientIp(req?.headers as Record<string, unknown> | undefined);
        const emailKey = `login:email:${email}`;
        const ipKey = `login:ip:${ip}`;
        const auditIp = ip === "unknown" ? null : ip;
        if (isLimited(emailKey, MAX_FAILS_PER_EMAIL) || isLimited(ipKey, MAX_FAILS_PER_IP)) {
          // บันทึกครั้งเดียวต่อช่วงเวลา กัน log ท่วมเมื่อถูกยิงซ้ำ
          const noted = `audit:limited:${email}:${ip}`;
          if (!isLimited(noted, 1)) {
            hit(noted, LOGIN_WINDOW_MS);
            await audit({ action: "auth.rate_limited", actorName: email, ip: auditIp, summary: `ระงับการเข้าสู่ระบบของ ${email} ชั่วคราว (ผิดเกินจำนวนครั้งใน 15 นาที)` });
          }
          throw new Error("RATE_LIMITED");
        }
        const failed = async (reason: string, actor?: { id: number; name: string }) => {
          hit(emailKey, LOGIN_WINDOW_MS);
          hit(ipKey, LOGIN_WINDOW_MS);
          await audit({ action: "auth.login_failed", actor, actorName: email, ip: auditIp, summary: `เข้าสู่ระบบไม่สำเร็จ: ${reason}` });
          return null;
        };

        const user = await prisma.user.findUnique({
          where: { email },
          include: { roles: true, department: true },
        });
        if (!user) return failed("ไม่พบบัญชีนี้");
        if (!user.active) return failed("บัญชีถูกปิดใช้งาน", user);
        if (!(await bcrypt.compare(password, user.passwordHash))) return failed("รหัสผ่านไม่ถูกต้อง", user);
        reset(emailKey);
        await audit({ action: "auth.login", actor: user, ip: auditIp, summary: `${user.name} เข้าสู่ระบบ` });

        return {
          id: String(user.id),
          name: user.name,
          email: user.email,
          roles: user.roles.map((r) => r.role),
          departmentId: user.departmentId,
          departmentName: user.department?.name ?? null,
        };
      },
    }),
  ],
  events: {
    async signOut({ token }) {
      const id = token?.uid;
      if (id) await audit({ action: "auth.logout", actor: { id, name: token.name ?? "" }, summary: `${token.name ?? "ผู้ใช้"} ออกจากระบบ` });
    },
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.uid = Number(user.id);
        token.roles = user.roles;
        token.departmentId = user.departmentId;
        token.departmentName = user.departmentName;
      }
      return token;
    },
    async session({ session, token }) {
      session.user = {
        id: token.uid,
        name: token.name ?? "",
        email: token.email ?? "",
        roles: token.roles ?? [],
        departmentId: token.departmentId ?? null,
        departmentName: token.departmentName ?? null,
      };
      return session;
    },
  },
};

export type CurrentUser = {
  id: number;
  name: string;
  email: string;
  roles: Role[];
  departmentId: number | null;
  departmentName: string | null;
};

/** ผู้ใช้ปัจจุบัน หรือ redirect ไปหน้า login (ใช้ใน Server Component / Server Action) */
export async function getCurrentUser(): Promise<CurrentUser> {
  // รอคำขอจริงก่อน: next-auth อ่านเวลาปัจจุบัน (new Date) หลังอ่าน cookie ซึ่ง cacheComponents ห้ามระหว่าง prerender / runtime prefetch
  await connection();
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const fresh = await loadUser(session.user.id);
  if (!fresh) redirect("/login?disabled=1");
  return fresh;
}

/** สำหรับ Route Handler: ผู้ใช้ปัจจุบัน (หรือ null) */
export async function getApiUser(): Promise<CurrentUser | null> {
  await connection();
  const session = await getServerSession(authOptions);
  return session?.user?.id ? loadUser(session.user.id) : null;
}

/** อ่าน role/หน่วยงานล่าสุดจากฐานข้อมูล: ADMIN เปลี่ยนสิทธิ์หรือปิดบัญชีแล้วมีผลทันที ไม่ต้องรอ session หมดอายุ */
async function loadUser(id: number): Promise<CurrentUser | null> {
  const u = await prisma.user.findUnique({ where: { id }, include: { roles: true, department: true } });
  if (!u || !u.active) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    roles: u.roles.map((r) => r.role),
    departmentId: u.departmentId,
    departmentName: u.department?.name ?? null,
  };
}

export function hasRole(user: { roles: Role[] }, ...roles: Role[]) {
  return roles.some((r) => user.roles.includes(r));
}

/** ต้องมีอย่างน้อยหนึ่ง role ไม่งั้นโยน error (ใช้ตรวจสิทธิ์ใน Server Action ทุกครั้ง) */
export async function requireRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!hasRole(user, ...roles)) throw new Error("ไม่มีสิทธิ์ดำเนินการ");
  return user;
}
