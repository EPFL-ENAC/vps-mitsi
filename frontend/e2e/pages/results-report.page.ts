import { expect, type Locator } from '@playwright/test';

import { expectedTotalKg, reportSections, resultSections } from '../fixtures/assessment.data';
import {
    demoPause,
    expectChartsRendered,
    expectRoute,
    isInViewport,
    pageTitle,
    section,
} from './base.page';
import type { AppShell } from './app.shell';

/** `/results` and the `/report` preview it generates. */
export class ResultsReportPage {
    constructor(private readonly shell: AppShell) {}

    private get page() {
        return this.shell.page;
    }

    get colourBlindToggle(): Locator {
        return this.page.getByLabel('Colour-blind mode');
    }

    /** Asserts one card of the results page, chart included when it has one. */
    async expectSection(title: string, hasChart: boolean): Promise<Locator> {
        const card = section(this.page, title);
        const header = card.locator('.assessment-section__title');
        await header.scrollIntoViewIfNeeded();
        await expect(header).toBeVisible();
        if (hasChart) await expectChartsRendered(card);
        await demoPause(this.page, 350);
        return card;
    }

    /** Scrolls every results section, then flips the single accessibility switch. */
    async scrollAllSections(): Promise<void> {
        await this.shell.navigateTo('Results', '/results');
        await expect(pageTitle(this.page, 'Results')).toBeVisible();

        for (const { title, chart } of resultSections) {
            await this.expectSection(title, chart);
        }
    }

    async toggleColourBlindMode(): Promise<void> {
        // Back to the top, where the switch lives next to the page title.
        await this.page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
        await expect(pageTitle(this.page, 'Results')).toBeInViewport();
        await demoPause(this.page);

        await expect(this.colourBlindToggle).not.toBeChecked();
        await this.colourBlindToggle.click();
        await expect(this.colourBlindToggle).toBeChecked();
        await demoPause(this.page, 700);

        // Patterns must not break the charts.
        await this.expectSection('Embodied emissions', true);
    }

    // ── Report preview ──────────────────────────────────────────────────────

    get toc(): Locator {
        return this.page.getByRole('navigation', { name: 'Contents' });
    }

    async generateReport(): Promise<void> {
        const generate = this.page.getByRole('button', { name: 'Generate report', exact: true });
        await generate.scrollIntoViewIfNeeded();
        await demoPause(this.page);
        await generate.click();
        await expectRoute(this.page, '/report');
        await expect(this.toc).toBeVisible();
        await expect(this.toc.getByRole('link')).toHaveCount(reportSections.length);
    }

    /** Follows every table-of-contents link and checks the target sheet is in view. */
    async walkThroughTableOfContents(): Promise<void> {
        const toc = this.toc;
        for (const { link, sheet: id } of reportSections) {
            await toc.scrollIntoViewIfNeeded();
            await demoPause(this.page, 600);
            await toc.getByRole('link', { name: link, exact: true }).click();

            // The sticky toolbar can cover the sheet's top, so its heading counts too.
            const sheet = this.page.locator(`#${id}`);
            const heading = sheet.getByRole('heading', { level: 2, name: link, exact: true });
            await expect(async () => {
                if ((await sheet.isVisible()) && (await isInViewport(sheet, this.page, 0.05)))
                    return;
                expect(await isInViewport(heading, this.page, 0.5)).toBe(true);
            }).toPass({ timeout: 10_000 });
            await demoPause(this.page, 700);
        }
    }

    async backToResults(): Promise<void> {
        await this.page.getByRole('button', { name: 'Back', exact: true }).click();
        await expectRoute(this.page, '/results');
        await demoPause(this.page);
    }

    // ── Restored assessment ─────────────────────────────────────────────────

    /** After an import the whole assessment drives the results again. */
    async expectRestoredTotal(): Promise<void> {
        await this.shell.navigateTo('Results', '/results');
        await expect(pageTitle(this.page, 'Results')).toBeVisible();

        const total = section(this.page, 'Total emissions');
        await total.scrollIntoViewIfNeeded();
        await expect(total).toContainText(expectedTotalKg);
        await expectChartsRendered(total);
        await demoPause(this.page, 700);
    }
}
