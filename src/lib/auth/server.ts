import { createNeonAuth } from "@neon/auth/next/server";

export const auth = createNeonAuth({
  baseUrl: process.env.NEON_AUTH_BASE_URL || "https://placeholder.neon.invalid/auth",
  cookies: {
    secret:
      process.env.NEON_AUTH_COOKIE_SECRET && process.env.NEON_AUTH_COOKIE_SECRET.length >= 32
        ? process.env.NEON_AUTH_COOKIE_SECRET
        : "dev-fallback-secret-must-be-replaced-in-env-local-32ch",
    sessionDataTtl: 300,
  },
});
