import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Keep the key in sync with THEME_KEY in components/ThemeToggle.tsx. Dark is the default.
const THEME_SCRIPT = `try{if(localStorage.getItem("briefready:v1:theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`;

// Keep the key in sync with INTRO_KEY in components/Intro.tsx.
const INTRO_SCRIPT = `try{if(sessionStorage.getItem("briefready:intro-seen")||matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.dataset.intro="skip"}catch(e){document.documentElement.dataset.intro="skip"}`;

const TITLE = "BriefReady: an honest brief from a vague project request";
const DESCRIPTION =
  "Paste a project request and get a draft brief that keeps confirmed requirements (with exact quotes) apart from unclear wording and missing decisions.";

export const metadata: Metadata = {
  metadataBase: new URL("https://brief-ready-three.vercel.app"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", siteName: "BriefReady", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // data-intro and data-theme are set by the inline scripts before hydration, hence suppressHydrationWarning.
    <html lang="en" className={`${geistSans.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Decide before first paint whether the intro plays, so it never flashes. */}
        <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
        {/* Apply the saved theme before first paint, so the page never flashes the other one. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col bg-neutral-950 text-slate-900">{children}</body>
    </html>
  );
}
