import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "BriefReady: an honest brief from a vague project request",
  description:
    "Paste a project request and get a draft brief that keeps confirmed requirements (with exact quotes) apart from unclear wording and missing decisions.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-neutral-950 text-slate-900">{children}</body>
    </html>
  );
}
