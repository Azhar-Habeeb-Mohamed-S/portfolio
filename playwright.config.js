const { defineConfig, devices } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./tests/browser",
  webServer: {
    command: "python -m http.server 18743 --bind 127.0.0.1",
    url: "http://127.0.0.1:18743",
    reuseExistingServer: false,
  },
  use: { baseURL: "http://127.0.0.1:18743" },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: process.env.CHROMIUM_PATH
          ? { executablePath: process.env.CHROMIUM_PATH }
          : {},
      },
    },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
