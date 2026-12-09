import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cart",
  description: "Review your Yein Studio cart before checkout.",
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default function CartLayout({ children }: { children: React.ReactNode }) {
  return children;
}
