import { defineConfig, devices } from "@playwright/test";

// Runs against a production server: `npm run build && npm start` (port 3000), or set BASE_URL.
const baseURL = process.env.BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "tests",
  reporter: [["list"]],
  // One shared attendance server: run tests one at a time so classes started by one test do not affect another.
  workers: 1,
  use: { baseURL },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
