import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Custom Print Quote",
  description:
    "Get an instant estimate for your custom 3D print and contact Yein Studio via Telegram or Viber.",
  alternates: {
    canonical: "/custom-print",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function CustomPrintPage() {
  redirect("/#quote-calculator-title");
}
