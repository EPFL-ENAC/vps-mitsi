import { defineConfig, devices } from '@playwright/test';

/** `E2E_DEMO=1` turns the run into a slow, recorded walkthrough; read here only. */
const isDemo = process.env.E2E_DEMO === '1';
const baseURL = 'http://localhost:9001';

/** Microsoft does not publish Edge for Linux ARM64. */
const skipEdge = process.platform === 'linux' && process.arch === 'arm64';

/** Chromium flags for WSL2/Docker; WebKit rejects them, hence the per-engine scope. */
const chromiumArgs = ['--no-sandbox', '--disable-dev-shm-usage'];

/**
 * Project-level `use` replaces the top-level one key by key, so every Chromium
 * project must repeat the whole object or it would silently drop `slowMo`.
 */
const chromiumLaunchOptions = {
    slowMo: isDemo ? 80 : 0,
    args: chromiumArgs,
};

/** Desktop runs use a real 1080p monitor instead of Playwright's 1280x720 default. */
const desktopViewport = { width: 1920, height: 1080 };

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
        // Every project inherits the download channel the Export step needs.
        acceptDownloads: true,
        trace: 'on-first-retry',
        video: isDemo ? 'on' : 'retain-on-failure',
        screenshot: 'only-on-failure',
    },

    projects: [
        {
            name: 'chromium',
            use: {
                ...devices['Desktop Chrome'],
                viewport: desktopViewport,
                launchOptions: chromiumLaunchOptions,
            },
        },
        {
            name: 'msedge',
            use: {
                ...devices['Desktop Edge'],
                viewport: desktopViewport,
                channel: 'msedge',
                launchOptions: chromiumLaunchOptions,
            },
            ...(skipEdge ? { testIgnore: /.*/ } : {}),
        },
        // Firefox reports vue-i18n's caught `Function('')` probe against the CSP.
        {
            name: 'firefox',
            use: { ...devices['Desktop Firefox'], viewport: desktopViewport, bypassCSP: true },
        },
        {
            name: 'webkit',
            use: { ...devices['Desktop Safari'], viewport: desktopViewport },
        },
        // Mobile profiles keep their own viewport and expose the drawer behind a hamburger.
        {
            name: 'mobile-chrome',
            use: { ...devices['Pixel 7'], launchOptions: chromiumLaunchOptions },
        },
        { name: 'mobile-safari', use: { ...devices['iPhone 14'] } },
    ],

    webServer: {
        // The production bundle is tested: its CSP is the one users run against.
        command: 'npm run build && npx vite preview --outDir dist/spa --port 9001 --strictPort',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        stdout: 'pipe',
        stderr: 'pipe',
    },
});
