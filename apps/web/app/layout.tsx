import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "Fitness By Mavora — Enterprise Gym Management & POS",
  description: "Multi-tenant commercial gym management, access control, fitness POS, and business intelligence platform.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen w-full antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}