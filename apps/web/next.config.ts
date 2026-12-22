import type { NextConfig } from "next";
import {
  buildGlobalSecurityHeaders,
  resolveAllowedServerActionOrigins,
} from "./src/config/web-security-policy";

const allowedServerActionOrigins = resolveAllowedServerActionOrigins(process.env);
const securityHeaders = buildGlobalSecurityHeaders(process.env);
const avatarAlphaDecoderFiles = ["../../node_modules/@remotion/compositor-linux-*/**/*"];

const nextConfig: NextConfig = {
  devIndicators: {
    position: "bottom-right",
  },
  serverExternalPackages: ["@remotion/bundler", "@remotion/renderer", "esbuild", "fontkit"],
  outputFileTracingIncludes: {
    "/api/production/heygen/clips/status": avatarAlphaDecoderFiles,
    "/api/production/heygen/jobs/*": avatarAlphaDecoderFiles,
    "/api/production/heygen/scenes": avatarAlphaDecoderFiles,
    "/api/production/automation/runs/*": avatarAlphaDecoderFiles,
    "/api/production/hyperframes/assets/sync": avatarAlphaDecoderFiles,
  },
  experimental: {
    serverActions: {
      allowedOrigins: allowedServerActionOrigins,
    }
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  }
};

export default nextConfig;
