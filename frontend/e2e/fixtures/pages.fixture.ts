import { test as base, type BrowserContextOptions, type WorkerInfo } from '@playwright/test';

import { AppShell } from '../pages/app.shell';
import { EnergyPage } from '../pages/energy.page';
import { HardwarePage } from '../pages/hardware.page';
import { ResultsReportPage } from '../pages/results-report.page';
import { ScopePage } from '../pages/scope.page';

type PageFixtures = {
    scope: ScopePage;
    hardware: HardwarePage;
    energy: EnergyPage;
    results: ResultsReportPage;
};

type WorkerFixtures = {
    shell: AppShell;
};

/** Strips `undefined` keys so `project.use` satisfies `exactOptionalPropertyTypes`. */
function contextOptions(useOptions: WorkerInfo['project']['use']): BrowserContextOptions {
    return Object.fromEntries(
        Object.entries(useOptions).filter(([, value]) => value !== undefined),
    );
}

/** Shared worker browser page + page objects available as `{ shell, scope, hardware, energy, results }`. */
export const test = base.extend<PageFixtures, WorkerFixtures>({
    shell: [
        async ({ browser }, use, workerInfo) => {
            const context = await browser.newContext(contextOptions(workerInfo.project.use));
            const page = await context.newPage();
            const pageErrors: string[] = [];
            page.on('pageerror', (error) => {
                // WebKit's benign layout notice is not an application crash.
                if (error.message.includes('ResizeObserver loop')) return;
                pageErrors.push(error.message);
            });
            try {
                await use(new AppShell(page, pageErrors));
            } finally {
                await context.close();
            }
        },
        { scope: 'worker' },
    ],
    scope: async ({ shell }, use) => use(new ScopePage(shell)),
    hardware: async ({ shell }, use) => use(new HardwarePage(shell)),
    energy: async ({ shell }, use) => use(new EnergyPage(shell)),
    results: async ({ shell }, use) => use(new ResultsReportPage(shell)),
});
