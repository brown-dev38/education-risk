// ข้อมูลตั้งต้น: หน่วยงาน, หมวด, เกณฑ์, ผู้ใช้ตัวอย่างครบทุก role, ทะเบียนความเสี่ยงตัวอย่าง
// รัน: npm run db:seed (รันซ้ำได้ ใช้ upsert)
import "dotenv/config";
import bcrypt from "bcrypt";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient, type Role } from "../lib/generated/prisma/client";
import { DEFAULT_RISK_SETTINGS, SETTING_KEYS, calcScore, levelOf } from "../lib/risk";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("ยังไม่ได้ตั้งค่า DATABASE_URL ใน .env");
const prisma = new PrismaClient({ adapter: new PrismaMariaDb(url.replace(/^mysql:\/\//, "mariadb://")) });

const DEPARTMENTS = [
  { code: "EDU", name: "งานบริการการศึกษา" },
  { code: "EVAL", name: "งานวัดและประเมินผล" },
  { code: "SUR", name: "ภาควิชาศัลยศาสตร์" },
  { code: "MED", name: "ภาควิชาอายุรศาสตร์" },
  { code: "STU", name: "งานกิจการนักศึกษา" },
  { code: "QA", name: "งานประกันคุณภาพการศึกษา" },
];

const CATEGORIES = [
  "หลักสูตรและการจัดการเรียนการสอน",
  "การวัดและประเมินผล",
  "การฝึกปฏิบัติทางคลินิก",
  "สวัสดิภาพและความปลอดภัยของผู้เรียน",
  "สิ่งสนับสนุนการเรียนรู้",
  "อื่น ๆ",
];

const USERS: { email: string; name: string; roles: Role[]; dept?: string }[] = [
  { email: "admin@edrisk.local", name: "ผู้ดูแล ระบบ", roles: ["ADMIN"] },
  { email: "secretary@edrisk.local", name: "เลขานุการ ตัวอย่าง", roles: ["SECRETARY"], dept: "QA" },
  { email: "edu@edrisk.local", name: "เจ้าหน้าที่ งานบริการการศึกษา", roles: ["USER"], dept: "EDU" },
  { email: "eval@edrisk.local", name: "เจ้าหน้าที่ งานวัดผล", roles: ["USER"], dept: "EVAL" },
  { email: "qa@edrisk.local", name: "เจ้าหน้าที่ งานประกันคุณภาพ", roles: ["USER"], dept: "QA" },
  { email: "medicine@edrisk.local", name: "เจ้าหน้าที่ ภาควิชาอายุรศาสตร์", roles: ["USER"], dept: "MED" },
  { email: "student@edrisk.local", name: "เจ้าหน้าที่ งานกิจการนักศึกษา", roles: ["USER"], dept: "STU" },
  { email: "surgery@edrisk.local", name: "กรรมการ ภาควิชาศัลยศาสตร์", roles: ["COMMITTEE"], dept: "SUR" },
  { email: "committee@edrisk.local", name: "กรรมการ ตัวอย่าง", roles: ["COMMITTEE"] },
  { email: "reporter@edrisk.local", name: "อาจารย์ ผู้รายงาน", roles: ["USER"] },
];

const REGISTER = [
  {
    code: "RR-2569-001",
    title: "นักศึกษาได้รับบาดเจ็บจากของมีคมระหว่างฝึกปฏิบัติ",
    description: "เข็ม/ของมีคมทิ่มตำระหว่างฝึกปฏิบัติในหอผู้ป่วยและห้องผ่าตัด",
    category: "สวัสดิภาพและความปลอดภัยของผู้เรียน",
    owner: "SUR",
    likelihood: 3,
    impact: 4,
    controls: "ปฐมนิเทศ universal precaution ก่อนขึ้นวอร์ด, แนวทางรายงาน needle stick",
  },
  {
    code: "RR-2569-002",
    title: "ข้อสอบมีข้อผิดพลาด / เฉลยผิด",
    description: "ข้อสอบหรือเฉลยไม่ถูกต้อง ทำให้ต้องปรับคะแนนหรือสอบใหม่",
    category: "การวัดและประเมินผล",
    owner: "EVAL",
    likelihood: 3,
    impact: 3,
    controls: "ทบทวนข้อสอบโดยคณะกรรมการก่อนใช้, วิเคราะห์ข้อสอบหลังสอบ",
  },
  {
    code: "RR-2569-003",
    title: "ตารางเรียน/ฝึกปฏิบัติชนกัน",
    description: "ตารางหมุนเวียนชนกับตารางสอบหรือกิจกรรมบังคับ",
    category: "หลักสูตรและการจัดการเรียนการสอน",
    owner: "EDU",
    likelihood: 2,
    impact: 2,
    controls: null,
  },
];

async function main() {
  const password = process.env.SEED_PASSWORD ?? "changeme123";
  const passwordHash = await bcrypt.hash(password, 10);

  const deptId = new Map<string, number>();
  for (const [i, d] of DEPARTMENTS.entries()) {
    const row = await prisma.department.upsert({ where: { code: d.code }, update: { name: d.name }, create: { ...d, sortOrder: i + 1 } });
    deptId.set(d.code, row.id);
  }

  const catId = new Map<string, number>();
  for (const [i, name] of CATEGORIES.entries()) {
    const existing = await prisma.riskCategory.findFirst({ where: { name } });
    const row = existing ?? (await prisma.riskCategory.create({ data: { name, sortOrder: i + 1 } }));
    catId.set(name, row.id);
  }

  for (const [field, key] of Object.entries(SETTING_KEYS)) {
    const value = String(DEFAULT_RISK_SETTINGS[field as keyof typeof SETTING_KEYS]);
    await prisma.setting.upsert({ where: { key }, update: {}, create: { key, value } });
  }

  for (const u of USERS) {
    const departmentId = u.dept ? deptId.get(u.dept)! : null;
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, departmentId, passwordHash }, // บัญชีตัวอย่าง: รีเซ็ตรหัสผ่านตาม SEED_PASSWORD ทุกครั้งที่ seed
      create: { email: u.email, name: u.name, passwordHash, departmentId },
    });
    await prisma.userRole.deleteMany({ where: { userId: user.id } });
    await prisma.userRole.createMany({ data: u.roles.map((role) => ({ userId: user.id, role })) });
  }

  for (const r of REGISTER) {
    const score = calcScore(r.likelihood, r.impact);
    const data = {
      title: r.title,
      description: r.description,
      categoryId: catId.get(r.category)!,
      ownerDepartmentId: deptId.get(r.owner)!,
      currentLikelihood: r.likelihood,
      currentImpact: r.impact,
      currentScore: score,
      currentLevel: levelOf(score),
      controls: r.controls,
    };
    await prisma.riskRegister.upsert({ where: { code: r.code }, update: data, create: { code: r.code, ...data } });
  }

  console.log(`seed เสร็จ: ผู้ใช้ ${USERS.length} คน (รหัสผ่าน: ${process.env.SEED_PASSWORD ? "ตาม SEED_PASSWORD" : password})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
