import type { Metadata } from "next";
import "./globals.css";
import "@pollar/react/styles.css";

export const metadata: Metadata = {
  title: "ClearGuard",
  description: "A Solana checkout with a payment policy preflight, powered by Pollar",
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
