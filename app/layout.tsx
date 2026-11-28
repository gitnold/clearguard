import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClearGuard",
  description: "Guarded wallet with an on-chain Policy Vault",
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
