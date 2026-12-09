import type { Metadata } from "next";
import PageHeader from "@/components/page-header";
import ProfileView from "@/components/profile/profile-view";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "ข้อมูลของฉัน" };

export default async function ProfilePage() {
  const user = await getCurrentUser();
  return (
    <div className="mx-auto max-w-200">
      <PageHeader title="ข้อมูลของฉัน" description="แก้ไขชื่อและเปลี่ยนรหัสผ่าน · อีเมล หน่วยงาน และสิทธิ์ ติดต่อผู้ดูแลระบบ" />
      <ProfileView
        user={{ name: user.name, email: user.email, roles: user.roles, departmentName: user.departmentName }}
      />
    </div>
  );
}
