import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The product list moved into the overview. Not permanent, so browsers do not cache it while the design settles.
  async redirects() {
    return [{ source: "/products", destination: "/overview", permanent: false }];
  },
  images: {
    // Product images from our Shopify store
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.shopify.com",
        pathname: "/s/files/**",
      },
      // Product images that Instant stores itself. Each URL is signed and expires after 30 minutes.
      {
        protocol: "https",
        // Two subdomain levels (bucket.account.r2…), and "*" matches only one.
        hostname: "**.r2.cloudflarestorage.com",
        pathname: "/pim/**",
      },
      // Profile pictures of organization members (Settings → Team)
      {
        protocol: "https",
        hostname: "img.clerk.com",
      },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
