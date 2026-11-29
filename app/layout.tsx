import type { Metadata } from "next";
import "./globals.css";
import "@pollar/react/styles.css";

export const metadata: Metadata = {
  title: "ClearGuard",
  description: "ClearGuard checks who you are paying and how much before your money moves.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
