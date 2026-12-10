import { expect } from '@playwright/test';

import { assessment } from './fixtures/assessment.data';
import { test } from './fixtures/pages.fixture';

test.describe.serial('MITSI assessment journey', () => {
    /** Attaches the visible state of a failed step, to diagnose without a re-run. */
    test.afterEach(async ({ shell }, testInfo) => {
        const page = shell.page;
        if (testInfo.status === testInfo.expectedStatus) return;

        const diagnostics = await page
            .evaluate(() => ({
                url: window.location.href,
                dialogs: [...document.querySelectorAll('.q-dialog')].map((dialog) =>
                    (dialog.textContent ?? '').split(/\s+/).join(' ').trim(),
                ),
                footerButtons: [...document.querySelectorAll('footer button')].map((button) =>
                    (button.textContent ?? '').split(/\s+/).join(' ').trim(),
                ),
            }))
            .catch(() => null);

        await testInfo.attach('failure-diagnostics', {
            contentType: 'application/json',
            body: JSON.stringify({ diagnostics, url: page.url() }, null, 2),
        });
    });

    test('1. Scope — fill general, function, datacenter, boundaries, and lifespan', async ({
        shell,
        scope,
    }) => {
        await shell.open('/scope');
        await scope.fill();
        await scope.expectDatacenterFilled();
        await scope.expectComplete();
        shell.expectNoPageErrors();
    });

    test('2. Hardware — edit & view modes, missing fields, and footer issue recovery', async ({
        shell,
        hardware,
    }) => {
        await hardware.fillWithGapsAndRecover();
        await hardware.expectNoIssues();
        shell.expectNoPageErrors();
    });

    test('3. Energy — monitoring period, edit & view modes, and footer issue recovery', async ({
        shell,
        energy,
    }) => {
        await energy.fillWithGapAndRecover();
        await energy.expectAllInputsValid();
        shell.expectNoPageErrors();
    });

    test('4. Results — scroll sections and toggle colour-blind mode', async ({
        shell,
        results,
    }) => {
        await results.scrollAllSections();
        await results.toggleColourBlindMode();
        shell.expectNoPageErrors();
    });

    test('5. Report — navigate table of contents and return to results', async ({
        shell,
        results,
    }) => {
        await results.generateReport();
        await results.walkThroughTableOfContents();
        await results.backToResults();
        shell.expectNoPageErrors();
    });

    test('6. Export & Import — export JSON with metadata, reset, and re-import', async ({
        shell,
        results,
    }) => {
        const { download, path } = await shell.exportAssessment();
        const filename = download.suggestedFilename();
        expect(filename.startsWith('mitsi-assessment-')).toBe(true);
        expect(filename.endsWith('.json')).toBe(true);

        // Metadata is stamped per export and mirrors what the dialog collected.
        const exported = await shell.readExport(path);
        expect(exported.metadata.exportedBy).toBe(assessment.assessor);
        expect(exported.metadata.comment).toBe(assessment.exportComment);
        expect(exported.scope.serviceName).toBe(assessment.serviceName);
        expect(exported.hardware).toHaveLength(1);

        // The reset drops the draft; the import brings the whole assessment back.
        await shell.resetDraft();
        await expect(shell.page.getByLabel('Name of the IT service', { exact: true })).toHaveValue(
            '',
        );

        await shell.importAssessment(path);
        await expect(shell.footer).toContainText('All inputs are valid.');

        // The restored data drives the results again, down to the total emissions.
        await results.expectRestoredTotal();
        shell.expectNoPageErrors();
    });
});
