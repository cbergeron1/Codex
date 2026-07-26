import type { Metadata } from "next";

import "./globals.css";


export const metadata: Metadata = {
  title: "Material Ledger",
  description: "Plan your digital excavations in Runescape Archaeology.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}
