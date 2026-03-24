import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "@prisma/client",
    "prisma",
    "pdf-parse",
    "pdfjs-dist",
    "@napi-rs/canvas",
    "cos-nodejs-sdk-v5",
  ],
};

export default nextConfig;
