import "server-only";
import bcrypt from "bcrypt";
import type { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import type { Role } from "@/lib/workflow";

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
      async authorize(credentials) {
        const email = credentials?.email?.trim().toLowerCase();
        const password = credentials?.password;
        if (!email || !password) return null;

        const user = await prisma.user.findUnique({
          where: { email },
          include: { roles: true, department: true },
        });
        if (!user || !user.active) return null;
        if (!(await bcrypt.compare(password, user.passwordHash))) return null;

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
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const fresh = await loadUser(session.user.id);
  if (!fresh) redirect("/login?disabled=1");
  return fresh;
}

/** สำหรับ Route Handler: ผู้ใช้ปัจจุบัน (หรือ null) */
export async function getApiUser(): Promise<CurrentUser | null> {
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
