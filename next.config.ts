import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["10.10.34.197"],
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
