import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], axes: ["opsz"] });

export const metadata: Metadata = {
  title: { default: "LendLoop · Borrow what you need. Lend what you don't.", template: "%s · LendLoop" },
  description: "A neighbourhood tool-lending board. List the tools you're happy to lend and borrow from people nearby.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable} h-full`}>
      <body className="flex min-h-full flex-col font-sans">
        <ClerkProvider
          appearance={{ variables: { colorPrimary: "#24664f", borderRadius: "0.6rem", fontFamily: "var(--font-inter)" } }}
        >
          <Providers>{children}</Providers>
        </ClerkProvider>
      </body>
    </html>
  );
}
