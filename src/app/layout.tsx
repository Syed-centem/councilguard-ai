import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CouncilGuard AI — The Invoice That Almost Got Paid",
  description:
    "Municipal Accounts Payable AI Triage Workbench for invoice extraction, duplicate blocking, and deterministic math verification.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
