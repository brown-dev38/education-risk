import type { Metadata } from "next";
import { IBM_Plex_Sans_Thai, Inter } from "next/font/google";
import AntdRegistry from "./antd-registry";
import Providers from "./providers";
import "./globals.css";

// Inter สำหรับอักษรละตินและตัวเลข, IBM Plex Sans Thai สำหรับอักษรไทย (เบราว์เซอร์เลือกตามตัวอักษร)
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const plexThai = IBM_Plex_Sans_Thai({
  variable: "--font-thai",
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: {
    template: "%s | Education Risk",
    default: "Education Risk",
  },
  description: "ระบบความเสี่ยงด้านการศึกษา คณะแพทยศาสตร์ มหาวิทยาลัยพะเยา",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className={`${inter.variable} ${plexThai.variable} h-full antialiased`}>
      <body className="min-h-full">
        <AntdRegistry>
          <Providers>{children}</Providers>
        </AntdRegistry>
      </body>
    </html>
  );
}
