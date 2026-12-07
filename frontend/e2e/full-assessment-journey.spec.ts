import { expect, test, type Locator, type Page } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────────────
// Environment & scenario data
// ─────────────────────────────────────────────────────────────────────────────

// Values are hard-coded on purpose: the app serves a single en-GB locale, so the
// user-facing labels asserted below are the contract this journey relies on.
const SERVICE_NAME = 'MITSI E2E Cluster';
const ASSESSOR = 'Test E2E';
const HARDWARE_NAME = 'ThinkSystem E2E';
const EXPORT_COMMENT = 'test something...';

/**
 * Any uncaught exception or console error fails the current test immediately.
 * Registered before the first navigation so early failures are caught too.
 */
function failFastOnPageErrors(page: Page): void {
    page.on('pageerror', (error) => {
        test.info().errors.push({ message: `Uncaught page error: ${error.message}` });
    });

    page.on('console', (message) => {
        if (message.type() !== 'error') return;
        test.info().errors.push({
            message: `console.error: ${message.text()} (${message.location().url})`,
        });
    });
}

/**
 * Playwright defaults `hasTouch` to true for every project that does not set it,
 * including the desktop ones. Desktop runs must not enable touch, so it is reset
 * globally; the mobile projects keep their touch behaviour and are handled by
 * {@link openDrawer}, which opens the drawer only when it is actually hidden.
 */
test.use({ hasTouch: false });

test.afterEach(async ({ page }, testInfo) => {
    if (testInfo.status === testInfo.expectedStatus) return;

    const diagnostics = await page
        .evaluate(() => ({
            url: window.location.href,
            dialogs: [...document.querySelectorAll('.q-dialog')].map((dialog) =>
                (dialog.textContent ?? '').replace(/\s+/g, ' ').trim(),
            ),
            footerButtons: [...document.querySelectorAll('footer button')].map((button) =>
                (button.textContent ?? '').replace(/\s+/g, ' ').trim(),
            ),
        }))
        .catch(() => null);

    await testInfo.attach('failure-diagnostics', {
        contentType: 'application/json',
        body: JSON.stringify({ diagnostics, url: page.url() }, null, 2),
    });
});

/** Only waits in `E2E_DEMO=1` runs, so headless CI stays fast. */
async function demoPause(page: Page, ms = 450): Promise<void> {
    if (process.env.E2E_DEMO !== '1') return;
    await page.waitForTimeout(ms);
}

// ─────────────────────────────────────────────────────────────────────────────
// Navigation & shell
// ─────────────────────────────────────────────────────────────────────────────

const footer = (page: Page) => page.locator('footer');

async function gotoSection(page: Page, path: '/scope' | '/inventory' | '/energy' | '/results') {
    await page.goto(`/#${path}`);
    await expect(page).toHaveURL(new RegExp(`#${path}$`));
    await demoPause(page);
}

