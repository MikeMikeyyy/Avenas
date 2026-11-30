import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The website reads the app's own plain-data files (constants/legal.ts,
  // constants/helpFaq.ts, constants/theme.ts) from the repo root, so the two
  // never say different things. Turbopack resolves nothing outside its root,
  // so the root is the repo, one level up.
  turbopack: {
    root: path.join(__dirname, ".."),
  },
};

export default nextConfig;
