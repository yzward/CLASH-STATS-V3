import React from 'react';
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Clash Stats Pro",
  description: "Tournament Manager",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
