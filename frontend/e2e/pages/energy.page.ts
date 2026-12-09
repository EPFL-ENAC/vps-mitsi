import { expect, type Locator } from '@playwright/test';

import { energy } from '../fixtures/assessment.data';
import {
    chooseOption,
    demoPause,
    expectNoOpenDialog,
    fillField,
    footerTrigger,
    readonlyValue,
} from './base.page';
import type { AppShell } from './app.shell';

/** `/energy`: monitoring period, then the per-datacenter energy information. */
export class EnergyPage {
    constructor(private readonly shell: AppShell) {}

    private get page() {
        return this.shell.page;
    }

    get table(): Locator {
        return this.page.locator('.energy-table');
    }

    dialog(mode: 'Editing' | 'Read-only'): Locator {
        return this.page.locator('.q-dialog').filter({ hasText: mode });
    }

    async fillMonitoringPeriod(): Promise<void> {
        await fillField(this.page, 'Number of unit', energy.monitoringCount);
        await chooseOption(this.page, 'Unit', energy.monitoringUnit);
        await fillField(this.page, 'Comment', energy.monitoringComment);
        await demoPause(this.page);
    }

    /** Edits the datacenter but leaves the electricity consumption empty on purpose. */
    async fillDatacenterWithGap(): Promise<void> {
        await this.table.getByRole('button', { name: 'Edit', exact: true }).click();
        const dialog = this.dialog('Editing');
        await expect(dialog).toBeVisible();

        await fillField(dialog, 'Location', energy.location);
        await fillField(dialog, 'Carbon intensity (gCO₂/kWh)', energy.carbonIntensity);
        await fillField(dialog, 'PUE', energy.pue);
        await expect(dialog.getByLabel('Energy (kWh)', { exact: true })).toHaveValue('');

        await this.save(dialog);
    }

    /** The toolbar also has a "Save" button, so the dialog action is scoped to the dialog. */
    async save(dialog: Locator): Promise<void> {
        await dialog.getByRole('button', { name: 'Save', exact: true }).click();
        await expectNoOpenDialog(this.page);
    }

    /** Opens the read-only view of the datacenter and checks what it recorded. */
    async expectReadonlyValues(): Promise<void> {
        await this.table.getByRole('button', { name: 'View', exact: true }).click();
        const readonly = this.dialog('Read-only');
        await expect(readonly).toBeVisible();
        await expect(readonly.getByText('Read-only', { exact: true })).toBeVisible();
        await expect(readonlyValue(readonly, 'location')).toHaveText(energy.location);
        await expect(readonlyValue(readonly, 'carbonIntensity')).toHaveText(
            energy.carbonIntensityFormatted,
        );
        await demoPause(this.page, 600);

        await readonly.getByRole('button').first().click();
        await expectNoOpenDialog(this.page);
    }

    /** The whole step: monitoring period, a datacenter with a gap, then its recovery. */
    async fillWithGapAndRecover(): Promise<void> {
        await this.shell.navigateTo('Energy', '/energy');

        await this.fillMonitoringPeriod();
        await this.fillDatacenterWithGap();
        await this.expectReadonlyValues();

        // The energy block is still open: the footer lists the gap.
        await this.shell.openIssuesPanel();
        const issue = this.shell.issuesFor('Energy').first();
        await expect(issue).toBeVisible();
        await demoPause(this.page, 600);
        await issue.getByRole('button', { name: 'Go to field', exact: true }).click();

        const dialog = this.dialog('Editing');
        await expect(dialog).toBeVisible();
        await fillField(dialog, 'Energy (kWh)', energy.consumptionKwh);
        await this.save(dialog);
    }

    /** Everything is valid: the footer says so and Results unlocks. */
    async expectAllInputsValid(): Promise<void> {
        await expect(footerTrigger(this.page, 'All inputs are valid.')).toBeVisible();

        await this.shell.openDrawer();
        await expect(this.shell.navLink('Results')).toHaveAttribute('href', '#/results');
    }
}
