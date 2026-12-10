import "server-only";
import { existsSync } from "node:fs";
import puppeteer, { type Browser } from "puppeteer-core";

/**
 * สร้าง PDF จากหน้าพิมพ์ของระบบเอง (/export/...) ด้วย Chrome/Edge แบบ headless
 * ใช้ฟอนต์ไทยของเว็บ จึงแสดงสระ/วรรณยุกต์ถูกต้อง และข้อความในไฟล์ยังค้นหา/คัดลอกได้
 *
 * ตำแหน่งเบราว์เซอร์: ตั้ง PDF_BROWSER_PATH ใน .env ได้ ถ้าไม่ตั้งจะหา Chrome / Edge / Chromium ในตำแหน่งมาตรฐาน
 */
const CANDIDATES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
];

export class PdfUnavailableError extends Error {}

function browserPath() {
  const configured = process.env.PDF_BROWSER_PATH?.trim();
  if (configured) {
    if (!existsSync(configured)) throw new PdfUnavailableError(`ไม่พบเบราว์เซอร์ที่ PDF_BROWSER_PATH (${configured})`);
    return configured;
  }
  const found = CANDIDATES.find((p) => existsSync(p));
  if (!found) throw new PdfUnavailableError("ไม่พบ Chrome / Edge / Chromium บนเครื่องเซิร์ฟเวอร์ (ตั้งค่า PDF_BROWSER_PATH)");
  return found;
}

// เปิดเบราว์เซอร์ครั้งเดียวแล้วใช้ซ้ำ (เปิดใหม่ต่อคำขอช้าเกินไป)
let browser: Promise<Browser> | null = null;

function getBrowser() {
  if (!browser) {
    browser = puppeteer
      .launch({
        executablePath: browserPath(),
        headless: true,
        args: process.platform === "linux" ? ["--no-sandbox", "--disable-dev-shm-usage"] : [],
      })
      .then((b) => {
        b.on("disconnected", () => (browser = null));
        return b;
      })
      .catch((e) => {
        browser = null;
        throw e;
      });
  }
  return browser;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * เปิดหน้า path (ในระบบเดียวกัน) ด้วย cookie ของผู้ใช้ที่ขอ แล้วพิมพ์เป็น PDF
 * ขนาดกระดาษ/แนวกระดาษมาจาก @page ใน CSS ของหน้านั้น · ท้ายกระดาษมีป้ายกำกับ + เลขหน้า
 */
export async function renderPdf(opts: { origin: string; path: string; cookie: string; footer: string }): Promise<Uint8Array> {
  const page = await (await getBrowser()).newPage();
  try {
    await page.setExtraHTTPHeaders({ cookie: opts.cookie });
    // โหลดได้เฉพาะไฟล์จากระบบเอง (ส่ง cookie ไปที่อื่นไม่ได้)
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      const url = req.url();
      if (url.startsWith(opts.origin + "/") || url.startsWith("data:")) void req.continue();
      else void req.abort();
    });
    // หน้าพิมพ์เรียกหน้าต่างพิมพ์อัตโนมัติ: ปิดไว้ตอนสร้างไฟล์
    await page.evaluateOnNewDocument(() => {
      window.print = () => {};
      document.documentElement.dataset.pdf = "1";
    });

    const res = await page.goto(opts.origin + opts.path, { waitUntil: "networkidle0", timeout: 60_000 });
    if (!res || !res.ok() || new URL(page.url()).pathname !== new URL(opts.origin + opts.path).pathname) {
      throw new Error(`เปิดหน้ารายงานไม่สำเร็จ (${res?.status() ?? "no response"} ${page.url()})`);
    }
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    return await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: "<div></div>",
      footerTemplate: `<div style="width:100%;padding:0 12mm;font-size:8px;color:#6b7b74;display:flex;justify-content:space-between;font-family:sans-serif">
        <span>${esc(opts.footer)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    });
  } finally {
    await page.close().catch(() => {});
  }
}

/**
 * origin ที่เซิร์ฟเวอร์ใช้เปิดหน้าตัวเอง
 * - PDF_RENDER_ORIGIN ถ้าตั้งไว้
 * - production: http://127.0.0.1:PORT เสมอ ไม่ใช้ Host header ของคำขอ (กันผู้ใช้ปลอม Host ให้เซิร์ฟเวอร์ไปเปิดเครื่องอื่น)
 * - dev: origin ของคำขอ
 */
export function renderOrigin(req: Request) {
  const configured = process.env.PDF_RENDER_ORIGIN?.trim();
  if (configured) return configured.replace(/\/$/, "");
  if (process.env.NODE_ENV === "production") return `http://127.0.0.1:${process.env.PORT || 3000}`;
  return new URL(req.url).origin;
}

export function pdfResponse(pdf: Uint8Array, filename: string) {
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    },
  });
}
