import { expect, type Locator } from '@playwright/test';

import { hardware } from '../fixtures/assessment.data';
import { chooseOption, demoPause, expectNoOpenDialog, fillField, readonlyValue } from './base.page';
import type { AppShell } from './app.shell';

/** `/inventory`: hardware rows, their detail dialog and the missing-value recovery. */
export class HardwarePage {
    constructor(private readonly shell: AppShell) {}

    private get page() {
        return this.shell.page;
    }

    get table(): Locator {
        return this.page.locator('.inventory-table');
    }

    /** The detail dialog in either mode; its header reads "Editing" or "Read-only". */
    dialog(mode: 'Editing' | 'Read-only'): Locator {
        return this.page.locator('.q-dialog').filter({ hasText: mode });
    }
    async openNew(): Promise<Locator> {
        await this.page.getByRole('button', { name: '+ Add hardware', exact: true }).click();
        const dialog = this.dialog('Editing');
        await expect(dialog).toBeVisible();
        return dialog;
    }

    /** Fills the upper half only: the measurements stay empty on purpose. */
    async fillIdentity(dialog: Locator): Promise<void> {
        await chooseOption(dialog, 'Category', hardware.category);
        await fillField(dialog, 'Name', hardware.name);
        await fillField(dialog, 'Quantity', hardware.quantity);
        await chooseOption(dialog, 'Datacenter', hardware.datacenter);
        await fillField(
            dialog,
            'Impact manufacturing + distribution + EOL (kg CO₂-eq)',
            hardware.impactKg,
        );
        await chooseOption(dialog, 'Storage type', hardware.storageType);

        // The storage technology only shows up for SSDs.
        await expect(dialog.getByLabel('Storage technology', { exact: true })).toBeVisible();
        await chooseOption(dialog, 'Storage technology', hardware.storageTechnology);
    }

    async expectMandatoryMeasurementsEmpty(dialog: Locator): Promise<void> {
        for (const label of hardware.emptyFieldLabels) {
            await expect(dialog.getByLabel(label, { exact: true })).toHaveValue('');
        }
    }

    async saveAndClose(): Promise<void> {
        await this.page.getByRole('button', { name: 'Save and close', exact: true }).click();
        await expectNoOpenDialog(this.page);
    }

    /** Fills the measurements left empty by {@link fillIdentity}. */
    async fillMeasurements(dialog: Locator): Promise<void> {
        const { gaps } = hardware;
        await fillField(dialog, 'CPU – quantity', gaps.cpuQuantity);
        await fillField(dialog, 'Memory – quantity (nb)', gaps.memoryQuantity);
        await fillField(dialog, 'Memory – size (GB)', gaps.memorySizeGb);
        await fillField(dialog, 'Storage – quantity (nb)', gaps.storageQuantity);
        await fillField(dialog, 'Storage – size (GB)', gaps.storageSizeGb);
        await fillField(dialog, 'GPU – quantity (nb)', gaps.gpuQuantity);
    }

    /** Opens the read-only view of the saved row and checks what it recorded. */
    async expectReadonlyValues(): Promise<void> {
        await this.table.getByRole('button', { name: 'View', exact: true }).click();
        const readonly = this.dialog('Read-only');
        await expect(readonly).toBeVisible();
        await expect(readonly.getByText('Read-only', { exact: true })).toBeVisible();

        // The name renders twice (title and detail row), so read the field hook.
        await expect(readonlyValue(readonly, 'name')).toHaveText(hardware.name);
        await expect(readonlyValue(readonly, 'quantity')).toHaveText(hardware.quantity);
        await expect(readonlyValue(readonly, 'impactManufacturingDistributionEol')).toHaveText(
            hardware.impactKgFormatted,
        );
        await demoPause(this.page, 600);

        await readonly.getByRole('button').first().click();
        await expectNoOpenDialog(this.page);
    }

    /** The whole step: add a row with gaps, inspect it read-only, then fix the gaps. */
    async fillWithGapsAndRecover(): Promise<void> {
        await this.shell.navigateTo('Hardware', '/inventory');

        const dialog = await this.openNew();
        await this.fillIdentity(dialog);
        await this.expectMandatoryMeasurementsEmpty(dialog);
        await this.saveAndClose();

        await expect(
            this.table.getByRole('cell', { name: hardware.name, exact: true }),
        ).toBeVisible();
        await demoPause(this.page);

        await this.expectReadonlyValues();

        // The missing mandatory values surface in a page-level warning banner.
        await expect(this.page.getByText('rows are missing a mandatory value')).toBeVisible();

        const sheet = await this.shell.openIssuesPanel();
        await expect(sheet.getByText(`Hardware · ${hardware.name}`).first()).toBeVisible();
        await expect(this.shell.issuesFor('Hardware')).toHaveCount(hardware.missingFieldCount);
        await demoPause(this.page, 600);

        // "Go to field" re-opens the row in editing mode, focused on the missing value.
        await this.shell.goToField(this.shell.issuesFor('Hardware').first());

        const recovery = this.dialog('Editing');
        await expect(recovery).toBeVisible();
        expect(new URL(this.page.url()).hash).toContain('row=');

        await this.fillMeasurements(recovery);
        await this.saveAndClose();
    }

    /** The warning banner is gone and no Hardware issue is left behind. */
    async expectNoIssues(): Promise<void> {
        await expect(this.page.getByText('rows are missing a mandatory value')).toBeHidden();

        await this.shell.openIssuesPanel();
        await expect(this.shell.issuesFor('Hardware')).toHaveCount(0);
        // Energy has not been filled in yet, so its own gaps are what remains.
        await expect(this.shell.issuesFor('Energy').first()).toBeVisible();
        await this.shell.closeIssuesPanel();
    }
}
