import PageSkeleton from "@/components/page-skeleton";

/**
 * Suspense boundary ของ segment นี้: หน้าอ่าน session (cookies) ตอน request
 * ถ้าไม่มี boundary ใต้ layout ที่ใช้ร่วมกัน การเปลี่ยนหน้าแบบ client จะรอ server และ Next 16 เตือนใน dev
 */
export default function Loading() {
  return <PageSkeleton />;
}
