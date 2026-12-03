import type { Role } from "@/lib/workflow";

declare module "next-auth" {
  interface Session {
    user: {
      id: number;
      name: string;
      email: string;
      roles: Role[];
      departmentId: number | null;
      departmentName: string | null;
    };
  }
  interface User {
    id: string;
    name: string;
    email: string;
    roles: Role[];
    departmentId: number | null;
    departmentName: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    uid: number;
    roles: Role[];
    departmentId: number | null;
    departmentName: string | null;
  }
}
