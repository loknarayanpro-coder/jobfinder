import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AI Job Hunter — Reimagine Job Hunting",
  description:
    "Discover real jobs across permitted APIs, evaluate compatibility transparently, tailor verified resumes, generate cover letters, and track applications with ethical automation.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} min-h-[100dvh] bg-white font-sans text-[#111214] antialiased selection:bg-emerald-200 selection:text-[#0e1013]`}
      >
        {children}
      </body>
    </html>
  );
}
