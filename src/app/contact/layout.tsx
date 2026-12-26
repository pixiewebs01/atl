import type { Metadata } from "next";

// The contact page runs in the browser, so its title lives here.
export const metadata: Metadata = {
  title: "Contact & get a quote | Accurate Trade Links",
  description:
    "Ask for a price, a demo or a service visit. Call, WhatsApp or write to Accurate Trade Links in Thiruvananthapuram, Kerala.",
};

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children;
}
