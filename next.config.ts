import type { NextConfig } from "next";

const config: NextConfig = {
  // Production builds start from scratch. Webpack's on-disk cache kept serving an old
  // app/globals.css after it changed, and an uncached build takes about two seconds longer.
  webpack(webpack, { dev }) {
    if (!dev) webpack.cache = false;
    return webpack;
  },
};
export default config;
