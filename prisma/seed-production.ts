// ตั้งต้นฐานข้อมูล production ครั้งแรก จากไฟล์ prisma/seed-data/production.json
//   1. (เครื่องพัฒนา) npm run db:export-production
//   2. คัดลอก prisma/seed-data/production.json ไปที่ server (ช่องทางที่ปลอดภัย)
//   3. (server) npx prisma migrate deploy && npm run db:seed-production
//
// นำเข้าเฉพาะเมื่อฐานข้อมูลยังว่าง (ไม่มีผู้ใช้) — กันทับข้อมูลจริง
// คง id เดิมทุกตาราง เพื่อให้ความสัมพันธ์ (หน่วยงาน ↔ ผู้ใช้ ↔ หมวด ↔ ทะเบียน) ตรงกัน
import { existsSync, readFileSync } from "node:fs";
import { createClient, DATA_FILE, DATA_VERSION, reviveDates, type ProductionData } from "./production-data";

async function main() {
  if (!existsSync(DATA_FILE)) {
    throw new Error(`ไม่พบ ${DATA_FILE} — รัน npm run db:export-production ที่เครื่องพัฒนาแล้วคัดลอกไฟล์มาก่อน`);
  }
  const data = JSON.parse(readFileSync(DATA_FILE, "utf8")) as ProductionData;
  if (data.version !== DATA_VERSION) throw new Error(`ไฟล์ข้อมูลเวอร์ชัน ${data.version} ไม่ตรงกับที่รองรับ (${DATA_VERSION})`);

  const db = createClient();
  try {
    const [existing, reports] = await Promise.all([db.user.count(), db.riskReport.count()]);
    if (existing > 0 || reports > 0) {
      throw new Error(`ฐานข้อมูลมีข้อมูลอยู่แล้ว (ผู้ใช้ ${existing} · เรื่อง ${reports}) — seed-production ใช้กับฐานข้อมูลว่างเท่านั้น (ไม่ทับข้อมูลเดิม)`);
    }

    await db.$transaction(
      async (tx) => {
        // migration บางตัวใส่ค่าตั้งต้น (ข้อมูลพื้นฐาน เกณฑ์) ไว้แล้ว: ล้างก่อน แล้วใช้ค่าจากไฟล์แทน
        await tx.riskRegisterHistory.deleteMany({});
        await tx.riskRegister.deleteMany({});
        await tx.categoryTopic.deleteMany({});
        await tx.riskCategory.deleteMany({});
        await tx.lookupOption.deleteMany({});
        await tx.department.deleteMany({});
        await tx.setting.deleteMany({});

        await tx.department.createMany({ data: data.departments });
        await tx.user.createMany({ data: reviveDates(data.users, ["createdAt", "updatedAt"]) });
        await tx.userRole.createMany({ data: data.userRoles });
        await tx.lookupOption.createMany({ data: data.lookupOptions });
        await tx.riskCategory.createMany({ data: data.categories });
        await tx.categoryTopic.createMany({ data: data.topics });
        await tx.riskRegister.createMany({ data: reviveDates(data.register, ["reviewDueAt", "reviewedAt", "createdAt", "updatedAt"]) });
        await tx.riskRegisterHistory.createMany({ data: reviveDates(data.registerHistory, ["createdAt"]) });
        await tx.setting.createMany({ data: data.settings });
      },
      { timeout: 60_000 },
    );

    console.log(`นำเข้าข้อมูลตั้งต้นแล้ว (ส่งออกเมื่อ ${data.exportedAt})`);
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
    console.log("ผู้ใช้เข้าสู่ระบบด้วยรหัสผ่านเดิมจากเครื่องพัฒนา — แนะนำให้ทุกคนเปลี่ยนรหัสผ่านหลังขึ้นระบบ");
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
