import type { NextConfig } from "next";

// ไฟล์แนบสูงสุด 5 ไฟล์ × 10 MB + overhead ของ multipart
const UPLOAD_LIMIT = "55mb";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
    serverActions: { bodySizeLimit: UPLOAD_LIMIT },
    proxyClientMaxBodySize: UPLOAD_LIMIT,
    // ทุกหน้าเป็นข้อมูลเฉพาะผู้ใช้ (อ่าน session ทุกครั้ง) จึงไม่ต้องให้ dev ตรวจ "instant navigation" ทุกหน้าโดยอัตโนมัติ
    // การเปลี่ยนหน้ามี loading.tsx เป็น Suspense boundary แสดงโครงหน้าทันทีอยู่แล้ว
    // ถ้าต้องการตรวจบางหน้า ให้ export const instant = true ในหน้านั้น
    instantInsights: { validationLevel: "manual-warning" },
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
