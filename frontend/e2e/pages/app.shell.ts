import { expect, test, type Download, type Locator, type Page } from '@playwright/test';

import { assessment, type ExportedAssessment } from '../fixtures/assessment.data';
import {
    demoPause,
    expectNoOpenDialog,
    expectRoute,
    fillField,
    gotoSection,
    settle,
} from './base.page';

/** The application shell: drawer navigation, footer issue panel, and Export. */
export class AppShell {
    constructor(
        readonly page: Page,
        private readonly pageErrors: string[] = [],
    ) {}

    /** Real uncaught JS crashes only, drained per step. */
    expectNoPageErrors(): void {
        expect(this.pageErrors.splice(0)).toEqual([]);
    }

    get footer(): Locator {
        return this.page.locator('footer');
    }

    /** Entries are labelled "Scope", "Hardware", "Energy", "Results". */
    navLink(title: string): Locator {
        return this.drawer.getByRole('link').filter({ hasText: title }).first();
    }

    get drawer(): Locator {
        return this.page.locator('.q-drawer');
    }

    /** Opens the drawer, which starts hidden behind the hamburger on touch profiles. */
    async openDrawer(): Promise<void> {
        await expect(async () => {
            if (await this.navLink('Scope').isVisible()) return;
            await this.page.getByRole('button', { name: 'Menu', exact: true }).click();
            await expect(this.navLink('Scope')).toBeVisible({ timeout: 2_000 });
        }).toPass({ timeout: 15_000 });
        await demoPause(this.page);
    }

    async navigateTo(title: string, path: string): Promise<void> {
        await this.openDrawer();
        const link = this.navLink(title);
        await link.scrollIntoViewIfNeeded();
        await expect(async () => {
            if (new URL(this.page.url()).hash !== `#${path}`) {
                await link.click();
            }
            expect(new URL(this.page.url()).hash).toBe(`#${path}`);
        }).toPass({ timeout: 10_000 });
        await settle(this.page);
    }

    async open(path: string): Promise<void> {
        await gotoSection(this.page, path);
    }

    // ── Footer issue panel ───────────────────────────────────────────────────

    /** Footer buttons read "1 issue", "12 issues", or "All inputs are valid.". */
    get issuesTrigger(): Locator {
        return this.footer.getByRole('button').filter({ hasText: /issue|valid/ });
    }

    /** The bottom sheet, anchored by its own card class (see `ErrorSummaryPanel.vue`). */
    get issuesSheet(): Locator {
        return this.page
            .locator('.q-dialog')
            .filter({ has: this.page.locator('.error-summary-sheet') });
    }

    async openIssuesPanel(): Promise<Locator> {
        await this.issuesTrigger.click();
        await expect(this.issuesSheet.locator('.error-summary-sheet')).toBeVisible();
        return this.issuesSheet;
    }

    /** Issue rows of one section, labelled as "Hardware · ThinkSystem E2E". */
    issuesFor(sectionLabel: string): Locator {
        return this.issuesSheet
            .locator('.error-summary-list .q-item')
            .filter({ hasText: sectionLabel });
    }

    /** Re-opens a reported field in editing mode, focused on the missing value. */
    async goToField(issue: Locator): Promise<void> {
        await issue.getByRole('button', { name: 'Go to field', exact: true }).click();
        await expect(this.issuesSheet).toBeHidden();
    }

    async closeIssuesPanel(): Promise<void> {
        await this.page.keyboard.press('Escape');
        await expectNoOpenDialog(this.page);
    }

    // ── Export / Import ─────────────────────────────────────────────────────

    /** The Export dialog; the header button shares its label, hence the title anchor. */
    get exportDialog(): Locator {
        return this.page
            .locator('.q-dialog')
            .filter({ has: this.page.getByLabel('Assessor name', { exact: true }) });
    }

    /** The header actions live in the drawer on mobile, so make sure it is open. */
    private async ensureHeaderActionsVisible(): Promise<void> {
        const importButton = this.page.getByRole('button', { name: 'Import', exact: true });
        if (await importButton.isVisible()) return;
        await this.openDrawer();
        await expect(importButton).toBeVisible();
    }

    async exportAssessment(): Promise<{ download: Download; path: string }> {
        await this.ensureHeaderActionsVisible();
        await this.page.getByRole('button', { name: 'Export', exact: true }).click();
        const dialog = this.exportDialog;
        await expect(dialog.getByText('Export assessment', { exact: true })).toBeVisible();
        await fillField(dialog, 'Assessor name', assessment.assessor);
        await fillField(dialog, 'Comment (optional)', assessment.exportComment);
        await demoPause(this.page);

        const downloadPromise = this.page.waitForEvent('download');
        await dialog.getByRole('button', { name: 'Export', exact: true }).click();
        const download = await downloadPromise;
        await expectNoOpenDialog(this.page);

        // Saved under its real name: `q-file accept=".json"` rejects Playwright's
        // extensionless temp file, so `setInputFiles` gets a genuine `.json`.
        const path = test.info().outputPath(download.suggestedFilename());
        await download.saveAs(path);
        return { download, path };
    }

    /** Replaces the current draft with an exported file. */
    async importAssessment(filePath: string): Promise<void> {
        await this.page.locator('input[type="file"]').setInputFiles(filePath);

        await expect(
            this.page.getByText('Assessment imported successfully.', { exact: false }),
        ).toBeVisible({ timeout: 15_000 });
    }

    /** Drops the persisted draft and reboots the app from an empty one. */
    async resetDraft(): Promise<void> {
        // The store keeps its in-memory copy, so the reload is what clears the view.
        await this.open('/scope');
        await this.page.evaluate(() => window.localStorage.clear());
        await this.page.reload();
        await expectRoute(this.page, '/scope');
        await settle(this.page);
    }

    /** Reads the JSON produced by {@link exportAssessment}. */
    async readExport(filePath: string): Promise<ExportedAssessment> {
        const { readFile } = await import('node:fs/promises');
        return JSON.parse(await readFile(filePath, 'utf8'));
    }
}
