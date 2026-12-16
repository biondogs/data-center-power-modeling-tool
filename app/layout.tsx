import type { Metadata } from "next";
import "./globals.css";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Toast } from "@/components/layout/Toast";

export const metadata: Metadata = {
  title: "DC Power Modeler",
  description: "Data Center Capacity & Cost Modeling",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="md:grid md:grid-cols-[14rem_minmax(0,1fr)]">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-card focus:p-3">Skip to content</a>
        <AppSidebar />
        <main id="main" className="mx-auto w-full min-w-0 max-w-screen-2xl px-4 py-6 lg:p-8">
          {children}
        </main>
        <Toast />
      </body>
    </html>
  );
}
