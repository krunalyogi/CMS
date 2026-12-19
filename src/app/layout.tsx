import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { site } from "@/config";
import { THEME_SCRIPT } from "@/lib/theme-script";
import { RegisterSw } from "@/components/shell/register-sw";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: `${site.product} - College management`, template: `%s - ${site.product}` },
  description: site.tagline,
  appleWebApp: { capable: true, title: site.product, statusBarStyle: "default" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#6558ee" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body className="min-h-full">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:shadow-card">Skip to content</a>
        {children}
        <RegisterSw />
      </body>
    </html>
  );
}
