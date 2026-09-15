import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "Ava · Your personal shopping assistant",
  description: "Find products for your needs and budget, compare options, and organise your shopping with Ava.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-IN">
      <body
        className={`${geistSans.className} ${geistSans.variable} ${geistMono.variable} min-h-dvh bg-background antialiased`}
        style={{ display: "block" }}
      >
        {children}
      </body>
    </html>
  );
}
