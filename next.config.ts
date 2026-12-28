import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // "production", "preview" or empty (local). Decides which database the app talks to: see src/lib/supabase/config.ts.
  env: { NEXT_PUBLIC_CRM_ENV: process.env.VERCEL_ENV ?? "" },
};

export default nextConfig;
