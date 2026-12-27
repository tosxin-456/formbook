import type { Metadata } from "next";
import { Parkinsans, Protest_Strike } from "next/font/google";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import "./globals.css";

const body = Parkinsans({ variable: "--font-body", subsets: ["latin", "latin-ext"] });
const headline = Protest_Strike({ variable: "--font-headline", weight: "400", subsets: ["latin", "latin-ext"] });

const title = "Formbook: football match predictions, with the working shown";
const description =
  "Win, draw and goal probabilities for 38 leagues, tested on seasons the model never saw. Plus player comparison across leagues, Premier League player points and shot maps.";

export const metadata: Metadata = { title, description, openGraph: { title, description, type: "website" } };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${body.variable} ${headline.variable} h-full`}>
      <body className="min-h-full antialiased">
        <Header />
        <div className="flex min-h-screen flex-col pb-20 lg:pb-0 lg:pl-60">
          <div className="flex-1">{children}</div>
          <Footer />
        </div>
      </body>
    </html>
  );
}
