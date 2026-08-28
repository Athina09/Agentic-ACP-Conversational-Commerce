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
  title: "ACP",
  description: "ChatGPT-style shopping chat. Ava remembers every conversation.",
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
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){function u(){try{document.querySelectorAll("[data-next-hide-fouc]").forEach(function(n){n.parentNode&&n.parentNode.removeChild(n)});var b=document.body;if(!b)return;b.style.setProperty("display","block","important");b.style.setProperty("visibility","visible","important");b.style.setProperty("opacity","1","important")}catch(e){}}u();document.addEventListener("DOMContentLoaded",u);setTimeout(u,0);setTimeout(u,250);setTimeout(u,1000);setTimeout(u,3000);})();`,
          }}
        />
        {children}
      </body>
    </html>
  );
}
