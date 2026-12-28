import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "UniTracker — 40/60 Academic Command Center",
  description: "Active zero-miss command center for weekend & evening university batch programs.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#090D16",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
