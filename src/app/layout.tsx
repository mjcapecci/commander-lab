import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { FAN_CONTENT_NOTICE } from "@/components/legal";
import { HeaderUserSkeleton } from "@/components/skeletons";
import { ThemeInitScript } from "@/components/theme-init-script";
import { ThemeToggle } from "@/components/theme-toggle";
import { VerifyEmailBanner } from "@/components/verify-email-banner";
import { UserMenu } from "@/components/user-menu";

import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Commander Lab", template: "%s · Commander Lab" },
  description: "Import, analyze and goldfish your Commander decks.",
};

// Per-request CSP nonces mean no static shell: every route renders on demand.
export const instant = false;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection();
  return (
    // Browser extensions add attributes to <html> before React hydrates; only
    // <html> is exempt, so <body> and its children are still checked.
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col font-sans">
        <Suspense>
          <ThemeInitScript />
        </Suspense>
        <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:gap-6">
            <Link href="/" className="font-semibold tracking-tight whitespace-nowrap">
              Commander Lab
            </Link>
            <nav className="flex gap-4 text-muted">
              <Link href="/decks" className="hover:text-foreground">
                My decks
              </Link>
              <Link href="/decks/new" className="hidden hover:text-foreground sm:inline">
                Import
              </Link>
            </nav>
            <div className="ml-auto flex items-center gap-2 sm:gap-3">
              <ThemeToggle />
              <Suspense fallback={<HeaderUserSkeleton />}>
                <UserMenu />
              </Suspense>
            </div>
          </div>
        </header>
        <Suspense>
          <VerifyEmailBanner />
        </Suspense>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-border text-xs text-muted">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6">
            <p>{FAN_CONTENT_NOTICE}</p>
            <p className="flex flex-wrap gap-x-4 gap-y-1">
              <span>
                Card data and images from{" "}
                <a href="https://scryfall.com" className="hover:text-foreground underline underline-offset-2" target="_blank" rel="noreferrer">
                  Scryfall
                </a>
              </span>
              <Link href="/privacy" className="hover:text-foreground">
                Privacy
              </Link>
              <Link href="/terms" className="hover:text-foreground">
                Terms
              </Link>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
