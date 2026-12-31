import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const ownerName = process.env.NEXT_PUBLIC_OWNER_NAME || "My";

export const metadata: Metadata = {
  title: `${ownerName === "My" ? "Live" : `${ownerName}'s`} Fitbit & Health Dashboard`,
  description:
    "Public real-time Fitbit & Google Health dashboard: sleep, steps, heart rate, recovery, and workouts.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-zinc-950 text-zinc-100 selection:bg-indigo-500/30">
        {children}
      </body>
    </html>
  );
}
