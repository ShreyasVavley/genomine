import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "GenoMine | Distributed Genomics Association Rule Mining Engine",
  description:
    "Distributed PySpark Apriori & FPGrowth genomic co-mutation and phenotype association mining platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.variable} ${mono.variable} min-h-screen bg-[#0A0A0B] font-sans antialiased text-zinc-100`}>
        {children}
      </body>
    </html>
  );
}
