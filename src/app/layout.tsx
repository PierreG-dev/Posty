import type { Metadata } from "next";
import { Geist, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Posty", template: "%s · Posty" },
  description: "Prospection email automatisée — séquence, campagnes, suivi des réponses.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${geistSans.variable} ${jetbrainsMono.variable}`}>
      <body className="bg-bg text-fg font-sans">{children}</body>
    </html>
  );
}
