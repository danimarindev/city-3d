import type { Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import "./projects.css";

export const viewport: Viewport = { viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={GeistSans.className}>{children}</body>
    </html>
  );
}
