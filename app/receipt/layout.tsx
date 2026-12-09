import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Receipt",
  description: "Your Yein Studio receipt.",
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
};

export default function ReceiptLayout({ children }: { children: React.ReactNode }) {
  return children;
}
