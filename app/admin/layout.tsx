import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin",
  description: "Yein Studio admin dashboard.",
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
