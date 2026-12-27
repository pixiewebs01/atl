import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

// Basic hardening headers for every page and API response.
const securityHeaders = [
  // Stops other sites from framing the site (clickjacking).
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

// Without these the build would still finish, but the site would have no products.
const REQUIRED_SETTINGS = ["NEXT_PUBLIC_WOOCOMMERCE_URL", "WOOCOMMERCE_CONSUMER_KEY", "WOOCOMMERCE_CONSUMER_SECRET"];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Always this folder. Otherwise Next.js guesses, and can pick a parent folder that has its own package-lock.json.
  turbopack: { root: __dirname },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Portal pages from before the training folders. Staff may still have them bookmarked.
  async redirects() {
    return ["/engineer/sales", "/engineer/service", "/engineer/training/:slug*"].map((source) => ({
      source,
      destination: "/engineer/dashboard",
      permanent: false,
    }));
  },
};

export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD) {
    const missing = REQUIRED_SETTINGS.filter((name) => !process.env[name]?.trim());
    if (missing.length) {
      throw new Error(
        `Build stopped: missing settings: ${missing.join(", ")}. Copy the .env.local file from the current website's folder into this folder, then build again.`,
      );
    }
  }
  return nextConfig;
}
