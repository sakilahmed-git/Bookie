import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import Shell from "@/components/Shell";

export const metadata: Metadata = {
  title: { default: "Bookie — Learn from your own documents", template: "%s · Bookie" },
  description: "Upload your documents and get grounded study notes, flashcards, quizzes and an AI tutor that only answers from your material.",
  applicationName: "Bookie",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="font-sans text-ink antialiased">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
