import type { Metadata, Viewport } from "next";
import { DM_Sans, JetBrains_Mono, Noto_Sans_Myanmar, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/providers/auth-provider";
import { CartProvider } from "@/components/providers/cart-provider";
import { ToastProvider } from "@/components/ui/toast";
import { SiteNavigation } from "@/components/site-navigation";
import { SiteFooter } from "@/components/site-footer";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const notoMyanmar = Noto_Sans_Myanmar({
  subsets: ["myanmar"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-myanmar",
  display: "swap",
});

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Yein Studio | 3D Printing & Custom Prints",
    template: "%s | Yein Studio",
  },
  description:
    "Yein Studio creates precision ready-made 3D printed objects and custom multi-color prints in Myanmar.",
  applicationName: "Yein Studio",
  keywords: [
    "Yein Studio",
    "3D printing Myanmar",
    "custom 3D print Myanmar",
    "FDM printing",
    "3D printed products",
  ],
  openGraph: {
    title: "Yein Studio | 3D Printing & Custom Prints",
    description:
      "Ready-made 3D printed objects and custom print services, fabricated in Yangon, Myanmar.",
    url: "/",
    siteName: "Yein Studio",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Yein Studio 3D printing and custom prints",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Yein Studio | 3D Printing & Custom Prints",
    description:
      "Ready-made 3D printed objects and custom print services, fabricated in Yangon, Myanmar.",
    images: ["/opengraph-image"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  icons: {
    icon: [{ url: "/icon" }],
    apple: [{ url: "/apple-icon" }],
  },
  category: "technology",
};

export const viewport: Viewport = {
  themeColor: "#0b0d0c",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${dmSans.variable} ${jetbrainsMono.variable} ${notoMyanmar.variable} h-full antialiased`}
      data-scroll-behavior="smooth"
    >
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <AuthProvider>
          <CartProvider>
            <ToastProvider>
              <SiteNavigation />
              {children}
              <SiteFooter />
            </ToastProvider>
          </CartProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