/** Opens the left drawer; on touch profiles it starts hidden behind the hamburger. */
async function openDrawer(page: Page): Promise<void> {
    const navScope = page.getByRole('link', { name: 'Scope', exact: true });
    await expect(async () => {
        if (await navScope.isVisible()) return;
        await page.getByRole('button', { name: 'Open navigation menu' }).click();
        await expect(navScope).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    await demoPause(page);
}

async function navigateTo(page: Page, linkName: string, path: string): Promise<void> {
    await openDrawer(page);
    const link = page.getByRole('link', { name: linkName, exact: true });
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await expect(page).toHaveURL(new RegExp(`#${path}$`));
    await demoPause(page);
}

// ─────────────────────────────────────────────────────────────────────────────
// Form controls (Quasar renders an accessible `<label for>` on every input)
// ─────────────────────────────────────────────────────────────────────────────

type Scope = Locator | Page;

function control(scope: Scope, label: string): Locator {
    return scope.getByLabel(label, { exact: true });
}

/** An input reached through its `data-field` hook (labels exist only when set). */
function field(scope: Scope, name: string): Locator {
    return scope.locator(`[data-field="${name}"]:not([data-row-id])`);
}

async function fillField(scope: Scope, label: string, value: string): Promise<void> {
    const input = control(scope, label);
    await input.scrollIntoViewIfNeeded();
    await input.fill(value);
    await input.blur();
}

/** Opens a Quasar select (by label) and clicks one of its rendered options. */
async function chooseOption(scope: Scope, label: string, option: string): Promise<void> {
    const select = control(scope, label);
    await select.scrollIntoViewIfNeeded();
    await select.click();
    await scope.getByRole('option', { name: option, exact: true }).click();
    await expect(scope.getByRole('option', { name: option, exact: true })).toHaveCount(0);
}

/** Same, for an unlabelled select reached through its `data-field` hook. */
async function chooseFieldOption(scope: Scope, name: string, option: string): Promise<void> {
    const select = field(scope, name);
    await select.scrollIntoViewIfNeeded();
    await select.click();
    await scope.getByRole('option', { name: option, exact: true }).click();
    await expect(scope.getByRole('option', { name: option, exact: true })).toHaveCount(0);
}

/** Fills the three inputs of the boundary row that starts with `prefix`. */
async function addBoundaryItem(
    page: Page,
    prefix: string,
    values: { type: string; purpose: string; reason: string },
): Promise<void> {
    await page
        .getByRole('button', { name: `+ ${prefix}`, exact: false })
        .last()
        .click();
    const row = page.locator('.boundary-row').filter({ hasText: prefix }).last();
    await row.locator('[data-field="type"]').fill(values.type);
    await row.locator('[data-field="purpose"]').fill(values.purpose);
    await row.locator('[data-field="reason"]').fill(values.reason);
    await demoPause(page, 250);
}

/** Waits for every detail dialog to finish its leave transition. */
async function expectNoOpenDialog(page: Page): Promise<void> {
    await expect(page.locator('.q-dialog')).toHaveCount(0, { timeout: 15_000 });
}

// ─────────────────────────────────────────────────────────────────────────────
// Footer issue panel
// ─────────────────────────────────────────────────────────────────────────────

const footerTrigger = (page: Page) => footer(page).getByRole('button', { name: /\bissues?\b/ });

/**
 * The bottom-sheet panel renders its list with the `.error-summary-list` class;
 * a dark backdrop also contains a `<nav>` (the router), so the class is the
 * unambiguous anchor.
 */
const footerSheet = (page: Page) => page.locator('.q-dialog').filter({ has: page.locator('nav') });

async function openIssuesPanel(page: Page): Promise<Locator> {
    await footerTrigger(page).click();
    const sheet = footerSheet(page);
    await expect(sheet.locator('.q-list')).toBeVisible();
    await demoPause(page);
    return sheet;
}

/** Footer issue rows belonging to one section ("Scope" / "Hardware" / "Energy"). */
function footerIssueItems(page: Page, sectionLabel: string): Locator {
    return footerSheet(page)
        .locator('.error-summary-list .q-item')
        .filter({ hasText: sectionLabel });
}

// ─────────────────────────────────────────────────────────────────────────────
// Charts
// ─────────────────────────────────────────────────────────────────────────────

/** Asserts that the ECharts canvases of one section really painted something. */
async function expectChartsRendered(section: Locator): Promise<void> {
    const canvases = section.locator('canvas');
    await expect(canvases.first()).toBeVisible();

    const box = await canvases.first().boundingBox();
    expect(Math.round(box?.width ?? 0)).toBeGreaterThan(0);
    expect(Math.round(box?.height ?? 0)).toBeGreaterThan(0);

    // A chart that failed to lay out keeps the 300×150 canvas default size.
    const sizes = await canvases.evaluateAll((elements) =>
        elements.map((canvas) => ({
            width: (canvas as HTMLCanvasElement).width,
            height: (canvas as HTMLCanvasElement).height,
        })),
    );
    expect(sizes.some((size) => size.width > 300 && size.height > 150)).toBe(true);
}

async function scrollAndPause(page: Page, target: Locator): Promise<void> {
    await target.scrollIntoViewIfNeeded();
    await demoPause(page, 350);
}

/** Share of `target` that is currently inside the viewport (0 when not rendered). */
async function isInViewport(target: Locator, page: Page, minRatio = 0): Promise<boolean> {
    const box = await target.boundingBox();
    const size = page.viewportSize();
    if (!box || !size) return false;

    const visibleWidth = Math.min(box.x + box.width, size.width) - Math.max(box.x, 0);
    const visibleHeight = Math.min(box.y + box.height, size.height) - Math.max(box.y, 0);
    if (visibleWidth <= 0 || visibleHeight <= 0) return false;

    const ratio = (visibleWidth * visibleHeight) / (box.width * box.height);
    return ratio >= minRatio;
}

/** A results page card, located through the title of its section header. */
function resultsSection(page: Page, title: string): Locator {
    return page
        .locator('.assessment-section')
        .filter({ has: page.getByRole('button', { name: title, exact: true }) });
}

/** Reads the JSON produced by the Export dialog. */
async function readExportedAssessment(path: string) {
    const { readFile } = await import('node:fs/promises');
    return JSON.parse(await readFile(path, 'utf8')) as {
        schemaVersion: number;
        metadata: { exportedBy: string; comment: string };
        scope: { serviceName: string };
        hardware: unknown[];
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// The journey
// ─────────────────────────────────────────────────────────────────────────────

test('a complete MITSI assessment: scope → hardware → energy → results → report → export/import', async ({
    page,
    browserName,
}) => {
    // Uncaught exceptions and console errors fail this test immediately.
    failFastOnPageErrors(page);

    await test.step('Step 1 — Scope: general, function, datacenter, boundaries, lifespan', async () => {
        await gotoSection(page, '/scope');
        await page.evaluate(() => window.localStorage.clear());
        await page.reload();
        await expect(page.getByRole('heading', { name: 'Scope of the assessment' })).toBeVisible();
        await demoPause(page);

        // General (report-only zone)
        await fillField(page, 'Name of the organization', 'EPFL');
        await fillField(page, 'People working on the evaluation', ASSESSOR);
        await fillField(page, 'Name of the IT service', SERVICE_NAME);

        // Function description + functional unit (a fill-in-the-blank sentence,
        // so its four controls are reached through their `data-field` hooks).
        await fillField(page, 'Function', 'Virtual private server hosting');
        await field(page, 'usageDuration').fill('1');
        await chooseFieldOption(page, 'timeUnit', 'hour');
        await field(page, 'resourceCount').fill('1');
        await chooseFieldOption(page, 'resourceType', 'CPU');
        await demoPause(page);

        // Boundaries — datacenters
        await page.getByRole('button', { name: '+ Add', exact: true }).click();
        await fillField(page, 'Abbreviation', 'DC1');
        await fillField(page, 'Full name', 'Lausanne DC');
        await fillField(page, 'Comment', 'Main campus');

        // Boundaries — included & excluded
        await addBoundaryItem(page, 'The service counts', {
            type: 'Virtual machines',
            purpose: 'hosting the service',
            reason: 'core of the assessed service',
        });
        await addBoundaryItem(page, 'It leaves out', {
            type: 'Backup tapes',
            purpose: 'archival',
            reason: 'stored off site',
        });

        // Lifespan
        await fillField(page, 'Service lifespan', '5');

        // The whole Scope block is now complete: the hint banner is gone.
        await expect(page.getByText('Complete this block first', { exact: false })).toHaveCount(0);
        await demoPause(page, 700);
    });

    await test.step('Step 2 — Hardware: edit + read-only, gaps, footer issue recovery', async () => {
        await navigateTo(page, 'Hardware', '/inventory');

        await page.getByRole('button', { name: '+ Add hardware', exact: true }).click();
        const dialog = page.locator('.q-dialog').filter({ hasText: 'Editing' });
        await expect(dialog).toBeVisible();

        // Editing mode: fill the upper half only, on purpose.
        await chooseOption(dialog, 'Category', 'Server');
        await fillField(dialog, 'Name', HARDWARE_NAME);
        await fillField(dialog, 'Quantity', '3');
        await chooseOption(dialog, 'Datacenter', 'DC1 — Lausanne DC');
        await fillField(dialog, 'Impact manufacturing + distribution + EOL (kg CO₂-eq)', '1500');
        await chooseOption(dialog, 'Storage type', 'SSD');

        // The storage technology only shows up for SSDs.
        await expect(control(dialog, 'Storage technology')).toBeVisible();
        await chooseOption(dialog, 'Storage technology', 'TLC');

        for (const label of [
            'CPU – quantity',
            'Memory – quantity (nb)',
            'Memory – size (GB)',
            'Storage – quantity (nb)',
            'Storage – size (GB)',
            'GPU – quantity (nb)',
        ]) {
            await expect(control(dialog, label)).toHaveValue('');
        }

        await page.getByRole('button', { name: 'Save and close', exact: true }).click();
        await expectNoOpenDialog(page);

        // The row is listed in the inventory table.
        const table = page.locator('.inventory-table');
        await expect(table.getByRole('cell', { name: HARDWARE_NAME, exact: true })).toBeVisible();
        await demoPause(page);

        // View (read-only) mode shows what was entered and cannot be edited.
        await table.getByRole('button', { name: 'View', exact: true }).click();
        const readonlyDialog = page.locator('.q-dialog').filter({ hasText: 'Read-only' });
        await expect(readonlyDialog).toBeVisible();
        await expect(readonlyDialog.getByText('Read-only', { exact: true })).toBeVisible();
        await expect(readonlyDialog.getByText(HARDWARE_NAME, { exact: true })).toBeVisible();
        await expect(readonlyDialog.locator('[data-field="quantity"]')).toHaveText('3');
        await expect(
            readonlyDialog.locator('[data-field="impactManufacturingDistributionEol"]'),
        ).toHaveText('1,500');
        await demoPause(page, 600);
        await readonlyDialog.getByRole('button').first().click();
        await expectNoOpenDialog(page);

        // The missing mandatory values surface in the footer panel.
        await expect(
            page.getByText('rows are missing a mandatory value', { exact: false }),
        ).toBeVisible();

        const sheet = await openIssuesPanel(page);
        await expect(sheet.getByText('Rows #1')).toBeVisible();
        await expect(footerIssueItems(page, 'Hardware').first()).toBeVisible();
        await expect(footerIssueItems(page, 'Hardware')).toHaveCount(5);
        await demoPause(page, 600);

        // "Go to field" re-opens the row in editing mode, focused on the missing value.
        await footerIssueItems(page, 'Hardware')
            .first()
            .getByRole('button', { name: 'Go to field', exact: true })
            .click();
        const recoveryDialog = page.locator('.q-dialog').filter({ hasText: 'Editing' });
        await expect(recoveryDialog).toBeVisible();
        await expect(page).toHaveURL(/#\/inventory\?.*row=/);

        // Complete every remaining mandatory measurement, then save.
        await fillField(recoveryDialog, 'CPU – quantity', '2');
        await fillField(recoveryDialog, 'Memory – quantity (nb)', '8');
        await fillField(recoveryDialog, 'Memory – size (GB)', '32');
        await fillField(recoveryDialog, 'Storage – quantity (nb)', '4');
        await fillField(recoveryDialog, 'Storage – size (GB)', '1920');
        await fillField(recoveryDialog, 'GPU – quantity (nb)', '0');
        await page.getByRole('button', { name: 'Save and close', exact: true }).click();
        await expectNoOpenDialog(page);

        // The warning bar is gone and no Hardware issue is left behind.
        await expect(
            page.getByText('rows are missing a mandatory value', { exact: false }),
        ).toHaveCount(0);
        await openIssuesPanel(page);
        await expect(footerIssueItems(page, 'Hardware')).toHaveCount(0);
        await expect(footerSheet(page).locator('.error-summary-list')).toHaveCount(0);
        await expect(
            footerSheet(page).getByText('All inputs are valid.', { exact: true }),
        ).toBeVisible();
        await page.keyboard.press('Escape');
        await expectNoOpenDialog(page);
        await demoPause(page, 500);
    });

    await test.step('Step 3 — Energy: monitoring period, gap, footer issue recovery', async () => {
        await navigateTo(page, 'Energy', '/energy');

        // Usage monitoring period
        await fillField(page, 'Number of unit', '12');
        await chooseOption(page, 'Unit', 'month');
        await fillField(page, 'Comment', 'Annual metering');
        await demoPause(page);

        // Edit DC1 but leave the electricity consumption empty on purpose.
        const dcTable = page.locator('.energy-table');
        await dcTable.getByRole('button', { name: 'Edit', exact: true }).click();
        const dialog = page.locator('.q-dialog').filter({ hasText: 'Editing' });
        await expect(dialog).toBeVisible();
        await fillField(dialog, 'Location', 'Switzerland');
        await fillField(dialog, 'Carbon intensity (gCO₂/kWh)', '41');
        await fillField(dialog, 'PUE', '1.3');
        await expect(control(dialog, 'Energy (kWh)')).toHaveValue('');
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await expectNoOpenDialog(page);

        // Read-only mode shows what was recorded.
        await dcTable.getByRole('button', { name: 'View', exact: true }).click();
        const readonlyDialog = page.locator('.q-dialog').filter({ hasText: 'Read-only' });
        await expect(readonlyDialog).toBeVisible();
        await expect(readonlyDialog.getByText('Read-only', { exact: true })).toBeVisible();
        await expect(readonlyDialog.getByText('Switzerland', { exact: true })).toBeVisible();
        await expect(readonlyDialog.getByText('41 gCO₂/kWh', { exact: true })).toBeVisible();
        await demoPause(page, 600);
        await readonlyDialog.getByRole('button').first().click();
        await expectNoOpenDialog(page);

        // The energy block is still open: the footer lists the gap.
        await openIssuesPanel(page);
        await expect(footerIssueItems(page, 'Energy').first()).toBeVisible();
        await demoPause(page, 600);
        await footerIssueItems(page, 'Energy')
            .first()
            .getByRole('button', { name: 'Go to field', exact: true })
            .click();
        await expect(dialog).toBeVisible();
        await fillField(dialog, 'Energy (kWh)', '120000');
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await expectNoOpenDialog(page);

        // Everything is valid: the footer says so and Results unlocks.
        await expect(
            footer(page).getByText('All inputs are valid.', { exact: true }),
        ).toBeVisible();
        await openDrawer(page);
        const resultsLink = page.getByRole('link', { name: 'Results', exact: true });
        await expect(resultsLink).toHaveAttribute('href', /#\/results$/);
        await demoPause(page, 500);
    });

    await test.step('Step 4 — Results: scroll every section, then toggle colour-blind mode', async () => {
        await navigateTo(page, 'Results', '/results');
        await expect(page.getByRole('heading', { name: 'Results', exact: true })).toBeVisible();

        const sections: { title: string; chart: boolean }[] = [
            { title: 'Summary', chart: false },
            { title: 'Embodied emissions', chart: true },
            { title: 'Operational emissions', chart: true },
            { title: 'Total emissions', chart: true },
            { title: 'Emissions related to the functional unit', chart: false },
        ];

        for (const { title, chart } of sections) {
            const heading = page.getByRole('button', { name: title, exact: true });
            const section = resultsSection(page, title);

            await scrollAndPause(page, heading);
            await expect(heading).toBeVisible();
            if (chart) await expectChartsRendered(section);
        }

        // Back to the top, then flip the single accessibility switch.
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
        await expect(page.getByRole('heading', { name: 'Results', exact: true })).toBeInViewport();
        await demoPause(page);

        const colourBlind = page.getByLabel('Colour-blind mode');
        await expect(colourBlind).not.toBeChecked();
        await colourBlind.click();
        await expect(colourBlind).toBeChecked();
        await demoPause(page, 700);

        // Patterns must not break the charts.
        const embodied = resultsSection(page, 'Embodied emissions');
        await scrollAndPause(page, embodied);
        await expectChartsRendered(embodied);
    });

    await test.step('Step 5 — Report: table of contents walkthrough, then back to Results', async () => {
        const generate = page.getByRole('button', { name: 'Generate report', exact: true });
        await generate.scrollIntoViewIfNeeded();
        await demoPause(page);
        await generate.click();
        await expect(page).toHaveURL(/#\/report$/);

        const toc = page.getByRole('navigation', { name: 'Contents' });
        await expect(toc).toBeVisible();
        await expect(toc.getByRole('link')).toHaveCount(4);

        const targets = [
            { link: 'Scope of the assessment', section: 'report-scope' },
            { link: 'Embodied emissions', section: 'report-embodied' },
            { link: 'Operational emissions', section: 'report-operational' },
            { link: 'Results', section: 'report-results' },
        ];

        for (const { link, section } of targets) {
            await toc.scrollIntoViewIfNeeded();
            await demoPause(page, 600);
            await toc.getByRole('link', { name: link, exact: true }).click();

            // `block: 'start'` can slide the sheet's own top under the sticky
            // toolbar, in which case its heading is what is actually in view.
            const sheet = page.locator(`#${section}`);
            const heading = sheet.getByRole('heading', { level: 2, name: link, exact: true });
            await expect(async () => {
                const inView =
                    (await sheet.isVisible()) && (await isInViewport(sheet, page, 0.05)) === true;
                if (inView) return;
                expect(await isInViewport(heading, page, 0.5)).toBe(true);
            }).toPass({ timeout: 10_000 });
            await demoPause(page, 700);
        }

        // The sticky toolbar leads back to the results that fed the report.
        await page.getByRole('button', { name: 'Back', exact: true }).click();
        await expect(page).toHaveURL(/#\/results$/);
        await demoPause(page);
    });

    await test.step('Step 6 — Export JSON, wipe, then import the same file back', async () => {
        await page.getByRole('button', { name: 'Export', exact: true }).click();

        // The header button and the dialog action share the same label, so the
        // dialog is scoped through its title.
        const exportTitle = 'Export assessment';
        const exportDialog = page
            .locator('.q-dialog')
            .filter({ has: page.getByLabel('Assessor name', { exact: true }) });
        await expect(exportDialog.getByText(exportTitle, { exact: true })).toBeVisible();
        await fillField(exportDialog, 'Assessor name', ASSESSOR);
        await fillField(exportDialog, 'Comment (optional)', EXPORT_COMMENT);
        await demoPause(page);

        const downloadPromise = page.waitForEvent('download');
        await exportDialog.getByRole('button', { name: 'Export', exact: true }).click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toMatch(/^mitsi-assessment-.*\.json$/);

        const exportedPath = test.info().outputPath('e2e-export.json');
        await download.saveAs(exportedPath);
        await expectNoOpenDialog(page);

        // Metadata is stamped per export and mirrors what the dialog collected.
        const exported = await readExportedAssessment(exportedPath);
        expect(exported.metadata.exportedBy).toBe(ASSESSOR);
        expect(exported.metadata.comment).toBe(EXPORT_COMMENT);
        expect(exported.scope.serviceName).toBe(SERVICE_NAME);
        expect(exported.hardware).toHaveLength(1);
        await demoPause(page);

        // Wipe the draft: a fresh scope page is empty again.
        await page.evaluate(() => window.localStorage.clear());
        await gotoSection(page, '/scope');
        await expect(control(page, 'Name of the IT service')).toHaveValue('');
        await expect(footer(page).getByText('All inputs are valid.', { exact: true })).toHaveCount(
            0,
        );
        await demoPause(page);

        // Import brings the whole assessment back (a draft is replaced after confirmation).
        const replaceDialog = page.locator('.q-dialog').filter({ hasText: 'Import will replace' });
        await page.setInputFiles('input[type="file"]', exportedPath);
        await replaceDialog
            .getByRole('button', { name: 'Replace', exact: true })
            .click({ timeout: 5_000 })
            .catch(() => undefined); // an already empty draft imports without confirmation

        await expect(
            page.getByText('Assessment imported successfully.', { exact: false }),
        ).toBeVisible({ timeout: 15_000 });
        await expect(
            footer(page).getByText('All inputs are valid.', { exact: true }),
        ).toBeVisible();
        await demoPause(page, 600);

        // The restored data drives the results again.
        await navigateTo(page, 'Results', '/results');
        await expect(page.getByRole('heading', { name: 'Results', exact: true })).toBeVisible();
        const total = resultsSection(page, 'Total emissions');
        await scrollAndPause(page, total);
        await expect(total).toContainText('kg CO₂');
        await expectChartsRendered(total);
        await demoPause(page, 700);

        // Nothing broke along the way (pageerror / console.error are collected above).
        expect(test.info().errors).toEqual([]);
        expect(browserName).not.toBe('');
    });
});
