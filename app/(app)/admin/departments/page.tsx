import { redirect } from "next/navigation";

// จัดการหน่วยงานย้ายไปอยู่ในหน้าตั้งค่าข้อมูลพื้นฐาน
export default function Page() {
  redirect("/admin/options?tab=DEPARTMENT");
}
