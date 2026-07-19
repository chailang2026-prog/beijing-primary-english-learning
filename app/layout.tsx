import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "词芽｜北京版小学英语单词学习",
  description: "适合小学1–6年级的北京版英语词汇学习页：词库、默写、朗读、计划与打卡。",
  applicationName: "词芽",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "词芽" },
  formatDetection: { telephone: false },
  icons: { icon: "/favicon.svg", apple: "/favicon.svg" },
  openGraph: { title: "词芽｜每天一点，单词发芽", description: "北京版小学英语移动学习页", images: ["/og.png"] },
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, maximumScale: 5, viewportFit: "cover",
  themeColor: "#f3f8f6",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}

