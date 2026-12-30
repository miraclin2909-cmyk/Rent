import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["firebase-admin", "@google-cloud/firestore", "@prisma/client"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
