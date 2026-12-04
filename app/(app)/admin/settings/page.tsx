import { redirect } from "next/navigation";

// เกณฑ์ความเสี่ยงย้ายไปอยู่ในหน้าตั้งค่าข้อมูลพื้นฐาน
export default function Page() {
  redirect("/admin/options?tab=CRITERIA");
}
