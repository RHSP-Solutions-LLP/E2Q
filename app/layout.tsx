// WHAT: Defines the outer HTML shell, font, page title, and top navigation bar shared by all pages.
// WHEN: Runs automatically around every page you visit in the app.
// USES: components/Header.tsx, app/globals.css, and Google Fonts (Inter via next/font/google).
// USED BY: Next.js automatically for every route inside app/.

import { Inter } from "next/font/google";
import Header from "@/components/Header";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

// Sets the text shown on the browser tab
export const metadata = { title: "E2Q" };

// Wraps whatever page is currently open inside <html>, <body>, and the shared Header
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <Header />
        {children}
      </body>
    </html>
  );
}