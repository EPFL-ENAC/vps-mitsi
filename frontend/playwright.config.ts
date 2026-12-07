import { defineConfig, devices } from '@playwright/test';

/**
 * Cross-browser end-to-end suite.
 *
 * `E2E_DEMO=1` turns the run into a slow, recorded walkthrough (slow motion,
 * trace, video) while CI and local `npm run test:e2e` stay fast and headless.
 * The flag is ONLY read here, through a single constant.
 */
const isDemo = process.env.E2E_DEMO === '1';
const baseURL = 'http://localhost:9001';

export default defineConfig({
    testDir: './e2e',
    // One continuous journey: keep it in a single worker so the server stays warm.
    fullyParallel: false,
    workers: 1,
    // In demo mode the timeout also leaves room for the deliberate pauses.
    timeout: 120_000,
    expect: { timeout: 10_000 },
    forbidOnly: Boolean(process.env.CI),
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI
        ? [['list'], ['html', { open: 'never' }], ['blob']]
        : [['list'], ['html', { open: 'never' }]],
    outputDir: 'test-results',

    use: {
        baseURL,
        launchOptions: { slowMo: isDemo ? 250 : 0 },
        trace: isDemo ? 'on' : 'on-first-retry',
        video: isDemo ? 'on' : 'retain-on-failure',
        screenshot: 'only-on-failure',
    },

    projects: [
        { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
        { name: 'msedge', use: { ...devices['Desktop Edge'], channel: 'msedge' } },
        { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
        { name: 'webkit', use: { ...devices['Desktop Safari'] } },
        // Mobile profiles use a touch-capable WebKit/Chromium and expose the drawer behind a hamburger.
        { name: 'mobile-chrome', use: { ...devices['Pixel 7'] } },
        { name: 'mobile-safari', use: { ...devices['iPhone 14'] } },
    ],

    webServer: {
        // `quasar dev` has no `--no-open` option: Playwright already exports
        // `CI=1`, and Quasar only opens a browser when `CI` is unset and stdout
        // is a TTY, so no window is ever spawned during a test run.
        command: 'npm run dev -- --port 9001',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        stdout: 'pipe',
        stderr: 'pipe',
    },
});
