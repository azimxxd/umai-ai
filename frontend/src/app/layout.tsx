import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import "./globals.css";
import AuthGate from "@/components/AuthGate";
import SwRegister from "@/components/SwRegister";

const nunito = Nunito({
  subsets: ["cyrillic", "latin"],
  weight: ["400", "600", "700", "800", "900"],
  variable: "--font-nunito",
});

export const metadata: Metadata = {
  title: "Umai.AI — учимся без барьеров",
  description:
    "Адаптация школьных учебников для детей с особыми образовательными потребностями: дислексия, СДВГ, задержки речи.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Umai.AI",
  },
};

export const viewport: Viewport = {
  themeColor: "#7c3aed",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru" className={nunito.variable}>
      <body
        className="min-h-screen"
        style={{ fontFamily: "var(--font-nunito), system-ui, sans-serif" }}
      >
        <AuthGate>{children}</AuthGate>
        <SwRegister />
      </body>
    </html>
  );
}
