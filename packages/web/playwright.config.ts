import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  outputDir: "./dist/test-results",
  use: {
    baseURL: "http://127.0.0.1:5181",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: "npx --no-install vite preview --host 127.0.0.1 --port 5181 --strictPort --bypass-lock",
    url: "http://127.0.0.1:5181",
  },
});
