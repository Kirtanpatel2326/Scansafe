import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import VercelAnalytics from "@/components/VercelAnalytics";
import ScrollNavigator from "@/components/ScrollNavigator";
import TranslationObserver from "@/components/TranslationObserver";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: "#09090b",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://scansafe.co.in"),
  title: "ScanSafe - AI Food & Ingredient Scanner",
  description: "Scan packaged-food labels to understand listed ingredients, nutrition facts, and potential allergens with AI vision.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "ScanSafe Guardian AI 2.3.11 — Food Safety & Label Intelligence",
    description: "Evidence-first packaged food verification, autonomous Guardian AI shopping assistant, and deterministic allergen & dietary screening.",
    url: "https://scansafe.co.in",
    siteName: "ScanSafe",
    type: "website",
  },
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "ScanSafe",
  },
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/icon.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      { url: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} font-sans h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <ScrollNavigator />
        <TranslationObserver />
        {/* Hidden Google Translate Target */}
        <div 
          id="google_translate_element" 
          style={{ 
            position: 'absolute', 
            top: '-9999px', 
            left: '-9999px', 
            width: '1px', 
            height: '1px', 
            overflow: 'hidden' 
          }}
        ></div>
        {/* Native localization used on 2.2.2 Championship routes; removed CSP-blocked external Google Translate script */}
        <VercelAnalytics />
      </body>
    </html>
  );
}
