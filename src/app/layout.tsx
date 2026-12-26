import type { Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { Analytics } from "@/components/analytics";
import { GTM_ID } from "@/lib/track";
import "./consent.css";
import "./projects.css";

export const viewport: Viewport = { viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={GeistSans.className}>{children}{GTM_ID && <Analytics />}</body>
    </html>
  );
}
