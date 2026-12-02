import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      // Needed by the test runner only, not by the app.
      miniflare: { compatibilityFlags: ["nodejs_compat"] },
    }),
  ],
});
