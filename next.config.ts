import type { NextConfig } from "next";

// ไฟล์แนบสูงสุด 5 ไฟล์ × 10 MB + overhead ของ multipart
const UPLOAD_LIMIT = "55mb";

// header ความปลอดภัยพื้นฐานทุกหน้า (HSTS มีผลเฉพาะเมื่อเปิดผ่าน https)
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: SECURITY_HEADERS }];
  },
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
