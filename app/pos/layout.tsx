import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "POS Workspace",
  description: "Yein Studio internal POS workspace.",
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
};

export default function PosLayout({ children }: { children: React.ReactNode }) {
  return children;
}
