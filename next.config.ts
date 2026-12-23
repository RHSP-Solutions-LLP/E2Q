// WHAT: Configures Next.js build settings so CSS files are processed with Tailwind CSS in Turbopack.
// WHEN: Read automatically by Next.js whenever the dev server starts or the app is built.
// USES: @tailwindcss/turbopack loader and Next.js configuration types.
// USED BY: Next.js automatically.

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Turbopack is Next.js's fast bundler (tool that combines your code for the browser)
  turbopack: {
    rules: {
      // Tells Turbopack to pass every .css file through Tailwind CSS
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;