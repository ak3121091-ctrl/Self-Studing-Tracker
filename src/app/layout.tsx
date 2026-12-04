import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Smart Focus Companion",
  description:
    "100% client-side, privacy-first study focus timer with on-device webcam attention tracking.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark h-full antialiased">
      <body className="min-h-full bg-zinc-950 text-zinc-100 font-sans selection:bg-zinc-800 selection:text-zinc-100">
        {children}
      </body>
    </html>
  );
}
