import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";

import { UserMenu } from "@/components/user-menu";

import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Commander Lab", template: "%s · Commander Lab" },
  description: "Import, analyze and goldfish your Commander decks.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // Browser extensions add attributes to <html> before React hydrates; only
    // <html> is exempt, so <body> and its children are still checked.
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col font-sans">
        <header className="border-b border-border bg-surface">
          <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4">
            <Link href="/" className="font-semibold tracking-tight">
              Commander Lab
            </Link>
            <nav className="flex gap-4 text-sm text-muted">
              <Link href="/decks" className="hover:text-foreground">
                My decks
              </Link>
              <Link href="/decks/new" className="hover:text-foreground">
                Import
              </Link>
            </nav>
            <div className="ml-auto">
              <Suspense fallback={<div className="h-8 w-20" />}>
                <UserMenu />
              </Suspense>
            </div>
          </div>
        </header>
        <main className="flex-1">{children}</main>
      </body>
    </html>
  );
}
