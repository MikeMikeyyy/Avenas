import type { CSSProperties } from "react";
import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import { ACCT, ACCT_DEEP, ACCT_INK, APP_LIGHT, AURORA } from "@app/constants/theme";
import Backdrop from "@/components/Backdrop";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { APP_STORE_ID, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
});

export const metadata: Metadata = {
  title: { default: `${SITE_NAME}, workout tracker for iPhone`, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  // Safari on an iPhone shows a bar to open or get the app.
  itunes: { appId: APP_STORE_ID },
};

export const viewport: Viewport = {
  themeColor: "#eceef1",
};

/** The app's brand colours, from constants/theme.ts, for the stylesheets. */
const brand = {
  "--tp": APP_LIGHT.tp,
  "--ts": APP_LIGHT.ts,
  "--acct": ACCT,
  "--acct-deep": ACCT_DEEP,
  "--acct-ink": ACCT_INK,
  "--aqua": AURORA.aqua,
} as CSSProperties;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // data-scroll-behavior: Next turns the smooth scrolling off while it
    // changes page, so arriving on a page doesn't glide from the old spot.
    <html lang="en" className={outfit.variable} style={brand} data-scroll-behavior="smooth">
      <body>
        <Backdrop />
        <Nav />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
