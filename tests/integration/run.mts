// Integration test runner
// 1. สร้างฐานข้อมูลชั่วคราว (ชื่อ <ฐานข้อมูลใน .env>_it_<เวลา>) บนเซิร์ฟเวอร์เดียวกับ DATABASE_URL
// 2. prisma migrate deploy
// 3. รัน node:test (ทีละไฟล์) พร้อม mock next/* และ @/lib/auth (ดู setup.ts)
// 4. ลบฐานข้อมูลชั่วคราวทิ้งเสมอ (แม้ test ล้มเหลว) — ไม่แตะฐานข้อมูลจริงใน .env
//
// ใช้: npm run test:integration  [-- tests/integration/reports.test.ts เพื่อรันบางไฟล์]
import "dotenv/config";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import mariadb from "mariadb";

const base = process.env.DATABASE_URL;
if (!base) {
  console.error("ต้องตั้ง DATABASE_URL ใน .env (ใช้ชี้เซิร์ฟเวอร์ MySQL สำหรับสร้างฐานข้อมูลทดสอบชั่วคราว)");
  process.exit(1);
}

const url = new URL(base);
const dbName = `${url.pathname.slice(1).replace(/[^A-Za-z0-9_]/g, "_")}_it_${Date.now()}`;
const testUrl = new URL(base);
testUrl.pathname = `/${dbName}`;

async function admin(sql: string) {
  const conn = await mariadb.createConnection({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    allowPublicKeyRetrieval: true,
  });
  try {
    await conn.query(sql);
  } finally {
    await conn.end();
  }
}

const storage = mkdtempSync(path.join(tmpdir(), "edrisk-it-"));
const env = {
  ...process.env,
  DATABASE_URL: testUrl.toString(),
  STORAGE_DIR: storage,
  NODE_ENV: "test" as const,
  SMTP_HOST: "",
  CRON_SECRET: "it-cron-secret",
};

let code = 1;
// ลบฐานข้อมูลทดสอบที่ค้างจากรอบที่ถูกหยุดกลางคัน (ชื่อ <db>_it_<ตัวเลข> เท่านั้น)
{
  const prefix = dbName.replace(/\d+$/, "");
  const conn = await mariadb.createConnection({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    allowPublicKeyRetrieval: true,
  });
  try {
    const rows: { Database: string }[] = await conn.query("SHOW DATABASES");
    for (const { Database: db } of rows) {
      if (db.startsWith(prefix) && /^\d+$/.test(db.slice(prefix.length))) await conn.query(`DROP DATABASE \`${db}\``);
    }
  } finally {
    await conn.end();
  }
}
await admin(`CREATE DATABASE \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
console.log(`▶ ฐานข้อมูลทดสอบ ${dbName}`);
try {
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  const migrate = spawnSync(npx, ["prisma", "migrate", "deploy"], { env, stdio: ["ignore", "ignore", "inherit"], shell: true });
  if (migrate.status !== 0) throw new Error("prisma migrate deploy ล้มเหลว");

  const files = process.argv.slice(2);
  const run = spawnSync(
    npx,
    [
      "tsx",
      "--conditions=react-server",
      "--experimental-test-module-mocks",
      "--import",
      "./tests/integration/setup.ts",
      "--test",
      "--test-concurrency=1",
      ...(files.length ? files : ["tests/integration/*.test.ts"]),
    ],
    { env, stdio: "inherit", shell: true },
  );
  code = run.status ?? 1;
} catch (e) {
  console.error(e);
} finally {
  await admin(`DROP DATABASE IF EXISTS \`${dbName}\``);
  rmSync(storage, { recursive: true, force: true });
  console.log(`■ ลบฐานข้อมูลทดสอบ ${dbName} แล้ว`);
}
process.exit(code);
