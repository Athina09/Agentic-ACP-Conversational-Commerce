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
  title: "ACP Mart — Shop India in chat",
  description:
    "Conversational shopping for India. Ask in everyday English, see GST-inclusive ₹ prices, and pay with UPI or COD.",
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
      >
        {children}
      </body>
    </html>
  );
}
