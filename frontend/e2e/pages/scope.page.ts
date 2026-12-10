import { expect } from '@playwright/test';

import { assessment, boundaryItems, datacenter } from '../fixtures/assessment.data';
import { chooseFieldOption, demoPause, field, fillField, pageTitle } from './base.page';
import type { AppShell } from './app.shell';

type BoundaryKind = keyof typeof boundaryItems;

/** `/scope`: general info, function, datacenter, boundaries and lifespan. */
export class ScopePage {
    constructor(private readonly shell: AppShell) {}

    private get page() {
        return this.shell.page;
    }

    async expectLoaded(): Promise<void> {
        await expect(pageTitle(this.page, 'Scope of the assessment')).toBeVisible();
    }

    /** Adds a datacenter through the UI; it gates the hardware and energy blocks. */
    async addDatacenter(): Promise<void> {
        await this.page.getByRole('button', { name: '+ Add', exact: true }).click();
        await this.fillDatacenter();
    }

    /** Names the single datacenter row (`Abbreviation` / `Full name` / `Comment`). */
    async fillDatacenter(): Promise<void> {
        await fillField(this.page, 'Abbreviation', datacenter.abbreviation);
        await fillField(this.page, 'Full name', datacenter.name);
        await fillField(this.page, 'Comment', datacenter.comment);
    }

    async fillGeneral(): Promise<void> {
        await fillField(this.page, 'Name of the organization', assessment.organization);
        await fillField(this.page, 'People working on the evaluation', assessment.assessor);
        await fillField(this.page, 'Name of the IT service', assessment.serviceName);
    }

    /** Function text plus the fill-in-the-blank functional unit sentence. */
    async fillFunction(): Promise<void> {
        await fillField(this.page, 'Function', assessment.function);
        await field(this.page, 'usageDuration').fill(assessment.usageDuration);
        await chooseFieldOption(this.page, 'timeUnit', assessment.timeUnit);
        await field(this.page, 'resourceCount').fill(assessment.resourceCount);
        await chooseFieldOption(this.page, 'resourceType', assessment.resourceType);
    }

    /** Appends one row to a boundary list and fills its three inputs. */
    async addBoundaryItem(kind: BoundaryKind): Promise<void> {
        const item = boundaryItems[kind];
        await this.page.getByRole('button', { name: item.addLabel, exact: true }).click();

        // Re-resolved on each fill: the row is re-rendered as its inputs update.
        const row = () =>
            this.page.locator('.boundary-row').filter({ hasText: item.prefix }).last();
        await row().locator('[data-field="type"]').fill(item.type);
        await row().locator('[data-field="purpose"]').fill(item.purpose);
        await row().locator('[data-field="reason"]').fill(item.reason);
        await demoPause(this.page, 250);
    }

    async fillLifespan(): Promise<void> {
        await fillField(this.page, 'Service lifespan', assessment.lifespanYears);
    }

    /** Runs the whole block, in the order the page presents it. */
    async fill(): Promise<void> {
        await this.expectLoaded();
        await this.fillGeneral();
        await this.fillFunction();
        await this.addDatacenter();
        await demoPause(this.page);
        await this.addBoundaryItem('included');
        await this.addBoundaryItem('excluded');
        await this.fillLifespan();
        await demoPause(this.page, 400);
    }

    async expectComplete(): Promise<void> {
        await expect(
            this.page.getByText('Complete this block first', { exact: false }),
        ).toHaveCount(0);
    }

    /** Asserts the datacenter row kept the values entered through the UI. */
    async expectDatacenterFilled(): Promise<void> {
        await expect(this.page.getByLabel('Abbreviation', { exact: true })).toHaveValue(
            datacenter.abbreviation,
        );
        await expect(this.page.getByLabel('Full name', { exact: true })).toHaveValue(
            datacenter.name,
        );
    }
}
