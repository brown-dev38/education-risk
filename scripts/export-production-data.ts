// ส่งออกข้อมูลที่จะใช้ตั้งต้น production จาก DB ตาม DATABASE_URL ใน .env
//   npm run db:export-production
// ได้ไฟล์ prisma/seed-data/production.json (อยู่ใน .gitignore: มีอีเมลและ hash รหัสผ่านของผู้ใช้ — ห้าม commit / ส่งต่อทางช่องทางที่ไม่ปลอดภัย)
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient, DATA_FILE, readProductionData } from "../prisma/production-data";

async function main() {
  const db = createClient();
  try {
    const data = await readProductionData(db);
    mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
    console.log(`ส่งออกแล้ว → ${DATA_FILE}`);
    console.table({
      หน่วยงาน: data.departments.length,
      ผู้ใช้: data.users.length,
      ข้อมูลพื้นฐาน: data.lookupOptions.length,
      หมวด: data.categories.length,
      ประเด็นย่อย: data.topics.length,
      ทะเบียนความเสี่ยง: data.register.length,
      ประวัติทะเบียน: data.registerHistory.length,
      การตั้งค่า: data.settings.length,
    });
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
